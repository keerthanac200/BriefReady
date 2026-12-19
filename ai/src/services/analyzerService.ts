import { randomUUID } from "node:crypto";
import {
  buildAnalysisResponseJsonSchema,
  GeminiClient,
  type IGeminiClient,
} from "../client/geminiClient";
import {
  assertServerEnvironment,
  resolveGeminiConfig,
} from "../config/geminiConfig";
import { buildAnalyzePrompt } from "../prompts/analyzePrompt";
import { buildSystemPrompt } from "../prompts/systemPrompt";
import {
  BriefAnalysisSchema,
  ModelBriefAnalysisSchema,
  type BriefAnalysis,
} from "../schemas/analysisSchema";
import { AnalyzeBriefInputSchema } from "../schemas/inputSchema";
import type {
  AIClientConfig,
  AnalyzeBriefInput,
  AnalyzeBriefResponse,
  IBriefAnalysisService,
} from "../types/contracts";
import { AIInputValidationError } from "../utils/errors";
import {
  countWords,
  formatZodIssues,
  requestValidatedModelOutput,
  toSerializedAIError,
} from "../utils/serviceHelpers";
import { calculateClarityScore } from "./clarityScorer";
import { verifyAnalysisEvidence } from "./evidenceVerifier";

const BRIEF_ANALYSIS_JSON_SCHEMA = buildAnalysisResponseJsonSchema();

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

      const { modelOutput, tokenUsage } = await requestValidatedModelOutput({
        client: this.client,
        systemPrompt,
        userPrompt,
        schema: ModelBriefAnalysisSchema,
        responseJsonSchema: BRIEF_ANALYSIS_JSON_SCHEMA,
      });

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
        error: toSerializedAIError(
          error,
          "Unexpected error during brief analysis."
        ),
      };
    }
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
      error: toSerializedAIError(
        error,
        "Unexpected error during brief analysis."
      ),
    };
  }
}
