import { ApiError, GoogleGenAI } from "@google/genai";
import type { ZodTypeAny } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { ResolvedGeminiConfig } from "../config/geminiConfig";
import { ModelBriefAnalysisSchema } from "../schemas/analysisSchema";
import type { TokenUsage } from "../types/contracts";
import {
  AIConfigurationError,
  AIModuleError,
  AIProviderError,
  AIProviderRateLimitError,
  AIProviderTimeoutError,
  AIStructuredOutputError,
  sanitizeErrorMessage,
} from "../utils/errors";
import { extractJsonObject } from "../utils/jsonExtractor";

export interface GeminiCompletionParams {
  systemPrompt: string;
  userPrompt: string;
  responseJsonSchema?: Record<string, unknown>;
  temperature?: number;
  maxTokens?: number;
}

export interface GeminiGenerationResult {
  payload: unknown;
  tokenUsage?: TokenUsage;
}

export interface IGeminiClient {
  readonly model: string;
  generateStructuredAnalysis(
    params: GeminiCompletionParams
  ): Promise<GeminiGenerationResult>;
}

/**
 * Subset of @google/genai's models.generateContent surface used by GeminiClient.
 * Allows clean unit testing without hitting live network endpoints.
 */
export interface GenAIModelsAdapter {
  generateContent(params: {
    model: string;
    contents: string;
    config?: Record<string, unknown>;
  }): Promise<{
    text?: string;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
      totalTokenCount?: number;
    };
  }>;
}

/**
 * Generates a Gemini-compatible JSON Schema from any Zod schema.
 * Strips JSON Schema keywords not listed in Gemini's responseJsonSchema subset
 * (such as $schema, minLength, maxLength), while Zod enforces full constraints at runtime.
 */
export function buildGeminiResponseJsonSchema(
  zodSchema: ZodTypeAny
): Record<string, unknown> {
  // Cast avoids TS2589 deep recursive comparison between zod root and zod/v3 in zod@3.25+.
  const schemaArg = zodSchema as unknown as Parameters<
    typeof zodToJsonSchema
  >[0];
  const rawSchema = zodToJsonSchema(schemaArg, {
    $refStrategy: "none",
  }) as Record<string, unknown>;

  return sanitizeSchemaForGemini(rawSchema) as Record<string, unknown>;
}

/**
 * Generates a Gemini-compatible JSON Schema from ModelBriefAnalysisSchema.
 */
export function buildAnalysisResponseJsonSchema(): Record<string, unknown> {
  return buildGeminiResponseJsonSchema(ModelBriefAnalysisSchema);
}

function sanitizeSchemaForGemini(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(sanitizeSchemaForGemini);
  }
  if (node && typeof node === "object") {
    const record = node as Record<string, unknown>;
    const cleaned: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(record)) {
      if (
        key === "$schema" ||
        key === "minLength" ||
        key === "maxLength"
      ) {
        continue;
      }

      if (key === "type" && Array.isArray(value)) {
        // Convert JSON Schema nullable array ["string", "null"] into Gemini-supported anyOf
        cleaned.anyOf = value.map((t) => ({ type: t }));
        continue;
      }

      cleaned[key] = sanitizeSchemaForGemini(value);
    }
    return cleaned;
  }
  return node;
}

/**
 * Production Google Gemini SDK client running strictly on the backend server.
 */
export class GeminiClient implements IGeminiClient {
  public readonly model: string;
  private readonly modelsAdapter: GenAIModelsAdapter;
  private readonly config: ResolvedGeminiConfig;
  private readonly responseJsonSchema: Record<string, unknown>;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(
    config: ResolvedGeminiConfig,
    options?: {
      modelsAdapter?: GenAIModelsAdapter;
      sleepFn?: (ms: number) => Promise<void>;
    }
  ) {
    this.config = config;
    this.model = config.model;
    this.sleepFn = options?.sleepFn ?? defaultSleep;

    if (options?.modelsAdapter) {
      this.modelsAdapter = options.modelsAdapter;
    } else {
      const sdk = new GoogleGenAI({
        apiKey: config.apiKey,
        httpOptions: { timeout: config.timeoutMs },
      });
      this.modelsAdapter = sdk.models as unknown as GenAIModelsAdapter;
    }

    this.responseJsonSchema = buildAnalysisResponseJsonSchema();
  }

