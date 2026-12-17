import { z } from "zod";
import {
  MissingInfoSchema,
  PriorityLevelSchema,
  TokenUsageSchema,
  VerifiedEvidenceSchema,
} from "./analysisSchema";
import { ProjectContextSchema } from "./inputSchema";

export const ConversationSourceTypeSchema = z.enum([
  "whatsapp",
  "email",
  "slack_or_chat",
  "meeting_notes",
  "mixed",
  "unknown",
]);

export const ConversationMessageSchema = z.object({
  messageRef: z.string().trim().min(1).max(60).optional(),
  sender: z.string().trim().min(1).max(120).optional(),
  timestamp: z.string().trim().min(1).max(80).optional(),
  text: z.string().trim().min(1).max(10000),
});

export const MessyChatInputSchema = z
  .object({
    rawConversation: z
      .string()
      .trim()
      .max(40000, "Conversation must not exceed 40,000 characters.")
      .optional(),
    messages: z.array(ConversationMessageSchema).max(300).optional(),
    sourceType: ConversationSourceTypeSchema.optional(),
    projectContext: ProjectContextSchema.optional(),
  })
  .superRefine((val, ctx) => {
    const rawLen = val.rawConversation?.trim().length ?? 0;
    const msgCount = val.messages?.length ?? 0;
    const msgTextLen =
      val.messages?.reduce((sum, m) => sum + m.text.trim().length, 0) ?? 0;

    if (rawLen === 0 && msgCount === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rawConversation"],
        message:
          "Provide either rawConversation or a non-empty messages array.",
      });
      return;
    }

    if (rawLen > 0 && rawLen < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rawConversation"],
        message: "Conversation text must be at least 10 characters long.",
      });
    }

    if (rawLen === 0 && msgTextLen < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["messages"],
        message:
          "Combined message text must be at least 10 characters long.",
      });
    }
  });

export const RawChatEvidenceSchema = z.object({
  quote: z
    .string()
    .min(1)
    .describe("Exact verbatim substring copied from <conversation_input>."),
  messageRef: z
    .string()
    .nullable()
    .optional()
    .describe("Message identifier or timestamp label if present (e.g. 'MSG-3' or '10:42 AM')."),
  speaker: z
    .string()
    .nullable()
    .optional()
    .describe("Speaker or sender name if identifiable."),
  contextNote: z
    .string()
    .min(1)
    .describe("Brief explanation of how this message supports the extracted item."),
});

export const VerifiedChatEvidenceSchema = VerifiedEvidenceSchema.extend({
  messageRef: z.string().nullable().optional(),
  speaker: z.string().nullable().optional(),
});

export const RequirementCertaintySchema = z.enum([
  "confirmed",
  "reasonable_interpretation",
  "unclear",
]);

export const ModelChatProjectRequirementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  certainty: RequirementCertaintySchema,
  isExplicitlyStated: z.boolean(),
  priority: PriorityLevelSchema,
  ambiguityReason: z.string().nullable().optional(),
  supersedesEarlierMessage: z.boolean(),
  updateNote: z.string().nullable().optional(),
  evidence: z.array(RawChatEvidenceSchema).min(1),
});

export const ChatProjectRequirementSchema =
  ModelChatProjectRequirementSchema.extend({
    evidence: z.array(VerifiedChatEvidenceSchema).min(1),
    demotedFromConfirmed: z.boolean().optional(),
  });

export const ModelChatDeliverableSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  basis: z.enum(["confirmed", "reasonable_interpretation"]),
  deadlineRef: z.string().nullable().optional(),
  evidence: z.array(RawChatEvidenceSchema).min(1),
});

export const ChatDeliverableSchema = ModelChatDeliverableSchema.extend({
  evidence: z.array(VerifiedChatEvidenceSchema).min(1),
});

export const ModelChatDeadlineSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  dateOrTimeframe: z.string().min(1),
  status: z.enum(["active", "superseded", "tentative"]),
  supersedesNote: z.string().nullable().optional(),
  evidence: z.array(RawChatEvidenceSchema).min(1),
});

