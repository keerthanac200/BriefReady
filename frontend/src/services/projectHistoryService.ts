import { getCurrentSession } from '@/services/authService';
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
  SavedProjectDetail,
  SavedProjectSummary,
  SaveProjectFromAnalysisPayload,
  UpdateSavedProjectPayload,
} from '@/types/history';

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

export class AuthRequiredForHistoryError extends Error {
  constructor(message = 'Please sign in to access and manage your saved project history.') {
    super(message);
    this.name = 'AuthRequiredForHistoryError';
  }
}

export class BackendIntegrationPendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackendIntegrationPendingError';
  }
}

function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
}

async function getRequiredAccessToken(): Promise<string> {
  const session = await getCurrentSession();
  if (!session?.access_token) {
    throw new AuthRequiredForHistoryError();
  }
  return session.access_token;
}

async function authorizedFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getRequiredAccessToken();
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}`;

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new Error(
      'Unable to reach the BriefReady backend API. Ensure the backend server is running and VITE_API_BASE_URL is configured.'
    );
  }

  let payload: ApiEnvelope<T>;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new Error(`Unexpected response from project API (HTTP ${response.status}).`);
  }

  if (response.status === 401) {
    throw new AuthRequiredForHistoryError(
      payload.error?.message ?? 'Your session has expired. Please sign in again.'
    );
  }

  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new Error(
      payload.error?.message ?? `Request failed (HTTP ${response.status}).`
    );
  }

  return payload.data;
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

function buildAnalysisFromProjectDetail(
  detail: BackendProjectDetailResponse
): SavedProjectDetail {
  const latestBrief: BackendBriefRow | undefined = detail.briefs[0];
  const briefId = latestBrief?.id ?? null;

  const matchingRequirements = briefId
    ? detail.requirements.filter((r) => !r.brief_id || r.brief_id === briefId)
    : detail.requirements;

  const matchingTasks = briefId
    ? detail.tasks.filter((t) => !t.brief_id || t.brief_id === briefId)
    : detail.tasks;

  const confirmedRequirements: RequirementItem[] = matchingRequirements.map((req) => ({
    id: req.id,
    title: req.title,
    description: req.description,
    tag: formatCategoryTag(req.category),
    impact: normalizePriority(req.priority),
  }));

  const deliverables: DeliverableItem[] = matchingTasks.map((task) => ({
    id: task.id,
    title: task.title,
    phase: 'Engineering',
    completed: task.status === 'done',
    effort: task.estimated_effort ?? 'TBD',
  }));

  const inScope = latestBrief?.scope?.inScope ?? [];
  const outOfScope = latestBrief?.scope?.outOfScope ?? [];
  const scopeParts: string[] = [];
  if (inScope.length > 0) {
    scopeParts.push(`In Scope:\n• ${inScope.join('\n• ')}`);
  }
  if (outOfScope.length > 0) {
    scopeParts.push(`Out of Scope / Deferred:\n• ${outOfScope.join('\n• ')}`);
  }

  const nextStepsParts: string[] = [];
  if (latestBrief?.assumptions && latestBrief.assumptions.length > 0) {
    nextStepsParts.push(`Assumptions:\n• ${latestBrief.assumptions.join('\n• ')}`);
  }
  if (latestBrief?.risks && latestBrief.risks.length > 0) {
    nextStepsParts.push(
      `Identified Risks:\n• ${latestBrief.risks
        .map((r) => `${r.description} (${r.severity})`)
        .join('\n• ')}`
    );
  }

  const rawRequest = latestBrief?.raw_request ?? detail.description ?? '';

  const analysis: AnalysisResult = {
    id: latestBrief?.id ?? detail.id,
    sourceLabel: detail.project_type ? `Saved · ${detail.project_type}` : 'Saved Project',
    analyzedAt: new Date(latestBrief?.updated_at ?? detail.updated_at).toLocaleString(),
    confidenceScore: null,
    originalRequest: rawRequest,
    confirmedRequirements,
    unclearRequirements: [],
    missingInformation: [],
    highlights: [],
    vaguenessIndicators: [],
    deliverables,
    clarificationQuestions: (latestBrief?.open_questions ?? []).map((q, index) => ({
      id: `saved-q-${index + 1}`,
      question: q,
      priority: 'medium',
      topic: 'Client Clarification',
      rationale: 'Saved open question from project brief.',
      resolved: false,
    })),
    techRecommendations: [],
    brief: {
      projectTitle: latestBrief?.title ?? detail.name,
      executiveSummary:
        latestBrief?.summary ??
        detail.description ??
        'No executive summary saved for this project yet.',
      scopeOverview:
        scopeParts.join('\n\n') ||
        latestBrief?.problem_statement ||
        'No scope overview recorded yet.',
      timelineAndBudget:
        latestBrief?.problem_statement && scopeParts.length > 0
          ? latestBrief.problem_statement
          : 'Not specified in saved brief.',
      nextSteps:
        nextStepsParts.join('\n\n') ||
        'Review open clarification questions and confirm deliverables with the client.',
    },
    isMockPreview: false,
  };

  return {
    ...mapProjectRow(detail),
    latestBriefId: latestBrief?.id,
    briefId,
    rawRequest,
    analysis,
  };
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

/**
 * Fetches all saved projects belonging to the authenticated user via GET /api/projects.
 */
export async function listSavedProjects(): Promise<SavedProjectSummary[]> {
  const rows = await authorizedFetch<BackendProjectRow[]>('/api/projects', {
    method: 'GET',
  });
  return rows.map(mapProjectRow);
}

/**
 * Fetches a saved project and its latest brief/requirements/tasks via GET /api/projects/:projectId.
 */
export async function getSavedProjectDetail(projectId: string): Promise<SavedProjectDetail> {
  const detail = await authorizedFetch<BackendProjectDetailResponse>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    { method: 'GET' }
  );
  return buildAnalysisFromProjectDetail(detail);
}

/**
 * Persists a newly analyzed project & structured brief using POST /api/projects and POST /api/briefs.
 *
 * Pending backend enhancement:
 * - Current /api/briefs schema stores core brief, requirements, deliverables, checklist, assumptions,
 *   openQuestions, and risks, but does not yet persist clarityScore, vaguenessIndicators,
 *   evidenceHighlights, or toolkitRecommendations.
 */
export async function saveProjectAnalysis(
  payload: SaveProjectFromAnalysisPayload
): Promise<SavedProjectDetail> {
  const { analysis } = payload;

  let projectId = payload.projectId;
  if (!projectId) {
    const createdProject = await authorizedFetch<BackendProjectRow>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: ensureMinLength(payload.name, 'Untitled BriefReady Project', 2),
        clientName: payload.clientName?.trim() || undefined,
        projectType: payload.projectType?.trim() || undefined,
        description: payload.description?.trim() || analysis.brief.executiveSummary.slice(0, 1800),
      }),
    });
    projectId = createdProject.id;
  }

  const inScopeLines = splitLines(analysis.brief.scopeOverview);
  const nextStepsLines = splitLines(analysis.brief.nextSteps);

  await authorizedFetch<BackendBriefRow>('/api/briefs', {
    method: 'POST',
    body: JSON.stringify({
      projectId,
      rawRequest: ensureMinLength(
        analysis.originalRequest,
        'Client request details saved from BriefReady workspace.',
        10
      ),
      structuredBrief: {
        title: ensureMinLength(analysis.brief.projectTitle, payload.name, 2),
        summary: ensureMinLength(
          analysis.brief.executiveSummary,
          'Structured project summary generated by BriefReady.',
          10
        ),
        problemStatement: ensureMinLength(
          analysis.brief.timelineAndBudget,
          'Timeline and budget expectations captured during discovery.',
          5
        ),
        goals: inScopeLines.slice(0, 5),
        scope: {
          inScope: inScopeLines,
          outOfScope: [],
        },
        requirements: analysis.confirmedRequirements.map((req) => ({
          title: ensureMinLength(req.title, 'Project Requirement', 2).slice(0, 200),
          description: ensureMinLength(req.description, req.title, 2).slice(0, 2000),
          category: 'functional',
          priority: req.impact ?? 'medium',
        })),
        deliverables: analysis.deliverables.map((del) => ({
          title: ensureMinLength(del.title, 'Deliverable', 2).slice(0, 200),
          description: `Phase: ${del.phase}`,
          acceptanceCriteria: [],
          estimatedEffort: del.effort,
        })),
        checklist: analysis.deliverables.map((del) => ({
          label: ensureMinLength(del.title, 'Deliverable check', 2).slice(0, 300),
          category: del.phase,
          isRequired: true,
        })),
        assumptions: nextStepsLines,
        openQuestions: analysis.clarificationQuestions.map((q) => q.question).filter(Boolean),
        risks: analysis.vaguenessIndicators.map((v) => ({
          description: `${v.phrase}: ${v.explanation}`.slice(0, 1000),
          severity: v.severity,
          mitigation: v.recommendation.slice(0, 1000),
        })),
      },
    }),
  });

  return getSavedProjectDetail(projectId);
}

/**
 * Updates project metadata via PATCH /api/projects/:projectId and, when briefId + briefUpdates
 * are provided, updates the latest brief via PATCH /api/briefs/:briefId.
 */
export async function updateSavedProject(
  payload: UpdateSavedProjectPayload
): Promise<SavedProjectDetail> {
  const projectPatch: Record<string, unknown> = {};
  if (payload.name !== undefined) projectPatch.name = payload.name.trim();
  if (payload.clientName !== undefined && payload.clientName !== null) {
    projectPatch.clientName = payload.clientName.trim() || undefined;
  }
  if (payload.description !== undefined && payload.description !== null) {
    projectPatch.description = payload.description.trim() || undefined;
  }
  if (payload.projectType !== undefined && payload.projectType !== null) {
    projectPatch.projectType = payload.projectType.trim() || undefined;
  }
  if (payload.status !== undefined) projectPatch.status = payload.status;

  if (Object.keys(projectPatch).length > 0) {
    await authorizedFetch<BackendProjectRow>(
      `/api/projects/${encodeURIComponent(payload.projectId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(projectPatch),
      }
    );
  }

  if (payload.briefId && payload.briefUpdates) {
    const briefPatch: Record<string, unknown> = {};
    if (payload.briefUpdates.projectTitle !== undefined) {
      briefPatch.title = ensureMinLength(payload.briefUpdates.projectTitle, 'Untitled Project', 2);
    }
    if (payload.briefUpdates.executiveSummary !== undefined) {
      briefPatch.summary = ensureMinLength(
        payload.briefUpdates.executiveSummary,
        'Project executive summary.',
        10
      );
    }
    if (payload.briefUpdates.scopeOverview !== undefined) {
      briefPatch.scope = {
        inScope: splitLines(payload.briefUpdates.scopeOverview),
        outOfScope: [],
      };
    }
    if (payload.briefUpdates.timelineAndBudget !== undefined) {
      briefPatch.problemStatement = ensureMinLength(
        payload.briefUpdates.timelineAndBudget,
        'Timeline and budget details.',
        5
      );
    }
    if (payload.briefUpdates.nextSteps !== undefined) {
      briefPatch.assumptions = splitLines(payload.briefUpdates.nextSteps);
    }

    if (Object.keys(briefPatch).length > 0) {
      await authorizedFetch<BackendBriefRow>(
        `/api/briefs/${encodeURIComponent(payload.briefId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(briefPatch),
        }
      );
    }
  }

  return getSavedProjectDetail(payload.projectId);
}

/**
 * Archives a project using the existing PATCH /api/projects/:projectId endpoint.
 */
export async function archiveSavedProject(projectId: string): Promise<SavedProjectSummary> {
  const updated = await authorizedFetch<BackendProjectRow>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: 'archived' }),
    }
  );
  return mapProjectRow(updated);
}

/**
 * Placeholder service method for permanent project deletion.
 *
 * PENDING BACKEND INTEGRATION:
 * - Backend does not yet expose DELETE /api/projects/:projectId.
 * - Once the backend team adds DELETE /api/projects/:projectId (with cascading RLS cleanup
 *   for briefs, requirements, tasks, and checklist items), replace this placeholder with an
 *   authorizedFetch call.
 */
export async function deleteSavedProject(_projectId: string): Promise<void> {
  throw new BackendIntegrationPendingError(
    'Permanent project deletion requires the backend DELETE /api/projects/:projectId endpoint (not yet implemented). Use Archive instead, or connect the DELETE endpoint.'
  );
}
