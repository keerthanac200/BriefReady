import { apiRequest } from '@/services/apiClient';
import type {
  AnalysisResult,
  DeliverableItem,
  PriorityLevel,
  RequirementItem,
} from '@/types/brief';
import type {
  BackendBriefRow,
  BackendProjectDetailResponse,
  BackendProjectRow,
  BackendProjectVersionRow,
  BackendSaveProjectResponse,
  DeleteProjectResult,
  ProjectListMeta,
  ProjectListQueryParams,
  ProjectVersionDetail,
  ProjectVersionsMeta,
  ProjectVersionSummary,
  SavedProjectDetail,
  SavedProjectSummary,
  SaveProjectFromAnalysisPayload,
  StructuredAnalysisPayload,
  UpdateSavedProjectPayload,
} from '@/types/history';

function mapProjectRow(row: BackendProjectRow): SavedProjectSummary {
  return {
    id: row.id,
    name: row.name,
    clientName: row.client_name,
    description: row.description,
    projectType: row.project_type,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    briefCount: row.briefCount,
    versionCount: row.versionCount,
    latestBriefId: row.latestBrief?.id,
    latestBriefTitle: row.latestBrief?.title,
    latestBriefVersion: row.latestBrief?.version,
    approvalStatus: row.latestBrief?.approvalStatus,
  };
}

function normalizePriority(priority: string): PriorityLevel {
  if (priority === 'critical' || priority === 'high') return 'high';
  if (priority === 'low') return 'low';
  return 'medium';
}

function formatCategoryTag(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
}

function ensureMinLength(value: string, fallback: string, minLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length >= minLength) return trimmed;
  return fallback;
}

function mapCategoryToContract(
  tag: string
): 'functional' | 'non_functional' | 'technical' | 'constraint' {
  const lower = tag.toLowerCase();
  if (lower.includes('constraint') || lower.includes('budget') || lower.includes('timeline')) {
    return 'constraint';
  }
  if (lower.includes('tech') || lower.includes('api') || lower.includes('infra')) {
    return 'technical';
  }
  if (lower.includes('non') || lower.includes('security') || lower.includes('perf')) {
    return 'non_functional';
  }
  return 'functional';
}

const PLACEHOLDER_SCOPE_TEXT = 'no scope overview recorded yet.';
const PLACEHOLDER_TIMELINE_TEXT = 'not specified in saved brief.';
const PLACEHOLDER_NEXT_STEPS_TEXT =
  'review open clarification questions and confirm deliverables with the client.';
const PLACEHOLDER_SUMMARY_TEXT =
  'no executive summary saved for this project yet.';

/**
 * Converts a frontend AnalysisResult into the backend structuredBriefPayloadSchema
 * expected by POST /api/projects/save and PATCH /api/projects/:projectId.
 */