  public async generateStructuredAnalysis(
    params: GeminiCompletionParams
  ): Promise<GeminiGenerationResult> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        return await this.invokeOnce(params);
      } catch (err) {
        lastError = err;
        const mapped = mapProviderError(err);

        const canRetry =
          !(mapped instanceof AIStructuredOutputError) &&
          mapped.retryable &&
          attempt < this.config.maxRetries;
        if (!canRetry) {
          throw mapped;
        }

        const backoffMs =
          mapped instanceof AIProviderRateLimitError && mapped.retryAfterMs
            ? Math.min(mapped.retryAfterMs, 10_000)
            : computeBackoffMs(attempt);
        await this.sleepFn(backoffMs);
      }
    }

    throw mapProviderError(lastError);
  }

  private async invokeOnce(
    params: GeminiCompletionParams
  ): Promise<GeminiGenerationResult> {
    const response = await this.modelsAdapter.generateContent({
      model: this.config.model,
      contents: params.userPrompt,
      config: {
        systemInstruction: params.systemPrompt,
        temperature: params.temperature ?? this.config.temperature,
        maxOutputTokens: params.maxTokens ?? this.config.maxTokens,
        responseMimeType: "application/json",
        responseJsonSchema: params.responseJsonSchema ?? this.responseJsonSchema,
        abortSignal: AbortSignal.timeout(this.config.timeoutMs),
      },
    });

    const rawText = response.text?.trim() ?? "";
    if (!rawText) {
      throw new AIStructuredOutputError(
        "Gemini returned an empty response without structured JSON output."
      );
    }

    let payload: unknown;
    try {
      payload = extractJsonObject(rawText);
    } catch {
      throw new AIStructuredOutputError(
        "Gemini returned malformed JSON that could not be parsed."
      );
    }

    const usage = response.usageMetadata;
    const tokenUsage: TokenUsage | undefined = usage
      ? {
          promptTokens: usage.promptTokenCount ?? 0,
          outputTokens: usage.candidatesTokenCount ?? 0,
          ...(usage.thoughtsTokenCount !== undefined
            ? { thoughtsTokens: usage.thoughtsTokenCount }
            : {}),
          totalTokens:
            usage.totalTokenCount ??
            (usage.promptTokenCount ?? 0) +
              (usage.candidatesTokenCount ?? 0) +
              (usage.thoughtsTokenCount ?? 0),
        }
      : undefined;

    return { payload, tokenUsage };
  }
}

function mapProviderError(error: unknown): AIModuleError {
  if (error instanceof AIModuleError) {
    return error;
  }

  if (error instanceof ApiError) {
    const status = typeof error.status === "number" ? error.status : 502;
    const safeMsg = sanitizeErrorMessage(
      error.message || "Gemini API returned an unexpected error."
    );

    if (status === 401 || status === 403 || /api key not valid/i.test(safeMsg)) {
      return new AIConfigurationError(
        "Gemini API authentication failed. Verify server-side GEMINI_API_KEY."
      );
    }

    if (status === 429) {
      return new AIProviderRateLimitError(
        "Gemini API rate limit reached. Please retry shortly.",
        2_000
      );
    }

    if (status === 408 || status === 504) {
      return new AIProviderTimeoutError(
        "Gemini API request timed out before completing analysis."
      );
    }

    const retryable = status === 500 || status === 502 || status === 503;
    return new AIProviderError(safeMsg, retryable, status >= 500 ? 502 : status);
  }

  if (error instanceof Error) {
    const safeMsg = sanitizeErrorMessage(error.message);
    if (
      error.name === "AbortError" ||
      error.name === "TimeoutError" ||
      /timeout|timed out|aborted/i.test(safeMsg)
    ) {
      return new AIProviderTimeoutError(
        "Gemini API request timed out before completing analysis."
      );
    }

    // Handle duck-typed provider errors that carry a numeric status property
    const statusMaybe = (error as { status?: unknown }).status;
    if (typeof statusMaybe === "number") {
      if (statusMaybe === 429) {
        return new AIProviderRateLimitError(
          "Gemini API rate limit reached. Please retry shortly.",
          2_000
        );
      }
      if (statusMaybe === 401 || statusMaybe === 403) {
        return new AIConfigurationError(
          "Gemini API authentication failed. Verify server-side GEMINI_API_KEY."
        );
      }
      const retryable = statusMaybe >= 500;
      return new AIProviderError(
        safeMsg,
        retryable,
        retryable ? 502 : statusMaybe
      );
    }

    return new AIProviderError(safeMsg, false, 502);
  }

  return new AIProviderError(
    "Unexpected error while communicating with Gemini API.",
    false,
    502
  );
}

function computeBackoffMs(attempt: number): number {
  const baseMs = 600 * Math.pow(2, attempt);
  const jitterMs = Math.floor(Math.random() * 200);
  return baseMs + jitterMs;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
