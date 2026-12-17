import type { ZodError, ZodType } from "zod";
import type { IGeminiClient } from "../client/geminiClient";
import type { SerializedAIError, TokenUsage } from "../types/contracts";
import {
  AIModuleError,
  AIProviderError,
  AIStructuredOutputError,
  sanitizeErrorMessage,
} from "./errors";
import { escapeXmlTags } from "./promptSanitizer";

/**
 * Builds a single-retry repair prompt if Gemini's initial structured response failed Zod validation.
 */
export function buildSchemaRepairPrompt(
  originalUserPrompt: string,
  validationErrors: string
): string {
  return `${originalUserPrompt}

PREVIOUS OUTPUT FAILED VALIDATION. Fix all schema issues listed below and return valid JSON matching the schema:
<validation_errors>
${escapeXmlTags(validationErrors)}
</validation_errors>`;
}

/**
 * Calls Gemini with a target Zod schema and JSON Schema, performing at most one
 * bounded schema-repair retry if the initial JSON payload fails Zod validation.
 */
export async function requestValidatedModelOutput<T>(params: {
  client: IGeminiClient;
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T>;
  responseJsonSchema?: Record<string, unknown>;
  maxTokens?: number;
}): Promise<{ modelOutput: T; tokenUsage?: TokenUsage }> {
  const firstResult = await params.client.generateStructuredAnalysis({
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    responseJsonSchema: params.responseJsonSchema,
    maxTokens: params.maxTokens,
  });

  const firstParse = params.schema.safeParse(firstResult.payload);
  if (firstParse.success) {
    return {
      modelOutput: firstParse.data,
      tokenUsage: firstResult.tokenUsage,
    };
  }

  const issueSummary = formatZodIssues(firstParse.error)
    .map((d) => `${d.path}: ${d.message}`)
    .join("\n");

  const repairPrompt = buildSchemaRepairPrompt(params.userPrompt, issueSummary);
  const secondResult = await params.client.generateStructuredAnalysis({
    systemPrompt: params.systemPrompt,
    userPrompt: repairPrompt,
    responseJsonSchema: params.responseJsonSchema,
    maxTokens: params.maxTokens,
  });

  const secondParse = params.schema.safeParse(secondResult.payload);
  if (secondParse.success) {
    return {
      modelOutput: secondParse.data,
      tokenUsage: combineTokenUsage(
        firstResult.tokenUsage,
        secondResult.tokenUsage
      ),
    };
  }

  throw new AIStructuredOutputError(
    "Model output failed Zod schema validation after retry.",
    formatZodIssues(secondParse.error)
  );
}

export function combineTokenUsage(
  first?: TokenUsage,
  second?: TokenUsage
): TokenUsage | undefined {
  if (!first && !second) return undefined;
  const promptTokens = (first?.promptTokens ?? 0) + (second?.promptTokens ?? 0);
  const outputTokens = (first?.outputTokens ?? 0) + (second?.outputTokens ?? 0);
  const thoughtsTokens =
    first?.thoughtsTokens !== undefined || second?.thoughtsTokens !== undefined
      ? (first?.thoughtsTokens ?? 0) + (second?.thoughtsTokens ?? 0)
      : undefined;
  const totalTokens = (first?.totalTokens ?? 0) + (second?.totalTokens ?? 0);

  return {
    promptTokens,
    outputTokens,
    ...(thoughtsTokens !== undefined ? { thoughtsTokens } : {}),
    totalTokens,
  };
}

export function formatZodIssues(
  error: ZodError
): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join(".") : "root",
    message: issue.message,
  }));
}

export function toSerializedAIError(
  error: unknown,
  fallbackMessage = "Unexpected error during AI processing."
): SerializedAIError {
  if (error instanceof AIModuleError) {
    return error.toSerialized();
  }
  const msg =
    error instanceof Error
      ? sanitizeErrorMessage(error.message)
      : fallbackMessage;
  return new AIProviderError(msg, false, 502).toSerialized();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