export const ChatDeadlineSchema = ModelChatDeadlineSchema.extend({
  evidence: z.array(VerifiedChatEvidenceSchema).min(1),
});

export const ModelChatClientExpectationSchema = z.object({
  id: z.string().min(1),
  expectation: z.string().min(1),
  category: z.enum([
    "quality",
    "ux",
    "communication",
    "business_outcome",
    "other",
  ]),
  certainty: z.enum(["explicit", "reasonable_interpretation"]),
  evidence: z.array(RawChatEvidenceSchema).min(1),
});

export const ChatClientExpectationSchema =
  ModelChatClientExpectationSchema.extend({
    evidence: z.array(VerifiedChatEvidenceSchema).min(1),
  });

export const ModelChatTechnicalRequirementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  specification: z.string().min(1),
  category: z.enum([
    "platform",
    "stack",
    "integration",
    "security",
    "performance",
    "hosting",
    "other",
  ]),
  certainty: z.enum(["confirmed", "unclear"]),
  evidence: z.array(RawChatEvidenceSchema).min(1),
});

export const ChatTechnicalRequirementSchema =
  ModelChatTechnicalRequirementSchema.extend({
    evidence: z.array(VerifiedChatEvidenceSchema).min(1),
    demotedFromConfirmed: z.boolean().optional(),
  });

export const ModelChatBudgetInfoSchema = z.object({
  id: z.string().min(1),
  statement: z.string().min(1),
  amountOrRange: z.string().nullable(),
  currency: z.string().nullable(),
  certainty: z.enum(["explicit", "vague_or_tentative"]),
  notes: z.string().min(1),
  evidence: z.array(RawChatEvidenceSchema).min(1),
});

export const ChatBudgetInfoSchema = ModelChatBudgetInfoSchema.extend({
  evidence: z.array(VerifiedChatEvidenceSchema).min(1),
});

export const ModelChatConstraintSchema = z.object({
  id: z.string().min(1),
  constraint: z.string().min(1),
  type: z.enum([
    "timeline",
    "budget",
    "technical",
    "legal_compliance",
    "operational",
    "scope_exclusion",
  ]),
  evidence: z.array(RawChatEvidenceSchema).min(1),
});

export const ChatConstraintSchema = ModelChatConstraintSchema.extend({
  evidence: z.array(VerifiedChatEvidenceSchema).min(1),
});

export const ModelChatContradictionStatementSchema = z.object({
  quote: z.string().min(1),
  messageRef: z.string().nullable().optional(),
  interpretation: z.string().min(1),
});

export const VerifiedChatContradictionStatementSchema =
  ModelChatContradictionStatementSchema.extend({
    exactMatch: z.boolean(),
    normalizedMatch: z.boolean(),
    quoteVerified: z.boolean(),
    startIndex: z.number().int().nonnegative().nullable(),
    endIndex: z.number().int().nonnegative().nullable(),
  });

export const ModelChatContradictionSchema = z.object({
  id: z.string().min(1),
  conflictType: z.enum([
    "logical_contradiction",
    "potential_conflict",
    "requirement_update_conflict",
  ]),
  summary: z.string().min(1),
  severity: z.enum(["critical", "moderate", "minor"]),
  statementA: ModelChatContradictionStatementSchema,
  statementB: ModelChatContradictionStatementSchema,
  resolutionNeeded: z.string().min(1),
});

export const ChatContradictionSchema = ModelChatContradictionSchema.extend({
  statementA: VerifiedChatContradictionStatementSchema,
  statementB: VerifiedChatContradictionStatementSchema,
});

export const IrrelevantMessageSchema = z.object({
  id: z.string().min(1),
  messageRef: z.string().nullable().optional(),
  speaker: z.string().nullable().optional(),
  snippet: z.string().min(1),
  reason: z.string().min(1),
});

