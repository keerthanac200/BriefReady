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
  buildBriefInputFromChatExtraction,
  cleanMessyConversation,
  createMessyChatCleanerService,
  MessyChatCleanerService,
  normalizeConversationInput,
} from "./services/messyChatService";

export {
  BriefVersionComparisonService,
  compareBriefVersions,
  createBriefVersionComparisonService,
  snapshotFromBriefAnalysis,
} from "./services/versionComparisonService";

export {
  buildAnalysisResponseJsonSchema,
  buildGeminiResponseJsonSchema,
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

export {
  verifyChatExtractionEvidence,
  type ChatEvidenceVerificationResult,
} from "./services/chatEvidenceVerifier";

export { calculateClarityScore } from "./services/clarityScorer";

export {
  AnalyzeBriefInputSchema,
  BriefInputSourceSchema,
  ClarificationAnswerSchema,
  ProjectContextSchema,
  VoiceMetadataSchema,
  type ValidatedAnalyzeBriefInput,
} from "./schemas/inputSchema";

export {
  ConversationMessageSchema,
  ConversationSourceTypeSchema,
  MessyChatExtractionSchema,
  MessyChatInputSchema,
  ModelMessyChatExtractionSchema,
  VerifiedChatEvidenceSchema,
  type ModelMessyChatExtraction,
  type ValidatedMessyChatInput,
} from "./schemas/messyChatSchema";

export {
  BriefComparisonSchema,
  BriefVersionSnapshotSchema,
  CompareBriefVersionsInputSchema,
  ModelBriefComparisonSchema,
  type ModelBriefComparison,
  type ValidatedCompareBriefVersionsInput,
} from "./schemas/versionComparisonSchema";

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
  BriefComparison,
  BriefInputSource,
  BriefVersionSnapshot,
  ChatUnverifiedClaimWarning,
  ClarificationAnswerInput,
  CompareBriefVersionsInput,
  CompareBriefVersionsResponse,
  ConversationMessageInput,
  ConversationSourceType,
  IBriefAnalysisService,
  IBriefVersionComparisonService,
  IMessyChatCleanerService,
  MessyChatExtraction,
  MessyChatInput,
  MessyChatResponse,
  ProjectContextInput,
  SerializedAIError,
  TokenUsage,
  VerifiedChatEvidence,
  VoiceMetadataInput,
} from "./types/contracts";
