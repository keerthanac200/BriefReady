import {
  createBriefAnalysisService,
  type BriefAnalysis,
  type IBriefAnalysisService,
} from '@briefready/ai';
import type {
  AiAnalysisInput,
  AiAnalysisResult,
  AiExtractedRequirement,
  PriorityLevel,
} from '../../types/ai-contract.types';
import { AppError } from '../../utils/app-error';
import { aiAnalysisResultSchema, type DetailedAiAnalyzer } from './ai.interface';

/**
 * In-process adapter connecting Aishwarya's Express backend to Honnushree's @briefready/ai module.
 * Credentials remain strictly server-side via env.GEMINI_API_KEY.
 */
export class GeminiBriefAiAdapter implements DetailedAiAnalyzer {
  private readonly service: IBriefAnalysisService;

  constructor(options: {
    apiKey: string;
    model?: string;
    timeoutMs?: number;
    service?: IBriefAnalysisService;
  }) {
    this.service =
      options.service ??
      createBriefAnalysisService({
        apiKey: options.apiKey,
        model: options.model,
        timeoutMs: options.timeoutMs,
      });
  }

  async analyzeRequest(input: AiAnalysisInput): Promise<AiAnalysisResult> {
    const { analysis } = await this.analyzeWithIntelligence(input);
    return analysis;
  }

  async analyzeWithIntelligence(input: AiAnalysisInput): Promise<{
    analysis: AiAnalysisResult;
    intelligence: BriefAnalysis;
  }> {
     const additionalContext = input.additionalContext?.trim();

    const response = await this.service.analyze({
      rawRequest: additionalContext
        ? `${input.rawRequest}\n\nAdditional context:\n${additionalContext}`
        : input.rawRequest,
      projectContext: {
        domain: input.projectType?.trim().slice(0, 120) || undefined,
        clientName: input.clientName?.trim().slice(0, 120) || undefined,
      projectTitle: input.projectTitle?.trim().slice(0, 120) || undefined,
      },
      ...(input.inputSource ? { inputSource: input.inputSource } : {}),
      ...(input.voiceMetadata ? { voiceMetadata: input.voiceMetadata } : {}),
    });
    if (!response.success) {
      throw new AppError(
        response.error.statusCodeHint,
        response.error.code,
        response.error.message,
        response.error.details ? { issues: response.error.details } : undefined
      );
    }

    const mapped = mapBriefAnalysisToContract(response.data);
    const parsed = aiAnalysisResultSchema.safeParse(mapped);
    if (!parsed.success) {
      throw new AppError(
        502,
        'INVALID_AI_RESPONSE',
        'Mapped AI analysis output did not match the backend BriefReady contract',
        {
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }
      );
    }

    return {
      analysis: parsed.data,
      intelligence: response.data,
    };
  }
}

export function mapBriefAnalysisToContract(data: BriefAnalysis): AiAnalysisResult {
  const { projectBrief } = data;

  const confirmedReqs: AiExtractedRequirement[] = data.requirements.confirmed.map((req) => ({
    title: clampText(req.title, 2, 200, 'Confirmed requirement'),
    description: clampText(req.description, 2, 2000, 'Explicitly requested feature'),
    category: mapRequirementCategory(req.category),
    priority: req.priority,
  }));

  const unclearReqs: AiExtractedRequirement[] = data.requirements.unclear.map((req) => ({
    title: clampText(req.title, 2, 200, 'Unclear requirement'),
    description: clampText(
      `[Needs Clarification] ${req.description} (${req.ambiguityReason})`,
      2,
      2000,
      'Unclear requirement pending client clarification'
    ),
    category: 'constraint',
    priority: 'medium',
  }));

  const goals =
    projectBrief.confirmedFacts.length > 0
      ? projectBrief.confirmedFacts
      : projectBrief.confirmedScope;

  const inScope =
    projectBrief.confirmedScope.length > 0
      ? projectBrief.confirmedScope
      : data.requirements.confirmed.map((r) => r.title);

  const conflictRisks = data.contradictions.map((c) => ({
    description: clampText(
      `[${c.conflictType === 'logical_contradiction' ? 'Contradiction' : 'Potential Conflict'}] ${c.summary}`,
      2,
      1000,
      'Detected requirement conflict'
    ),
    severity: mapConflictSeverity(c.severity),
    mitigation: clampText(c.resolutionNeeded, 1, 1000, 'Clarify with client'),
  }));

  const openRisks = projectBrief.openRisks.map((risk) => ({
    description: clampText(risk, 2, 1000, 'Project risk'),
    severity: 'medium' as PriorityLevel,
  }));

  return {
    title: clampText(projectBrief.title, 2, 200, 'Project Brief'),
    summary: clampText(
      projectBrief.executiveSummary,
      10,
      5000,
      'Structured project brief generated from client request.'
    ),
    problemStatement: clampText(
      projectBrief.problemStatement,
      5,
      5000,
      'Client problem statement pending clarification.'
    ),
    ...(projectBrief.targetUsers.length > 0
      ? { targetAudience: projectBrief.targetUsers.join(', ').slice(0, 1000) }
      : {}),
    goals: goals.filter((g) => g.trim().length > 0),
    scope: {
      inScope: inScope.filter((s) => s.trim().length > 0),
      outOfScope: projectBrief.outOfScopeOrDeferred.filter((s) => s.trim().length > 0),
    },
    requirements: [...confirmedReqs, ...unclearReqs],
    deliverables: data.deliverablesChecklist.map((del) => ({
      title: clampText(del.title, 2, 200, 'Deliverable'),
      description: clampText(del.description, 2, 2000, 'Project deliverable'),
      acceptanceCriteria: del.acceptanceCriteria.filter((c) => c.trim().length > 0),
      estimatedEffort:
        del.basis === 'confirmed_requirement'
          ? 'Confirmed scope'
          : 'AI suggestion (confirm)',
    })),
    checklist: data.deliverablesChecklist.map((del) => ({
      label: clampText(del.title, 2, 300, 'Deliverable item'),
      category: del.phase.slice(0, 100),
      isRequired: del.basis === 'confirmed_requirement',
    })),
    assumptions: projectBrief.aiAssumptionsAndSuggestions.filter((a) => a.trim().length > 0),
    openQuestions: data.clarificationQuestions
      .map((q) => q.question)
      .filter((q) => q.trim().length > 0),
    risks: [...conflictRisks, ...openRisks],
    modelMetadata: {
      provider: 'google-gemini',
      model: data.meta.modelUsed,
      processedAt: data.meta.analyzedAt,
    },
  };
}

function mapRequirementCategory(
  category: BriefAnalysis['requirements']['confirmed'][number]['category']
): AiExtractedRequirement['category'] {
  switch (category) {
    case 'functional':
      return 'functional';
    case 'non_functional':
      return 'non_functional';
    case 'technical':
      return 'technical';
    default:
      return 'constraint';
  }
}

function mapConflictSeverity(
  severity: BriefAnalysis['contradictions'][number]['severity']
): PriorityLevel {
  switch (severity) {
    case 'critical':
      return 'critical';
    case 'moderate':
      return 'high';
    default:
      return 'medium';
  }
}

function clampText(
  value: string,
  minLen: number,
  maxLen: number,
  fallback: string
): string {
  const trimmed = value.trim();
  if (trimmed.length < minLen) {
    return fallback.slice(0, maxLen);
  }
  return trimmed.slice(0, maxLen);
}
