import { ApiError, apiRequest } from '@/services/apiClient';
import type {
  AnalysisResult,
  DeliverableItem,
  PriorityLevel,
  RequirementItem,
} from '@/types/brief';
import type {
  BackendBriefRow,
  BackendBriefWithChildrenResponse,
  BackendChecklistItemRow,
  BackendProjectDetailResponse,
  BackendProjectRow,
  BackendProjectVersionRow,
  BackendRequirementRow,
  BackendSaveProjectResponse,
  BackendTaskRow,
  BackendVersionSnapshotPayload,
  CompareVersionsPayload,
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
  UpdateBriefByIdParams,
  UpdateChecklistItemPayload,
  UpdatedChecklistItem,
  UpdatedProjectTask,
  UpdateProjectTaskPayload,
  UpdateSavedProjectPayload,
  VersionComparisonResult,
} from '@/types/history';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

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

interface BriefSectionsPayload {
  title: string;
  summary: string;
  problemStatement: string;
  targetAudience?: string;
  goals: string[];
  scope: {
    inScope: string[];
    outOfScope: string[];
  };
  assumptions: string[];
  openQuestions: string[];
  risks: StructuredAnalysisPayload['risks'];
}

function buildBriefContentSections(
  analysis: AnalysisResult,
  fallbackTitle?: string
): BriefSectionsPayload {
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
    assumptions: nextStepsLines,
    openQuestions: analysis.clarificationQuestions
      .map((q) => q.question.trim())
      .filter(Boolean),
    risks: risksFromIndicators,
  };
}