export function buildStructuredAnalysisPayload(
  analysis: AnalysisResult,
  fallbackTitle?: string
): StructuredAnalysisPayload {
  const scopeLines = splitLines(analysis.brief.scopeOverview).filter(
    (line) => line.toLowerCase() !== PLACEHOLDER_SCOPE_TEXT
  );
  const inScope: string[] = [];
  const outOfScope: string[] = [];
  const parsedGoals: string[] = [];
  let targetAudience: string | undefined;
  let currentSection: 'in' | 'out' | 'goals' = 'in';

  for (const line of scopeLines) {
    if (/^out of scope/i.test(line)) {
      currentSection = 'out';
      continue;
    }
    if (/^(confirmed scope|in scope)/i.test(line)) {
      currentSection = 'in';
      continue;
    }
    if (/^goals\s*:?\s*$/i.test(line)) {
      currentSection = 'goals';
      continue;
    }
    const audienceMatch = line.match(/^target audience:\s*(.+)$/i);
    if (audienceMatch) {
      targetAudience = audienceMatch[1].trim().slice(0, 1000) || undefined;
      continue;
    }
    if (currentSection === 'out') outOfScope.push(line);
    else if (currentSection === 'goals') parsedGoals.push(line);
    else inScope.push(line);
  }

  const nextStepsLines: string[] = [];
  let nextStepsSection: 'assumptions' | 'risks' = 'assumptions';

  for (const line of splitLines(analysis.brief.nextSteps)) {
    if (/^(assumptions|ai assumptions)/i.test(line)) {
      nextStepsSection = 'assumptions';
      continue;
    }
    if (/^(open risks|identified risks)/i.test(line)) {
      nextStepsSection = 'risks';
      continue;
    }
    if (nextStepsSection === 'risks') {
      continue;
    }
    const lowerLine = line.toLowerCase();
    if (
      lowerLine === PLACEHOLDER_NEXT_STEPS_TEXT ||
      lowerLine === 'confirm open clarification questions with the client.'
    ) {
      continue;
    }
    nextStepsLines.push(line);
  }

  const combinedRequirements: StructuredAnalysisPayload['requirements'] = [
    ...analysis.confirmedRequirements.map((req) => ({
      title: ensureMinLength(req.title, 'Confirmed Requirement', 2).slice(0, 200),
      description: ensureMinLength(req.description, req.title, 2).slice(0, 2000),
      category: mapCategoryToContract(req.tag),
      priority: req.impact ?? 'medium',
    })),
    ...analysis.unclearRequirements.map((req) => ({
      title: ensureMinLength(req.title, 'Unclear Requirement', 2).slice(0, 200),
      description: ensureMinLength(
        req.reason ? `${req.description} (${req.reason})` : req.description,
        req.title,
        2
      ).slice(0, 2000),
      category: mapCategoryToContract(req.tag),
      priority: req.impact ?? 'medium',
    })),
  ];

  const risksFromIndicators: StructuredAnalysisPayload['risks'] = [
    ...analysis.vaguenessIndicators.map((v) => {
      const formattedDesc =
        v.phrase.trim() === v.explanation.trim()
          ? v.phrase
          : `${v.phrase}: ${v.explanation}`;
      return {
        description: ensureMinLength(formattedDesc, v.phrase, 2).slice(0, 1000),
        severity: v.severity,
        mitigation: v.recommendation.slice(0, 1000),
      };
    }),
    ...analysis.missingInformation.map((m) => ({
      description: ensureMinLength(
        `Missing info (${m.title}): ${m.description}`,
        m.title,
        2
      ).slice(0, 1000),
      severity: m.impact ?? 'medium',
      mitigation: 'Clarify with client prior to implementation.',
    })),
  ];

  const trimmedTitle = analysis.brief.projectTitle.trim();
  const trimmedSummary = analysis.brief.executiveSummary.trim();
  const trimmedTimeline = analysis.brief.timelineAndBudget.trim();

  const effectiveSummary =
    trimmedSummary.toLowerCase() === PLACEHOLDER_SUMMARY_TEXT ? '' : trimmedSummary;
  const effectiveTimeline =
    trimmedTimeline.toLowerCase() === PLACEHOLDER_TIMELINE_TEXT ? '' : trimmedTimeline;

  return {
    title: (trimmedTitle || fallbackTitle || 'Untitled Project Brief').slice(0, 200),
    summary: (
      effectiveSummary ||
      'Structured project executive summary generated by BriefReady.'
    ).slice(0, 5000),
    problemStatement: (
      effectiveTimeline ||
      'Timeline, budget, and project context captured during discovery.'
    ).slice(0, 5000),
    ...(targetAudience ? { targetAudience } : {}),
    goals: parsedGoals.length > 0 ? parsedGoals.slice(0, 8) : inScope.slice(0, 8),
    scope: {
      inScope,
      outOfScope,
    },
    requirements: combinedRequirements,
    deliverables: analysis.deliverables.map((del) => ({
      title: ensureMinLength(del.title, 'Project Deliverable', 2).slice(0, 200),
      description: `Phase: ${del.phase}`,
      acceptanceCriteria: [],
      estimatedEffort: del.effort ? del.effort.slice(0, 100) : undefined,
    })),
    checklist: analysis.deliverables.map((del) => ({
      label: ensureMinLength(del.title, 'Deliverable item', 2).slice(0, 300),
      category: del.phase,
      isRequired: true,
    })),
    assumptions: nextStepsLines,
    openQuestions: analysis.clarificationQuestions
      .map((q) => q.question.trim())
      .filter(Boolean),
    risks: risksFromIndicators,
  };
}

