import { env } from '../../config/env';
import type { AiAnalysisInput, AiAnalysisResult } from '../../types/ai-contract.types';
import { AppError } from '../../utils/app-error';
import { aiAnalysisResultSchema, type AiAnalyzer } from './ai.interface';
import { GeminiBriefAiAdapter } from './gemini.adapter';

export function isAiServiceConfigured(): boolean {
  return Boolean(env.GEMINI_API_KEY || env.AI_SERVICE_URL);
}

function validateAiOutput(payload: unknown): AiAnalysisResult {
  const parsed = aiAnalysisResultSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError(
      502,
      'INVALID_AI_RESPONSE',
      'AI module returned a payload that does not match the agreed BriefReady contract',
      {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      }
    );
  }
  return parsed.data;
}

/**
 * HTTP adapter for calling Honnushree's standalone AI service.
 */
export class HttpAiClient implements AiAnalyzer {
  private readonly endpointUrl: string;

  constructor(
    baseUrl: string,
    private readonly apiKey?: string,
    private readonly timeoutMs = 30000,
    analyzePath = '/analyze'
  ) {
    const normalizedBase = baseUrl.replace(/\/+$/, '');
    const normalizedPath = analyzePath.startsWith('/') ? analyzePath : `/${analyzePath}`;
    this.endpointUrl = `${normalizedBase}${normalizedPath}`;
  }

  async analyzeRequest(input: AiAnalysisInput): Promise<AiAnalysisResult> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['x-api-key'] = this.apiKey;
    }

    let response: Response;
    try {
      response = await fetch(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new AppError(504, 'AI_SERVICE_TIMEOUT', 'AI service request timed out');
      }
      throw new AppError(
        502,
        'AI_SERVICE_UNAVAILABLE',
        'Could not reach the AI analysis service'
      );
    }

    if (!response.ok) {
      throw new AppError(
        502,
        'AI_SERVICE_ERROR',
        `AI service responded with HTTP ${response.status}`
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new AppError(502, 'INVALID_AI_RESPONSE', 'AI service returned non-JSON output');
    }

    // Support either direct AiAnalysisResult or { success: true, data: AiAnalysisResult }
    const candidate =
      rawJson &&
      typeof rawJson === 'object' &&
      'data' in rawJson &&
      (rawJson as Record<string, unknown>).data !== undefined
        ? (rawJson as Record<string, unknown>).data
        : rawJson;

    return validateAiOutput(candidate);
  }
}

/**
 * Adapter for calling Honnushree's AI module directly if imported as a TypeScript/JS function.
 */
export class InProcessAiAdapter implements AiAnalyzer {
  constructor(private readonly handler: (input: AiAnalysisInput) => Promise<unknown>) {}

  async analyzeRequest(input: AiAnalysisInput): Promise<AiAnalysisResult> {
    const result = await this.handler(input);
    return validateAiOutput(result);
  }
}

export function createConfiguredAiClient(): AiAnalyzer | undefined {
  if (env.GEMINI_API_KEY) {
    return new GeminiBriefAiAdapter({
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL,
      timeoutMs: env.AI_TIMEOUT_MS,
    });
  }
  if (!env.AI_SERVICE_URL) {
    return undefined;
  }
  return new HttpAiClient(
    env.AI_SERVICE_URL,
    env.AI_SERVICE_API_KEY,
    env.AI_TIMEOUT_MS,
    env.AI_ANALYZE_PATH
  );
}
