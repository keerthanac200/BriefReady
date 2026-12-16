import type { BriefAnalysis } from "../schemas/analysisSchema";

/**
 * Token usage metrics returned by the Gemini API for cost and quota monitoring.
 */
export interface TokenUsage {
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens?: number;
  totalTokens: number;
}

/**
 * Secure backend-only configuration supplied by Aishwarya's Express server.
 * Never pass or construct this in frontend/browser code.
 */
export interface AIClientConfig {
  /**
   * Google Gemini API key read securely from server environment variables (e.g. process.env.GEMINI_API_KEY).
   */
  apiKey: string;
  /**
   * Optional Gemini model identifier override.
   * Falls back to process.env.GEMINI_MODEL or the default Gemini Flash-Lite model.
   */
  model?: string;
  /**
   * Maximum time in milliseconds to wait for a single Gemini API call (default: 45000).
   */
  timeoutMs?: number;
  /**
   * Maximum number of bounded retries for transient 429/5xx/timeout errors (default: 2).
   */
  maxRetries?: number;
  /**
   * Sampling temperature (default: 0.1 for deterministic extraction).
   */
  temperature?: number;
  /**
   * Maximum output tokens allowed from Gemini (default: 4096).
   */
  maxTokens?: number;
}

/**
 * Optional metadata about the client project request captured by the backend or UI.
 */
export interface ProjectContextInput {
  /** Industry or product domain (e.g., "Healthcare", "E-commerce", "EdTech"). */
  domain?: string;
  /** Name of the client or organization requesting the project. */
  clientName?: string;
  /** Role of the person who wrote the request (e.g., "Founder", "Product Manager"). */
  requesterRole?: string;
  /** Title or name of the project. */
  projectTitle?: string;
}

/**
 * Follow-up answer supplied by the client to refine an earlier analysis.
 */
export interface ClarificationAnswerInput {
  /** Identifier of the clarification question (e.g., "Q-1"). */
  questionId: string;
  /** Text of the original clarification question. */
  question: string;
  /** Client's answer to that question. */
  answer: string;
}

/**
 * Input contract expected by BriefAnalysisService.analyze().
 * Aishwarya's Express controller forwards validated request data in this shape.
 */
export interface AnalyzeBriefInput {
  /** Raw, unstructured client project request text (10 to 15,000 characters). */
  rawRequest: string;
  /** Optional contextual metadata about the requester or industry. */
  projectContext?: ProjectContextInput;
  /** Optional answers to previously generated clarification questions. */
  clarificationAnswers?: ClarificationAnswerInput[];
}

/**
 * Standard machine-readable error codes emitted by the AI module.
 */
export type AIErrorCode =
  | "INVALID_INPUT"
  | "MISSING_CONFIG"
  | "UNSAFE_ENVIRONMENT"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "SCHEMA_VALIDATION_FAILED"
  | "PROVIDER_ERROR";

/**
 * Serialized error payload safe to return from Express routes.
 * Never contains API keys or sensitive provider internals.
 */
export interface SerializedAIError {
  /** Machine-readable error category. */
  code: AIErrorCode;
  /** Safe human-readable description of what went wrong. */
  message: string;
  /** Whether the caller or client can safely retry this request. */
  retryable: boolean;
  /** Recommended HTTP status code for Aishwarya's Express error response. */
  statusCodeHint: number;
  /** Optional backoff delay in milliseconds when rate-limited. */
  retryAfterMs?: number;
  /** Optional structured field validation issues for INVALID_INPUT errors. */
  details?: Array<{ path: string; message: string }>;
}

/**
 * Discriminated union returned by BriefAnalysisService.analyze().
 */
export type AnalyzeBriefResponse =
  | {
      /** Indicates analysis succeeded and `data` conforms to BriefAnalysisSchema. */
      success: true;
      /** Complete structured requirement intelligence & project brief output. */
      data: BriefAnalysis;
    }
  | {
      /** Indicates input validation, provider communication, or schema verification failed. */
      success: false;
      /** Safe, typed error object with an HTTP status code hint. */
      error: SerializedAIError;
    };

/**
 * Reusable AI analysis service contract imported by Aishwarya's Express backend.
 */
export interface IBriefAnalysisService {
  /**
   * Analyzes an unstructured client request and returns a verified, Zod-validated project brief.
   */
  analyze(input: AnalyzeBriefInput): Promise<AnalyzeBriefResponse>;
}

export type {
  BriefAnalysis,
  ClarityScore,
  EvidenceHighlight,
  UnverifiedClaimWarning,
  VerifiedEvidence,
} from "../schemas/analysisSchema";