function hydrateAnalysisFromStructured(params: {
  id: string;
  sourceLabel: string;
  updatedAt: string;
  rawRequest: string;
  structured?: Partial<StructuredAnalysisPayload> | null;
  fallbackTitle: string;
  fallbackDescription?: string | null;
  dbRequirements?: BackendProjectDetailResponse['requirements'];
  dbTasks?: BackendProjectDetailResponse['tasks'];
  dbChecklist?: BackendProjectDetailResponse['checklist'];
}): AnalysisResult {
  const {
    id,
    sourceLabel,
    updatedAt,
    rawRequest,
    structured,
    fallbackTitle,
    fallbackDescription,
    dbRequirements = [],
    dbTasks = [],
    dbChecklist = [],
  } = params;

  const confirmedRequirements: RequirementItem[] =
    dbRequirements.length > 0
      ? dbRequirements.map((req) => ({
          id: req.id,
          title: req.title,
          description: req.description,
          tag: formatCategoryTag(req.category),
          impact: normalizePriority(req.priority),
        }))
      : (structured?.requirements ?? []).map((req, index) => ({
          id: `req-${index + 1}`,
          title: req.title,
          description: req.description,
          tag: formatCategoryTag(req.category),
          impact: normalizePriority(req.priority),
        }));

  const checklistCompletedMap = new Map(
    dbChecklist.map((item) => [item.label.toLowerCase(), item.is_completed])
  );
  const checklistCategoryMap = new Map(
    dbChecklist.map((item) => [item.label.toLowerCase(), item.category ?? undefined])
  );
  const structuredDeliverablePhaseMap = new Map(
    (structured?.deliverables ?? []).map((del) => [
      del.title.toLowerCase(),
      normalizePhaseFromDescription(del.description),
    ])
  );

  const deliverables: DeliverableItem[] =
    dbTasks.length > 0
      ? dbTasks.map((task) => {
          const titleKey = task.title.toLowerCase();
          const phaseSource =
            task.description?.trim() || checklistCategoryMap.get(titleKey);
          const resolvedPhase = phaseSource
            ? normalizePhaseFromDescription(phaseSource)
            : (structuredDeliverablePhaseMap.get(titleKey) ?? 'Engineering');

          return {
            id: task.id,
            title: task.title,
            phase: resolvedPhase,
            completed:
              task.status === 'done' ||
              (checklistCompletedMap.get(titleKey) ?? false),
            effort: task.estimated_effort ?? 'TBD',
          };
        })
      : (structured?.deliverables ?? []).length > 0
        ? (structured?.deliverables ?? []).map((del, index) => {
            const titleKey = del.title.toLowerCase();
            return {
              id: `del-${index + 1}`,
              title: del.title,
              phase: normalizePhaseFromDescription(
                del.description || checklistCategoryMap.get(titleKey)
              ),
              completed: checklistCompletedMap.get(titleKey) ?? false,
              effort: del.estimatedEffort ?? 'TBD',
            };
          })
        : dbChecklist.map((item) => ({
            id: item.id,
            title: item.label,
            phase: normalizePhaseFromDescription(item.category ?? undefined),
            completed: item.is_completed,
            effort: item.is_required ? 'Required' : 'Optional',
          }));

  const inScope = structured?.scope?.inScope ?? [];
  const outOfScope = structured?.scope?.outOfScope ?? [];
  const extraGoals = (structured?.goals ?? []).filter(
    (goal) => !inScope.some((item) => item.toLowerCase() === goal.toLowerCase())
  );
  const scopeParts: string[] = [];
  if (inScope.length > 0) {
    scopeParts.push(`Confirmed Scope:\n• ${inScope.join('\n• ')}`);
  }
  if (outOfScope.length > 0) {
    scopeParts.push(`Out of Scope / Deferred:\n• ${outOfScope.join('\n• ')}`);
  }
  if (extraGoals.length > 0) {
    scopeParts.push(`Goals:\n• ${extraGoals.join('\n• ')}`);
  }
  if (structured?.targetAudience?.trim()) {
    scopeParts.push(`Target Audience: ${structured.targetAudience.trim()}`);
  }

  const missingInformation: RequirementItem[] = [];
  const vaguenessIndicators: AnalysisResult['vaguenessIndicators'] = [];
  const nonMissingRisks: NonNullable<StructuredAnalysisPayload['risks']> = [];

  (structured?.risks ?? []).forEach((risk, index) => {
    const missingMatch = risk.description.match(/^Missing info \(([^)]+)\):\s*(.+)$/s);
    if (missingMatch) {
      missingInformation.push({
        id: `saved-miss-${index + 1}`,
        title: missingMatch[1].trim(),
        description: missingMatch[2].trim(),
        tag: 'Missing Info',
        impact: normalizePriority(risk.severity),
      });
      return;
    }

    nonMissingRisks.push(risk);

    const isContradiction =
      risk.description.startsWith('"') && risk.description.includes('" vs "');
    const colonIdx = risk.description.indexOf(': ');
    const phrase =
      colonIdx > 0 ? risk.description.slice(0, colonIdx).trim() : risk.description;
    const explanation =
      colonIdx > 0 ? risk.description.slice(colonIdx + 2).trim() : risk.description;

    vaguenessIndicators.push({
      id: `risk-${index + 1}`,
      type: isContradiction ? 'contradiction' : 'vagueness',
      phrase,
      explanation,
      severity: normalizePriority(risk.severity),
      recommendation: risk.mitigation ?? 'Confirm mitigation with client.',
    });
  });

  const nextStepsParts: string[] = [];
  if (structured?.assumptions && structured.assumptions.length > 0) {
    nextStepsParts.push(`Assumptions:\n• ${structured.assumptions.join('\n• ')}`);
  }
  if (nonMissingRisks.length > 0) {
    nextStepsParts.push(
      `Identified Risks:\n• ${nonMissingRisks
        .map((r) => `${r.description} (${r.severity})`)
        .join('\n• ')}`
    );
  }

  return {
    id,
    sourceLabel,
    analyzedAt: new Date(updatedAt).toLocaleString(),
    confidenceScore: null,
    originalRequest: rawRequest,
    confirmedRequirements,
    unclearRequirements: [],
    missingInformation,
    highlights: [],
    vaguenessIndicators,
    deliverables,
    clarificationQuestions: (structured?.openQuestions ?? []).map((q, index) => ({
      id: `saved-q-${index + 1}`,
      question: q,
      priority: 'medium',
      topic: 'Client Clarification',
      rationale: 'Saved open question from project brief.',
      resolved: false,
    })),
    techRecommendations: [],
    brief: {
      projectTitle: structured?.title ?? fallbackTitle,
      executiveSummary:
        structured?.summary ??
        fallbackDescription ??
        'No executive summary saved for this project yet.',
      scopeOverview:
        scopeParts.join('\n\n') ||
        structured?.problemStatement ||
        'No scope overview recorded yet.',
      timelineAndBudget:
        structured?.problemStatement || 'Not specified in saved brief.',
      nextSteps:
        nextStepsParts.join('\n\n') ||
        'Review open clarification questions and confirm deliverables with the client.',
    },
    isMockPreview: false,
  };
}

