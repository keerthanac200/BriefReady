import { buildMockAnalysis } from '@/data/mockAnalysis';
import { ApiError, apiRequest, sanitizeOptionalMetadata } from '@/services/apiClient';
import type {
  AnalysisResult,
  ClarificationQuestion,
  DeliverableItem,
  HighlightSpan,
  PriorityLevel,
  RequirementItem,
  TechRecommendation,
  VaguenessIndicator,
} from '@/types/brief';
import type {
  BriefInputSource,
  VoiceAnalysisMetadata,
} from '@/types/voice';

export const MIN_ANALYZE_REQUEST_LENGTH = 20;
export const MAX_ANALYZE_REQUEST_LENGTH = 15000;
export const MAX_ADDITIONAL_CONTEXT_LENGTH = 5000;
export const ADDITIONAL_CONTEXT_SEPARATOR = '\n\nAdditional context:\n';

export function getCombinedAnalyzeLength(
  rawRequest: string,
  additionalContext?: string
): number {
  const trimmedRequest = rawRequest.trim();
  if (!trimmedRequest) return 0;
  const trimmedContext = additionalContext?.trim();
  if (!trimmedContext) return trimmedRequest.length;
  return (
    trimmedRequest.length +
    ADDITIONAL_CONTEXT_SEPARATOR.length +
    trimmedContext.length
  );
}

export function getMaxRawRequestLengthForContext(
  additionalContext?: string
): number {
  const trimmedContext = additionalContext?.trim();
  if (!trimmedContext) return MAX_ANALYZE_REQUEST_LENGTH;
  return Math.max(
    0,
    MAX_ANALYZE_REQUEST_LENGTH -
      ADDITIONAL_CONTEXT_SEPARATOR.length -
      trimmedContext.length
  );
}

export function buildAnalyzeLimitMessage(
  rawRequest: string,
  additionalContext?: string,
  subjectLabel = 'Project request'
): string {
  const trimmedRequest = rawRequest.trim();
  const trimmedContext = additionalContext?.trim();
  const combinedLength = getCombinedAnalyzeLength(trimmedRequest, trimmedContext);
  if (!trimmedContext) {
    return `${subjectLabel} exceeds the ${MAX_ANALYZE_REQUEST_LENGTH.toLocaleString()}-character limit (${trimmedRequest.length.toLocaleString()} characters). Please shorten it before analyzing.`;
  }
  if (trimmedContext.length > MAX_ADDITIONAL_CONTEXT_LENGTH) {
    return `Additional context exceeds the ${MAX_ADDITIONAL_CONTEXT_LENGTH.toLocaleString()}-character limit (${trimmedContext.length.toLocaleString()} characters). Please shorten it before analyzing.`;
  }
  const maxRawLength = getMaxRawRequestLengthForContext(trimmedContext);
  const overBy = combinedLength - MAX_ANALYZE_REQUEST_LENGTH;
  return `${subjectLabel} plus additional context reaches ${combinedLength.toLocaleString()} characters, exceeding the ${MAX_ANALYZE_REQUEST_LENGTH.toLocaleString()}-character limit by ${overBy.toLocaleString()} characters (max ${maxRawLength.toLocaleString()} request characters with this context). Please shorten it before analyzing.`;
}

const HIGHLIGHT_CATEGORY_MAP: Record<
  BackendBriefIntelligence['evidenceHighlights'][number]['tagType'],
  HighlightSpan['category']
> = {
  confirmed: 'confirmed',
  unclear: 'unclear',
  vagueness: 'vagueness',
  contradiction: 'contradiction',
};

interface BackendEvidenceItem {
  quote: string;
  quoteVerified?: boolean;
  contextNote?: string;
}

