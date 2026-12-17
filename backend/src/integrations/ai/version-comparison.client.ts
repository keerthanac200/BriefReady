import {
  BriefComparisonSchema,
  BriefVersionSnapshotSchema,
  createBriefVersionComparisonService,
  type BriefComparison,
  type BriefVersionSnapshot,
  type IBriefVersionComparisonService,
  type SerializedAIError,
} from '@briefready/ai';
import { env } from '../../config/env';
import type { StructuredBriefPayload } from '../../schemas/brief.schema';
import { AppError } from '../../utils/app-error';
import {
  normalizeChecklistFromRows,
  normalizeDeliverablesFromTaskRows,
  normalizeRequirementsFromRows,
  normalizeStructuredAnalysis,
  type LegacyChecklistRow,
  type LegacyRequirementRow,
  type LegacyTaskRow,
} from '../../utils/brief-normalizer';

export interface StoredBriefVersionRow {
  id: string;
  brief_id: string;
  project_id: string;
  owner_id?: string;
  version: number;
  change_summary?: string | null;
  raw_request: string;
  title: string;
  summary: string;
  problem_statement: string;
  target_audience?: string | null;
  goals?: string[] | null;
  scope?: { inScope?: string[]; outOfScope?: string[] } | null;
  assumptions?: string[] | null;
  open_questions?: string[] | null;
  risks?: Array<{
    description: string;
    severity?: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }> | null;
  structured_analysis?: StructuredBriefPayload | null;
  snapshot?: Record<string, any> | null;
  created_by?: string | null;
  created_at: string;
}

export interface VersionComparisonInput {
  previousVersion: StoredBriefVersionRow;
  currentVersion: StoredBriefVersionRow;
  projectTitle?: string;
}

export interface VersionComparer {
  compareVersions(input: VersionComparisonInput): Promise<BriefComparison>;
}

/**
 * In-process adapter delegating brief version comparison to `@briefready/ai`
 * (`createBriefVersionComparisonService`).
 */
export class GeminiVersionComparisonClient implements VersionComparer {
  private readonly service: IBriefVersionComparisonService;

  constructor(options: {
    apiKey: string;
    model?: string;
    timeoutMs?: number;
    maxRetries?: number;
    service?: IBriefVersionComparisonService;
  }) {
    this.service =
      options.service ??
      createBriefVersionComparisonService({
        apiKey: options.apiKey,
        model: options.model,
        timeoutMs: options.timeoutMs,
        maxRetries: options.maxRetries,
      });
  }

  async compareVersions(input: VersionComparisonInput): Promise<BriefComparison> {
    const previousSnapshot = mapStoredBriefVersionToSnapshot(input.previousVersion);
    const currentSnapshot = mapStoredBriefVersionToSnapshot(input.currentVersion);
    const normalizedProjectTitle = input.projectTitle?.trim();

    const response = await this.service.compareVersions({
      previousVersion: previousSnapshot,
      currentVersion: currentSnapshot,
      ...(normalizedProjectTitle ? { projectTitle: normalizedProjectTitle } : {}),
    });

    if (!response.success) {
      throw mapAiErrorToAppError(response.error);
    }

    const validated = BriefComparisonSchema.safeParse(response.data);
    if (!validated.success) {
      throw new AppError(
        502,
        'INVALID_AI_RESPONSE',
        'Version comparison AI response did not match the expected schema',
        {
          issues: validated.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }
      );
    }

    return validated.data;
  }
}

export function createConfiguredVersionComparisonClient(): VersionComparer | undefined {
  if (!env.GEMINI_API_KEY) {
    return undefined;
  }
  return new GeminiVersionComparisonClient({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
    timeoutMs: env.AI_TIMEOUT_MS,
  });
}

function mapAiErrorToAppError(error: SerializedAIError): AppError {
  const details = error.details ? { issues: error.details } : undefined;
  switch (error.code) {
    case 'TIMEOUT':
      return new AppError(504, 'AI_SERVICE_TIMEOUT', error.message, details);
    case 'RATE_LIMITED':
      return new AppError(429, 'AI_RATE_LIMITED', error.message, details);
    case 'SCHEMA_VALIDATION_FAILED':
      return new AppError(502, 'INVALID_AI_RESPONSE', error.message, details);
    case 'INVALID_INPUT':
      return new AppError(400, 'VALIDATION_ERROR', error.message, details);
    case 'MISSING_CONFIG':
    case 'UNSAFE_ENVIRONMENT':
      return new AppError(503, 'AI_CONFIGURATION_ERROR', error.message, details);
    case 'PROVIDER_ERROR':
    default:
      return new AppError(error.statusCodeHint || 502, 'AI_SERVICE_ERROR', error.message, details);
  }
}