function normalizePhaseFromDescription(description?: string): DeliverableItem['phase'] {
  if (!description) return 'Engineering';
  const lower = description.toLowerCase();
  if (lower.includes('discovery')) return 'Discovery';
  if (lower.includes('design')) return 'Design';
  if (lower.includes('qa') || lower.includes('launch')) return 'QA & Launch';
  return 'Engineering';
}

function buildAnalysisFromProjectDetail(
  detail: BackendProjectDetailResponse
): SavedProjectDetail {
  const latestBriefRow: BackendBriefRow | undefined = detail.briefs[0];
  const briefId = detail.latestBrief?.id ?? latestBriefRow?.id ?? null;

  const rawRequest =
    detail.latestBrief?.rawRequest ??
    detail.latestBrief?.raw_request ??
    latestBriefRow?.raw_request ??
    detail.description ??
    '';

  const structuredFromLatest =
    detail.latestBrief?.structuredAnalysis ?? detail.latestBrief?.structured_analysis;

  const structured: Partial<StructuredAnalysisPayload> = structuredFromLatest ?? {
    title: latestBriefRow?.title ?? detail.name,
    summary: latestBriefRow?.summary ?? detail.description ?? '',
    problemStatement: latestBriefRow?.problem_statement ?? '',
    targetAudience: latestBriefRow?.target_audience ?? undefined,
    goals: latestBriefRow?.goals ?? [],
    scope: {
      inScope: latestBriefRow?.scope?.inScope ?? [],
      outOfScope: latestBriefRow?.scope?.outOfScope ?? [],
    },
    assumptions: latestBriefRow?.assumptions ?? [],
    openQuestions: latestBriefRow?.open_questions ?? [],
    risks: latestBriefRow?.risks ?? [],
  };

  const matchingRequirements = briefId
    ? detail.requirements.filter((r) => !r.brief_id || r.brief_id === briefId)
    : detail.requirements;

  const matchingTasks = briefId
    ? detail.tasks.filter((t) => !t.brief_id || t.brief_id === briefId)
    : detail.tasks;

  const matchingChecklist = briefId
    ? detail.checklist.filter((c) => !c.brief_id || c.brief_id === briefId)
    : detail.checklist;

  const analysis = hydrateAnalysisFromStructured({
    id: briefId ?? detail.id,
    sourceLabel: detail.project_type ? `Saved · ${detail.project_type}` : 'Saved Project',
    updatedAt:
      detail.latestBrief?.updatedAt ?? latestBriefRow?.updated_at ?? detail.updated_at,
    rawRequest,
    structured,
    fallbackTitle: detail.name,
    fallbackDescription: detail.description,
    dbRequirements: matchingRequirements,
    dbTasks: matchingTasks,
    dbChecklist: matchingChecklist,
  });

  const currentVersion =
    detail.latestBrief?.version ?? latestBriefRow?.version ?? detail.versionCount ?? 1;

  return {
    ...mapProjectRow(detail),
    latestBriefId: briefId ?? undefined,
    latestBriefVersion: currentVersion,
    versionCount: detail.versionCount ?? currentVersion,
    briefId,
    currentVersion,
    rawRequest,
    analysis,
    structuredAnalysis: structured as StructuredAnalysisPayload,
  };
}

