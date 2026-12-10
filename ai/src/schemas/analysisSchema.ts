import { z } from "zod";

/**
 * Raw evidence citation emitted by the model before deterministic substring verification.
 */
export const RawEvidenceSchema = z.object({
  quote: z
    .string()
    .min(1)
    .describe("Exact verbatim substring copied from <client_request>."),
  contextNote: z
    .string()
    .min(1)
    .describe("Brief explanation of why this quote supports the item."),
});

/**
 * Evidence citation after deterministic substring verification against rawRequest.
 */
export const VerifiedEvidenceSchema = RawEvidenceSchema.extend({
  exactMatch: z.boolean(),
  normalizedMatch: z.boolean(),
  quoteVerified: z.boolean(),
  startIndex: z.number().int().nonnegative().nullable(),
  endIndex: z.number().int().nonnegative().nullable(),
});

export const RequirementCategorySchema = z.enum([
  "functional",
  "non_functional",
  "technical",
  "business",
  "compliance",
]);

export const PriorityLevelSchema = z.enum(["high", "medium", "low"]);

/**
 * Model-level confirmed requirement (must cite at least one raw evidence quote).
 */
export const ModelConfirmedRequirementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  category: RequirementCategorySchema,
  priority: PriorityLevelSchema,
  isExplicitlyStated: z
    .boolean()
    .describe("Must be true only if explicitly stated in the client text."),
  evidence: z.array(RawEvidenceSchema).min(1),
});

/**
 * Final verified confirmed requirement (guaranteed to have at least one verified quote).
 */
export const ConfirmedRequirementSchema = ModelConfirmedRequirementSchema.extend({
  isExplicitlyStated: z.literal(true),
  evidence: z.array(VerifiedEvidenceSchema).min(1),
});

/**
 * Model-level unclear or ambiguous requirement.
 */
export const ModelUnclearRequirementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  ambiguityReason: z.string().min(1),
  assumptionRisk: z.string().min(1),
  evidence: z.array(RawEvidenceSchema),
  relatedQuestionIds: z.array(z.string()),
});

export const UnclearRequirementSchema = ModelUnclearRequirementSchema.extend({
  evidence: z.array(VerifiedEvidenceSchema),
  demotedFromConfirmed: z.boolean().optional(),
});

export const MissingInfoSchema = z.object({
  id: z.string().min(1),
  topic: z.string().min(1),
  category: z.enum([
    "functional",
    "technical",
    "business",
    "timeline",
    "budget",
    "compliance",
    "ux",
  ]),
  impact: z.enum(["blocker", "high", "medium", "low"]),
  whyItMatters: z.string().min(1),
});

export const VaguenessIssueTypeSchema = z.enum([
  "buzzword_analogy",
  "subjective_quality",
  "unquantified_constraint",
  "ambiguous_scope",
  "other",
]);

export const ModelVaguenessFlagSchema = z.object({
  id: z.string().min(1),
  phrase: z.string().min(1),
  evidence: RawEvidenceSchema,
  issueType: VaguenessIssueTypeSchema,
  explanation: z.string().min(1),
  suggestedClarification: z.string().min(1),
});

export const VaguenessFlagSchema = ModelVaguenessFlagSchema.extend({
  evidence: VerifiedEvidenceSchema,
});

export const ModelContradictionStatementSchema = z.object({
  quote: z.string().min(1),
  interpretation: z.string().min(1),
});

export const VerifiedContradictionStatementSchema =
  ModelContradictionStatementSchema.extend({
    exactMatch: z.boolean(),
    normalizedMatch: z.boolean(),
    quoteVerified: z.boolean(),
    startIndex: z.number().int().nonnegative().nullable(),
    endIndex: z.number().int().nonnegative().nullable(),
  });

export const ConflictTypeSchema = z.enum([
  "logical_contradiction",
  "potential_conflict",
]);

export const ModelContradictionSchema = z.object({
  id: z.string().min(1),
  conflictType: ConflictTypeSchema.describe(
    "Use 'logical_contradiction' only when two statements are mutually exclusive; use 'potential_conflict' for resource/timeline/technical tensions."
  ),
  summary: z.string().min(1),
  severity: z.enum(["critical", "moderate", "minor"]),
  statementA: ModelContradictionStatementSchema,
  statementB: ModelContradictionStatementSchema,
  resolutionNeeded: z.string().min(1),
});

export const ContradictionSchema = ModelContradictionSchema.extend({
  statementA: VerifiedContradictionStatementSchema,
  statementB: VerifiedContradictionStatementSchema,
});

export const ClarificationQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  targetAudience: z.enum(["client", "product_owner", "technical_lead"]),
  priority: z.enum(["must_ask", "should_ask", "nice_to_have"]),
  linkedToIds: z.array(z.string()),
  whyAsking: z.string().min(1),
});

export const ProjectBriefSchema = z.object({
  title: z.string().min(1),
  executiveSummary: z.string().min(1),
  problemStatement: z.string().min(1),
  targetUsers: z.array(z.string()),
  confirmedFacts: z
    .array(z.string())
    .describe("Only facts explicitly stated by the client."),
  aiAssumptionsAndSuggestions: z
    .array(z.string())
    .describe("AI suggestions or assumptions, clearly distinct from client facts."),
  confirmedScope: z.array(z.string()),
  outOfScopeOrDeferred: z.array(z.string()),
  constraints: z.object({
    timeline: z.string().nullable(),
    budget: z.string().nullable(),
    technical: z.array(z.string()),
  }),
  openRisks: z.array(z.string()),
});