function readSnapshotArray(snapshot: Record<string, any> | null | undefined, key: string): unknown[] {
  const val = snapshot?.[key];
  return Array.isArray(val) ? val : [];
}

function normalizeSnapshotRequirements(row: StoredBriefVersionRow): {
  items: StructuredBriefPayload['requirements'];
  idsByIndex: Array<string | undefined>;
} {
  const rawRows = readSnapshotArray(row.snapshot, 'requirements');
  const structuredReqs = row.structured_analysis?.requirements;

  if (Array.isArray(structuredReqs) && structuredReqs.length > 0) {
    return {
      items: structuredReqs,
      idsByIndex: structuredReqs.map((_, idx) => {
        const snap = rawRows[idx] as Record<string, unknown> | undefined;
        return typeof snap?.id === 'string' && snap.id.trim().length > 0 ? snap.id.trim() : undefined;
      }),
    };
  }

  const legacyRows = rawRows as LegacyRequirementRow[];
  return {
    items: normalizeRequirementsFromRows(legacyRows),
    idsByIndex: rawRows.map((raw) => {
      const rec = raw as Record<string, unknown>;
      return typeof rec?.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim() : undefined;
    }),
  };
}

function normalizeSnapshotDeliverables(row: StoredBriefVersionRow): {
  items: StructuredBriefPayload['deliverables'];
  metaByIndex: Array<{ id?: string; dueDate?: string }>;
} {
  const rawRows = readSnapshotArray(row.snapshot, 'deliverables');
  const structuredDeliverables = row.structured_analysis?.deliverables;

  const extractMeta = (raw: unknown) => {
    const rec = (raw ?? {}) as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim() : undefined;
    const rawDue = rec.dueDate ?? rec.due_date;
    const dueDate =
      typeof rawDue === 'string' && rawDue.trim().length > 0 ? rawDue.trim() : undefined;
    return { id, dueDate };
  };

  if (Array.isArray(structuredDeliverables) && structuredDeliverables.length > 0) {
    return {
      items: structuredDeliverables,
      metaByIndex: structuredDeliverables.map((_, idx) => extractMeta(rawRows[idx])),
    };
  }

  const mappedTasks: LegacyTaskRow[] = rawRows.map((raw) => {
    const rec = (raw ?? {}) as Record<string, unknown>;
    const acceptanceCriteria = Array.isArray(rec.acceptanceCriteria)
      ? (rec.acceptanceCriteria as string[])
      : Array.isArray(rec.acceptance_criteria)
        ? (rec.acceptance_criteria as string[])
        : [];
    const estimatedEffort =
      typeof rec.estimatedEffort === 'string'
        ? rec.estimatedEffort
        : typeof rec.estimated_effort === 'string'
          ? rec.estimated_effort
          : null;
    return {
      title: typeof rec.title === 'string' ? rec.title : 'Deliverable',
      description: typeof rec.description === 'string' ? rec.description : null,
      acceptance_criteria: acceptanceCriteria,
      estimated_effort: estimatedEffort,
    };
  });

  return {
    items: normalizeDeliverablesFromTaskRows(mappedTasks),
    metaByIndex: rawRows.map(extractMeta),
  };
}

/**
 * Normalizes modern (`structured_analysis`) and legacy (`snapshot` snake_case) `brief_versions` rows
 * into a validated `@briefready/ai` `BriefVersionSnapshot` without silently truncating stored text.
 */