/**
 * GET /api/projects — paginated, searchable, filterable, sortable project history.
 */
export async function listSavedProjects(
  params: ProjectListQueryParams = {}
): Promise<{ projects: SavedProjectSummary[]; meta?: ProjectListMeta }> {
  const searchParams = new URLSearchParams();
  if (params.page !== undefined) searchParams.set('page', String(params.page));
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit));
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset));
  if (params.search?.trim()) searchParams.set('search', params.search.trim());
  if (params.projectType && params.projectType !== 'all') {
    searchParams.set('projectType', params.projectType);
  }
  if (params.status) searchParams.set('status', params.status);
  if (params.sortBy) searchParams.set('sortBy', params.sortBy);
  if (params.sortOrder) searchParams.set('sortOrder', params.sortOrder);

  const queryString = searchParams.toString();
  const path = queryString ? `/api/projects?${queryString}` : '/api/projects';

  const { data, meta } = await apiRequest<BackendProjectRow[], ProjectListMeta>(path, {
    method: 'GET',
    auth: 'required',
  });

  return {
    projects: data.map(mapProjectRow),
    meta,
  };
}

/**
 * GET /api/projects/:projectId — full project details + latest structured analysis.
 */
export async function getSavedProjectDetail(
  projectId: string
): Promise<SavedProjectDetail> {
  const { data } = await apiRequest<BackendProjectDetailResponse>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'GET',
      auth: 'required',
    }
  );
  return buildAnalysisFromProjectDetail(data);
}

/**
 * POST /api/projects/save — persists analyzed project and structured brief atomically.
 */