interface BackendBriefIntelligence {
  meta: {
    analysisId: string;
    analyzedAt: string;
    modelUsed: string;
    verifiedQuoteRate: number;
  };
  requirements: {
    confirmed: Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      priority: PriorityLevel;
      evidence: BackendEvidenceItem[];
    }>;
    unclear: Array<{
      id: string;
      title: string;
      description: string;
      ambiguityReason: string;
      evidence: BackendEvidenceItem[];
      demotedFromConfirmed?: boolean;
    }>;
  };
  missingInformation: Array<{
    id: string;
    topic: string;
    category: string;
    impact: 'blocker' | 'high' | 'medium' | 'low';
    whyItMatters: string;
  }>;
  vaguenessFlags: Array<{
    id: string;
    phrase: string;
    explanation: string;
    suggestedClarification: string;
  }>;
  contradictions: Array<{
    id: string;
    conflictType: 'logical_contradiction' | 'potential_conflict';
    summary: string;
    severity: 'critical' | 'moderate' | 'minor';
    statementA: { quote: string };
    statementB: { quote: string };
    resolutionNeeded: string;
  }>;
  clarificationQuestions: Array<{
    id: string;
    question: string;
    targetAudience: string;
    priority: 'must_ask' | 'should_ask' | 'nice_to_have';
    whyAsking: string;
  }>;
  projectBrief: {
    title: string;
    executiveSummary: string;
    confirmedFacts: string[];
    aiAssumptionsAndSuggestions: string[];
    confirmedScope: string[];
    outOfScopeOrDeferred: string[];
    constraints: {
      timeline: string | null;
      budget: string | null;
      technical: string[];
    };
    openRisks: string[];
  };
  deliverablesChecklist: Array<{
    id: string;
    title: string;
    phase: string;
    basis: 'confirmed_requirement' | 'ai_suggestion_pending_confirmation';
  }>;
  toolkitRecommendations: Array<{
    category: string;
    recommendedTool: string;
    reason: string;
    alternatives: Array<{ name: string; whenToChoose: string }>;
  }>;
  evidenceHighlights: Array<{
    quote: string;
    quoteVerified: boolean;
    tagType: 'confirmed' | 'unclear' | 'vagueness' | 'contradiction';
    targetId: string;
    label: string;
  }>;
  unverifiedClaimWarnings: Array<{
    sourceId: string;
    quote: string;
    reason: string;
  }>;
  clarityScore: {
    overallScore: number;
    rating: string;
    summary: string;
  };
}

interface BackendContractAnalysis {
  title: string;
  summary: string;
  problemStatement: string;
  targetAudience?: string;
  goals: string[];
  scope: { inScope: string[]; outOfScope: string[] };
  requirements: Array<{
    title: string;
    description: string;
    category: string;
    priority: 'low' | 'medium' | 'high' | 'critical';
  }>;
  deliverables: Array<{
    title: string;
    description?: string;
    acceptanceCriteria?: string[];
    estimatedEffort?: string;
  }>;
  checklist?: Array<{
    label: string;
    category?: string;
    isRequired?: boolean;
  }>;
  assumptions: string[];
  openQuestions: string[];
  risks: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }>;
  modelMetadata?: {
    provider: string;
    model?: string;
    processedAt: string;
  };
}

interface BackendAnalyzeData {
  analysis: BackendContractAnalysis;
  intelligence?: BackendBriefIntelligence;
  saved?: boolean;
  projectId?: string;
  briefId?: string;
}

export interface AnalyzeRequestOptions {
  projectTitle?: string;
  clientName?: string;
  projectType?: string;
  additionalContext?: string;
  inputSource?: BriefInputSource;
  voiceMetadata?: VoiceAnalysisMetadata;
  /** Internal UI baseline to recompute wasTranscriptEdited if edited in Request Editor. */
  voiceTranscriptBaseline?: string | null;
}

/**
 * Frontend analysis service boundary.
 * Calls POST /api/briefs/analyze (optionalAuth) with save: false for normal analysis.
 */