export function mapStoredBriefVersionToSnapshot(row: StoredBriefVersionRow): BriefVersionSnapshot {
  const snapshot = row.snapshot ?? undefined;
  const legacyReqRows = readSnapshotArray(snapshot, 'requirements') as LegacyRequirementRow[];
  const legacyTaskRows = readSnapshotArray(snapshot, 'deliverables') as LegacyTaskRow[];
  const legacyChecklistRows = readSnapshotArray(snapshot, 'checklist') as LegacyChecklistRow[];

  const scopeValue = row.scope ?? (snapshot?.scope as { inScope?: string[]; outOfScope?: string[] } | undefined);

  const normalized = normalizeStructuredAnalysis(
    {
      title: row.title || (typeof snapshot?.title === 'string' ? snapshot.title : 'Untitled Brief'),
      summary: row.summary || (typeof snapshot?.summary === 'string' ? snapshot.summary : ''),
      problem_statement:
        row.problem_statement ||
        (typeof snapshot?.problemStatement === 'string' ? snapshot.problemStatement : ''),
      target_audience:
        row.target_audience !== undefined
          ? row.target_audience
          : typeof snapshot?.targetAudience === 'string'
            ? snapshot.targetAudience
            : null,
      goals: row.goals ?? (Array.isArray(snapshot?.goals) ? snapshot.goals : []),
      scope: {
        inScope: Array.isArray(scopeValue?.inScope) ? scopeValue.inScope : [],
        outOfScope: Array.isArray(scopeValue?.outOfScope) ? scopeValue.outOfScope : [],
      },
      assumptions:
        row.assumptions ?? (Array.isArray(snapshot?.assumptions) ? snapshot.assumptions : []),
      open_questions:
        row.open_questions ??
        (Array.isArray(snapshot?.openQuestions) ? snapshot.openQuestions : []),
      risks: row.risks ?? (Array.isArray(snapshot?.risks) ? snapshot.risks : []),
      structured_analysis: row.structured_analysis ?? null,
    },
    legacyReqRows,
    legacyTaskRows,
    legacyChecklistRows
  );

  // Use normalized checklist helper so legacy snake_case checklist rows are safely validated if needed
  if (!row.structured_analysis && legacyChecklistRows.length > 0 && normalized.checklist.length === 0) {
    normalized.checklist = normalizeChecklistFromRows(legacyChecklistRows);
  }

  const reqs = normalizeSnapshotRequirements(row);
  const dels = normalizeSnapshotDeliverables(row);

  const deadlines: BriefVersionSnapshot['deadlines'] = [];
  const deliverables = dels.items.map((del, idx) => {
    const meta = dels.metaByIndex[idx];
    if (meta?.dueDate) {
      deadlines.push({
        label: del.title,
        dateOrTimeframe: meta.dueDate,
      });
    }
    return {
      ...(meta?.id ? { id: meta.id } : { id: `del-${idx + 1}` }),
      title: del.title,
      description: del.description,
      ...(del.estimatedEffort ? { estimatedEffort: del.estimatedEffort } : {}),
      ...(meta?.dueDate ? { dueDate: meta.dueDate } : {}),
    };
  });

  const technicalConstraints = Array.from(
    new Set(
      reqs.items
        .filter((r) => r.category === 'technical')
        .map((r) => `${r.title}: ${r.description}`.trim())
        .filter(Boolean)
    )
  );

  const otherConstraints = Array.from(
    new Set(
      [
        ...reqs.items
          .filter((r) => r.category === 'constraint')
          .map((r) => `${r.title}: ${r.description}`.trim()),
        ...(normalized.scope?.outOfScope ?? []).map((item) => item.trim()),
      ].filter(Boolean)
    )
  );

  const openQuestions = Array.from(
    new Set((normalized.openQuestions ?? []).map((q) => q.trim()).filter(Boolean))
  );

  const rawRequestText =
    row.raw_request ?? (typeof snapshot?.rawRequest === 'string' ? snapshot.rawRequest : undefined);

  const candidate: BriefVersionSnapshot = {
    versionLabel: `v${row.version}`,
    ...(row.created_at ? { analyzedAt: row.created_at } : {}),
    title: normalized.title,
    ...(normalized.summary ? { summary: normalized.summary } : {}),
    ...(rawRequestText !== undefined && rawRequestText.trim().length > 0
      ? { rawRequest: rawRequestText }
      : {}),
    confirmedRequirements: reqs.items.map((req, idx) => ({
      id: reqs.idsByIndex[idx] ?? `req-${idx + 1}`,
      title: req.title,
      description: req.description,
      status: 'confirmed' as const,
      category: req.category,
      priority: req.priority,
    })),
    unclearRequirements: [],
    deliverables,
    deadlines,
    constraints: {
      timeline: null,
      budget: null,
      technical: technicalConstraints,
      compliance: [],
      other: otherConstraints,
    },
    missingInformation: [],
    openQuestions,
  };

  const validated = BriefVersionSnapshotSchema.safeParse(candidate);
  if (!validated.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Stored brief version cannot be normalized into a valid comparison snapshot',
      {
        version: row.version,
        issues: validated.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      }
    );
  }

  return validated.data;
}