export async function saveProjectAnalysis(
  payload: SaveProjectFromAnalysisPayload
): Promise<SavedProjectDetail> {
  const projectTitle = ensureMinLength(payload.name, 'Untitled BriefReady Project', 2).slice(
    0,
    160
  );
  const rawRequest = ensureMinLength(
    payload.analysis.originalRequest,
    'Client requirement details saved from BriefReady workspace.',
    10
  ).slice(0, 25000);

  const structuredAnalysis = buildStructuredAnalysisPayload(
    payload.analysis,
    projectTitle
  );

  const requestBody: Record<string, unknown> = {
    projectTitle,
    status: payload.status ?? 'active',
    rawRequest,
    structuredAnalysis,
    changeSummary: payload.changeSummary ?? 'Initial saved brief',
    allowDuplicate: payload.allowDuplicate ?? false,
  };

  if (payload.projectId) requestBody.projectId = payload.projectId;
  if (payload.clientName?.trim()) requestBody.clientName = payload.clientName.trim();
  if (payload.projectType?.trim()) requestBody.projectType = payload.projectType.trim();
  if (payload.description?.trim()) requestBody.description = payload.description.trim();

  const { data } = await apiRequest<BackendSaveProjectResponse>('/api/projects/save', {
    method: 'POST',
    auth: 'required',
    body: JSON.stringify(requestBody),
  });

  return getSavedProjectDetail(data.project.id);
}

/**
 * PATCH /api/projects/:projectId — updates metadata and optionally records a new brief version
 * with optimistic locking (`expectedVersion`).
 */
export async function updateSavedProject(
  payload: UpdateSavedProjectPayload
): Promise<SavedProjectDetail> {
  const patchBody: Record<string, unknown> = {};

  if (payload.name !== undefined) {
    const trimmedName = payload.name.trim();
    patchBody.name = (trimmedName || 'Untitled BriefReady Project').slice(0, 160);
  }
  if (payload.clientName !== undefined) {
    const trimmed = payload.clientName?.trim() ?? '';
    patchBody.clientName = trimmed.length > 0 ? trimmed.slice(0, 120) : null;
  }
  if (payload.description !== undefined) {
    const trimmed = payload.description?.trim() ?? '';
    patchBody.description = trimmed.length > 0 ? trimmed.slice(0, 2000) : null;
  }
  if (payload.projectType !== undefined) {
    const trimmed = payload.projectType?.trim() ?? '';
    patchBody.projectType = trimmed.length > 0 ? trimmed.slice(0, 80) : null;
  }
  if (payload.status !== undefined) patchBody.status = payload.status;
  if (payload.expectedVersion !== undefined) {
    patchBody.expectedVersion = payload.expectedVersion;
  }
  if (payload.changeSummary?.trim()) {
    patchBody.changeSummary = payload.changeSummary.trim().slice(0, 300);
  }
  if (payload.rawRequest !== undefined && payload.rawRequest.trim().length >= 10) {
    patchBody.rawRequest = payload.rawRequest.trim().slice(0, 25000);
  }

  if (payload.analysis) {
    patchBody.structuredAnalysis = buildStructuredAnalysisPayload(
      payload.analysis,
      payload.name
    );
  } else if (payload.briefUpdates) {
    const briefPatch: Record<string, unknown> = {};
    if (payload.expectedVersion !== undefined) {
      briefPatch.expectedVersion = payload.expectedVersion;
    }
    if (payload.briefUpdates.projectTitle !== undefined) {
      briefPatch.title = ensureMinLength(
        payload.briefUpdates.projectTitle,
        'Untitled Project',
        2
      ).slice(0, 200);
    }
    if (payload.briefUpdates.executiveSummary !== undefined) {
      briefPatch.summary = ensureMinLength(
        payload.briefUpdates.executiveSummary,
        'Project executive summary.',
        10
      ).slice(0, 5000);
    }
    if (Object.keys(briefPatch).length > 0) {
      patchBody.brief = briefPatch;
    }
  }

  const { data } = await apiRequest<BackendProjectDetailResponse>(
    `/api/projects/${encodeURIComponent(payload.projectId)}`,
    {
      method: 'PATCH',
      auth: 'required',
      body: JSON.stringify(patchBody),
    }
  );

  return buildAnalysisFromProjectDetail(data);
}