function buildContractRequirements(
  analysis: AnalysisResult
): StructuredAnalysisPayload['requirements'] {
  return [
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
}

function buildContractDeliverables(
  analysis: AnalysisResult
): StructuredAnalysisPayload['deliverables'] {
  return analysis.deliverables.map((del) => ({
    title: ensureMinLength(del.title, 'Project Deliverable', 2).slice(0, 200),
    description: `Phase: ${del.phase}`,
    acceptanceCriteria: [],
    estimatedEffort: del.effort ? del.effort.slice(0, 100) : undefined,
  }));
}

function buildContractChecklist(
  analysis: AnalysisResult
): StructuredAnalysisPayload['checklist'] {
  return analysis.deliverables.map((del) => ({
    label: ensureMinLength(del.title, 'Deliverable item', 2).slice(0, 300),
    category: del.phase,
    isRequired: true,
  }));
}

/**
 * Converts a frontend AnalysisResult into the backend structuredBriefPayloadSchema
 * expected by POST /api/projects/save and PATCH /api/projects/:projectId.
 */
export function buildStructuredAnalysisPayload(
  analysis: AnalysisResult,
  fallbackTitle?: string
): StructuredAnalysisPayload {
  return {
    ...buildBriefContentSections(analysis, fallbackTitle),
    requirements: buildContractRequirements(analysis),
    deliverables: buildContractDeliverables(analysis),
    checklist: buildContractChecklist(analysis),
  };
}

function findMatchingChecklistItem(
  title: string,
  checklistItems: BackendChecklistItemRow[],
  usedChecklistIds: Set<string>,
  options?: {
    briefId?: string | null;
    expectedPhase?: DeliverableItem['phase'];
  }
): BackendChecklistItemRow | undefined {
  const normalizedTitle = title.trim().toLowerCase();
  if (!normalizedTitle) return undefined;

  const briefId = options?.briefId;
  const expectedPhase = options?.expectedPhase;
  const unusedItems = checklistItems.filter((item) => !usedChecklistIds.has(item.id));
  const candidates =
    briefId !== undefined && briefId !== null
      ? unusedItems.filter((item) => item.brief_id === briefId || !item.brief_id)
      : unusedItems;

  if (candidates.length === 0) return undefined;

  const exactMatches = candidates.filter(
    (item) => item.label.trim().toLowerCase() === normalizedTitle
  );
  // Task titles truncate at 200 chars while checklist labels allow 300 chars.
  const matches =
    exactMatches.length > 0
      ? exactMatches
      : normalizedTitle.length >= 200
        ? candidates.filter((item) =>
            item.label.trim().toLowerCase().startsWith(normalizedTitle)
          )
        : [];

  if (matches.length === 0) return undefined;

  const scopedMatches =
    briefId !== undefined && briefId !== null
      ? (() => {
          const directBriefMatches = matches.filter((item) => item.brief_id === briefId);
          return directBriefMatches.length > 0 ? directBriefMatches : matches;
        })()
      : matches;

  if (expectedPhase) {
    const phaseMatch = scopedMatches.find(
      (item) =>
        Boolean(item.category?.trim()) &&
        normalizePhaseFromDescription(item.category ?? undefined) === expectedPhase
    );
    if (phaseMatch) return phaseMatch;
  }

  return scopedMatches[0];
}

function hydrateAnalysisFromStructured(params: {
  id: string;
  briefId?: string | null;
  sourceLabel: string;
  updatedAt: string;
  rawRequest: string;
  structured?: Partial<StructuredAnalysisPayload> | null;
  fallbackTitle: string;
  fallbackDescription?: string | null;
  dbRequirements?: BackendProjectDetailResponse['requirements'];
  dbTasks?: BackendProjectDetailResponse['tasks'];
  dbChecklist?: BackendProjectDetailResponse['checklist'];
  isSnapshot?: boolean;
}): AnalysisResult {
  const {
    id,
    briefId = null,
    sourceLabel,
    updatedAt,
    rawRequest,
    structured,
    fallbackTitle,
    fallbackDescription,
    dbRequirements = [],
    dbTasks = [],
    dbChecklist = [],
    isSnapshot = false,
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

  const structuredDeliverablePhaseMap = new Map<string, DeliverableItem['phase']>();
  for (const del of structured?.deliverables ?? []) {
    const key = del.title.trim().toLowerCase();
    if (!structuredDeliverablePhaseMap.has(key)) {
      structuredDeliverablePhaseMap.set(key, normalizePhaseFromDescription(del.description));
    }
  }

  const usedChecklistIds = new Set<string>();
  const deliverables: DeliverableItem[] =
    dbTasks.length > 0
      ? dbTasks.map((task) => {
          const titleKey = task.title.trim().toLowerCase();
          const expectedPhase = task.description?.trim()
            ? normalizePhaseFromDescription(task.description)
            : structuredDeliverablePhaseMap.get(titleKey);

          const matchedChecklist = findMatchingChecklistItem(
            task.title,
            dbChecklist,
            usedChecklistIds,
            {
              briefId: task.brief_id ?? briefId,
              expectedPhase,
            }
          );
          if (matchedChecklist) {
            usedChecklistIds.add(matchedChecklist.id);
          }

          const phaseSource =
            task.description?.trim() || matchedChecklist?.category?.trim();
          const resolvedPhase = phaseSource
            ? normalizePhaseFromDescription(phaseSource)
            : (structuredDeliverablePhaseMap.get(titleKey) ?? 'Engineering');

          return {
            id: task.id,
            taskId: !isSnapshot && isValidUuid(task.id) ? task.id : null,
            checklistItemId:
              !isSnapshot && matchedChecklist && isValidUuid(matchedChecklist.id)
                ? matchedChecklist.id
                : null,
            title: task.title,
            phase: resolvedPhase,
            completed: task.status === 'done',
            effort: task.estimated_effort ?? 'TBD',
          };
        })
      : (structured?.deliverables ?? []).length > 0
        ? (structured?.deliverables ?? []).map((del, index) => {
            const matchedChecklist = findMatchingChecklistItem(
              del.title,
              dbChecklist,
              usedChecklistIds,
              {
                briefId,
                expectedPhase: del.description
                  ? normalizePhaseFromDescription(del.description)
                  : undefined,
              }
            );
            if (matchedChecklist) {
              usedChecklistIds.add(matchedChecklist.id);
            }

            return {
              id: `del-${index + 1}`,
              taskId: null,
              checklistItemId:
                !isSnapshot && matchedChecklist && isValidUuid(matchedChecklist.id)
                  ? matchedChecklist.id
                  : null,
              title: del.title,
              phase: normalizePhaseFromDescription(
                del.description || matchedChecklist?.category || undefined
              ),
              completed: matchedChecklist?.is_completed ?? false,
              effort: del.estimatedEffort ?? 'TBD',
            };
          })
        : dbChecklist.map((item) => ({
            id: item.id,
            taskId: null,
            checklistItemId:
              !isSnapshot && isValidUuid(item.id) ? item.id : null,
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
    briefId,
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

function buildBriefPatchBody(params: {
  expectedVersion?: number;
  changeSummary?: string;
  rawRequest?: string;
  analysis?: AnalysisResult;
  briefUpdates?: UpdateSavedProjectPayload['briefUpdates'];
  fallbackTitle?: string;
  replaceCollections?: UpdateSavedProjectPayload['replaceCollections'];
}): Record<string, unknown> {
  const briefPatch: Record<string, unknown> = {};

  if (params.expectedVersion !== undefined) {
    briefPatch.expectedVersion = params.expectedVersion;
  }
  if (params.changeSummary?.trim()) {
    briefPatch.changeSummary = params.changeSummary.trim().slice(0, 300);
  }
  if (params.rawRequest !== undefined && params.rawRequest.trim().length >= 10) {
    briefPatch.rawRequest = params.rawRequest.trim().slice(0, 25000);
  }

  if (params.analysis) {
    const sections = buildBriefContentSections(params.analysis, params.fallbackTitle);
    briefPatch.title = sections.title;
    briefPatch.summary = sections.summary;
    briefPatch.problemStatement = sections.problemStatement;
    briefPatch.targetAudience = sections.targetAudience ?? null;
    briefPatch.goals = sections.goals;
    briefPatch.scope = sections.scope;
    briefPatch.assumptions = sections.assumptions;
    briefPatch.openQuestions = sections.openQuestions;
    briefPatch.risks = sections.risks;

    if (params.replaceCollections?.requirements === true) {
      briefPatch.requirements = buildContractRequirements(params.analysis);
    }
    if (params.replaceCollections?.deliverables === true) {
      briefPatch.deliverables = buildContractDeliverables(params.analysis);
    }
    if (params.replaceCollections?.checklist === true) {
      briefPatch.checklist = buildContractChecklist(params.analysis);
    }
  } else if (params.briefUpdates) {
    if (params.briefUpdates.projectTitle !== undefined) {
      briefPatch.title = ensureMinLength(
        params.briefUpdates.projectTitle,
        'Untitled Project',
        2
      ).slice(0, 200);
    }
    if (params.briefUpdates.executiveSummary !== undefined) {
      briefPatch.summary = ensureMinLength(
        params.briefUpdates.executiveSummary,
        'Project executive summary.',
        10
      ).slice(0, 5000);
    }
  }

  return briefPatch;
}

function buildDetailFromBriefResponse(
  brief: BackendBriefWithChildrenResponse,
  projectSummary?: SavedProjectSummary | null,
  fallbackTitle?: string
): SavedProjectDetail {
  const structured: Partial<StructuredAnalysisPayload> = brief.structured_analysis ?? {
    title: brief.title,
    summary: brief.summary,
    problemStatement: brief.problem_statement,
    targetAudience: brief.target_audience ?? undefined,
    goals: brief.goals ?? [],
    scope: {
      inScope: brief.scope?.inScope ?? [],
      outOfScope: brief.scope?.outOfScope ?? [],
    },
    assumptions: brief.assumptions ?? [],
    openQuestions: brief.open_questions ?? [],
    risks: brief.risks ?? [],
  };

  const currentVersion = brief.version ?? 1;
  const projectType = projectSummary?.projectType ?? null;
  const projectName = projectSummary?.name ?? fallbackTitle ?? brief.title;
  const analysis = hydrateAnalysisFromStructured({
    id: brief.id,
    briefId: brief.id,
    sourceLabel: projectType ? `Saved · ${projectType}` : 'Saved Project',
    updatedAt: brief.updated_at,
    rawRequest: brief.raw_request,
    structured,
    fallbackTitle: projectName,
    fallbackDescription: projectSummary?.description ?? null,
    dbRequirements: brief.requirements,
    dbTasks: brief.deliverables,
    dbChecklist: brief.checklist,
  });

  const isLatestProjectBrief =
    !projectSummary?.latestBriefId ||
    projectSummary.latestBriefId === brief.id ||
    currentVersion >= (projectSummary.latestBriefVersion ?? 0);

  return {
    id: brief.project_id,
    name: projectName,
    clientName: projectSummary?.clientName ?? null,
    description: projectSummary?.description ?? null,
    projectType,
    status: projectSummary?.status ?? 'active',
    createdAt: projectSummary?.createdAt ?? brief.created_at,
    updatedAt: brief.updated_at,
    briefCount: projectSummary?.briefCount,
    versionCount:
      projectSummary?.versionCount !== undefined
        ? projectSummary.versionCount + 1
        : currentVersion,
    latestBriefId: isLatestProjectBrief ? brief.id : projectSummary?.latestBriefId,
    latestBriefTitle: isLatestProjectBrief
      ? brief.title
      : projectSummary?.latestBriefTitle,
    latestBriefVersion: isLatestProjectBrief
      ? currentVersion
      : projectSummary?.latestBriefVersion,
    approvalStatus: projectSummary?.approvalStatus,
    briefId: brief.id,
    currentVersion,
    rawRequest: brief.raw_request,
    analysis,
    structuredAnalysis: structured as StructuredAnalysisPayload,
  };
}

/**
 * PATCH /api/briefs/:briefId — updates a specific brief atomically with optimistic locking
 * (`expectedVersion`), omitting unchanged collection arrays so existing task/checklist
 * completion states are preserved on the backend.
 */
export async function updateBriefById(
  briefId: string,
  params: UpdateBriefByIdParams
): Promise<SavedProjectDetail> {
  if (!Number.isInteger(params.expectedVersion) || params.expectedVersion < 1) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'expectedVersion is required when updating a brief.'
    );
  }

  const patchBody = buildBriefPatchBody({
    expectedVersion: params.expectedVersion,
    changeSummary: params.changeSummary,
    rawRequest: params.rawRequest,
    analysis: params.analysis,
    briefUpdates: params.briefUpdates,
    fallbackTitle: params.fallbackTitle ?? params.projectSummary?.name,
    replaceCollections: params.replaceCollections,
  });

  const hasContentField = Object.keys(patchBody).some(
    (key) => key !== 'expectedVersion' && key !== 'changeSummary'
  );
  if (!hasContentField) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'At least one brief field must be provided for update.'
    );
  }

  const { data } = await apiRequest<BackendBriefWithChildrenResponse>(
    `/api/briefs/${encodeURIComponent(briefId)}`,
    {
      method: 'PATCH',
      auth: 'required',
      body: JSON.stringify(patchBody),
    }
  );

  return buildDetailFromBriefResponse(
    data,
    params.projectSummary,
    params.fallbackTitle
  );
}

/**
 * PATCH /api/projects/:projectId — updates project metadata and optionally records a new brief version.
 * When `briefId` is provided alongside brief changes, delegates brief updates to PATCH /api/briefs/:briefId
 * with `expectedVersion` FIRST so a 409 VERSION_CONFLICT aborts before any metadata mutation.
 */
export async function updateSavedProject(
  payload: UpdateSavedProjectPayload
): Promise<SavedProjectDetail> {
  const metadataPatchBody: Record<string, unknown> = {};

  if (payload.name !== undefined) {
    const trimmedName = payload.name.trim();
    metadataPatchBody.name = (trimmedName || 'Untitled BriefReady Project').slice(0, 160);
  }
  if (payload.clientName !== undefined) {
    const trimmed = payload.clientName?.trim() ?? '';
    metadataPatchBody.clientName = trimmed.length > 0 ? trimmed.slice(0, 120) : null;
  }
  if (payload.description !== undefined) {
    const trimmed = payload.description?.trim() ?? '';
    metadataPatchBody.description = trimmed.length > 0 ? trimmed.slice(0, 2000) : null;
  }
  if (payload.projectType !== undefined) {
    const trimmed = payload.projectType?.trim() ?? '';
    metadataPatchBody.projectType = trimmed.length > 0 ? trimmed.slice(0, 80) : null;
  }
  if (payload.status !== undefined) metadataPatchBody.status = payload.status;

  const hasMetadataFields = Object.keys(metadataPatchBody).length > 0;
  const hasValidRawRequest =
    payload.rawRequest !== undefined && payload.rawRequest.trim().length >= 10;
  const hasBriefContent =
    payload.analysis !== undefined ||
    payload.briefUpdates !== undefined ||
    hasValidRawRequest;

  if (payload.briefId && hasBriefContent) {
    const expectedVersion =
      payload.expectedVersion ?? payload.projectSummary?.latestBriefVersion;
    if (!expectedVersion || !Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'expectedVersion is required when updating a brief.'
      );
    }

    const briefResult = await updateBriefById(payload.briefId, {
      expectedVersion,
      changeSummary: payload.changeSummary,
      rawRequest: payload.rawRequest,
      analysis: payload.analysis,
      briefUpdates: payload.briefUpdates,
      fallbackTitle: payload.name ?? payload.projectSummary?.name,
      projectSummary: payload.projectSummary,
      replaceCollections: payload.replaceCollections,
    });

    if (!hasMetadataFields) {
      return briefResult;
    }

    const { data: updatedProjectData } = await apiRequest<BackendProjectDetailResponse>(
      `/api/projects/${encodeURIComponent(payload.projectId)}`,
      {
        method: 'PATCH',
        auth: 'required',
        body: JSON.stringify(metadataPatchBody),
      }
    );

    const refreshedProject = buildAnalysisFromProjectDetail(updatedProjectData);
    return {
      ...refreshedProject,
      briefId: briefResult.briefId,
      currentVersion: briefResult.currentVersion,
      rawRequest: briefResult.rawRequest,
      analysis: briefResult.analysis,
      structuredAnalysis: briefResult.structuredAnalysis,
    };
  }

  const patchBody: Record<string, unknown> = { ...metadataPatchBody };

  if (hasBriefContent) {
    if (payload.expectedVersion !== undefined) {
      patchBody.expectedVersion = payload.expectedVersion;
    }
    if (payload.changeSummary?.trim()) {
      patchBody.changeSummary = payload.changeSummary.trim().slice(0, 300);
    }
    if (hasValidRawRequest && payload.rawRequest !== undefined) {
      patchBody.rawRequest = payload.rawRequest.trim().slice(0, 25000);
    }

    const briefPatch = buildBriefPatchBody({
      expectedVersion: payload.expectedVersion,
      analysis: payload.analysis,
      briefUpdates: payload.briefUpdates,
      fallbackTitle: payload.name,
      replaceCollections: payload.replaceCollections,
    });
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
 * PATCH /api/projects/tasks/:taskId — updates task status (or fields) and returns the updated row.
 */
export async function updateProjectTask(
  taskId: string,
  payload: UpdateProjectTaskPayload
): Promise<UpdatedProjectTask> {
  if (!isValidUuid(taskId)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'taskId must be a valid UUID.');
  }

  const { data } = await apiRequest<BackendTaskRow>(
    `/api/projects/tasks/${encodeURIComponent(taskId.trim())}`,
    {
      method: 'PATCH',
      auth: 'required',
      body: JSON.stringify(payload),
    }
  );

  return {
    id: data.id,
    projectId: data.project_id,
    briefId: data.brief_id ?? null,
    title: data.title,
    status: data.status,
    estimatedEffort: data.estimated_effort ?? null,
    updatedAt: data.updated_at,
  };
}

/**
 * PATCH /api/projects/checklist/:itemId — updates checklist item completion state and returns the updated row.
 */
export async function updateProjectChecklistItem(
  itemId: string,
  payload: UpdateChecklistItemPayload
): Promise<UpdatedChecklistItem> {
  if (!isValidUuid(itemId)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'itemId must be a valid UUID.');
  }

  const { data } = await apiRequest<BackendChecklistItemRow>(
    `/api/projects/checklist/${encodeURIComponent(itemId.trim())}`,
    {
      method: 'PATCH',
      auth: 'required',
      body: JSON.stringify(payload),
    }
  );

  return {
    id: data.id,
    projectId: data.project_id,
    briefId: data.brief_id ?? null,
    label: data.label,
    category: data.category ?? null,
    isRequired: data.is_required,
    isCompleted: data.is_completed,
    updatedAt: data.updated_at,
  };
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

function normalizeSnapshotTaskStatus(rawStatus: unknown): BackendTaskRow['status'] {
  if (rawStatus === 'in_progress' || rawStatus === 'done' || rawStatus === 'blocked') {
    return rawStatus;
  }
  return 'todo';
}

function normalizeSnapshotPriority(
  rawPriority: unknown
): BackendRequirementRow['priority'] {
  if (
    rawPriority === 'low' ||
    rawPriority === 'medium' ||
    rawPriority === 'high' ||
    rawPriority === 'critical'
  ) {
    return rawPriority;
  }
  return 'medium';
}

function mapSnapshotRequirements(
  rawRows: unknown,
  fallbackBriefId: string
): BackendRequirementRow[] {
  if (!Array.isArray(rawRows)) return [];
  return rawRows
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null && typeof (item as Record<string, unknown>).title === 'string'
    )
    .map((row, idx) => ({
      id: typeof row.id === 'string' && row.id ? row.id : `snap-req-${idx + 1}`,
      brief_id: typeof row.brief_id === 'string' ? row.brief_id : fallbackBriefId,
      title: String(row.title),
      description: typeof row.description === 'string' ? row.description : '',
      category: typeof row.category === 'string' ? row.category : 'functional',
      priority: normalizeSnapshotPriority(row.priority),
    }));
}

function mapSnapshotTasks(
  rawRows: unknown,
  fallbackBriefId: string
): BackendTaskRow[] {
  if (!Array.isArray(rawRows)) return [];
  return rawRows
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null && typeof (item as Record<string, unknown>).title === 'string'
    )
    .map((row, idx) => {
      const rawEffort = row.estimated_effort ?? row.estimatedEffort;
      return {
        id: typeof row.id === 'string' && row.id ? row.id : `snap-task-${idx + 1}`,
        brief_id: typeof row.brief_id === 'string' ? row.brief_id : fallbackBriefId,
        title: String(row.title),
        description: typeof row.description === 'string' ? row.description : null,
        priority: normalizeSnapshotPriority(row.priority),
        status: normalizeSnapshotTaskStatus(row.status),
        estimated_effort: typeof rawEffort === 'string' ? rawEffort : null,
      };
    });
}

