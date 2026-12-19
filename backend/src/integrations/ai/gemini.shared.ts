import { ApiError, GoogleGenAI } from '@google/genai';
import { z, type ZodType } from 'zod';
import { AppError } from '../../utils/app-error';

export function createGeminiClient(options: {
  apiKey: string;
  timeoutMs: number;
  apiVersion?: 'v1' | 'v1beta';
}): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: options.apiKey,
    httpOptions: {
      timeout: options.timeoutMs,
      ...(options.apiVersion ? { apiVersion: options.apiVersion } : {}),
    },
  });
}

/**
 * Converts a Zod v4 schema into a Gemini-compatible JSON Schema object.
 * Strips unsupported JSON Schema keywords ($schema, minLength, maxLength, additionalProperties, default).
 */
export function buildGeminiResponseSchema(schema: ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>;
  return sanitizeJsonSchemaForGemini(raw) as Record<string, unknown>;
}

function sanitizeJsonSchemaForGemini(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(sanitizeJsonSchemaForGemini);
  }
  if (node && typeof node === 'object') {
    const record = node as Record<string, unknown>;
    const cleaned: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(record)) {
      if (
        key === '$schema' ||
        key === 'minLength' ||
        key === 'maxLength' ||
        key === 'additionalProperties' ||
        key === 'default'
      ) {
        continue;
      }
      if (key === 'type' && Array.isArray(value)) {
        cleaned.anyOf = value.map((t) => ({ type: t }));
        continue;
      }
      cleaned[key] = sanitizeJsonSchemaForGemini(value);
    }

    return cleaned;
  }
  return node;
}

/**
 * Strips null bytes and unsafe ASCII control characters (preserving tabs and newlines),
 * and neutralizes delimiter tag breakouts to protect against prompt injection.
 */
export function sanitizeUntrustedText(rawText: string): string {
  return rawText
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

/**
 * Wraps untrusted user-supplied text inside explicit boundary tags, escaping any closing tag.
 */
export function wrapUntrustedBlock(tagName: string, content: string): string {
  const sanitized = sanitizeUntrustedText(content);
  const safeContent = sanitized.replace(
    new RegExp(`</?${tagName}>`, 'gi'),
    `[escaped_${tagName}_tag]`
  );
  return `<${tagName}>\n${safeContent}\n</${tagName}>`;
}

/**
 * Extracts and parses a JSON object from a Gemini text response (handles fenced code blocks).
 */
export function parseGeminiJsonResponse(
  rawText: string | null | undefined,
  status?: string
): unknown {
  if (!rawText || !rawText.trim()) {
    throw new AppError(502, 'INVALID_AI_RESPONSE', 'Gemini returned an empty response');
  }

  const trimmed = rawText.trim();
  const candidates: string[] = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try next candidate
    }
  }

  if (status === 'incomplete') {
    throw new AppError(
      502,
      'INVALID_AI_RESPONSE',
      'Gemini response was truncated before completing valid JSON output'
    );
  }

  throw new AppError(502, 'INVALID_AI_RESPONSE', 'Gemini response was not valid JSON');
}

/**
 * Sanitizes provider error messages so API keys or secrets can never leak.
 */
export function sanitizeAiErrorMessage(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/key=[0-9A-Za-z\-_]+/gi, 'key=[REDACTED]')
    .trim();
}

function getTransientStatus(error: unknown): number | null {
  if (error instanceof ApiError && typeof error.status === 'number') {
    return error.status;
  }
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number') {
      return status;
    }
  }
  return null;
}

function isRetryableGeminiError(error: unknown): boolean {
  const status = getTransientStatus(error);
  if (status === 429 || status === 500 || status === 502 || status === 503) {
    return true;
  }
  if (error instanceof AppError) {
    return error.statusCode === 429 || error.statusCode === 502 || error.statusCode === 503;
  }
  return false;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes a Gemini SDK call with bounded exponential backoff retries for transient 429/5xx failures.
 * Never retries 400, 401/403, 422, or timeout errors.
 */
export async function withGeminiRetries<T>(
  operation: () => Promise<T>,
  options: {
    context: string;
    maxRetries?: number;
    baseDelayMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
  }
): Promise<T> {
  const maxRetries = Math.max(0, Math.min(options.maxRetries ?? 2, 3));
  const baseDelayMs = options.baseDelayMs ?? 400;
  const sleep = options.sleepFn ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries && isRetryableGeminiError(error)) {
        const jitter = Math.floor(Math.random() * 150);
        const delayMs = baseDelayMs * Math.pow(2, attempt) + jitter;
        await sleep(delayMs);
        continue;
      }
      throw mapGeminiError(error, options.context);
    }
  }

  throw mapGeminiError(lastError, options.context);
}

/**
 * Maps Gemini SDK / network / timeout errors into operational AppErrors.
 */
export function mapGeminiError(error: unknown, context = 'AI request'): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof ApiError) {
    const status = typeof error.status === 'number' ? error.status : 502;
    const safeMsg = sanitizeAiErrorMessage(error.message || `${context} failed`);

    if (status === 401 || status === 403 || /api key/i.test(safeMsg)) {
      return new AppError(
        503,
        'AI_CONFIGURATION_ERROR',
        'Gemini API authentication failed. Verify server-side GEMINI_API_KEY.'
      );
    }
    if (status === 429) {
      return new AppError(
        429,
        'AI_RATE_LIMITED',
        'Gemini API rate limit reached. Please retry shortly.'
      );
    }
    if (status === 408 || status === 504) {
      return new AppError(
        504,
        'AI_SERVICE_TIMEOUT',
        `${context} timed out before completing.`
      );
    }
    if (status === 400) {
      return new AppError(400, 'AI_BAD_INPUT', safeMsg);
    }
    return new AppError(502, 'AI_SERVICE_ERROR', `${context} failed with provider status ${status}`);
  }

  if (error instanceof Error) {
    const safeMsg = sanitizeAiErrorMessage(error.message);
    if (
      error.name === 'AbortError' ||
      error.name === 'TimeoutError' ||
      /timeout|timed out|aborted/i.test(safeMsg)
    ) {
      return new AppError(504, 'AI_SERVICE_TIMEOUT', `${context} timed out before completing.`);
    }

    const statusMaybe = (error as { status?: unknown }).status;
    if (typeof statusMaybe === 'number') {
      if (statusMaybe === 429) {
        return new AppError(
          429,
          'AI_RATE_LIMITED',
          'Gemini API rate limit reached. Please retry shortly.'
        );
      }
      if (statusMaybe === 401 || statusMaybe === 403) {
        return new AppError(
          503,
          'AI_CONFIGURATION_ERROR',
          'Gemini API authentication failed. Verify server-side GEMINI_API_KEY.'
        );
      }
      if (statusMaybe === 408 || statusMaybe === 504) {
        return new AppError(
          504,
          'AI_SERVICE_TIMEOUT',
          `${context} timed out before completing.`
        );
      }
      if (statusMaybe === 400) {
        return new AppError(400, 'AI_BAD_INPUT', safeMsg);
      }
    }

    return new AppError(502, 'AI_SERVICE_ERROR', `${context} failed: ${safeMsg}`);
  }

  return new AppError(502, 'AI_SERVICE_ERROR', `Unexpected error during ${context}`);
}
