import { randomUUID } from "node:crypto";
import type { ZodError } from "zod";
import {
  GeminiClient,
  type IGeminiClient,
} from "../client/geminiClient";
import {
  assertServerEnvironment,
  resolveGeminiConfig,
} from "../config/geminiConfig";
import {
  buildAnalyzePrompt,
  buildSchemaRepairPrompt,
} from "../prompts/analyzePrompt";
import { buildSystemPrompt } from "../prompts/systemPrompt";
import {
  BriefAnalysisSchema,
  ModelBriefAnalysisSchema,
  type BriefAnalysis,
  type ModelBriefAnalysis,
} from "../schemas/analysisSchema";
import { AnalyzeBriefInputSchema } from "../schemas/inputSchema";
import type {
  AIClientConfig,
  AnalyzeBriefInput,
  AnalyzeBriefResponse,
  IBriefAnalysisService,
  TokenUsage,
} from "../types/contracts";
import {
  AIInputValidationError,
  AIModuleError,
  AIProviderError,
  AIStructuredOutputError,
  sanitizeErrorMessage,
} from "../utils/errors";
import { calculateClarityScore } from "./clarityScorer";
import { verifyAnalysisEvidence } from "./evidenceVerifier";

/**
 * Reusable server-side service that converts unstructured client requests into
 * Zod-validated, quote-verified requirement intelligence and project briefs.
 */
export class BriefAnalysisService implements IBriefAnalysisService {
  private readonly client: IGeminiClient;

  constructor(client: IGeminiClient) {
    assertServerEnvironment();
    this.client = client;
  }

  public async analyze(
    input: AnalyzeBriefInput
  ): Promise<AnalyzeBriefResponse> {
    try {
      assertServerEnvironment();

      const parsedInput = AnalyzeBriefInputSchema.safeParse(input);
      if (!parsedInput.success) {
        const validationError = new AIInputValidationError(
          "Invalid brief analysis request input.",
          formatZodIssues(parsedInput.error)
        );
        return { success: false, error: validationError.toSerialized() };
      }

      const validatedInput = parsedInput.data;
      const systemPrompt = buildSystemPrompt();
      const userPrompt = buildAnalyzePrompt(validatedInput);

      const { modelOutput, tokenUsage } =
        await this.requestAndValidateModelOutput(systemPrompt, userPrompt);

      const verified = verifyAnalysisEvidence(
        validatedInput.rawRequest,
        modelOutput
      );

      const clarityScore = calculateClarityScore(modelOutput, verified);

      const assembled: BriefAnalysis = {
        meta: {
          analysisId: `br_${randomUUID()}`,
          analyzedAt: new Date().toISOString(),
          modelUsed: this.client.model,
          inputWordCount: countWords(validatedInput.rawRequest),
          totalQuotesChecked: verified.totalQuotesChecked,
          verifiedQuotesCount: verified.verifiedQuotesCount,
          verifiedQuoteRate: verified.verifiedQuoteRate,
          ...(tokenUsage ? { tokenUsage } : {}),
        },
        requirements: {
          confirmed: verified.confirmedRequirements,
          unclear: verified.unclearRequirements,
        },
        missingInformation: modelOutput.missingInformation,
        vaguenessFlags: verified.vaguenessFlags,
        contradictions: verified.contradictions,
        clarificationQuestions: modelOutput.clarificationQuestions,
        projectBrief: modelOutput.projectBrief,
        deliverablesChecklist: modelOutput.deliverablesChecklist,
        toolkitRecommendations: verified.toolkitRecommendations,
        evidenceHighlights: verified.evidenceHighlights,
        unverifiedClaimWarnings: verified.unverifiedClaimWarnings,
        clarityScore,
      };

      const finalOutput = BriefAnalysisSchema.parse(assembled);
      return { success: true, data: finalOutput };
    } catch (error) {
      return {
        success: false,
        error: toSerializedAIError(error),
      };
    }
  }

  private async requestAndValidateModelOutput(
    systemPrompt: string,
    userPrompt: string
  ): Promise<{ modelOutput: ModelBriefAnalysis; tokenUsage?: TokenUsage }> {
    const firstResult = await this.client.generateStructuredAnalysis({
      systemPrompt,
      userPrompt,
    });
    const firstParse = ModelBriefAnalysisSchema.safeParse(firstResult.payload);
    if (firstParse.success) {
      return {
        modelOutput: firstParse.data,
        tokenUsage: firstResult.tokenUsage,
      };
    }

    // One bounded schema-repair retry feeding exact Zod validation issues back to Gemini
    const issueSummary = formatZodIssues(firstParse.error)
      .map((d) => `${d.path}: ${d.message}`)
      .join("\n");

    const repairPrompt = buildSchemaRepairPrompt(userPrompt, issueSummary);
    const secondResult = await this.client.generateStructuredAnalysis({
      systemPrompt,
      userPrompt: repairPrompt,
    });
    const secondParse = ModelBriefAnalysisSchema.safeParse(secondResult.payload);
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
}

/**
 * Factory function for Aishwarya's Express backend to create a reusable BriefAnalysisService instance.
 */
export function createBriefAnalysisService(
  config?: Partial<AIClientConfig>
): BriefAnalysisService {
  const resolvedConfig = resolveGeminiConfig(config);
  const client = new GeminiClient(resolvedConfig);
  return new BriefAnalysisService(client);
}

/**
 * Convenience one-shot helper for backend routes that prefer functional invocation.
 */
export async function analyzeBriefRequest(
  input: AnalyzeBriefInput,
  config?: Partial<AIClientConfig>
): Promise<AnalyzeBriefResponse> {
  try {
    const service = createBriefAnalysisService(config);
    return await service.analyze(input);
  } catch (error) {
    return {
      success: false,
      error: toSerializedAIError(error),
    };
  }
}

function combineTokenUsage(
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

function formatZodIssues(
  error: ZodError
): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join(".") : "root",
    message: issue.message,
  }));
}

function toSerializedAIError(error: unknown) {
  if (error instanceof AIModuleError) {
    return error.toSerialized();
  }
  const msg =
    error instanceof Error
      ? sanitizeErrorMessage(error.message)
      : "Unexpected error during brief analysis.";
  return new AIProviderError(msg, false, 502).toSerialized();
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