export const DeliverableBasisSchema = z.enum([
  "confirmed_requirement",
  "ai_suggestion_pending_confirmation",
]);

export const DeliverableItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  phase: z.string().min(1),
  basis: DeliverableBasisSchema,
  description: z.string().min(1),
  acceptanceCriteria: z.array(z.string()),
  linkedRequirementIds: z.array(z.string()),
});

export const ToolkitAlternativeSchema = z.object({
  name: z.string().min(1),
  whenToChoose: z.string().min(1),
});

export const ModelToolkitRecommendationSchema = z.object({
  category: z.string().min(1),
  recommendedTool: z.string().min(1),
  reason: z.string().min(1),
  fitBasedOnQuotes: z.array(z.string()),
  alternatives: z.array(ToolkitAlternativeSchema),
});

export const ToolkitRecommendationSchema = ModelToolkitRecommendationSchema.extend({
  suggestionNotice: z.literal("AI recommendation — confirm with client/team"),
  verifiedFitQuotes: z.array(VerifiedEvidenceSchema),
});

/**
 * Schema sent to Gemini for structured JSON extraction.
 * Deterministic fields (meta, quote verification, clarityScore, highlights) are computed in TypeScript.
 */
export const ModelBriefAnalysisSchema = z.object({
  requirements: z.object({
    confirmed: z.array(ModelConfirmedRequirementSchema),
    unclear: z.array(ModelUnclearRequirementSchema),
  }),
  missingInformation: z.array(MissingInfoSchema),
  vaguenessFlags: z.array(ModelVaguenessFlagSchema),
  contradictions: z.array(ModelContradictionSchema),
  clarificationQuestions: z.array(ClarificationQuestionSchema),
  projectBrief: ProjectBriefSchema,
  deliverablesChecklist: z.array(DeliverableItemSchema),
  toolkitRecommendations: z.array(ModelToolkitRecommendationSchema),
});

export const EvidenceHighlightSchema = z.object({
  quote: z.string().min(1),
  exactMatch: z.boolean(),
  normalizedMatch: z.boolean(),
  quoteVerified: z.literal(true),
  startIndex: z.number().int().nonnegative(),
  endIndex: z.number().int().nonnegative(),
  tagType: z.enum(["confirmed", "unclear", "vagueness", "contradiction"]),
  targetId: z.string().min(1),
  label: z.string().min(1),
});

export const UnverifiedClaimWarningSchema = z.object({
  sourceId: z.string().min(1),
  sourceType: z.enum([
    "confirmed_requirement",
    "unclear_requirement",
    "vagueness_flag",
    "contradiction",
    "toolkit_recommendation",
  ]),
  quote: z.string(),
  reason: z.string().min(1),
});

export const ClarityScoreSchema = z.object({
  isSupportingMetric: z.literal(true),
  overallScore: z.number().int().min(0).max(100),
  rating: z.enum(["poor", "fair", "good", "ready"]),
  summary: z.string().min(1),
  dimensions: z.object({
    goalSpecificity: z.number().int().min(0).max(20),
    functionalCompleteness: z.number().int().min(0).max(20),
    technicalConstraints: z.number().int().min(0).max(20),
    deliveryConstraints: z.number().int().min(0).max(20),
    internalConsistency: z.number().int().min(0).max(20),
  }),
});

export const TokenUsageSchema = z.object({
  promptTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  thoughtsTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative(),
});

export const AnalysisMetaSchema = z.object({
  analysisId: z.string().min(1),
  analyzedAt: z.string().min(1),
  modelUsed: z.string().min(1),
  inputWordCount: z.number().int().nonnegative(),
  totalQuotesChecked: z.number().int().nonnegative(),
  verifiedQuotesCount: z.number().int().nonnegative(),
  verifiedQuoteRate: z.number().min(0).max(1),
  tokenUsage: TokenUsageSchema.optional(),
});

/**
 * Full validated output schema returned by BriefAnalysisService.analyze().
 */
export const BriefAnalysisSchema = z.object({
  meta: AnalysisMetaSchema,
  requirements: z.object({
    confirmed: z.array(ConfirmedRequirementSchema),
    unclear: z.array(UnclearRequirementSchema),
  }),
  missingInformation: z.array(MissingInfoSchema),
  vaguenessFlags: z.array(VaguenessFlagSchema),
  contradictions: z.array(ContradictionSchema),
  clarificationQuestions: z.array(ClarificationQuestionSchema),
  projectBrief: ProjectBriefSchema,
  deliverablesChecklist: z.array(DeliverableItemSchema),
  toolkitRecommendations: z.array(ToolkitRecommendationSchema),
  evidenceHighlights: z.array(EvidenceHighlightSchema),
  unverifiedClaimWarnings: z.array(UnverifiedClaimWarningSchema),
  clarityScore: ClarityScoreSchema,
});

export type ModelBriefAnalysis = z.infer<typeof ModelBriefAnalysisSchema>;
export type BriefAnalysis = z.infer<typeof BriefAnalysisSchema>;
export type VerifiedEvidence = z.infer<typeof VerifiedEvidenceSchema>;
export type ClarityScore = z.infer<typeof ClarityScoreSchema>;
export type EvidenceHighlight = z.infer<typeof EvidenceHighlightSchema>;
export type UnverifiedClaimWarning = z.infer<typeof UnverifiedClaimWarningSchema>;
