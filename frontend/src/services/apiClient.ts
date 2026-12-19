import { getCurrentSession } from '@/services/authService';

export interface ApiSuccessEnvelope<T, M = unknown> {
  success: true;
  data: T;
  meta?: M;
}

export interface ApiErrorEnvelope {
  success: false;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export type ApiEnvelope<T, M = unknown> =
  | ApiSuccessEnvelope<T, M>
  | ApiErrorEnvelope;

export interface ValidationIssue {
  path?: string | Array<string | number>;
  message?: string;
  code?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isAuthError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 401 || error.code === 'UNAUTHORIZED')
  );
}

export const DEFAULT_CRUD_REQUEST_TIMEOUT_MS = 30_000;
export const DEFAULT_AI_REQUEST_TIMEOUT_MS = 120_000;

export function sanitizeOptionalMetadata(
  value: string | undefined,
  maxLength: number
): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.length < 2) return undefined;
  return trimmed.slice(0, maxLength);
}

function isAiRequestPath(normalizedPath: string): boolean {
  return (
    normalizedPath === '/api/briefs/analyze' ||
    normalizedPath.startsWith('/api/chat/') ||
    normalizedPath.startsWith('/api/voice/') ||
    normalizedPath.endsWith('/versions/compare')
  );
}

function resolveRequestTimeoutMs(normalizedPath: string, timeoutMs?: number): number {
  if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    return timeoutMs;
  }
  return isAiRequestPath(normalizedPath)
    ? DEFAULT_AI_REQUEST_TIMEOUT_MS
    : DEFAULT_CRUD_REQUEST_TIMEOUT_MS;
}

function isAbortException(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === 'AbortError'
  );
}

function buildTimeoutOrAbortError(
  error: unknown,
  didTimeout: boolean,
  effectiveTimeoutMs: number,
  normalizedPath: string
): ApiError | null {
  if (didTimeout) {
    const timeoutSeconds = Math.max(1, Math.round(effectiveTimeoutMs / 1000));
    return new ApiError(
      408,
      'REQUEST_TIMEOUT',
      isAiRequestPath(normalizedPath)
        ? `The AI request timed out after ${timeoutSeconds} seconds. Please try again.`
        : `The request timed out after ${timeoutSeconds} seconds. Please check your connection and try again.`
    );
  }
  if (isAbortException(error)) {
    return new ApiError(0, 'REQUEST_ABORTED', 'The request was cancelled.');
  }
  return null;
}

export function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
}

export async function getSupabaseAccessToken(required: boolean): Promise<string | null> {
  try {
    const session = await getCurrentSession();
    const token = session?.access_token?.trim() || null;
    if (required && !token) {
      throw new ApiError(
        401,
        'UNAUTHORIZED',
        'Please sign in to access saved projects and protected workspace actions.'
      );
    }
    return token;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (required) {
      throw new ApiError(
        401,
        'UNAUTHORIZED',
        'Unable to verify your authentication session. Please sign in again.'
      );
    }
    return null;
  }
}

function formatIssuePath(path: ValidationIssue['path']): string {
  if (typeof path === 'string') return path;
  if (Array.isArray(path) && path.length > 0) return path.join('.');
  return '';
}