export async function analyzeProjectRequest(
  rawRequest: string,
  sampleId: string | null,
  options: AnalyzeRequestOptions = {}
): Promise<AnalysisResult> {
  const trimmedRequest = rawRequest.trim();
  const trimmedContext = options.additionalContext?.trim();

  if (trimmedRequest.length < MIN_ANALYZE_REQUEST_LENGTH) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `Please provide at least ${MIN_ANALYZE_REQUEST_LENGTH} characters of project context so BriefReady can extract meaningful requirements.`
    );
  }

  if (
    (trimmedContext && trimmedContext.length > MAX_ADDITIONAL_CONTEXT_LENGTH) ||
    getCombinedAnalyzeLength(trimmedRequest, trimmedContext) > MAX_ANALYZE_REQUEST_LENGTH
  ) {
    throw new ApiError(
      400,
      'AI_INPUT_VALIDATION_ERROR',
      buildAnalyzeLimitMessage(trimmedRequest, trimmedContext)
    );
  }

  if (import.meta.env.VITE_USE_MOCK_ANALYSIS === 'true') {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return buildMockAnalysis(trimmedRequest, sampleId ?? null);
  }

  const requestBody: Record<string, unknown> = {
    rawRequest: trimmedRequest,
    save: false,
    inputSource: options.inputSource ?? 'text',
  };
  const projectTitle = sanitizeOptionalMetadata(options.projectTitle, 160);
  const clientName = sanitizeOptionalMetadata(options.clientName, 120);
  const projectType = sanitizeOptionalMetadata(options.projectType, 80);

  if (projectTitle) requestBody.projectTitle = projectTitle;
  if (clientName) requestBody.clientName = clientName;
  if (projectType) requestBody.projectType = projectType;
  if (trimmedContext) {
    requestBody.additionalContext = trimmedContext;
  }
  if (requestBody.inputSource === 'voice_transcript' && options.voiceMetadata) {
    const sanitizedVoiceMeta: VoiceAnalysisMetadata = {};
    if (typeof options.voiceMetadata.wasTranscriptEdited === 'boolean') {
      sanitizedVoiceMeta.wasTranscriptEdited = options.voiceMetadata.wasTranscriptEdited;
    }
    const normalizedLang = sanitizeOptionalMetadata(options.voiceMetadata.language, 20);
    if (normalizedLang) {
      sanitizedVoiceMeta.language = normalizedLang;
    }
    if (
      typeof options.voiceMetadata.durationSeconds === 'number' &&
      Number.isFinite(options.voiceMetadata.durationSeconds) &&
      options.voiceMetadata.durationSeconds >= 0 &&
      options.voiceMetadata.durationSeconds <= 7200
    ) {
      sanitizedVoiceMeta.durationSeconds = options.voiceMetadata.durationSeconds;
    }
    if (Object.keys(sanitizedVoiceMeta).length > 0) {
      requestBody.voiceMetadata = sanitizedVoiceMeta;
    }
  }

  const { data } = await apiRequest<BackendAnalyzeData>('/api/briefs/analyze', {
    method: 'POST',
    auth: 'optional',
    body: JSON.stringify(requestBody),
  });

  const { analysis, intelligence } = data;
  if (intelligence) {
    return mapIntelligenceToUiResult(trimmedRequest, sampleId, intelligence, analysis);
  }

  return mapContractFallbackToUiResult(trimmedRequest, sampleId, analysis);
}