/**
 * Archives a project via PATCH /api/projects/:projectId.
 */
export async function archiveSavedProject(
  projectId: string
): Promise<SavedProjectSummary> {
  const { data } = await apiRequest<BackendProjectDetailResponse>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PATCH',
      auth: 'required',
      body: JSON.stringify({ status: 'archived' }),
    }
  );
  return mapProjectRow(data);
}

/**
 * DELETE /api/projects/:projectId — permanently deletes an owned saved project.
 */
export async function deleteSavedProject(
  projectId: string
): Promise<DeleteProjectResult> {
  const { data } = await apiRequest<DeleteProjectResult>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'DELETE',
      auth: 'required',
    }
  );
  return data;
}

/**
 * GET /api/projects/:projectId/versions — lists immutable brief version snapshots.
 */
export async function listProjectVersions(
  projectId: string,
  options: { briefId?: string; limit?: number; offset?: number } = {}
): Promise<{ versions: ProjectVersionSummary[]; meta?: ProjectVersionsMeta }> {
  const params = new URLSearchParams();
  if (options.briefId) params.set('briefId', options.briefId);
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));

  const qs = params.toString();
  const path = qs
    ? `/api/projects/${encodeURIComponent(projectId)}/versions?${qs}`
    : `/api/projects/${encodeURIComponent(projectId)}/versions`;

  const { data, meta } = await apiRequest<
    BackendProjectVersionRow[],
    ProjectVersionsMeta
  >(path, {
    method: 'GET',
    auth: 'required',
  });

  return {
    versions: data.map((row) => ({
      id: row.id,
      briefId: row.brief_id,
      projectId: row.project_id,
      version: row.version,
      title: row.title,
      changeSummary: row.change_summary,
      createdBy: row.created_by,
      createdAt: row.created_at,
    })),
    meta,
  };
}

/**
 * GET /api/projects/:projectId/versions/:version — retrieves a specific version snapshot.
 */
export async function getProjectVersionDetail(
  projectId: string,
  version: number | string,
  briefId?: string
): Promise<ProjectVersionDetail> {
  const params = new URLSearchParams();
  if (briefId) params.set('briefId', briefId);
  const qs = params.toString();
  const path = qs
    ? `/api/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(
        String(version)
      )}?${qs}`
    : `/api/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(
        String(version)
      )}`;

  const { data } = await apiRequest<BackendProjectVersionRow>(path, {
    method: 'GET',
    auth: 'required',
  });

  const snapshot = data.snapshot as
    | {
        structured_analysis?: Partial<StructuredAnalysisPayload>;
        raw_request?: string;
        requirements?: BackendProjectDetailResponse['requirements'];
        tasks?: BackendProjectDetailResponse['tasks'];
        checklist?: BackendProjectDetailResponse['checklist'];
      }
    | undefined;

  const structured =
    data.structured_analysis ?? snapshot?.structured_analysis ?? null;
  const rawRequest = data.raw_request ?? snapshot?.raw_request ?? '';

  return {
    id: data.id,
    briefId: data.brief_id,
    projectId: data.project_id,
    version: data.version,
    title: data.title,
    changeSummary: data.change_summary,
    createdBy: data.created_by,
    createdAt: data.created_at,
    rawRequest,
    structuredAnalysis: structured as StructuredAnalysisPayload | null,
    analysis: hydrateAnalysisFromStructured({
      id: data.id,
      sourceLabel: `Saved Version v${data.version}`,
      updatedAt: data.created_at,
      rawRequest,
      structured,
      fallbackTitle: data.title,
      dbRequirements: Array.isArray(snapshot?.requirements)
        ? snapshot.requirements
        : undefined,
      dbTasks: Array.isArray(snapshot?.tasks) ? snapshot.tasks : undefined,
      dbChecklist: Array.isArray(snapshot?.checklist)
        ? snapshot.checklist
        : undefined,
    }),
  };
}
