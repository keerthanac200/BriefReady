import type { StructuredBriefPayload } from '../schemas/brief.schema';

export interface LegacyBriefRow {
  title: string;
  summary: string;
  problem_statement: string;
  target_audience: string | null;
  goals?: string[] | null;
  scope?: { inScope: string[]; outOfScope: string[] } | null;
  assumptions?: string[] | null;
  open_questions?: string[] | null;
  risks?: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }> | null;
  structured_analysis?: StructuredBriefPayload | null;
}

export interface LegacyRequirementRow {
  title: string;
  description: string;
  category: 'functional' | 'non_functional' | 'technical' | 'constraint';
  priority: 'low' | 'medium' | 'high' | 'critical';
}

export interface LegacyTaskRow {
  title: string;
  description?: string | null;
  acceptance_criteria?: string[] | null;
  estimated_effort?: string | null;
}

export interface LegacyChecklistRow {
  label: string;
  category?: string | null;
  is_required?: boolean | null;
}

export function normalizeRequirementsFromRows(
  rows: LegacyRequirementRow[] | undefined
): StructuredBriefPayload['requirements'] {
  return (rows ?? []).map((req) => ({
    title: req.title,
    description: req.description,
    category: req.category,
    priority: req.priority,
  }));
}

export function normalizeDeliverablesFromTaskRows(
  rows: LegacyTaskRow[] | undefined
): StructuredBriefPayload['deliverables'] {
  return (rows ?? []).map((task) => ({
    title: task.title,
    description: task.description?.trim() ? task.description : task.title,
    acceptanceCriteria: Array.isArray(task.acceptance_criteria) ? task.acceptance_criteria : [],
    ...(task.estimated_effort ? { estimatedEffort: task.estimated_effort } : {}),
  }));
}

export function normalizeChecklistFromRows(
  rows: LegacyChecklistRow[] | undefined
): StructuredBriefPayload['checklist'] {
  return (rows ?? []).map((item) => ({
    label: item.label,
    ...(item.category ? { category: item.category } : {}),
    isRequired: item.is_required ?? true,
  }));
}

/**
 * Produces a consistent camelCase StructuredBriefPayload from either stored structured_analysis
 * or legacy Round 2 brief + snake_case child rows.
 */
export function normalizeStructuredAnalysis(
  brief: LegacyBriefRow,
  requirements: LegacyRequirementRow[] = [],
  tasks: LegacyTaskRow[] = [],
  checklist: LegacyChecklistRow[] = []
): StructuredBriefPayload {
  if (brief.structured_analysis) {
    return brief.structured_analysis;
  }

  return {
    title: brief.title,
    summary: brief.summary,
    problemStatement: brief.problem_statement,
    ...(brief.target_audience ? { targetAudience: brief.target_audience } : {}),
    goals: Array.isArray(brief.goals) ? brief.goals : [],
    scope: brief.scope ?? { inScope: [], outOfScope: [] },
    requirements: normalizeRequirementsFromRows(requirements),
    deliverables: normalizeDeliverablesFromTaskRows(tasks),
    checklist: normalizeChecklistFromRows(checklist),
    assumptions: Array.isArray(brief.assumptions) ? brief.assumptions : [],
    openQuestions: Array.isArray(brief.open_questions) ? brief.open_questions : [],
    risks: Array.isArray(brief.risks) ? brief.risks : [],
  };
}
