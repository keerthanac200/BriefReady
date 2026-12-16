/**
 * @briefready/ai — Public Entry Point
 *
 * Isolated requirement intelligence and project brief analysis module powered by Google Gemini.
 * Imported exclusively by Aishwarya's server-side Express backend.
 */

export {
  analyzeBriefRequest,
  BriefAnalysisService,
  createBriefAnalysisService,
} from "./services/analyzerService";

export {
  buildAnalysisResponseJsonSchema,
  GeminiClient,
  type GenAIModelsAdapter,
  type GeminiCompletionParams,
  type GeminiGenerationResult,
  type IGeminiClient,
} from "./client/geminiClient";

export {
  assertServerEnvironment,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_MAX_OUTPUT_TOKENS,
  DEFAULT_MAX_RETRIES,
  DEFAULT_TEMPERATURE,
  DEFAULT_TIMEOUT_MS,
  resolveGeminiConfig,
  type ResolvedGeminiConfig,
} from "./config/geminiConfig";

export {
  verifyAnalysisEvidence,
  verifyQuoteAgainstSource,
  type EvidenceVerificationResult,
  type QuoteMatchResult,
} from "./services/evidenceVerifier";

export { calculateClarityScore } from "./services/clarityScorer";

export {
  AnalyzeBriefInputSchema,
  ClarificationAnswerSchema,
  ProjectContextSchema,
  type ValidatedAnalyzeBriefInput,
} from "./schemas/inputSchema";

export {
  BriefAnalysisSchema,
  ClarityScoreSchema,
  ModelBriefAnalysisSchema,
  TokenUsageSchema,
  VerifiedEvidenceSchema,
  type BriefAnalysis,
  type ClarityScore,
  type EvidenceHighlight,
  type ModelBriefAnalysis,
  type UnverifiedClaimWarning,
  type VerifiedEvidence,
} from "./schemas/analysisSchema";

export {
  AIConfigurationError,
  AIInputValidationError,
  AIModuleError,
  AIProviderError,
  AIProviderRateLimitError,
  AIProviderTimeoutError,
  AIStructuredOutputError,
  AIUnsafeEnvironmentError,
} from "./utils/errors";

export type {
  AIClientConfig,
  AIErrorCode,
  AnalyzeBriefInput,
  AnalyzeBriefResponse,
  ClarificationAnswerInput,
  IBriefAnalysisService,
  ProjectContextInput,
  SerializedAIError,
  TokenUsage,
} from "./types/contracts";