function mapSnapshotChecklist(
  rawRows: unknown,
  fallbackBriefId: string
): BackendProjectDetailResponse['checklist'] {
  if (!Array.isArray(rawRows)) return [];
  return rawRows
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null && typeof (item as Record<string, unknown>).label === 'string'
    )
    .map((row, idx) => ({
      id: typeof row.id === 'string' && row.id ? row.id : `snap-check-${idx + 1}`,
      brief_id: typeof row.brief_id === 'string' ? row.brief_id : fallbackBriefId,
      label: String(row.label),
      category: typeof row.category === 'string' ? row.category : null,
      is_required: Boolean(row.is_required ?? row.isRequired ?? true),
      is_completed: Boolean(row.is_completed ?? row.isCompleted ?? false),
    }));
}

/**
 * GET /api/projects/:projectId/versions/:version — retrieves a specific version snapshot.
 * Reconstructs legacy Round 2 snapshots (which omit structured_analysis and store flat
 * camelCase brief fields + task rows under `snapshot.deliverables`) alongside modern snapshots.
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

  const snapshot = data.snapshot as BackendVersionSnapshotPayload | undefined;

  const legacyFallbackStructured: Partial<StructuredAnalysisPayload> | null =
    snapshot || data.summary !== undefined || data.problem_statement !== undefined
      ? {
          title: snapshot?.title ?? data.title,
          summary: snapshot?.summary ?? data.summary ?? '',
          problemStatement:
            snapshot?.problemStatement ?? data.problem_statement ?? '',
          targetAudience:
            (snapshot?.targetAudience ?? data.target_audience ?? undefined) || undefined,
          goals: Array.isArray(snapshot?.goals)
            ? snapshot.goals
            : Array.isArray(data.goals)
              ? data.goals
              : [],
          scope: {
            inScope: snapshot?.scope?.inScope ?? data.scope?.inScope ?? [],
            outOfScope: snapshot?.scope?.outOfScope ?? data.scope?.outOfScope ?? [],
          },
          assumptions: Array.isArray(snapshot?.assumptions)
            ? snapshot.assumptions
            : Array.isArray(data.assumptions)
              ? data.assumptions
              : [],
          openQuestions: Array.isArray(snapshot?.openQuestions)
            ? snapshot.openQuestions
            : Array.isArray(data.open_questions)
              ? data.open_questions
              : [],
          risks: Array.isArray(snapshot?.risks)
            ? snapshot.risks
            : Array.isArray(data.risks)
              ? data.risks
              : [],
        }
      : null;

  const structured =
    data.structured_analysis ??
    snapshot?.structured_analysis ??
    legacyFallbackStructured;

  const rawRequest =
    data.raw_request ?? snapshot?.rawRequest ?? snapshot?.raw_request ?? '';

  const dbRequirements = mapSnapshotRequirements(
    snapshot?.requirements,
    data.brief_id
  );
  const dbTasks = mapSnapshotTasks(
    snapshot?.tasks ?? snapshot?.deliverables,
    data.brief_id
  );
  const dbChecklist = mapSnapshotChecklist(snapshot?.checklist, data.brief_id);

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
      briefId: data.brief_id,
      sourceLabel: `Saved Version v${data.version}`,
      updatedAt: data.created_at,
      rawRequest,
      structured,
      fallbackTitle: data.title,
      dbRequirements: dbRequirements.length > 0 ? dbRequirements : undefined,
      dbTasks: dbTasks.length > 0 ? dbTasks : undefined,
      dbChecklist: dbChecklist.length > 0 ? dbChecklist : undefined,
      isSnapshot: true,
    }),
  };
}

async function runVersionComparisonRequest(
  path: string,
  previousVersion: number | string,
  currentVersion: number | string,
  briefId?: string
): Promise<VersionComparisonResult> {
  if (String(previousVersion) === String(currentVersion)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Select two different versions to compare.'
    );
  }

  const body: Record<string, unknown> = {
    previousVersion,
    currentVersion,
  };
  if (briefId) {
    body.briefId = briefId;
  }

  const { data } = await apiRequest<VersionComparisonResult>(path, {
    method: 'POST',
    auth: 'required',
    body: JSON.stringify(body),
  });

  return data;
}

/**
 * POST /api/projects/:projectId/versions/compare — compares two distinct versions of a project brief.
 */
export function compareProjectVersions(
  projectId: string,
  payload: CompareVersionsPayload
): Promise<VersionComparisonResult> {
  return runVersionComparisonRequest(
    `/api/projects/${encodeURIComponent(projectId)}/versions/compare`,
    payload.previousVersion,
    payload.currentVersion,
    payload.briefId
  );
}

/**
 * POST /api/briefs/:briefId/versions/compare — brief-scoped version comparison alias.
 */
export function compareBriefVersions(
  briefId: string,
  payload: { previousVersion: number | string; currentVersion: number | string }
): Promise<VersionComparisonResult> {
  return runVersionComparisonRequest(
    `/api/briefs/${encodeURIComponent(briefId)}/versions/compare`,
    payload.previousVersion,
    payload.currentVersion
  );
}
