import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CreateChecklistItemInput,
  CreateProjectInput,
  CreateRequirementInput,
  CreateTaskInput,
  GetProjectVersionQuery,
  ListProjectsQuery,
  ListProjectVersionsQuery,
  SaveProjectInput,
  UpdateChecklistItemInput,
  UpdateProjectInput,
  UpdateRequirementInput,
  UpdateTaskInput,
} from '../schemas/project.schema';
import type { UpdateBriefInput } from '../schemas/brief.schema';
import { AppError } from '../utils/app-error';
import {
  normalizeStructuredAnalysis,
  type LegacyBriefRow,
  type LegacyChecklistRow,
  type LegacyRequirementRow,
  type LegacyTaskRow,
} from '../utils/brief-normalizer';
import {
  CANONICAL_HASH_VERSION,
  assertSupportedCanonicalHashVersion,
  computeCanonicalRequestHash,
  escapeLikePattern,
} from '../utils/hash';
import { briefRepository } from './brief.repo';
import {
  createMissingRpcCapabilityError,
  createRpcSchemaIncompatibleError,
  parseSaveProjectRpcResult,
} from './rpc-contract';
import { mapSupabaseError, unwrapSingle } from './supabase-error';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PG_INT4 = 2147483647;

interface BriefMetadataRow {
  id: string;
  title: string;
  version: number;
  approval_status: string;
  updated_at: string;
}

interface ProjectListRow {
  id: string;
  owner_id: string;
  name: string;
  client_name: string | null;
  description: string | null;
  project_type: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  briefs?: BriefMetadataRow[];
}

function formatDetailedBrief<
  T extends LegacyBriefRow & { id: string; raw_request: string },
>(
  brief: T,
  requirements: LegacyRequirementRow[],
  tasks: LegacyTaskRow[],
  checklist: LegacyChecklistRow[]
) {
  return {
    ...brief,
    rawRequest: brief.raw_request,
    structuredAnalysis: normalizeStructuredAnalysis(brief, requirements, tasks, checklist),
  };
}

export class ProjectRepository {
  async listProjects(supabase: SupabaseClient, userId: string, query: ListProjectsQuery) {
    const offset =
      query.offset !== undefined ? query.offset : (query.page - 1) * query.limit;

    let builder = supabase
      .from('projects')
      .select(
        'id, owner_id, name, client_name, description, project_type, status, created_at, updated_at, briefs(id, title, version, approval_status, updated_at)',
        { count: 'exact' }
      )
      .eq('owner_id', userId);

    if (query.search) {
      builder = builder.ilike('name', `%${escapeLikePattern(query.search)}%`);
    }

    if (query.projectType) {
      builder = builder.ilike('project_type', escapeLikePattern(query.projectType));
    }

    if (query.status) {
      builder = builder.eq('status', query.status);
    }

    const { data, error, count } = await builder
      .order(query.sortBy, { ascending: query.sortOrder === 'asc' })
      .range(offset, offset + query.limit - 1);

    if (error) throw mapSupabaseError(error, 'Projects');

    const rows = (data ?? []) as ProjectListRow[];
    const total = count ?? rows.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const currentPage = Math.floor(offset / query.limit) + 1;

    const items = rows.map((row) => {
      const briefs = Array.isArray(row.briefs) ? row.briefs : [];
      const sortedBriefs = [...briefs].sort((a, b) => {
        if (b.version !== a.version) return b.version - a.version;
        return a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0;
      });
      const latest = sortedBriefs[0] ?? null;

      return {
        id: row.id,
        owner_id: row.owner_id,
        name: row.name,
        client_name: row.client_name,
        description: row.description,
        project_type: row.project_type,
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
        briefCount: briefs.length,
        latestBrief: latest
          ? {
              id: latest.id,
              title: latest.title,
              version: latest.version,
              approvalStatus: latest.approval_status,
              updatedAt: latest.updated_at,
            }
          : null,
      };
    });

    return {
      items,
      meta: {
        total,
        page: currentPage,
        limit: query.limit,
        offset,
        totalPages,
        hasMore: offset + items.length < total,
      },
    };
  }

