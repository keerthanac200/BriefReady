import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CreateBriefInput,
  ListBriefsQuery,
  ListBriefVersionsQuery,
  StructuredBriefPayload,
  UpdateBriefInput,
} from '../schemas/brief.schema';
import { AppError } from '../utils/app-error';
import {
  reconcileChecklistItems,
  reconcileDeliverables,
  type ReconcilableChecklistRow,
  type ReconcilableTaskRow,
} from '../utils/brief-item-reconciler';
import {
  normalizeChecklistFromRows,
  normalizeDeliverablesFromTaskRows,
  normalizeRequirementsFromRows,
  type LegacyChecklistRow,
  type LegacyRequirementRow,
  type LegacyTaskRow,
} from '../utils/brief-normalizer';
import {
  CANONICAL_HASH_VERSION,
  assertSupportedCanonicalHashVersion,
  computeCanonicalRequestHash,
  isSupportedCanonicalHashVersion,
} from '../utils/hash';
import {
  createMissingRpcCapabilityError,
  createRpcSchemaIncompatibleError,
  parseUpdateBriefRpcResult,
} from './rpc-contract';
import { mapSupabaseError, unwrapSingle } from './supabase-error';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PG_INT4 = 2147483647;

interface BriefRow {
  id: string;
  project_id: string;
  owner_id: string;
  raw_request: string;
  title: string;
  summary: string;
  problem_statement: string;
  target_audience: string | null;
  goals: string[];
  scope: { inScope: string[]; outOfScope: string[] };
  assumptions: string[];
  open_questions: string[];
  risks: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }>;
  structured_analysis?: StructuredBriefPayload | null;
  raw_request_hash?: string | null;
  approval_status: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface PersistedRequirementRow extends LegacyRequirementRow {
  id: string;
  project_id: string;
  brief_id: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface PersistedTaskRow extends ReconcilableTaskRow {
  id: string;
  project_id: string;
  brief_id: string | null;
  owner_id: string;
  description: string | null;
  acceptance_criteria: string[];
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'todo' | 'in_progress' | 'done' | 'blocked';
  estimated_effort: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersistedChecklistRow extends ReconcilableChecklistRow {
  id: string;
  project_id: string;
  brief_id: string | null;
  owner_id: string;
  category: string | null;
  is_required: boolean;
  is_completed: boolean;
  created_at: string;
  updated_at: string;
}

function sortRowsByCreatedAtAndId<T extends { id: string; created_at?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const aTime = a.created_at ?? '';
    const bTime = b.created_at ?? '';
    if (aTime !== bTime) {
      return aTime < bTime ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function stripUnownedItemIds<T extends { id?: string }>(
  items: readonly T[],
  matchedByIdSet: ReadonlySet<string>
): T[] {
  return items.map((item) => {
    const normalizedId = item.id?.trim().toLowerCase();
    if (!normalizedId || matchedByIdSet.has(normalizedId)) {
      return item;
    }
    const { id: _ignored, ...rest } = item;
    return rest as T;
  });
}

function buildVersionSnapshot(
  brief: Pick<
    BriefRow,
    | 'raw_request'
    | 'title'
    | 'summary'
    | 'problem_statement'
    | 'target_audience'
    | 'goals'
    | 'scope'
    | 'assumptions'
    | 'open_questions'
    | 'risks'
    | 'approval_status'
    | 'version'
    | 'structured_analysis'
  >,
  requirements: unknown[],
  deliverables: unknown[],
  checklist: unknown[]
) {
  return {
    version: brief.version,
    rawRequest: brief.raw_request,
    title: brief.title,
    summary: brief.summary,
    problemStatement: brief.problem_statement,
    targetAudience: brief.target_audience,
    goals: brief.goals ?? [],
    scope: brief.scope ?? { inScope: [], outOfScope: [] },
    assumptions: brief.assumptions ?? [],
    openQuestions: brief.open_questions ?? [],
    risks: brief.risks ?? [],
    approvalStatus: brief.approval_status,
    requirements,
    deliverables,
    checklist,
    ...(brief.structured_analysis?.intelligence
      ? { intelligence: brief.structured_analysis.intelligence }
      : {}),
  };
}

export class BriefRepository {
  async listBriefs(supabase: SupabaseClient, query: ListBriefsQuery, userId?: string) {
    let builder = supabase
      .from('briefs')
      .select('*')
      .order('created_at', { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (userId) {
      builder = builder.eq('owner_id', userId);
    }
    if (query.projectId) {
      builder = builder.eq('project_id', query.projectId);
    }

    const { data, error } = await builder;
    if (error) throw mapSupabaseError(error, 'Briefs');
    return data ?? [];
  }

  async getBriefById(supabase: SupabaseClient, briefId: string, userId?: string) {
    let briefQuery = supabase.from('briefs').select('*').eq('id', briefId);
    if (userId) {
      briefQuery = briefQuery.eq('owner_id', userId);
    }
    const { data: brief, error } = await briefQuery.single();

    const verifiedBrief = unwrapSingle<BriefRow>(brief, error, 'Brief');

    let requirementsQuery = supabase
      .from('requirements')
      .select('*')
      .eq('brief_id', briefId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });
    let tasksQuery = supabase
      .from('tasks')
      .select('*')
      .eq('brief_id', briefId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });
    let checklistQuery = supabase
      .from('checklist_items')
      .select('*')
      .eq('brief_id', briefId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });

    if (userId) {
      requirementsQuery = requirementsQuery.eq('owner_id', userId);
      tasksQuery = tasksQuery.eq('owner_id', userId);
      checklistQuery = checklistQuery.eq('owner_id', userId);
    }

    const [requirementsRes, tasksRes, checklistRes] = await Promise.all([
      requirementsQuery,
      tasksQuery,
      checklistQuery,
    ]);

    if (requirementsRes.error) throw mapSupabaseError(requirementsRes.error, 'Requirements');
    if (tasksRes.error) throw mapSupabaseError(tasksRes.error, 'Tasks');
    if (checklistRes.error) throw mapSupabaseError(checklistRes.error, 'Checklist items');

    return {
      ...verifiedBrief,
      requirements: (requirementsRes.data ?? []) as PersistedRequirementRow[],
      deliverables: (tasksRes.data ?? []) as PersistedTaskRow[],
      checklist: (checklistRes.data ?? []) as PersistedChecklistRow[],
    };
  }

  async findBriefByIdempotencyKey(
    supabase: SupabaseClient,
    ownerId: string,
    idempotencyKey: string
  ) {
    const { data, error } = await supabase
      .from('briefs')
      .select('id, project_id, version, raw_request, title, raw_request_hash')
      .eq('owner_id', ownerId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (error) throw mapSupabaseError(error, 'Brief');
    return data as {
      id: string;
      project_id: string;
      version: number;
      raw_request: string;
      title: string;
      raw_request_hash?: string | null;
    } | null;
  }

  /**
   * Verifies that an idempotency-key replay matches the immutable v1 brief provenance.
   * For edited briefs (version > 1), compares against brief_versions(version = 1) rather
   * than the overwritten briefs.raw_request / raw_request_hash columns, and fails closed
   * when version-1 provenance is missing.
   */
  async assertBriefIdempotencyMatch(
    supabase: SupabaseClient,
    ownerId: string,
    params: {
      existingBrief: {
        id: string;
        project_id: string;
        version: number;
        raw_request: string;
        title: string;
        raw_request_hash?: string | null;
      };
      incomingRawRequest: string;
      incomingBriefHash?: string;
      incomingCanonicalHashVersion?: number;
      incomingTitle?: string;
      incomingProjectId?: string;
    }
  ): Promise<void> {
    const {
      existingBrief,
      incomingRawRequest,
      incomingBriefHash,
      incomingCanonicalHashVersion,
      incomingTitle,
      incomingProjectId,
    } = params;

    if (incomingCanonicalHashVersion !== undefined) {
      assertSupportedCanonicalHashVersion(incomingCanonicalHashVersion);
    }

    const raiseConflict = (message = 'Idempotency-Key was already used with a different request payload'): never => {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', message, {
        existingProjectId: existingBrief.project_id,
        existingBriefId: existingBrief.id,
      });
    };

    if (incomingProjectId && existingBrief.project_id !== incomingProjectId) {
      raiseConflict('Idempotency-Key was already used for a different project');
    }

    const { data: v1Row, error: v1Error } = await supabase
      .from('brief_versions')
      .select('raw_request, title, raw_request_hash, canonical_hash_version')
      .eq('brief_id', existingBrief.id)
      .eq('owner_id', ownerId)
      .eq('version', 1)
      .maybeSingle();

    if (v1Error) {
      throw mapSupabaseError(v1Error, 'Brief versions');
    }

    // Fail closed when immutable version 1 provenance is missing, incomplete, or uses an unsupported version.
    if (!v1Row) {
      return raiseConflict('Original version 1 record is unavailable to verify idempotency key');
    }

    if (
      !v1Row.raw_request_hash ||
      v1Row.canonical_hash_version === null ||
      v1Row.canonical_hash_version === undefined
    ) {
      return raiseConflict(
        'Original version 1 canonical hash provenance is missing; cannot verify idempotency key'
      );
    }

    if (!isSupportedCanonicalHashVersion(v1Row.canonical_hash_version)) {
      return raiseConflict(
        `Unsupported canonical hash version (${String(v1Row.canonical_hash_version)}) on version 1 provenance`
      );
    }

    const storedVersion = v1Row.canonical_hash_version;

    if (incomingBriefHash) {
      const expectedVersion = incomingCanonicalHashVersion ?? CANONICAL_HASH_VERSION;
      if (v1Row.raw_request_hash !== incomingBriefHash || storedVersion !== expectedVersion) {
        raiseConflict();
      }
      return;
    }

    const verifiedV1RecordHash = computeCanonicalRequestHash(
      [v1Row.raw_request, v1Row.title],
      storedVersion
    ).hash;
    if (verifiedV1RecordHash !== v1Row.raw_request_hash) {
      raiseConflict('Original version 1 provenance hash integrity check failed');
    }

    if (
      computeCanonicalRequestHash([v1Row.raw_request], storedVersion).hash !==
      computeCanonicalRequestHash([incomingRawRequest], CANONICAL_HASH_VERSION).hash
    ) {
      raiseConflict();
    }
    if (
      incomingTitle !== undefined &&
      computeCanonicalRequestHash([v1Row.title], storedVersion).hash !==
        computeCanonicalRequestHash([incomingTitle], CANONICAL_HASH_VERSION).hash
    ) {
      raiseConflict();
    }
  }

  async createBriefWithChildren(
    supabase: SupabaseClient,
    ownerId: string,
    input: CreateBriefInput
  ) {
    const { structuredBrief } = input;
    const { hash: rawRequestHash, version: canonicalHashVersion } = computeCanonicalRequestHash([
      input.rawRequest,
      structuredBrief.title,
    ]);

    if (input.idempotencyKey) {
      const existing = await this.findBriefByIdempotencyKey(
        supabase,
        ownerId,
        input.idempotencyKey
      );
      if (existing) {
        await this.assertBriefIdempotencyMatch(supabase, ownerId, {
          existingBrief: existing,
          incomingRawRequest: input.rawRequest,
          incomingBriefHash: rawRequestHash,
          incomingCanonicalHashVersion: canonicalHashVersion,
          incomingTitle: structuredBrief.title,
          incomingProjectId: input.projectId,
        });
        return this.getBriefById(supabase, existing.id, ownerId);
      }
    }

    // Verify parent project ownership before inserting child brief rows
    const { data: parentProject, error: parentError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', input.projectId)
      .eq('owner_id', ownerId)
      .single();
    unwrapSingle(parentProject, parentError, 'Project');

    const { data: createdBrief, error: briefError } = await supabase
      .from('briefs')
      .insert({
        project_id: input.projectId,
        owner_id: ownerId,
        raw_request: input.rawRequest,
        title: structuredBrief.title,
        summary: structuredBrief.summary,
        problem_statement: structuredBrief.problemStatement,
        target_audience: structuredBrief.targetAudience ?? null,
        goals: structuredBrief.goals,
        scope: structuredBrief.scope,
        assumptions: structuredBrief.assumptions,
        open_questions: structuredBrief.openQuestions,
        risks: structuredBrief.risks,
        structured_analysis: structuredBrief,
        raw_request_hash: rawRequestHash,
        idempotency_key: input.idempotencyKey ?? null,
        version: 1,
      })
      .select('*')
      .single();

    const brief = unwrapSingle<BriefRow>(createdBrief, briefError, 'Brief');

    // Compensating rollback ensures no orphan brief/partial children remain if a downstream step fails
    try {
      const requirementsRows = structuredBrief.requirements.map((req) => ({
        project_id: input.projectId,
        brief_id: brief.id,
        owner_id: ownerId,
        title: req.title,
        description: req.description,
        category: req.category,
        priority: req.priority,
      }));

      const taskRows = structuredBrief.deliverables.map((deliverable) => ({
        project_id: input.projectId,
        brief_id: brief.id,
        owner_id: ownerId,
        title: deliverable.title,
        description: deliverable.description,
        acceptance_criteria: deliverable.acceptanceCriteria,
        estimated_effort: deliverable.estimatedEffort ?? null,
        priority: 'medium',
        status: 'todo',
      }));

      const checklistRows = structuredBrief.checklist.map((item) => ({
        project_id: input.projectId,
        brief_id: brief.id,
        owner_id: ownerId,
        label: item.label,
        category: item.category ?? null,
        is_required: item.isRequired,
      }));

      const [reqInsert, taskInsert, checklistInsert] = await Promise.all([
        requirementsRows.length > 0
          ? supabase.from('requirements').insert(requirementsRows).select('*')
          : Promise.resolve({ data: [], error: null }),
        taskRows.length > 0
          ? supabase.from('tasks').insert(taskRows).select('*')
          : Promise.resolve({ data: [], error: null }),
        checklistRows.length > 0
          ? supabase.from('checklist_items').insert(checklistRows).select('*')
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (reqInsert.error) throw mapSupabaseError(reqInsert.error, 'Requirements');
      if (taskInsert.error) throw mapSupabaseError(taskInsert.error, 'Deliverables');
      if (checklistInsert.error) throw mapSupabaseError(checklistInsert.error, 'Checklist items');

      const requirements = reqInsert.data ?? [];
      const deliverables = taskInsert.data ?? [];
      const checklist = checklistInsert.data ?? [];

      await this.recordVersionSnapshot(supabase, {
        brief,
        ownerId,
        changeSummary: input.changeSummary ?? 'Initial saved brief',
        structuredAnalysis: structuredBrief,
        requirements,
        deliverables,
        checklist,
        rawRequestHash,
        canonicalHashVersion,
      });

      await supabase
        .from('projects')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', input.projectId)
        .eq('owner_id', ownerId);

      return {
        ...brief,
        requirements,
        deliverables,
        checklist,
      };
    } catch (error) {
      await this.cleanupPartialBrief(supabase, ownerId, brief.id);
      throw error;
    }
  }

  async updateBrief(
    supabase: SupabaseClient,
    briefId: string,
    input: UpdateBriefInput,
    userId?: string
  ) {
    const existingWithChildren = await this.getBriefById(supabase, briefId, userId);
    const ownerId = userId ?? existingWithChildren.owner_id;

    if (
      input.expectedVersion !== undefined &&
      input.expectedVersion !== existingWithChildren.version
    ) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        `Brief version conflict: expected version ${input.expectedVersion}, but current version is ${existingWithChildren.version}`,
        {
          expectedVersion: input.expectedVersion,
          currentVersion: existingWithChildren.version,
        }
      );
    }

    const nextRawRequest = input.rawRequest ?? existingWithChildren.raw_request;
    const nextTitle = input.title ?? existingWithChildren.title;
    const nextSummary = input.summary ?? existingWithChildren.summary;
    const nextProblemStatement = input.problemStatement ?? existingWithChildren.problem_statement;
    const nextTargetAudience =
      input.targetAudience !== undefined
        ? input.targetAudience
        : existingWithChildren.target_audience;
    const nextGoals = input.goals ?? existingWithChildren.goals;
    const nextScope = input.scope ?? existingWithChildren.scope;
    const nextAssumptions = input.assumptions ?? existingWithChildren.assumptions;
    const nextOpenQuestions = input.openQuestions ?? existingWithChildren.open_questions;
    const nextRisks = input.risks ?? existingWithChildren.risks;

    const existingNormalizedRequirements =
      existingWithChildren.structured_analysis?.requirements ??
      normalizeRequirementsFromRows(existingWithChildren.requirements);
    const existingNormalizedDeliverables =
      existingWithChildren.structured_analysis?.deliverables ??
      normalizeDeliverablesFromTaskRows(existingWithChildren.deliverables);
    const existingNormalizedChecklist =
      existingWithChildren.structured_analysis?.checklist ??
      normalizeChecklistFromRows(existingWithChildren.checklist);

    const deliverablePlan =
      input.deliverables !== undefined
        ? reconcileDeliverables(existingWithChildren.deliverables, input.deliverables, {
            briefId,
            ownerId,
          })
        : null;
    const checklistPlan =
      input.checklist !== undefined
        ? reconcileChecklistItems(existingWithChildren.checklist, input.checklist, {
            briefId,
            ownerId,
          })
        : null;

    const matchedDeliverableIds = new Set(
      deliverablePlan?.matched
        .filter((pair) => pair.matchStrategy === 'id')
        .map((pair) => pair.existing.id.toLowerCase()) ?? []
    );
    const matchedChecklistIds = new Set(
      checklistPlan?.matched
        .filter((pair) => pair.matchStrategy === 'id')
        .map((pair) => pair.existing.id.toLowerCase()) ?? []
    );

    const sanitizedDeliverables =
      input.deliverables !== undefined
        ? stripUnownedItemIds(input.deliverables, matchedDeliverableIds)
        : undefined;
    const sanitizedChecklist =
      input.checklist !== undefined
        ? stripUnownedItemIds(input.checklist, matchedChecklistIds)
        : undefined;

    const nextIntelligence =
      input.intelligence !== undefined
        ? input.intelligence
        : existingWithChildren.structured_analysis?.intelligence;

    const updatedStructuredAnalysis: StructuredBriefPayload = {
      ...(existingWithChildren.structured_analysis ?? {}),
      title: nextTitle,
      summary: nextSummary,
      problemStatement: nextProblemStatement,
      ...(nextTargetAudience ? { targetAudience: nextTargetAudience } : {}),
      goals: nextGoals,
      scope: nextScope,
      assumptions: nextAssumptions,
      openQuestions: nextOpenQuestions,
      risks: nextRisks,
      requirements: input.requirements ?? existingNormalizedRequirements,
      deliverables: sanitizedDeliverables ?? existingNormalizedDeliverables,
      checklist: sanitizedChecklist ?? existingNormalizedChecklist,
      ...(nextIntelligence !== undefined ? { intelligence: nextIntelligence } : {}),
    };

    const { hash: rawRequestHash, version: canonicalHashVersion } = computeCanonicalRequestHash([
      nextRawRequest,
      nextTitle,
    ]);

    // Prefer true single-transaction PostgreSQL RPC when deployed on Supabase
    if (typeof (supabase as { rpc?: unknown }).rpc === 'function') {
      const { data: rpcData, error: rpcError } = await supabase.rpc('update_brief_versioned', {
        p_brief_id: briefId,
        p_expected_version: input.expectedVersion ?? existingWithChildren.version,
        p_raw_request: input.rawRequest ?? null,
        p_raw_request_hash: rawRequestHash,
        p_title: input.title ?? null,
        p_summary: input.summary ?? null,
        p_problem_statement: input.problemStatement ?? null,
        p_set_target_audience: input.targetAudience !== undefined,
        p_target_audience: input.targetAudience ?? null,
        p_goals: input.goals ?? null,
        p_scope: input.scope ?? null,
        p_assumptions: input.assumptions ?? null,
        p_open_questions: input.openQuestions ?? null,
        p_risks: input.risks ?? null,
        p_structured_analysis: updatedStructuredAnalysis,
        p_replace_requirements: input.requirements !== undefined,
        p_requirements: input.requirements ?? [],
        p_replace_deliverables: input.deliverables !== undefined,
        p_deliverables: sanitizedDeliverables ?? [],
        p_replace_checklist: input.checklist !== undefined,
        p_checklist: sanitizedChecklist ?? [],
        p_change_summary: input.changeSummary ?? 'Updated project brief',
        p_canonical_hash_version: canonicalHashVersion,
      });

      if (rpcError) {
        if (rpcError.code === 'PGRST202') {
          throw createRpcSchemaIncompatibleError('update_brief_versioned');
        }
        if (rpcError.code === '40001' || rpcError.message.includes('VERSION_CONFLICT')) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            'Brief was modified concurrently by another request. Reload the latest version and retry.'
          );
        }
        if (
          rpcError.code === '23514' &&
          rpcError.message.includes('Unsupported canonical hash version')
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', rpcError.message);
        }
        if (rpcError.code === 'P0002') {
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Brief not found');
        }
        throw mapSupabaseError(rpcError, 'Brief');
      }

      parseUpdateBriefRpcResult(rpcData, briefId);
      return this.getBriefById(supabase, briefId, ownerId);
    }

    if (process.env.NODE_ENV === 'production') {
      throw createMissingRpcCapabilityError('atomic versioned brief updates');
    }

    // Fallback JS path with optimistic locking BEFORE mutating child tables
    const { data: existingVersionRow, error: versionLookupError } = await supabase
      .from('brief_versions')
      .select('id')
      .eq('brief_id', briefId)
      .eq('version', existingWithChildren.version)
      .maybeSingle();

    if (versionLookupError) {
      throw mapSupabaseError(versionLookupError, 'Brief versions');
    }

    if (!existingVersionRow) {
      try {
        await this.recordVersionSnapshot(supabase, {
          brief: existingWithChildren,
          ownerId,
          changeSummary: 'Snapshot before update',
          structuredAnalysis: existingWithChildren.structured_analysis ?? null,
          requirements: existingWithChildren.requirements,
          deliverables: existingWithChildren.deliverables,
          checklist: existingWithChildren.checklist,
          rawRequestHash:
            existingWithChildren.version > 1
              ? (existingWithChildren.raw_request_hash ?? null)
              : null,
          canonicalHashVersion:
            existingWithChildren.version > 1 && existingWithChildren.raw_request_hash
              ? CANONICAL_HASH_VERSION
              : null,
        });
      } catch (snapErr) {
        if (!(snapErr instanceof AppError && snapErr.code === 'DUPLICATE_RESOURCE')) {
          throw snapErr;
        }
      }
    }

    const nextVersion = existingWithChildren.version + 1;

    const payload: Record<string, unknown> = {
      version: nextVersion,
      raw_request: nextRawRequest,
      raw_request_hash: rawRequestHash,
      title: nextTitle,
      summary: nextSummary,
      problem_statement: nextProblemStatement,
      target_audience: nextTargetAudience,
      goals: nextGoals,
      scope: nextScope,
      assumptions: nextAssumptions,
      open_questions: nextOpenQuestions,
      risks: nextRisks,
      structured_analysis: updatedStructuredAnalysis,
    };

    // Optimistic lock: only succeeds if version has not changed since read
    const { data, error } = await supabase
      .from('briefs')
      .update(payload)
      .eq('id', briefId)
      .eq('owner_id', ownerId)
      .eq('version', existingWithChildren.version)
      .select('*')
      .single();

    if (error?.code === 'PGRST116' || (!error && !data)) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Brief was modified concurrently by another request. Reload the latest version and retry.'
      );
    }
    const updatedBrief = unwrapSingle<BriefRow>(data, error, 'Brief');

    let nextRequirements: PersistedRequirementRow[] = existingWithChildren.requirements;
    let nextDeliverables: PersistedTaskRow[] = existingWithChildren.deliverables;
    let nextChecklist: PersistedChecklistRow[] = existingWithChildren.checklist;

    try {
      if (input.requirements !== undefined) {
        const { error: delReqError } = await supabase
          .from('requirements')
          .delete()
          .eq('brief_id', briefId)
          .eq('owner_id', ownerId);
        if (delReqError) throw mapSupabaseError(delReqError, 'Requirements');

        if (input.requirements.length > 0) {
          const { data: insertedReqs, error: insReqError } = await supabase
            .from('requirements')
            .insert(
              input.requirements.map((req) => ({
                project_id: existingWithChildren.project_id,
                brief_id: briefId,
                owner_id: ownerId,
                title: req.title,
                description: req.description,
                category: req.category,
                priority: req.priority,
              }))
            )
            .select('*');
          if (insReqError) throw mapSupabaseError(insReqError, 'Requirements');
          nextRequirements = (insertedReqs ?? []) as PersistedRequirementRow[];
        } else {
          nextRequirements = [];
        }
      }

      if (deliverablePlan) {
        if (deliverablePlan.removed.length > 0) {
          const removedTaskIds = deliverablePlan.removed.map((row) => row.id);
          const { error: delTaskError } = await supabase
            .from('tasks')
            .delete()
            .eq('brief_id', briefId)
            .eq('owner_id', ownerId)
            .in('id', removedTaskIds);
          if (delTaskError) throw mapSupabaseError(delTaskError, 'Deliverables');
        }

        const updatedTasks: PersistedTaskRow[] =
          deliverablePlan.matched.length > 0
            ? await Promise.all(
                deliverablePlan.matched.map(async ({ existing, incoming }) => {
                  const { data: updatedRow, error: updTaskError } = await supabase
                    .from('tasks')
                    .update({
                      title: incoming.title,
                      description: incoming.description,
                      acceptance_criteria: incoming.acceptanceCriteria,
                      estimated_effort: incoming.estimatedEffort ?? null,
                    })
                    .eq('id', existing.id)
                    .eq('brief_id', briefId)
                    .eq('owner_id', ownerId)
                    .select('*')
                    .single();
                  return unwrapSingle<PersistedTaskRow>(
                    updatedRow,
                    updTaskError,
                    'Deliverable'
                  );
                })
              )
            : [];

        let insertedTasksList: PersistedTaskRow[] = [];
        if (deliverablePlan.added.length > 0) {
          const { data: insertedTasks, error: insTaskError } = await supabase
            .from('tasks')
            .insert(
              deliverablePlan.added.map((del) => ({
                project_id: existingWithChildren.project_id,
                brief_id: briefId,
                owner_id: ownerId,
                title: del.title,
                description: del.description,
                acceptance_criteria: del.acceptanceCriteria,
                estimated_effort: del.estimatedEffort ?? null,
                priority: 'medium',
                status: 'todo',
              }))
            )
            .select('*');
          if (insTaskError) throw mapSupabaseError(insTaskError, 'Deliverables');
          insertedTasksList = (insertedTasks ?? []) as PersistedTaskRow[];
        }

        nextDeliverables = sortRowsByCreatedAtAndId([
          ...updatedTasks,
          ...insertedTasksList,
        ]);
      }

      if (checklistPlan) {
        if (checklistPlan.removed.length > 0) {
          const removedChecklistIds = checklistPlan.removed.map((row) => row.id);
          const { error: delChecklistError } = await supabase
            .from('checklist_items')
            .delete()
            .eq('brief_id', briefId)
            .eq('owner_id', ownerId)
            .in('id', removedChecklistIds);
          if (delChecklistError) throw mapSupabaseError(delChecklistError, 'Checklist items');
        }

        const updatedChecklist: PersistedChecklistRow[] =
          checklistPlan.matched.length > 0
            ? await Promise.all(
                checklistPlan.matched.map(async ({ existing, incoming }) => {
                  const { data: updatedRow, error: updChecklistError } = await supabase
                    .from('checklist_items')
                    .update({
                      label: incoming.label,
                      category: incoming.category ?? null,
                      is_required: incoming.isRequired,
                    })
                    .eq('id', existing.id)
                    .eq('brief_id', briefId)
                    .eq('owner_id', ownerId)
                    .select('*')
                    .single();
                  return unwrapSingle<PersistedChecklistRow>(
                    updatedRow,
                    updChecklistError,
                    'Checklist item'
                  );
                })
              )
            : [];

        let insertedChecklistList: PersistedChecklistRow[] = [];
        if (checklistPlan.added.length > 0) {
          const { data: insertedChecklist, error: insChecklistError } = await supabase
            .from('checklist_items')
            .insert(
              checklistPlan.added.map((item) => ({
                project_id: existingWithChildren.project_id,
                brief_id: briefId,
                owner_id: ownerId,
                label: item.label,
                category: item.category ?? null,
                is_required: item.isRequired,
              }))
            )
            .select('*');
          if (insChecklistError) throw mapSupabaseError(insChecklistError, 'Checklist items');
          insertedChecklistList = (insertedChecklist ?? []) as PersistedChecklistRow[];
        }

        nextChecklist = sortRowsByCreatedAtAndId([
          ...updatedChecklist,
          ...insertedChecklistList,
        ]);
      }

      await this.recordVersionSnapshot(supabase, {
        brief: updatedBrief,
        ownerId,
        changeSummary: input.changeSummary ?? 'Updated project brief',
        structuredAnalysis: updatedStructuredAnalysis,
        requirements: nextRequirements,
        deliverables: nextDeliverables,
        checklist: nextChecklist,
        rawRequestHash,
        canonicalHashVersion,
      });
    } catch (err) {
      // Best-effort revert of the brief scalar row; non-RPC JS fallback is not multi-statement
      // atomic and intentionally avoids compensating child rewrites that could clobber concurrent progress edits.
      await supabase
        .from('briefs')
        .update({
          version: existingWithChildren.version,
          raw_request: existingWithChildren.raw_request,
          raw_request_hash: existingWithChildren.raw_request_hash ?? null,
          title: existingWithChildren.title,
          summary: existingWithChildren.summary,
          problem_statement: existingWithChildren.problem_statement,
          target_audience: existingWithChildren.target_audience,
          goals: existingWithChildren.goals,
          scope: existingWithChildren.scope,
          assumptions: existingWithChildren.assumptions,
          open_questions: existingWithChildren.open_questions,
          risks: existingWithChildren.risks,
          structured_analysis: existingWithChildren.structured_analysis ?? null,
        })
        .eq('id', briefId)
        .eq('owner_id', ownerId)
        .eq('version', updatedBrief.version);
      throw err;
    }

    await supabase
      .from('projects')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', updatedBrief.project_id)
      .eq('owner_id', ownerId);

    return {
      ...updatedBrief,
      requirements: nextRequirements,
      deliverables: nextDeliverables,
      checklist: nextChecklist,
    };
  }

  async listBriefVersions(
    supabase: SupabaseClient,
    userId: string,
    briefId: string,
    query: ListBriefVersionsQuery
  ) {
    const { data: brief, error: briefError } = await supabase
      .from('briefs')
      .select('id')
      .eq('id', briefId)
      .eq('owner_id', userId)
      .single();
    unwrapSingle(brief, briefError, 'Brief');

    const { data, error, count } = await supabase
      .from('brief_versions')
      .select('id, brief_id, project_id, version, title, change_summary, created_by, created_at', {
        count: 'exact',
      })
      .eq('brief_id', briefId)
      .eq('owner_id', userId)
      .order('version', { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (error) throw mapSupabaseError(error, 'Brief versions');

    const total = count ?? (data?.length ?? 0);
    return {
      items: data ?? [],
      meta: {
        total,
        limit: query.limit,
        offset: query.offset,
        hasMore: query.offset + (data?.length ?? 0) < total,
      },
    };
  }

  async getBriefVersion(
    supabase: SupabaseClient,
    userId: string,
    briefId: string,
    versionIdentifier: string
  ) {
    const { data: brief, error: briefError } = await supabase
      .from('briefs')
      .select('id')
      .eq('id', briefId)
      .eq('owner_id', userId)
      .single();
    unwrapSingle(brief, briefError, 'Brief');

    let builder = supabase
      .from('brief_versions')
      .select('*')
      .eq('brief_id', briefId)
      .eq('owner_id', userId);

    if (/^[1-9]\d{0,9}$/.test(versionIdentifier)) {
      const versionNumber = Number(versionIdentifier);
      if (!Number.isSafeInteger(versionNumber) || versionNumber < 1 || versionNumber > MAX_PG_INT4) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          `version parameter must be a positive integer between 1 and ${MAX_PG_INT4}`
        );
      }
      builder = builder.eq('version', versionNumber);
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
    return unwrapSingle(data, error, 'Brief version');
  }

  private async cleanupPartialBrief(
    supabase: SupabaseClient,
    ownerId: string,
    briefId: string
  ): Promise<void> {
    await Promise.allSettled([
      supabase.from('requirements').delete().eq('brief_id', briefId).eq('owner_id', ownerId),
      supabase.from('tasks').delete().eq('brief_id', briefId).eq('owner_id', ownerId),
      supabase.from('checklist_items').delete().eq('brief_id', briefId).eq('owner_id', ownerId),
      supabase.from('briefs').delete().eq('id', briefId).eq('owner_id', ownerId),
    ]);
  }

  private async recordVersionSnapshot(
    supabase: SupabaseClient,
    params: {
      brief: BriefRow;
      ownerId: string;
      changeSummary: string;
      structuredAnalysis: unknown;
      requirements: unknown[];
      deliverables: unknown[];
      checklist: unknown[];
      rawRequestHash?: string | null;
      canonicalHashVersion?: number | null;
    }
  ) {
    const {
      brief,
      ownerId,
      changeSummary,
      structuredAnalysis,
      requirements,
      deliverables,
      checklist,
      rawRequestHash,
      canonicalHashVersion,
    } = params;

    const storedHash = rawRequestHash ?? null;
    const storedHashVersion =
      storedHash !== null ? (canonicalHashVersion ?? CANONICAL_HASH_VERSION) : null;
    if (storedHashVersion !== null) {
      assertSupportedCanonicalHashVersion(storedHashVersion);
    }

    const { error } = await supabase.from('brief_versions').insert({
      brief_id: brief.id,
      project_id: brief.project_id,
      owner_id: ownerId,
      version: brief.version,
      change_summary: changeSummary,
      raw_request: brief.raw_request,
      title: brief.title,
      summary: brief.summary,
      problem_statement: brief.problem_statement,
      target_audience: brief.target_audience,
      goals: brief.goals ?? [],
      scope: brief.scope ?? { inScope: [], outOfScope: [] },
      assumptions: brief.assumptions ?? [],
      open_questions: brief.open_questions ?? [],
      risks: brief.risks ?? [],
      raw_request_hash: storedHash,
      canonical_hash_version: storedHashVersion,
      structured_analysis: structuredAnalysis ?? null,
      snapshot: buildVersionSnapshot(brief, requirements, deliverables, checklist),
      created_by: ownerId,
    });

    if (error) {
      throw mapSupabaseError(error, 'Brief version');
    }
  }
}

export const briefRepository = new BriefRepository();
