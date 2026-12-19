import { randomUUID } from "node:crypto";
import {
  buildGeminiResponseJsonSchema,
  GeminiClient,
  type IGeminiClient,
} from "../client/geminiClient";
import {
  assertServerEnvironment,
  resolveGeminiConfig,
} from "../config/geminiConfig";
import {
  buildMessyChatSystemPrompt,
  buildMessyChatUserPrompt,
} from "../prompts/messyChatPrompt";
import {
  MessyChatExtractionSchema,
  MessyChatInputSchema,
  ModelMessyChatExtractionSchema,
  type MessyChatExtraction,
  type ValidatedMessyChatInput,
} from "../schemas/messyChatSchema";
import type {
  AIClientConfig,
  AnalyzeBriefInput,
  MessyChatInput,
  MessyChatResponse,
  IMessyChatCleanerService,
} from "../types/contracts";
import { AIInputValidationError } from "../utils/errors";
import {
  countWords,
  formatZodIssues,
  requestValidatedModelOutput,
  toSerializedAIError,
} from "../utils/serviceHelpers";
import { verifyChatExtractionEvidence } from "./chatEvidenceVerifier";

const MESSY_CHAT_JSON_SCHEMA = buildGeminiResponseJsonSchema(
  ModelMessyChatExtractionSchema
);

/**
 * Reusable Gemini-powered service that extracts structured, quote-verified
 * project requirements from messy WhatsApp chats, emails, and multi-message threads.
 */
export class MessyChatCleanerService implements IMessyChatCleanerService {
  private readonly client: IGeminiClient;

  constructor(client: IGeminiClient) {
    assertServerEnvironment();
    this.client = client;
  }

  public async cleanConversation(
    input: MessyChatInput
  ): Promise<MessyChatResponse> {
    try {
      assertServerEnvironment();

      const parsedInput = MessyChatInputSchema.safeParse(input);
      if (!parsedInput.success) {
        const validationError = new AIInputValidationError(
          "Invalid messy chat extraction request input.",
          formatZodIssues(parsedInput.error)
        );
        return { success: false, error: validationError.toSerialized() };
      }

      const validatedInput = parsedInput.data;
      const { normalizedText, messageCount } =
        normalizeConversationInput(validatedInput);

      const systemPrompt = buildMessyChatSystemPrompt();
      const userPrompt = buildMessyChatUserPrompt(
        normalizedText,
        validatedInput
      );

      const { modelOutput, tokenUsage } = await requestValidatedModelOutput({
        client: this.client,
        systemPrompt,
        userPrompt,
        schema: ModelMessyChatExtractionSchema,
        responseJsonSchema: MESSY_CHAT_JSON_SCHEMA,
        maxTokens: 6144,
      });

      const verified = verifyChatExtractionEvidence(
        normalizedText,
        modelOutput
      );

      const assembled: MessyChatExtraction = {
        meta: {
          extractionId: `chat_${randomUUID()}`,
          extractedAt: new Date().toISOString(),
          modelUsed: this.client.model,
          inputWordCount: countWords(normalizedText),
          inputCharCount: normalizedText.length,
          messageCount,
          totalQuotesChecked: verified.totalQuotesChecked,
          verifiedQuotesCount: verified.verifiedQuotesCount,
          verifiedQuoteRate: verified.verifiedQuoteRate,
          ...(tokenUsage ? { tokenUsage } : {}),
        },
        conversationSummary: modelOutput.conversationSummary,
        projectRequirements: verified.projectRequirements,
        deliverables: verified.deliverables,
        deadlines: verified.deadlines,
        clientExpectations: verified.clientExpectations,
        technicalRequirements: verified.technicalRequirements,
        budgetInformation: verified.budgetInformation,
        constraints: verified.constraints,
        missingInformation: modelOutput.missingInformation,
        contradictoryRequirements: verified.contradictoryRequirements,
        irrelevantMessages: modelOutput.irrelevantMessages,
        clarificationQuestions: modelOutput.clarificationQuestions,
        unverifiedClaimWarnings: verified.unverifiedClaimWarnings,
      };

      const finalOutput = MessyChatExtractionSchema.parse(assembled);
      return { success: true, data: finalOutput };
    } catch (error) {
      return {
        success: false,
        error: toSerializedAIError(
          error,
          "Unexpected error during messy conversation extraction."
        ),
      };
    }
  }
}