function mapIntelligenceToUiResult(
  originalRequest: string,
  sampleId: string | null,
  intel: BackendBriefIntelligence,
  analysisContract?: BackendContractAnalysis
): AnalysisResult {
  const confirmedRequirements: RequirementItem[] = intel.requirements.confirmed.map((req) => ({
    id: req.id,
    title: req.title,
    description: req.description,
    tag: formatTag(req.category),
    supportingQuote: req.evidence.find((e) => e.quoteVerified !== false)?.quote,
    impact: req.priority,
  }));

  const unclearRequirements: RequirementItem[] = intel.requirements.unclear.map((req) => ({
    id: req.id,
    title: req.title,
    description: req.description,
    tag: req.demotedFromConfirmed ? 'Unverified Quote' : 'Needs Clarification',
    supportingQuote: req.evidence.find((e) => e.quoteVerified !== false)?.quote,
    reason: req.ambiguityReason,
    impact: 'medium',
  }));

  const missingInformation: RequirementItem[] = intel.missingInformation.map((item) => ({
    id: item.id,
    title: item.topic,
    description: item.whyItMatters,
    tag: formatTag(item.category),
    impact: item.impact === 'blocker' || item.impact === 'high' ? 'high' : item.impact,
  }));

  const highlights: HighlightSpan[] = intel.evidenceHighlights
    .filter((h) => h.quoteVerified)
    .map((h, index) => ({
      id: `${h.targetId}-${index}`,
      quote: h.quote,
      category: HIGHLIGHT_CATEGORY_MAP[h.tagType] ?? 'unclear',
      label: h.label,
      note: 'Verified verbatim quote from original client request.',
    }));

  const vaguenessIndicators: VaguenessIndicator[] = [
    ...intel.vaguenessFlags.map((flag) => ({
      id: flag.id,
      type: 'vagueness' as const,
      phrase: flag.phrase,
      explanation: flag.explanation,
      severity: 'medium' as PriorityLevel,
      recommendation: flag.suggestedClarification,
    })),
    ...intel.contradictions.map((conflict) => ({
      id: conflict.id,
      type: 'contradiction' as const,
      phrase: `"${conflict.statementA.quote}" vs "${conflict.statementB.quote}"`,
      explanation: `${
        conflict.conflictType === 'logical_contradiction'
          ? 'Logical contradiction'
          : 'Potential conflict'
      }: ${conflict.summary}`,
      severity:
        conflict.severity === 'critical'
          ? ('high' as PriorityLevel)
          : conflict.severity === 'moderate'
            ? ('medium' as PriorityLevel)
            : ('low' as PriorityLevel),
      recommendation: conflict.resolutionNeeded,
    })),
  ];

  const deliverables: DeliverableItem[] = intel.deliverablesChecklist.map((del) => ({
    id: del.id,
    title: del.title,
    phase: normalizePhase(del.phase),
    completed: false,
    effort:
      del.basis === 'confirmed_requirement'
        ? 'Confirmed scope'
        : 'AI suggestion (confirm)',
  }));

  const clarificationQuestions: ClarificationQuestion[] =
    intel.clarificationQuestions.map((q) => ({
      id: q.id,
      question: q.question,
      priority:
        q.priority === 'must_ask'
          ? 'high'
          : q.priority === 'should_ask'
            ? 'medium'
            : 'low',
      topic: formatTag(q.targetAudience),
      rationale: q.whyAsking,
      resolved: false,
    }));

  const techRecommendations: TechRecommendation[] =
    intel.toolkitRecommendations.map((rec, index) => ({
      id: `tech-${index + 1}`,
      layer: rec.category,
      tool: rec.recommendedTool,
      reason: rec.reason,
      alternatives: rec.alternatives.map((alt) =>
        alt.whenToChoose ? `${alt.name} (${alt.whenToChoose})` : alt.name
      ),
    }));

  const { projectBrief } = intel;
  const scopeParts: string[] = [];
  if (projectBrief.confirmedScope.length > 0) {
    scopeParts.push(`Confirmed Scope:\n• ${projectBrief.confirmedScope.join('\n• ')}`);
  }
  if (projectBrief.outOfScopeOrDeferred.length > 0) {
    scopeParts.push(
      `Out of Scope / Deferred:\n• ${projectBrief.outOfScopeOrDeferred.join('\n• ')}`
    );
  }

  const constraintLines: string[] = [];
  constraintLines.push(
    `Timeline: ${projectBrief.constraints.timeline ?? 'Not specified by client'}`
  );
  constraintLines.push(
    `Budget: ${projectBrief.constraints.budget ?? 'Not specified by client'}`
  );
  if (projectBrief.constraints.technical.length > 0) {
    constraintLines.push(
      `Technical Constraints: ${projectBrief.constraints.technical.join(', ')}`
    );
  }

  const nextStepParts: string[] = [];
  if (projectBrief.aiAssumptionsAndSuggestions.length > 0) {
    nextStepParts.push(
      `AI Assumptions & Suggestions (Unconfirmed):\n• ${projectBrief.aiAssumptionsAndSuggestions.join('\n• ')}`
    );
  }
  if (projectBrief.openRisks.length > 0) {
    nextStepParts.push(`Open Risks:\n• ${projectBrief.openRisks.join('\n• ')}`);
  }

  return {
    id: intel.meta.analysisId,
    sourceLabel: sampleId ? `Sample: ${sampleId}` : 'Live Gemini Analysis',
    analyzedAt: formatTimestamp(intel.meta.analyzedAt),
    confidenceScore: intel.clarityScore.overallScore,
    originalRequest,
    confirmedRequirements,
    unclearRequirements,
    missingInformation,
    highlights,
    vaguenessIndicators,
    deliverables,
    clarificationQuestions,
    techRecommendations,
    brief: {
      projectTitle: projectBrief.title,
      executiveSummary: projectBrief.executiveSummary,
      scopeOverview:
        scopeParts.join('\n\n') || 'No confirmed scope items extracted yet.',
      timelineAndBudget: constraintLines.join('\n'),
      nextSteps:
        nextStepParts.join('\n\n') || 'Confirm open clarification questions with the client.',
    },
    isMockPreview: false,
    modelUsed: intel.meta.modelUsed ?? analysisContract?.modelMetadata?.model,
    verifiedQuoteRate: intel.meta.verifiedQuoteRate,
    unverifiedWarningsCount: intel.unverifiedClaimWarnings.length,
  };
}

