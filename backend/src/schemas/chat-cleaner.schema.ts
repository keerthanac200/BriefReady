import { z } from 'zod';
import { priorityLevelSchema, requirementCategorySchema } from './brief.schema';

export const chatSourceTypeSchema = z.enum(['whatsapp', 'email', 'slack', 'chat', 'other']);

export const cleanChatBodySchema = z.object({
  rawConversation: z
    .string()
    .trim()
    .min(15, 'Conversation text must be at least 15 characters')
    .max(40000, 'Conversation text cannot exceed 40,000 characters')
    .refine((text) => /[a-zA-Z0-9]{2,}/.test(text), {
      message: 'Conversation text must contain readable message content',
    }),
  sourceType: chatSourceTypeSchema.default('chat'),
  projectTitle: z.string().trim().min(2).max(160).optional(),
  clientName: z.string().trim().min(2).max(120).optional(),
  projectType: z.string().trim().min(2).max(80).optional(),
});

export const cleanedRequirementSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(2000),
  category: requirementCategorySchema,
  priority: priorityLevelSchema,
  status: z.enum(['explicit', 'assumption', 'contradictory']),
  demotedFromConfirmed: z.boolean().optional(),
  speaker: z.string().trim().max(120).optional(),
  sourceQuote: z.string().trim().max(500).optional(),
});

export const cleanedDeliverableSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(2000),
  basis: z.enum(['explicit', 'inferred_needs_confirmation']),
  sourceQuote: z.string().trim().max(500).optional(),
});

export const deadlineStatusSchema = z.enum(['active', 'superseded', 'tentative']);

export const cleanedDeadlineSchema = z.object({
  item: z.string().trim().min(2).max(300),
  dateOrTimeframe: z.string().trim().min(1).max(200),
  isHardDeadline: z.boolean(),
  status: deadlineStatusSchema.optional(),
  supersedesNote: z.string().trim().max(500).optional(),
  messageRef: z.string().trim().max(120).optional(),
  contextNote: z.string().trim().max(500).optional(),
  speaker: z.string().trim().max(120).optional(),
  sourceQuote: z.string().trim().max(500).optional(),
});

export const clientExpectationSchema = z.object({
  expectation: z.string().trim().min(2).max(1000),
  category: z.enum(['quality', 'communication', 'ux', 'timeline', 'budget', 'support', 'other']),
  isExplicit: z.boolean(),
  sourceQuote: z.string().trim().max(500).optional(),
});

export const cleanedConstraintSchema = z.object({
  type: z.enum(['budget', 'timeline', 'technical', 'legal', 'resource', 'other']),
  description: z.string().trim().min(2).max(1000),
  sourceQuote: z.string().trim().max(500).optional(),
});

export const irrelevantMessageSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  reason: z.string().trim().min(2).max(300),
  speaker: z.string().trim().max(120).optional(),
});

export const missingInfoSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  impact: z.enum(['blocker', 'high', 'medium', 'low']),
  whyItMatters: z.string().trim().min(2).max(1000),
});

export const clarificationQuestionSchema = z.object({
  question: z.string().trim().min(5).max(500),
  targetAudience: z.enum(['client', 'product_owner', 'tech_lead', 'stakeholder']),
  priority: z.enum(['must_ask', 'should_ask', 'nice_to_have']),
  whyAsking: z.string().trim().min(2).max(500),
});

export const contradictionItemSchema = z.object({
  summary: z.string().trim().min(2).max(500),
  statementA: z.string().trim().min(2).max(500),
  statementB: z.string().trim().min(2).max(500),
  resolutionNeeded: z.string().trim().min(2).max(500),
});

export const cleanedChatModelOutputSchema = z.object({
  projectRequirements: z.array(cleanedRequirementSchema).default([]),
  deliverables: z.array(cleanedDeliverableSchema).default([]),
  deadlines: z.array(cleanedDeadlineSchema).default([]),
  clientExpectations: z.array(clientExpectationSchema).default([]),
  constraints: z.array(cleanedConstraintSchema).default([]),
  irrelevantMessages: z.array(irrelevantMessageSchema).default([]),
  missingInformation: z.array(missingInfoSchema).default([]),
  clarificationQuestions: z.array(clarificationQuestionSchema).default([]),
  contradictions: z.array(contradictionItemSchema).default([]),
  cleanedBriefInput: z.string().trim().min(10).max(25000),
});

export const chatUnverifiedClaimWarningSchema = z.object({
  sourceId: z.string().trim().min(1),
  sourceType: z.enum([
    'project_requirement',
    'deliverable',
    'deadline',
    'client_expectation',
    'technical_requirement',
    'budget_information',
    'constraint',
    'contradiction',
  ]),
  quote: z.string(),
  reason: z.string().trim().min(1),
});

export const cleanedChatResultSchema = cleanedChatModelOutputSchema.extend({
  sourceType: chatSourceTypeSchema,
  verifiedQuoteRate: z.number().min(0).max(1).optional(),
  unverifiedClaimWarnings: z.array(chatUnverifiedClaimWarningSchema).optional(),
  modelMetadata: z
    .object({
      provider: z.string().min(1),
      model: z.string().min(1).optional(),
      processedAt: z.string().min(1),
    })
    .optional(),
});

export type CleanChatInput = z.infer<typeof cleanChatBodySchema>;
export type CleanedChatModelOutput = z.infer<typeof cleanedChatModelOutputSchema>;
export type CleanedChatResult = z.infer<typeof cleanedChatResultSchema>;
