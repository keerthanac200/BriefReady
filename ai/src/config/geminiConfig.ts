import type { AIClientConfig } from "../types/contracts";
import {
  AIConfigurationError,
  AIUnsafeEnvironmentError,
} from "../utils/errors";

/**
 * Default affordable Gemini Flash-Lite model (active recommended Flash-Lite tier).
 * Override anytime via GEMINI_MODEL in backend environment configuration.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_TIMEOUT_MS = 45_000;
export const DEFAULT_MAX_RETRIES = 2;
export const DEFAULT_TEMPERATURE = 0.1;
export const DEFAULT_MAX_OUTPUT_TOKENS = 4096;

export interface ResolvedGeminiConfig {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  readonly temperature: number;
  readonly maxTokens: number;
}

/**
 * Ensures the AI module executes strictly on the server (Node.js) and never in a browser runtime.
 */
export function assertServerEnvironment(): void {
  const globalObj = globalThis as Record<string, unknown>;
  if (
    typeof globalObj.window !== "undefined" &&
    typeof globalObj.document !== "undefined"
  ) {
    throw new AIUnsafeEnvironmentError();
  }
}

/**
 * Validates and normalizes backend-supplied Gemini API configuration.
 * Credentials are read from backend config or process.env.GEMINI_API_KEY and never exposed.
 */
export function resolveGeminiConfig(
  config?: Partial<AIClientConfig>
): ResolvedGeminiConfig {
  assertServerEnvironment();

  const apiKey = (config?.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new AIConfigurationError(
      "Missing Gemini API credentials. Supply apiKey via backend configuration or GEMINI_API_KEY."
    );
  }

  const model =
    (config?.model ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim() ||
    DEFAULT_GEMINI_MODEL;

  const timeoutMs = clampNumber(
    config?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    1_000,
    120_000
  );
  const maxRetries = Math.round(
    clampNumber(config?.maxRetries ?? DEFAULT_MAX_RETRIES, 0, 4)
  );
  const temperature = clampNumber(
    config?.temperature ?? DEFAULT_TEMPERATURE,
    0,
    1
  );
  const maxTokens = Math.round(
    clampNumber(config?.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS, 512, 8192)
  );

  return {
    apiKey,
    model,
    timeoutMs,
    maxRetries,
    temperature,
    maxTokens,
  };
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}