function mapContractFallbackToUiResult(
  originalRequest: string,
  sampleId: string | null,
  analysis: BackendContractAnalysis
): AnalysisResult {
  const scopeParts: string[] = [];
  if (analysis.scope.inScope.length > 0) {
    scopeParts.push(`Confirmed Scope:\n• ${analysis.scope.inScope.join('\n• ')}`);
  }
  if (analysis.scope.outOfScope.length > 0) {
    scopeParts.push(`Out of Scope:\n• ${analysis.scope.outOfScope.join('\n• ')}`);
  }

  const nextStepParts: string[] = [];
  if (analysis.assumptions.length > 0) {
    nextStepParts.push(`Assumptions:\n• ${analysis.assumptions.join('\n• ')}`);
  }
  if (analysis.risks.length > 0) {
    nextStepParts.push(
      `Risks:\n• ${analysis.risks.map((r) => `${r.description} (${r.severity})`).join('\n• ')}`
    );
  }

  return {
    id: `analysis-${Date.now()}`,
    sourceLabel: sampleId ? `Sample: ${sampleId}` : 'Live AI Analysis',
    analyzedAt: formatTimestamp(
      analysis.modelMetadata?.processedAt ?? new Date().toISOString()
    ),
    confidenceScore: null,
    originalRequest,
    confirmedRequirements: analysis.requirements.map((req, index) => ({
      id: `req-${index + 1}`,
      title: req.title,
      description: req.description,
      tag: formatTag(req.category),
      impact: req.priority === 'critical' ? 'high' : req.priority,
    })),
    unclearRequirements: [],
    missingInformation: [],
    highlights: [],
    vaguenessIndicators: analysis.risks.map((risk, index) => ({
      id: `risk-${index + 1}`,
      type: 'vagueness' as const,
      phrase: risk.description,
      explanation: risk.description,
      severity: risk.severity === 'critical' ? 'high' : risk.severity,
      recommendation: risk.mitigation ?? 'Confirm mitigation with client.',
    })),
    deliverables: analysis.deliverables.map((del, index) => ({
      id: `del-${index + 1}`,
      title: del.title,
      phase: 'Engineering',
      completed: false,
      effort: del.estimatedEffort ?? 'TBD',
    })),
    clarificationQuestions: analysis.openQuestions.map((q, index) => ({
      id: `q-${index + 1}`,
      question: q,
      priority: 'medium',
      topic: 'Client Clarification',
      rationale: 'Identified as an open question during analysis.',
      resolved: false,
    })),
    techRecommendations: [],
    brief: {
      projectTitle: analysis.title,
      executiveSummary: analysis.summary,
      scopeOverview: scopeParts.join('\n\n') || analysis.problemStatement,
      timelineAndBudget: analysis.problemStatement || 'Not specified',
      nextSteps: nextStepParts.join('\n\n') || 'Confirm open questions with the client.',
    },
    isMockPreview: false,
    modelUsed: analysis.modelMetadata?.model,
  };
}

function normalizePhase(phase: string): DeliverableItem['phase'] {
  const lower = phase.toLowerCase();
  if (lower.includes('discover') || lower.includes('align') || lower.includes('phase 0')) {
    return 'Discovery';
  }
  if (lower.includes('design') || lower.includes('ux')) {
    return 'Design';
  }
  if (lower.includes('qa') || lower.includes('test') || lower.includes('launch')) {
    return 'QA & Launch';
  }
  return 'Engineering';
}

function formatTag(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString();
}