export function createMessyChatCleanerService(
  config?: Partial<AIClientConfig>
): MessyChatCleanerService {
  const resolvedConfig = resolveGeminiConfig(config);
  const client = new GeminiClient(resolvedConfig);
  return new MessyChatCleanerService(client);
}

export async function cleanMessyConversation(
  input: MessyChatInput,
  config?: Partial<AIClientConfig>
): Promise<MessyChatResponse> {
  try {
    const service = createMessyChatCleanerService(config);
    return await service.cleanConversation(input);
  } catch (error) {
    return {
      success: false,
      error: toSerializedAIError(
        error,
        "Unexpected error during messy conversation extraction."
      ),
    };
  }
}

/**
 * Normalizes raw text or structured messages into a canonical conversation transcript
 * for Gemini extraction and deterministic quote verification.
 */
export function normalizeConversationInput(input: ValidatedMessyChatInput): {
  normalizedText: string;
  messageCount: number;
} {
  if (input.rawConversation && input.rawConversation.trim().length > 0) {
    const raw = input.rawConversation.trim();
    const lineCount = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean).length;
    return {
      normalizedText: raw,
      messageCount: input.messages?.length ?? Math.max(1, lineCount),
    };
  }

  const messages = input.messages ?? [];
  const formattedLines = messages.map((msg, index) => {
    const ref = msg.messageRef ?? `MSG-${index + 1}`;
    const metaParts = [msg.sender, msg.timestamp].filter(Boolean);
    const metaPrefix =
      metaParts.length > 0 ? ` (${metaParts.join(" | ")})` : "";
    return `[${ref}]${metaPrefix}: ${msg.text.trim()}`;
  });

  return {
    normalizedText: formattedLines.join("\n"),
    messageCount: messages.length,
  };
}

/**
 * Converts a MessyChatExtraction into an AnalyzeBriefInput so callers can optionally
 * feed cleaned chat intelligence into the standard BriefAnalysisService.analyze() pipeline.
 */
export function buildBriefInputFromChatExtraction(
  extraction: MessyChatExtraction,
  options?: {
    projectContext?: AnalyzeBriefInput["projectContext"];
  }
): AnalyzeBriefInput {
  const sections: string[] = [];

  sections.push(
    `Context: ${extraction.conversationSummary.overallContext}`
  );

  const confirmedReqs = extraction.projectRequirements.filter(
    (r) => r.certainty === "confirmed"
  );
  if (confirmedReqs.length > 0) {
    sections.push(
      `Confirmed Requirements:\n${confirmedReqs
        .map((r) => `- ${r.title}: ${r.description}`)
        .join("\n")}`
    );
  }

  const unclearOrInterpreted = extraction.projectRequirements.filter(
    (r) => r.certainty !== "confirmed"
  );
  if (unclearOrInterpreted.length > 0) {
    sections.push(
      `Unclear or Interpreted Requirements:\n${unclearOrInterpreted
        .map((r) => `- [${r.certainty}] ${r.title}: ${r.description}`)
        .join("\n")}`
    );
  }

  if (extraction.deliverables.length > 0) {
    sections.push(
      `Deliverables:\n${extraction.deliverables
        .map((d) => `- ${d.title}: ${d.description}`)
        .join("\n")}`
    );
  }

  if (extraction.deadlines.length > 0) {
    sections.push(
      `Deadlines:\n${extraction.deadlines
        .map((d) => `- [${d.status}] ${d.label}: ${d.dateOrTimeframe}`)
        .join("\n")}`
    );
  }

  if (extraction.technicalRequirements.length > 0) {
    sections.push(
      `Technical Requirements:\n${extraction.technicalRequirements
        .map((t) => `- ${t.title}: ${t.specification}`)
        .join("\n")}`
    );
  }

  if (extraction.budgetInformation.length > 0) {
    sections.push(
      `Budget:\n${extraction.budgetInformation
        .map((b) => `- ${b.statement}`)
        .join("\n")}`
    );
  }

  if (extraction.constraints.length > 0) {
    sections.push(
      `Constraints:\n${extraction.constraints
        .map((c) => `- ${c.constraint}`)
        .join("\n")}`
    );
  }

  const rawRequest = sections.join("\n\n").slice(0, 15000);
  return {
    rawRequest:
      rawRequest.length >= 10
        ? rawRequest
        : `${rawRequest}\nPending client clarification.`,
    projectContext: options?.projectContext,
    inputSource: "cleaned_chat",
  };
}