function formatValidationDetails(details: unknown): string | null {
  if (typeof details === 'string' && details.trim()) {
    return details.trim();
  }

  if (Array.isArray(details) && details.length > 0) {
    const formatted = details
      .map((item) => {
        if (typeof item === 'string') return item.trim() || null;
        if (typeof item !== 'object' || item === null) return null;
        const issue = item as ValidationIssue;
        const pathText = formatIssuePath(issue.path);
        if (pathText && issue.message) return `${pathText}: ${issue.message}`;
        return issue.message ?? null;
      })
      .filter((entry): entry is string => Boolean(entry));

    return formatted.length > 0 ? formatted.slice(0, 3).join('; ') : null;
  }

  if (typeof details === 'object' && details !== null) {
    const record = details as Record<string, unknown>;
    if (Array.isArray(record.issues)) {
      return formatValidationDetails(record.issues);
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
  }

  return null;
}

function buildFriendlyErrorMessage(
  status: number,
  code: string,
  serverMessage: string | undefined,
  details: unknown,
  endpointPath: string
): string {
  const baseMessage = serverMessage?.trim();
  const detailSummary = formatValidationDetails(details);
  const isVoiceEndpoint = endpointPath.includes('/voice');

  if (status === 400 || code === 'VALIDATION_ERROR' || code === 'AI_INPUT_VALIDATION_ERROR') {
    if (detailSummary && baseMessage) {
      return detailSummary.includes(baseMessage)
        ? detailSummary
        : `${baseMessage}: ${detailSummary}`;
    }
    if (detailSummary) return detailSummary;
    return baseMessage || 'Invalid request input. Please check the fields and try again.';
  }
  if (status === 401 || code === 'UNAUTHORIZED') {
    return baseMessage || 'Authentication is required or your session expired. Please sign in.';
  }
  if (status === 404 || code === 'RESOURCE_NOT_FOUND') {
    return baseMessage || 'The requested project or version could not be found.';
  }
  if (status === 409) {
    if (code === 'VERSION_CONFLICT') {
      return (
        baseMessage ||
        'This project was updated elsewhere (version conflict). Refresh the project before saving your changes.'
      );
    }
    if (code === 'DUPLICATE_RESOURCE') {
      return (
        baseMessage ||
        'An identical saved brief already exists for this project.'
      );
    }
    if (code === 'IDEMPOTENCY_CONFLICT') {
      return (
        baseMessage ||
        'This project already exists but cannot be reused for this save. Refresh your projects and try again.'
      );
    }
    return (
      baseMessage ||
      'This action conflicts with the current server state. Refresh and try again.'
    );
  }
  if (status === 413 || code === 'AUDIO_FILE_TOO_LARGE') {
    if (code === 'AUDIO_FILE_TOO_LARGE' || isVoiceEndpoint) {
      return (
        baseMessage ||
        'Audio file exceeds the 15 MB limit. Please record a shorter clip.'
      );
    }
    return (
      baseMessage ||
      'The submitted request exceeds the maximum payload size allowed by the server.'
    );
  }
  if (status === 415 || code === 'UNSUPPORTED_AUDIO_FORMAT') {
    if (code === 'UNSUPPORTED_AUDIO_FORMAT' || isVoiceEndpoint) {
      return (
        baseMessage ||
        'Unsupported audio format. Please record using WebM, MP3, WAV, OGG, M4A, AAC, or FLAC.'
      );
    }
    return baseMessage || 'Unsupported media type for this endpoint.';
  }
  if (
    status === 422 ||
    code === 'TRANSCRIPTION_EMPTY' ||
    code === 'TRANSCRIPTION_FAILED'
  ) {
    if (
      code === 'TRANSCRIPTION_EMPTY' ||
      code === 'TRANSCRIPTION_FAILED' ||
      isVoiceEndpoint
    ) {
      return (
        baseMessage ||
        'No clear speech could be transcribed from the audio. Please try recording again.'
      );
    }
    return (
      baseMessage ||
      (detailSummary
        ? `Unable to process input: ${detailSummary}`
        : 'The request could not be processed. Please review your input and try again.')
    );
  }
  if (status === 429 || code === 'RATE_LIMIT_EXCEEDED' || code === 'AI_RATE_LIMITED') {
    return (
      baseMessage ||
      'Too many requests in a short window. Please wait a moment and try again.'
    );
  }
  if (
    status === 502 ||
    code === 'INVALID_AI_RESPONSE' ||
    code === 'AI_SERVICE_ERROR'
  ) {
    return (
      baseMessage ||
      'The backend received an invalid or unexpected response from the AI gateway. Please try again.'
    );
  }
  if (
    status === 503 ||
    code === 'AI_SERVICE_NOT_CONNECTED' ||
    code === 'VOICE_TRANSCRIPTION_NOT_CONFIGURED' ||
    code === 'AI_CONFIGURATION_ERROR'
  ) {
    return (
      baseMessage ||
      'The backend AI service is currently unavailable or not configured.'
    );
  }
  if (status === 408 || code === 'REQUEST_TIMEOUT') {
    return (
      baseMessage ||
      'The request timed out while waiting for a response. Please try again.'
    );
  }
  if (status === 504 || code === 'AI_SERVICE_TIMEOUT') {
    return (
      baseMessage ||
      'The AI service timed out while processing your request. Please try again.'
    );
  }

  if (detailSummary && baseMessage) {
    return `${baseMessage} (${detailSummary})`;
  }
  return baseMessage || `Request failed (HTTP ${status}).`;
}

export interface ApiRequestOptions extends RequestInit {
  auth?: 'required' | 'optional' | 'none';
  timeoutMs?: number;
}

/**
 * Executes a request against the BriefReady Express API (/api/*),
 * handling Supabase Bearer headers, FormData boundaries, configurable timeouts,
 * JSON/non-JSON responses, and the standard { success, data, meta } / { success: false, error } envelope.
 */
export async function apiRequest<T, M = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<{ data: T; meta?: M }> {
  const {
    auth = 'none',
    headers: customHeaders,
    body,
    timeoutMs,
    signal: externalSignal,
    ...restInit
  } = options;
  const headers = new Headers(customHeaders);

  if (auth === 'required') {
    const token = await getSupabaseAccessToken(true);
    if (token) headers.set('Authorization', `Bearer ${token}`);
  } else if (auth === 'optional') {
    const token = await getSupabaseAccessToken(false);
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  // Never manually set Content-Type for FormData so the browser supplies the multipart boundary.
  if (body && !(body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const effectiveTimeoutMs = resolveRequestTimeoutMs(normalizedPath, timeoutMs);
  const controller = new AbortController();
  let didTimeout = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutId = globalThis.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, effectiveTimeoutMs);

  let response: Response;
  let rawText = '';

  try {
    try {
      response = await fetch(url, {
        ...restInit,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (error) {
      const abortErr = buildTimeoutOrAbortError(
        error,
        didTimeout,
        effectiveTimeoutMs,
        normalizedPath
      );
      if (abortErr) throw abortErr;
      throw new ApiError(
        0,
        'NETWORK_ERROR',
        'Unable to reach the BriefReady backend server. Verify the backend is running or check VITE_API_BASE_URL.'
      );
    }

    try {
      rawText = await response.text();
    } catch (error) {
      const abortErr = buildTimeoutOrAbortError(
        error,
        didTimeout,
        effectiveTimeoutMs,
        normalizedPath
      );
      if (abortErr) throw abortErr;
      throw new ApiError(
        response.status,
        'NETWORK_READ_ERROR',
        buildFriendlyErrorMessage(
          response.status,
          `HTTP_${response.status}`,
          undefined,
          undefined,
          normalizedPath
        )
      );
    }
  } finally {
    globalThis.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  let payload: ApiEnvelope<T, M> | null = null;
  if (rawText.trim().length > 0) {
    try {
      payload = JSON.parse(rawText) as ApiEnvelope<T, M>;
    } catch {
      payload = null;
    }
  }

  if (response.ok && payload && payload.success) {
    return {
      data: payload.data,
      meta: payload.meta,
    };
  }

  if (response.ok && rawText.trim().length === 0) {
    return {
      data: undefined as T,
    };
  }

  if (!response.ok) {
    const errObj = payload && !payload.success ? payload.error : undefined;
    const code = errObj?.code ?? (payload ? `HTTP_${response.status}` : 'INVALID_RESPONSE');
    const serverMessage =
      errObj?.message ??
      (!payload && rawText.trim().length > 0 && !rawText.trim().startsWith('<')
        ? rawText.trim().slice(0, 240)
        : undefined);
    const friendlyMessage = buildFriendlyErrorMessage(
      response.status,
      code,
      serverMessage,
      errObj?.details,
      normalizedPath
    );
    throw new ApiError(response.status, code, friendlyMessage, errObj?.details);
  }

  if (payload && !payload.success) {
    const code = payload.error?.code ?? 'API_ERROR';
    const friendlyMessage = buildFriendlyErrorMessage(
      response.status,
      code,
      payload.error?.message,
      payload.error?.details,
      normalizedPath
    );
    throw new ApiError(response.status, code, friendlyMessage, payload.error?.details);
  }

  throw new ApiError(
    response.status,
    'INVALID_RESPONSE',
    `Unexpected non-JSON response from server (HTTP ${response.status}).`
  );
}
