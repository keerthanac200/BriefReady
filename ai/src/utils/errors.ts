import type { AIErrorCode, SerializedAIError } from "../types/contracts";

/**
 * Base error class for all errors raised internally by the BriefReady AI module.
 */
export class AIModuleError extends Error {
  public readonly code: AIErrorCode;
  public readonly retryable: boolean;
  public readonly statusCodeHint: number;
  public readonly retryAfterMs?: number;
  public readonly details?: Array<{ path: string; message: string }>;

  constructor(params: {
    code: AIErrorCode;
    message: string;
    retryable: boolean;
    statusCodeHint: number;
    retryAfterMs?: number;
    details?: Array<{ path: string; message: string }>;
  }) {
    super(params.message);
    this.name = new.target.name;
    this.code = params.code;
    this.retryable = params.retryable;
    this.statusCodeHint = params.statusCodeHint;
    this.retryAfterMs = params.retryAfterMs;
    this.details = params.details;
  }

  public toSerialized(): SerializedAIError {
    const serialized: SerializedAIError = {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      statusCodeHint: this.statusCodeHint,
    };
    if (this.retryAfterMs !== undefined) {
      serialized.retryAfterMs = this.retryAfterMs;
    }
    if (this.details !== undefined) {
      serialized.details = this.details;
    }
    return serialized;
  }
}

export class AIInputValidationError extends AIModuleError {
  constructor(
    message: string,
    details?: Array<{ path: string; message: string }>
  ) {
    super({
      code: "INVALID_INPUT",
      message,
      retryable: false,
      statusCodeHint: 400,
      details,
    });
  }
}

export class AIConfigurationError extends AIModuleError {
  constructor(message: string) {
    super({
      code: "MISSING_CONFIG",
      message,
      retryable: false,
      statusCodeHint: 500,
    });
  }
}

export class AIUnsafeEnvironmentError extends AIModuleError {
  constructor(
    message = "BriefReady AI module must only execute in a secure server-side Node.js environment."
  ) {
    super({
      code: "UNSAFE_ENVIRONMENT",
      message,
      retryable: false,
      statusCodeHint: 500,
    });
  }
}

export class AIProviderRateLimitError extends AIModuleError {
  constructor(message: string, retryAfterMs?: number) {
    super({
      code: "RATE_LIMITED",
      message,
      retryable: true,
      statusCodeHint: 429,
      retryAfterMs,
    });
  }
}

export class AIProviderTimeoutError extends AIModuleError {
  constructor(message: string) {
    super({
      code: "TIMEOUT",
      message,
      retryable: true,
      statusCodeHint: 504,
    });
  }
}

export class AIStructuredOutputError extends AIModuleError {
  constructor(
    message: string,
    details?: Array<{ path: string; message: string }>
  ) {
    super({
      code: "SCHEMA_VALIDATION_FAILED",
      message,
      retryable: true,
      statusCodeHint: 502,
      details,
    });
  }
}

export class AIProviderError extends AIModuleError {
  constructor(message: string, retryable = false, statusCodeHint = 502) {
    super({
      code: "PROVIDER_ERROR",
      message,
      retryable,
      statusCodeHint,
    });
  }
}

/**
 * Redacts potential API key patterns (Google Gemini AIza... or sk-ant-...) from raw error messages.
 */
export function sanitizeErrorMessage(rawMessage: string): string {
  return rawMessage
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, "[REDACTED_API_KEY]")
    .replace(/sk-ant-[a-zA-Z0-9_-]+/g, "[REDACTED_API_KEY]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED_API_KEY]");
}