  async getProjectById(supabase: SupabaseClient, userId: string, projectId: string) {
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('owner_id', userId)
      .single();

    const verifiedProject = unwrapSingle(project, projectError, 'Project');

    const [briefsRes, requirementsRes, tasksRes, checklistRes, versionsCountRes] =
      await Promise.all([
        supabase
          .from('briefs')
          .select('*')
          .eq('project_id', projectId)
          .eq('owner_id', userId)
          .order('version', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('requirements')
          .select('*')
          .eq('project_id', projectId)
          .eq('owner_id', userId)
          .order('created_at', { ascending: true }),
        supabase
          .from('tasks')
          .select('*')
          .eq('project_id', projectId)
          .eq('owner_id', userId)
          .order('created_at', { ascending: true }),
        supabase
          .from('checklist_items')
          .select('*')
          .eq('project_id', projectId)
          .eq('owner_id', userId)
          .order('created_at', { ascending: true }),
        supabase
          .from('brief_versions')
          .select('id', { count: 'exact', head: true })
          .eq('project_id', projectId)
          .eq('owner_id', userId),
      ]);

    if (briefsRes.error) throw mapSupabaseError(briefsRes.error, 'Briefs');
    if (requirementsRes.error) throw mapSupabaseError(requirementsRes.error, 'Requirements');
    if (tasksRes.error) throw mapSupabaseError(tasksRes.error, 'Tasks');
    if (checklistRes.error) throw mapSupabaseError(checklistRes.error, 'Checklist items');
    if (versionsCountRes.error) throw mapSupabaseError(versionsCountRes.error, 'Brief versions');

    const briefs = briefsRes.data ?? [];
    const requirements = requirementsRes.data ?? [];
    const tasks = tasksRes.data ?? [];
    const checklist = checklistRes.data ?? [];
    const primaryBrief = briefs[0] ?? null;

    const primaryReqs = primaryBrief
      ? requirements.filter((r: any) => !r.brief_id || r.brief_id === primaryBrief.id)
      : requirements;
    const primaryTasks = primaryBrief
      ? tasks.filter((t: any) => !t.brief_id || t.brief_id === primaryBrief.id)
      : tasks;
    const primaryChecklist = primaryBrief
      ? checklist.filter((c: any) => !c.brief_id || c.brief_id === primaryBrief.id)
      : checklist;

    return {
      ...verifiedProject,
      briefs,
      requirements,
      tasks,
      checklist,
      versionCount: versionsCountRes.count ?? briefs.length,
      latestBrief: primaryBrief
        ? formatDetailedBrief(primaryBrief, primaryReqs, primaryTasks, primaryChecklist)
        : null,
    };
  }

  async createProject(
    supabase: SupabaseClient,
    ownerId: string,
    input: CreateProjectInput & { sourceRequestHash?: string; idempotencyKey?: string; status?: string }
  ) {
    const { data, error } = await supabase
      .from('projects')
      .insert({
        owner_id: ownerId,
        name: input.name,
        client_name: input.clientName ?? null,
        description: input.description ?? null,
        project_type: input.projectType ?? null,
        ...(input.status ? { status: input.status } : {}),
        ...(input.sourceRequestHash ? { source_request_hash: input.sourceRequestHash } : {}),
        ...(input.idempotencyKey ? { idempotency_key: input.idempotencyKey } : {}),
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Project');
  }

  async saveProjectWithBrief(
    supabase: SupabaseClient,
    ownerId: string,
    input: SaveProjectInput
  ) {
    const { hash: requestHash, version: canonicalHashVersion } = computeCanonicalRequestHash([
      input.rawRequest,
      input.projectTitle,
      input.projectType,
    ]);
    const { hash: briefHash } = computeCanonicalRequestHash([
      input.rawRequest,
      input.structuredAnalysis.title,
    ]);

    // Prefer single-transaction PostgreSQL RPC when deployed on Supabase
    if (typeof (supabase as { rpc?: unknown }).rpc === 'function') {
      const { data: rpcData, error: rpcError } = await supabase.rpc('save_project_with_brief', {
        p_project_id: input.projectId ?? null,
        p_project_title: input.projectTitle,
        p_client_name: input.clientName ?? null,
        p_project_type: input.projectType ?? null,
        p_description: input.description ?? null,
        p_status: input.status ?? 'active',
        p_raw_request: input.rawRequest,
        p_structured_analysis: input.structuredAnalysis,
        p_request_hash: requestHash,
        p_brief_hash: briefHash,
        p_change_summary: input.changeSummary ?? 'Initial saved brief',
        p_idempotency_key: input.idempotencyKey ?? null,
        p_allow_duplicate: input.allowDuplicate,
        p_canonical_hash_version: canonicalHashVersion,
      });

      if (rpcError) {
        if (rpcError.code === 'PGRST202') {
          throw createRpcSchemaIncompatibleError('save_project_with_brief');
        }
        if (rpcError.code === 'P0002') {
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Project not found');
        }
        if (rpcError.code === '23505') {
          const idemConflictMatch = rpcError.message.match(/^IDEMPOTENCY_CONFLICT:([^:]+):(.*)$/);
          if (idemConflictMatch) {
            throw new AppError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Idempotency-Key was already used with a different request payload',
              {
                existingProjectId: idemConflictMatch[1],
                ...(idemConflictMatch[2] ? { existingBriefId: idemConflictMatch[2] } : {}),
              }
            );
          }

          const dupMatch = rpcError.message.match(/^DUPLICATE_(?:PROJECT|BRIEF):([^:]+):(.*)$/);
          if (dupMatch) {
            throw new AppError(
              409,
              'DUPLICATE_RESOURCE',
              rpcError.message.startsWith('DUPLICATE_BRIEF')
                ? 'A saved brief with the same raw request already exists for this project'
                : 'A saved project with the same title and client request already exists',
              {
                existingProjectId: dupMatch[1],
                ...(dupMatch[2] ? { existingBriefId: dupMatch[2] } : {}),
              }
            );
          }

          if (input.idempotencyKey) {
            const recovered = await this.resolveExistingIdempotentSave(
              supabase,
              ownerId,
              input,
              requestHash,
              briefHash,
              canonicalHashVersion
            );
            if (recovered) {
              return recovered;
            }
          }
        }
        if (
          rpcError.code === '23514' &&
          rpcError.message.includes('Unsupported canonical hash version')
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', rpcError.message);
        }
        throw mapSupabaseError(rpcError, 'Project');
      }

      const result = parseSaveProjectRpcResult(rpcData);
      const project = await this.getProjectById(supabase, ownerId, result.projectId);
      const savedBrief = await this.resolveBriefFromProject(
        supabase,
        ownerId,
        project,
        result.briefId
      );

      return {
        project,
        brief: savedBrief,
        deduplicated: result.deduplicated,
      };
    }

    if (process.env.NODE_ENV === 'production') {
      throw createMissingRpcCapabilityError('atomic project saves');
    }

    // Fallback JS path with compensating rollback
    if (input.idempotencyKey) {
      const existingResult = await this.resolveExistingIdempotentSave(
        supabase,
        ownerId,
        input,
        requestHash,
        briefHash,
        canonicalHashVersion
      );
      if (existingResult) {
        return existingResult;
      }
    }

    if (!input.allowDuplicate) {
      if (input.projectId) {
        const { data: dupBrief, error: dupBriefErr } = await supabase
          .from('briefs')
          .select('id')
          .eq('owner_id', ownerId)
          .eq('project_id', input.projectId)
          .eq('raw_request_hash', briefHash)
          .maybeSingle();

        if (dupBriefErr) throw mapSupabaseError(dupBriefErr, 'Brief');
        if (dupBrief) {
          throw new AppError(
            409,
            'DUPLICATE_RESOURCE',
            'A saved brief with the same raw request already exists for this project',
            {
              existingProjectId: input.projectId,
              existingBriefId: dupBrief.id,
            }
          );
        }
      } else {
        const { data: dupProject, error: dupProjectErr } = await supabase
          .from('projects')
          .select('id')
          .eq('owner_id', ownerId)
          .eq('source_request_hash', requestHash)
          .maybeSingle();

        if (dupProjectErr) throw mapSupabaseError(dupProjectErr, 'Project');
        if (dupProject) {
          const { data: latestBrief } = await supabase
            .from('briefs')
            .select('id')
            .eq('project_id', dupProject.id)
            .eq('owner_id', ownerId)
            .order('version', { ascending: false })
            .limit(1)
            .maybeSingle();

          throw new AppError(
            409,
            'DUPLICATE_RESOURCE',
            'A saved project with the same title and client request already exists',
            {
              existingProjectId: dupProject.id,
              ...(latestBrief?.id ? { existingBriefId: latestBrief.id } : {}),
            }
          );
        }
      }
    }

    let resolvedProjectId: string;
    let createdNewProject = false;
    let createdBrief;

    try {
      if (input.projectId) {
        const { data: ownedProject, error: ownedErr } = await supabase
          .from('projects')
          .select('id')
          .eq('id', input.projectId)
          .eq('owner_id', ownerId)
          .single();
        const verified = unwrapSingle<{ id: string }>(ownedProject, ownedErr, 'Project');
        resolvedProjectId = verified.id;
      } else {
        const createdProject = await this.createProject(supabase, ownerId, {
          name: input.projectTitle,
          clientName: input.clientName,
          projectType: input.projectType,
          description: input.description,
          status: input.status ?? 'active',
          sourceRequestHash: requestHash,
          idempotencyKey: input.idempotencyKey,
        });
        resolvedProjectId = createdProject.id;
        createdNewProject = true;
      }

      try {
        createdBrief = await briefRepository.createBriefWithChildren(supabase, ownerId, {
          projectId: resolvedProjectId,
          rawRequest: input.rawRequest,
          structuredBrief: input.structuredAnalysis,
          changeSummary: input.changeSummary ?? 'Initial saved brief',
          idempotencyKey: input.idempotencyKey,
        });
      } catch (error) {
        // Compensating rollback: prevent orphaned project row if brief/children/version persistence fails
        if (createdNewProject) {
          await supabase
            .from('projects')
            .delete()
            .eq('id', resolvedProjectId)
            .eq('owner_id', ownerId);
        }
        throw error;
      }
    } catch (error) {
      if (
        input.idempotencyKey &&
        error instanceof AppError &&
        error.code === 'DUPLICATE_RESOURCE'
      ) {
        const concurrentHit = await this.resolveExistingIdempotentSave(
          supabase,
          ownerId,
          input,
          requestHash,
          briefHash,
          canonicalHashVersion
        );
        if (concurrentHit) {
          return concurrentHit;
        }
      }
      throw error;
    }

    const project = await this.getProjectById(supabase, ownerId, resolvedProjectId);
    return {
      project,
      brief: formatDetailedBrief(
        createdBrief,
        createdBrief.requirements,
        createdBrief.deliverables,
        createdBrief.checklist
      ),
      deduplicated: false,
    };
  }

  private async resolveExistingIdempotentSave(
    supabase: SupabaseClient,
    ownerId: string,
    input: SaveProjectInput,
    requestHash: string,
    briefHash: string,
    canonicalHashVersion: number = CANONICAL_HASH_VERSION
  ) {
    assertSupportedCanonicalHashVersion(canonicalHashVersion);

    if (!input.idempotencyKey) {
      return null;
    }

    const [existingBrief, existingProjRes] = await Promise.all([
      briefRepository.findBriefByIdempotencyKey(supabase, ownerId, input.idempotencyKey),
      supabase
        .from('projects')
        .select('id, name, source_request_hash')
        .eq('owner_id', ownerId)
        .eq('idempotency_key', input.idempotencyKey)
        .maybeSingle(),
    ]);

    if (existingProjRes.error) {
      throw mapSupabaseError(existingProjRes.error, 'Project');
    }

    const existingProjectRow = existingProjRes.data as {
      id: string;
      name: string;
      source_request_hash?: string | null;
    } | null;

    if (!existingBrief && !existingProjectRow) {
      return null;
    }

    const matchedProjectId = existingBrief?.project_id ?? existingProjectRow!.id;

    if (input.projectId && matchedProjectId !== input.projectId) {
      throw new AppError(
        409,
        'IDEMPOTENCY_CONFLICT',
        'Idempotency-Key was already used for a different project',
        {
          existingProjectId: matchedProjectId,
          ...(existingBrief ? { existingBriefId: existingBrief.id } : {}),
        }
      );
    }

    if (existingProjectRow && !input.projectId) {
      if (
        !existingProjectRow.source_request_hash ||
        existingProjectRow.source_request_hash !== requestHash
      ) {
        throw new AppError(
          409,
          'IDEMPOTENCY_CONFLICT',
          existingProjectRow.source_request_hash
            ? 'Idempotency-Key was already used with a different project request'
            : 'Original project canonical hash provenance is missing; cannot verify idempotency key',
          {
            existingProjectId: existingProjectRow.id,
            ...(existingBrief ? { existingBriefId: existingBrief.id } : {}),
          }
        );
      }
    }

    const project = await this.getProjectById(supabase, ownerId, matchedProjectId);

    if (existingBrief) {
      await briefRepository.assertBriefIdempotencyMatch(supabase, ownerId, {
        existingBrief,
        incomingRawRequest: input.rawRequest,
        incomingBriefHash: briefHash,
        incomingCanonicalHashVersion: canonicalHashVersion,
        incomingTitle: input.structuredAnalysis.title,
        incomingProjectId: input.projectId,
      });

      const brief = await this.resolveBriefFromProject(supabase, ownerId, project, existingBrief.id);
      return {
        project,
        brief,
        deduplicated: true,
      };
    }

    // Legacy or project-only idempotency hit: only treat as complete replay if a brief exists
    const fallbackBriefRow =
      [...project.briefs].sort((a: { created_at: string; version: number }, b: { created_at: string; version: number }) =>
        a.created_at !== b.created_at ? (a.created_at < b.created_at ? -1 : 1) : a.version - b.version
      )[0] ?? null;

    if (fallbackBriefRow) {
      await briefRepository.assertBriefIdempotencyMatch(supabase, ownerId, {
        existingBrief: fallbackBriefRow,
        incomingRawRequest: input.rawRequest,
        incomingBriefHash: briefHash,
        incomingCanonicalHashVersion: canonicalHashVersion,
        incomingTitle: input.structuredAnalysis.title,
        incomingProjectId: input.projectId,
      });

      const brief = await this.resolveBriefFromProject(
        supabase,
        ownerId,
        project,
        fallbackBriefRow.id
      );
      return {
        project,
        brief,
        deduplicated: true,
      };
    }

    throw new AppError(
      409,
      'IDEMPOTENCY_CONFLICT',
      'Idempotency-Key matched an existing project without an associated brief',
      {
        existingProjectId: existingProjectRow!.id,
      }
    );
  }

  private async resolveBriefFromProject(
    supabase: SupabaseClient,
    ownerId: string,
    project: Awaited<ReturnType<ProjectRepository['getProjectById']>>,
    briefId: string
  ) {
    const matchedBrief = project.briefs.find((b: { id: string }) => b.id === briefId);
    if (matchedBrief) {
      const matchedReqs = project.requirements.filter(
        (r: { brief_id?: string | null }) => !r.brief_id || r.brief_id === matchedBrief.id
      );
      const matchedTasks = project.tasks.filter(
        (t: { brief_id?: string | null }) => !t.brief_id || t.brief_id === matchedBrief.id
      );
      const matchedChecklist = project.checklist.filter(
        (c: { brief_id?: string | null }) => !c.brief_id || c.brief_id === matchedBrief.id
      );
      return formatDetailedBrief(matchedBrief, matchedReqs, matchedTasks, matchedChecklist);
    }

    const fetchedBrief = await briefRepository.getBriefById(supabase, briefId, ownerId);
    return formatDetailedBrief(
      fetchedBrief,
      fetchedBrief.requirements,
      fetchedBrief.deliverables,
      fetchedBrief.checklist
    );
  }

  async updateProject(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    input: UpdateProjectInput
  ) {
    const { data: existingProject, error: fetchError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('owner_id', userId)
      .single();
    unwrapSingle(existingProject, fetchError, 'Project');

    const hasBriefUpdate =
      input.rawRequest !== undefined ||
      input.structuredAnalysis !== undefined ||
      input.brief !== undefined;

    if (hasBriefUpdate) {
      const { data: latestBriefRow, error: latestBriefErr } = await supabase
        .from('briefs')
        .select('id')
        .eq('project_id', projectId)
        .eq('owner_id', userId)
        .order('version', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestBriefErr) throw mapSupabaseError(latestBriefErr, 'Brief');

      if (latestBriefRow) {
        const briefUpdate: UpdateBriefInput = {
          ...(input.brief ?? {}),
          ...(input.expectedVersion !== undefined && input.brief?.expectedVersion === undefined
            ? { expectedVersion: input.expectedVersion }
            : {}),
          ...(input.rawRequest !== undefined ? { rawRequest: input.rawRequest } : {}),
          ...(input.structuredAnalysis
            ? {
                title: input.structuredAnalysis.title,
                summary: input.structuredAnalysis.summary,
                problemStatement: input.structuredAnalysis.problemStatement,
                ...(input.structuredAnalysis.targetAudience !== undefined
                  ? { targetAudience: input.structuredAnalysis.targetAudience }
                  : {}),
                ...(input.structuredAnalysis.goals !== undefined
                  ? { goals: input.structuredAnalysis.goals }
                  : {}),
                ...(input.structuredAnalysis.scope !== undefined
                  ? { scope: input.structuredAnalysis.scope }
                  : {}),
                ...(input.structuredAnalysis.assumptions !== undefined
                  ? { assumptions: input.structuredAnalysis.assumptions }
                  : {}),
                ...(input.structuredAnalysis.openQuestions !== undefined
                  ? { openQuestions: input.structuredAnalysis.openQuestions }
                  : {}),
                ...(input.structuredAnalysis.risks !== undefined
                  ? { risks: input.structuredAnalysis.risks }
                  : {}),
                ...(input.structuredAnalysis.requirements !== undefined
                  ? { requirements: input.structuredAnalysis.requirements }
                  : {}),
                ...(input.structuredAnalysis.deliverables !== undefined
                  ? { deliverables: input.structuredAnalysis.deliverables }
                  : {}),
                ...(input.structuredAnalysis.checklist !== undefined
                  ? { checklist: input.structuredAnalysis.checklist }
                  : {}),
                ...(input.structuredAnalysis.intelligence !== undefined
                  ? { intelligence: input.structuredAnalysis.intelligence }
                  : {}),
              }
            : {}),
          changeSummary:
            input.changeSummary ??
            input.brief?.changeSummary ??
            'Updated project requirements',
        };

        await briefRepository.updateBrief(supabase, latestBriefRow.id, briefUpdate, userId);
      } else if (input.structuredAnalysis && input.rawRequest) {
        await briefRepository.createBriefWithChildren(supabase, userId, {
          projectId,
          rawRequest: input.rawRequest,
          structuredBrief: {
            title: input.structuredAnalysis.title,
            summary: input.structuredAnalysis.summary,
            problemStatement: input.structuredAnalysis.problemStatement,
            ...(input.structuredAnalysis.targetAudience
              ? { targetAudience: input.structuredAnalysis.targetAudience }
              : {}),
            goals: input.structuredAnalysis.goals ?? [],
            scope: input.structuredAnalysis.scope ?? { inScope: [], outOfScope: [] },
            requirements: input.structuredAnalysis.requirements ?? [],
            deliverables: input.structuredAnalysis.deliverables ?? [],
            checklist: input.structuredAnalysis.checklist ?? [],
            assumptions: input.structuredAnalysis.assumptions ?? [],
            openQuestions: input.structuredAnalysis.openQuestions ?? [],
            risks: input.structuredAnalysis.risks ?? [],
            ...(input.structuredAnalysis.intelligence !== undefined
              ? { intelligence: input.structuredAnalysis.intelligence }
              : {}),
          },
          changeSummary: input.changeSummary ?? 'Initial saved brief',
        });
      } else {
        throw new AppError(
          404,
          'RESOURCE_NOT_FOUND',
          'No saved brief found on this project to update. Provide rawRequest and structuredAnalysis to create the first brief.'
        );
      }
    }

    const payload: Record<string, unknown> = {};
    if (input.name !== undefined) payload.name = input.name;
    if (input.clientName !== undefined) payload.client_name = input.clientName;
    if (input.description !== undefined) payload.description = input.description;
    if (input.projectType !== undefined) payload.project_type = input.projectType;
    if (input.status !== undefined) payload.status = input.status;

    if (Object.keys(payload).length > 0) {
      const { error: updateErr } = await supabase
        .from('projects')
        .update(payload)
        .eq('id', projectId)
        .eq('owner_id', userId)
        .select('*')
        .single();
      if (updateErr) throw mapSupabaseError(updateErr, 'Project');
    }

    return this.getProjectById(supabase, userId, projectId);
  }

  async deleteProject(supabase: SupabaseClient, userId: string, projectId: string) {
    const { data, error } = await supabase
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('owner_id', userId)
      .select('id, name')
      .single();

    const deleted = unwrapSingle<{ id: string; name: string }>(data, error, 'Project');
    return {
      deleted: true,
      projectId: deleted.id,
      name: deleted.name,
    };
  }

  async listProjectVersions(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    query: ListProjectVersionsQuery
  ) {
    const { data: project, error: projectErr } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('owner_id', userId)
      .single();
    unwrapSingle(project, projectErr, 'Project');

    let builder = supabase
      .from('brief_versions')
      .select('id, brief_id, project_id, version, title, change_summary, created_by, created_at', {
        count: 'exact',
      })
      .eq('project_id', projectId)
      .eq('owner_id', userId);

    if (query.briefId) {
      builder = builder.eq('brief_id', query.briefId);
    }

    const { data, error, count } = await builder
      .order('version', { ascending: false })
      .order('created_at', { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (error) throw mapSupabaseError(error, 'Project versions');

    const items = data ?? [];
    const total = count ?? items.length;
    return {
      items,
      meta: {
        total,
        limit: query.limit,
        offset: query.offset,
        hasMore: query.offset + items.length < total,
      },
    };
  }

  async getProjectVersion(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    versionIdentifier: string,
    query?: GetProjectVersionQuery
  ) {
    const { data: project, error: projectErr } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('owner_id', userId)
      .single();
    unwrapSingle(project, projectErr, 'Project');

    let builder = supabase
      .from('brief_versions')
      .select('*')
      .eq('project_id', projectId)
      .eq('owner_id', userId);

    if (query?.briefId) {
      builder = builder.eq('brief_id', query.briefId);
    }

    if (/^[1-9]\d{0,9}$/.test(versionIdentifier)) {
      const versionNumber = Number(versionIdentifier);
      if (!Number.isSafeInteger(versionNumber) || versionNumber < 1 || versionNumber > MAX_PG_INT4) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          `version parameter must be a positive integer between 1 and ${MAX_PG_INT4}`
        );
      }
      builder = builder
        .eq('version', versionNumber)
        .order('created_at', { ascending: false })
        .limit(1);
    } else if (UUID_REGEX.test(versionIdentifier)) {
      builder = builder.eq('id', versionIdentifier);
    } else {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `version parameter must be a positive integer (1..${MAX_PG_INT4}) or a valid UUID`
      );
    }

    const { data, error } = await builder.single();
    return unwrapSingle(data, error, 'Project version');
  }

  private async verifyOptionalBriefOwnership(
    supabase: SupabaseClient,
    ownerId: string,
    projectId: string,
    briefId?: string | null
  ): Promise<void> {
    if (briefId === undefined || briefId === null) {
      return;
    }

    const { data, error } = await supabase
      .from('briefs')
      .select('id')
      .eq('id', briefId)
      .eq('project_id', projectId)
      .eq('owner_id', ownerId)
      .single();

    unwrapSingle(data, error, 'Brief');
  }

  async addRequirement(
    supabase: SupabaseClient,
    ownerId: string,
    projectId: string,
    input: CreateRequirementInput
  ) {
    await this.verifyOptionalBriefOwnership(supabase, ownerId, projectId, input.briefId);

    const { data, error } = await supabase
      .from('requirements')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        brief_id: input.briefId ?? null,
        title: input.title,
        description: input.description,
        category: input.category,
        priority: input.priority,
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Requirement');
  }

  async updateRequirement(
    supabase: SupabaseClient,
    requirementId: string,
    input: UpdateRequirementInput,
    userId?: string
  ) {
    const payload: Record<string, unknown> = {};
    if (input.title !== undefined) payload.title = input.title;
    if (input.description !== undefined) payload.description = input.description;
    if (input.category !== undefined) payload.category = input.category;
    if (input.priority !== undefined) payload.priority = input.priority;

    let query = supabase
      .from('requirements')
      .update(payload)
      .eq('id', requirementId);
    if (userId) {
      query = query.eq('owner_id', userId);
    }

    const { data, error } = await query.select('*').single();

    return unwrapSingle(data, error, 'Requirement');
  }

  async addTask(
    supabase: SupabaseClient,
    ownerId: string,
    projectId: string,
    input: CreateTaskInput
  ) {
    await this.verifyOptionalBriefOwnership(supabase, ownerId, projectId, input.briefId);

    const { data, error } = await supabase
      .from('tasks')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        brief_id: input.briefId ?? null,
        title: input.title,
        description: input.description ?? null,
        acceptance_criteria: input.acceptanceCriteria,
        priority: input.priority,
        estimated_effort: input.estimatedEffort ?? null,
        due_date: input.dueDate ?? null,
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Task');
  }

  async updateTask(
    supabase: SupabaseClient,
    taskId: string,
    input: UpdateTaskInput,
    userId?: string
  ) {
    const payload: Record<string, unknown> = {};
    if (input.title !== undefined) payload.title = input.title;
    if (input.description !== undefined) payload.description = input.description;
    if (input.acceptanceCriteria !== undefined)
      payload.acceptance_criteria = input.acceptanceCriteria;
    if (input.priority !== undefined) payload.priority = input.priority;
    if (input.status !== undefined) payload.status = input.status;
    if (input.estimatedEffort !== undefined) payload.estimated_effort = input.estimatedEffort;
    if (input.dueDate !== undefined) payload.due_date = input.dueDate;

    let query = supabase
      .from('tasks')
      .update(payload)
      .eq('id', taskId);
    if (userId) {
      query = query.eq('owner_id', userId);
    }

    const { data, error } = await query.select('*').single();

    return unwrapSingle(data, error, 'Task');
  }

  async addChecklistItem(
    supabase: SupabaseClient,
    ownerId: string,
    projectId: string,
    input: CreateChecklistItemInput
  ) {
    await this.verifyOptionalBriefOwnership(supabase, ownerId, projectId, input.briefId);

    const { data, error } = await supabase
      .from('checklist_items')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        brief_id: input.briefId ?? null,
        label: input.label,
        category: input.category ?? null,
        is_required: input.isRequired,
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Checklist item');
  }

  async updateChecklistItem(
    supabase: SupabaseClient,
    itemId: string,
    input: UpdateChecklistItemInput,
    userId?: string
  ) {
    const payload: Record<string, unknown> = {};
    if (input.label !== undefined) payload.label = input.label;
    if (input.category !== undefined) payload.category = input.category;
    if (input.isRequired !== undefined) payload.is_required = input.isRequired;
    if (input.isCompleted !== undefined) payload.is_completed = input.isCompleted;

    let query = supabase
      .from('checklist_items')
      .update(payload)
      .eq('id', itemId);
    if (userId) {
      query = query.eq('owner_id', userId);
    }

    const { data, error } = await query.select('*').single();

    return unwrapSingle(data, error, 'Checklist item');
  }
}

export const projectRepository = new ProjectRepository();