export const ChatClarificationQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  priority: z.enum(["must_ask", "should_ask", "nice_to_have"]),
  linkedToIds: z.array(z.string()),
  whyAsking: z.string().min(1),
});

export const ConversationSummarySchema = z.object({
  detectedSourceFormat: ConversationSourceTypeSchema,
  participants: z.array(z.string()),
  overallContext: z.string().min(1),
  hasMeaningfulRequirements: z.boolean(),
  promptInjectionDetected: z.boolean(),
});

/**
 * Schema sent to Gemini for Messy Chat Cleaner structured extraction.
 */
export const ModelMessyChatExtractionSchema = z.object({
  conversationSummary: ConversationSummarySchema,
  projectRequirements: z.array(ModelChatProjectRequirementSchema),
  deliverables: z.array(ModelChatDeliverableSchema),
  deadlines: z.array(ModelChatDeadlineSchema),
  clientExpectations: z.array(ModelChatClientExpectationSchema),
  technicalRequirements: z.array(ModelChatTechnicalRequirementSchema),
  budgetInformation: z.array(ModelChatBudgetInfoSchema),
  constraints: z.array(ModelChatConstraintSchema),
  missingInformation: z.array(MissingInfoSchema),
  contradictoryRequirements: z.array(ModelChatContradictionSchema),
  irrelevantMessages: z.array(IrrelevantMessageSchema),
  clarificationQuestions: z.array(ChatClarificationQuestionSchema),
});

export const ChatUnverifiedClaimWarningSchema = z.object({
  sourceId: z.string().min(1),
  sourceType: z.enum([
    "project_requirement",
    "deliverable",
    "deadline",
    "client_expectation",
    "technical_requirement",
    "budget_information",
    "constraint",
    "contradiction",
  ]),
  quote: z.string(),
  reason: z.string().min(1),
});

export const MessyChatMetaSchema = z.object({
  extractionId: z.string().min(1),
  extractedAt: z.string().min(1),
  modelUsed: z.string().min(1),
  inputWordCount: z.number().int().nonnegative(),
  inputCharCount: z.number().int().nonnegative(),
  messageCount: z.number().int().nonnegative(),
  totalQuotesChecked: z.number().int().nonnegative(),
  verifiedQuotesCount: z.number().int().nonnegative(),
  verifiedQuoteRate: z.number().min(0).max(1),
  tokenUsage: TokenUsageSchema.optional(),
});

/**
 * Full verified output schema returned by MessyChatCleanerService.cleanConversation().
 */
export const MessyChatExtractionSchema = z.object({
  meta: MessyChatMetaSchema,
  conversationSummary: ConversationSummarySchema,
  projectRequirements: z.array(ChatProjectRequirementSchema),
  deliverables: z.array(ChatDeliverableSchema),
  deadlines: z.array(ChatDeadlineSchema),
  clientExpectations: z.array(ChatClientExpectationSchema),
  technicalRequirements: z.array(ChatTechnicalRequirementSchema),
  budgetInformation: z.array(ChatBudgetInfoSchema),
  constraints: z.array(ChatConstraintSchema),
  missingInformation: z.array(MissingInfoSchema),
  contradictoryRequirements: z.array(ChatContradictionSchema),
  irrelevantMessages: z.array(IrrelevantMessageSchema),
  clarificationQuestions: z.array(ChatClarificationQuestionSchema),
  unverifiedClaimWarnings: z.array(ChatUnverifiedClaimWarningSchema),
});

export type ValidatedMessyChatInput = z.infer<typeof MessyChatInputSchema>;
export type ModelMessyChatExtraction = z.infer<
  typeof ModelMessyChatExtractionSchema
>;
export type MessyChatExtraction = z.infer<typeof MessyChatExtractionSchema>;
export type VerifiedChatEvidence = z.infer<typeof VerifiedChatEvidenceSchema>;
export type ChatUnverifiedClaimWarning = z.infer<
  typeof ChatUnverifiedClaimWarningSchema
>;
