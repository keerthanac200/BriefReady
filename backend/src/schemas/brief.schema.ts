import { z } from 'zod';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PG_INT4 = 2147483647;

export function isValidVersionIdentifier(value: string): boolean {
  if (UUID_REGEX.test(value)) {
    return true;
  }
  if (/^[1-9]\d{0,9}$/.test(value)) {
    const num = Number(value);
    return Number.isSafeInteger(num) && num >= 1 && num <= MAX_PG_INT4;
  }
  return false;
}

export const versionIdentifierSchema = z
  .string()
  .trim()
  .min(1, 'version identifier is required')
  .max(64)
  .refine(isValidVersionIdentifier, {
    message: `version parameter must be a positive integer (1..${MAX_PG_INT4}) or a valid UUID`,
  });

export const priorityLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);

export const requirementCategorySchema = z.enum([
  'functional',
  'non_functional',
  'technical',
  'constraint',
]);

export const extractedRequirementSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(2000),
  category: requirementCategorySchema,
  priority: priorityLevelSchema,
});

export const extractedDeliverableSchema = z.object({
  id: z.string().uuid('Deliverable id must be a valid UUID').optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(2000),
  acceptanceCriteria: z.array(z.string().trim().min(1)).default([]),
  estimatedEffort: z.string().trim().max(100).optional(),
});

export const checklistItemSchema = z.object({
  id: z.string().uuid('Checklist item id must be a valid UUID').optional(),
  label: z.string().trim().min(2).max(300),
  category: z.string().trim().max(100).optional(),
  isRequired: z.boolean().default(true),
});

function withUniqueItemIds<T extends z.ZodType<{ id?: string }>>(
  itemSchema: T,
  itemLabel: string
) {
  return z.array(itemSchema).superRefine((items, ctx) => {
    const seenIds = new Set<string>();
    items.forEach((item, index) => {
      const normalizedId = item.id?.toLowerCase();
      if (!normalizedId) return;
      if (seenIds.has(normalizedId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, 'id'],
          message: `Duplicate ${itemLabel} id '${item.id}' is not allowed`,
        });
        return;
      }
      seenIds.add(normalizedId);
    });
  });
}

export const deliverablesArraySchema = withUniqueItemIds(
  extractedDeliverableSchema,
  'deliverable'
);

export const checklistItemsArraySchema = withUniqueItemIds(
  checklistItemSchema,
  'checklist item'
);

export const verifiedEvidenceRecordSchema = z
  .object({
    quote: z.string().min(1),
    contextNote: z.string().optional(),
    exactMatch: z.boolean().optional(),
    normalizedMatch: z.boolean().optional(),
    quoteVerified: z.boolean(),
    startIndex: z.number().int().nonnegative().nullable().optional(),
    endIndex: z.number().int().nonnegative().nullable().optional(),
  })
  .passthrough();

export const intelligenceMetaSchema = z
  .object({
    analysisId: z.string().min(1),
    analyzedAt: z.string().min(1),
    modelUsed: z.string().min(1),
    inputWordCount: z.number().int().nonnegative().optional(),
    totalQuotesChecked: z.number().int().nonnegative().optional(),
    verifiedQuotesCount: z.number().int().nonnegative().optional(),
    verifiedQuoteRate: z.number().min(0).max(1),
    tokenUsage: z
      .object({
        promptTokens: z.number().int().nonnegative(),
        outputTokens: z.number().int().nonnegative(),
        thoughtsTokens: z.number().int().nonnegative().optional(),
        totalTokens: z.number().int().nonnegative(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const intelligenceConfirmedRequirementSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    description: z.string().min(1),
    category: z.string().min(1).optional(),
    priority: z.string().min(1).optional(),
    isExplicitlyStated: z.boolean().optional(),
    evidence: z.array(verifiedEvidenceRecordSchema).optional(),
  })
  .passthrough();

export const intelligenceUnclearRequirementSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    description: z.string().min(1),
    ambiguityReason: z.string().optional(),
    assumptionRisk: z.string().optional(),
    evidence: z.array(verifiedEvidenceRecordSchema).optional(),
    relatedQuestionIds: z.array(z.string()).optional(),
    demotedFromConfirmed: z.boolean().optional(),
  })
  .passthrough();

export const intelligenceContradictionStatementSchema = z
  .object({
    quote: z.string().min(1),
    interpretation: z.string().min(1),
    exactMatch: z.boolean().optional(),
    normalizedMatch: z.boolean().optional(),
    quoteVerified: z.boolean(),
    startIndex: z.number().int().nonnegative().nullable().optional(),
    endIndex: z.number().int().nonnegative().nullable().optional(),
  })
  .passthrough();

export const intelligenceContradictionSchema = z
  .object({
    id: z.string().min(1),
    conflictType: z.string().min(1),
    summary: z.string().min(1),
    severity: z.string().min(1),
    statementA: intelligenceContradictionStatementSchema,
    statementB: intelligenceContradictionStatementSchema,
    resolutionNeeded: z.string().min(1),
  })
  .passthrough();

export const intelligenceHighlightSchema = z
  .object({
    quote: z.string().min(1),
    exactMatch: z.boolean().optional(),
    normalizedMatch: z.boolean().optional(),
    quoteVerified: z.literal(true),
    startIndex: z.number().int().nonnegative(),
    endIndex: z.number().int().nonnegative(),
    tagType: z.enum(['confirmed', 'unclear', 'vagueness', 'contradiction']),
    targetId: z.string().min(1),
    label: z.string().min(1),
  })
  .passthrough();

export const intelligenceUnverifiedClaimWarningSchema = z
  .object({
    sourceId: z.string().min(1),
    sourceType: z.string().min(1),
    quote: z.string(),
    reason: z.string().min(1),
  })
  .passthrough();

export const briefIntelligenceSchema = z
  .object({
    meta: intelligenceMetaSchema,
    requirements: z
      .object({
        confirmed: z.array(intelligenceConfirmedRequirementSchema).default([]),
        unclear: z.array(intelligenceUnclearRequirementSchema).default([]),
      })
      .passthrough(),
    missingInformation: z.array(z.unknown()).optional(),
    vaguenessFlags: z.array(z.unknown()).optional(),
    contradictions: z.array(intelligenceContradictionSchema).optional(),
    clarificationQuestions: z.array(z.unknown()).optional(),
    projectBrief: z.record(z.string(), z.unknown()).optional(),
    deliverablesChecklist: z.array(z.unknown()).optional(),
    toolkitRecommendations: z.array(z.unknown()).optional(),
    evidenceHighlights: z.array(intelligenceHighlightSchema).optional(),
    unverifiedClaimWarnings: z.array(intelligenceUnverifiedClaimWarningSchema).default([]),
    clarityScore: z
      .object({
        isSupportingMetric: z.boolean().optional(),
        overallScore: z.number().min(0).max(100),
        rating: z.string().min(1),
        summary: z.string().min(1),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const structuredBriefPayloadSchema = z.object({
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().min(10).max(5000),
  problemStatement: z.string().trim().min(5).max(5000),
  targetAudience: z.string().trim().max(1000).optional(),
  goals: z.array(z.string().trim().min(1)).default([]),
  scope: z.object({
    inScope: z.array(z.string().trim().min(1)).default([]),
    outOfScope: z.array(z.string().trim().min(1)).default([]),
  }),
  requirements: z.array(extractedRequirementSchema).default([]),
  deliverables: deliverablesArraySchema.default([]),
  checklist: checklistItemsArraySchema.default([]),
  assumptions: z.array(z.string().trim().min(1)).default([]),
  openQuestions: z.array(z.string().trim().min(1)).default([]),
  risks: z
    .array(
      z.object({
        description: z.string().trim().min(2).max(1000),
        severity: priorityLevelSchema,
        mitigation: z.string().trim().max(1000).optional(),
      })
    )
    .default([]),
  intelligence: briefIntelligenceSchema.optional(),
});

/**
 * Partial-collection update variant of StructuredBriefPayload for PATCH endpoints.
 * Omits `.default([])` on collections so omitted arrays remain `undefined` (unchanged)
 * instead of silently instructing the repository to delete all existing items.
 */
export const structuredBriefUpdatePayloadSchema = z.object({
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().min(10).max(5000),
  problemStatement: z.string().trim().min(5).max(5000),
  targetAudience: z.string().trim().max(1000).nullable().optional(),
  goals: z.array(z.string().trim().min(1)).optional(),
  scope: z
    .object({
      inScope: z.array(z.string().trim().min(1)).default([]),
      outOfScope: z.array(z.string().trim().min(1)).default([]),
    })
    .optional(),
  requirements: z.array(extractedRequirementSchema).optional(),
  deliverables: deliverablesArraySchema.optional(),
  checklist: checklistItemsArraySchema.optional(),
  assumptions: z.array(z.string().trim().min(1)).optional(),
  openQuestions: z.array(z.string().trim().min(1)).optional(),
  risks: structuredBriefPayloadSchema.shape.risks.optional(),
  intelligence: briefIntelligenceSchema.optional(),
});

export const briefInputSourceSchema = z.enum(['text', 'voice_transcript', 'cleaned_chat']);

export const voiceMetadataBodySchema = z.object({
  wasTranscriptEdited: z.boolean().optional(),
  language: z.string().trim().min(2).max(20).optional(),
  durationSeconds: z.number().nonnegative().max(7200).optional(),
});

export const analyzeBriefBodySchema = z
  .object({
    rawRequest: z
      .string()
      .trim()
      .min(10, 'Client request must be at least 10 characters')
      .max(15000, 'Client request cannot exceed 15,000 characters'),
    projectTitle: z.string().trim().min(2).max(160).optional(),
    clientName: z.string().trim().min(2).max(120).optional(),
    projectType: z.string().trim().min(2).max(80).optional(),
    additionalContext: z.string().trim().max(5000).optional(),
    inputSource: briefInputSourceSchema.optional(),
    voiceMetadata: voiceMetadataBodySchema.optional(),
    projectId: z.string().uuid('projectId must be a valid UUID').optional(),
    save: z.boolean().default(false),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
    // Preserve Round 2 behavior where re-analyzing with save:true creates a fresh brief unless opt-out
    allowDuplicate: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    const additionalContext = data.additionalContext?.trim();
    if (additionalContext) {
      const combinedLength =
        data.rawRequest.length + '\n\nAdditional context:\n'.length + additionalContext.length;
      if (combinedLength > 15000) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rawRequest'],
          message:
            'Combined client request and additional context cannot exceed 15,000 characters',
        });
      }
    }
  });

export const createBriefBodySchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID'),
  rawRequest: z.string().trim().min(10).max(25000),
  structuredBrief: structuredBriefPayloadSchema,
  changeSummary: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export const updateBriefBodySchema = z
  .object({
    expectedVersion: z.number().int().min(1).max(MAX_PG_INT4).optional(),
    rawRequest: z.string().trim().min(10).max(25000).optional(),
    title: z.string().trim().min(2).max(200).optional(),
    summary: z.string().trim().min(10).max(5000).optional(),
    problemStatement: z.string().trim().min(5).max(5000).optional(),
    targetAudience: z.string().trim().max(1000).nullable().optional(),
    goals: z.array(z.string().trim().min(1)).optional(),
    scope: z
      .object({
        inScope: z.array(z.string().trim().min(1)),
        outOfScope: z.array(z.string().trim().min(1)),
      })
      .optional(),
    assumptions: z.array(z.string().trim().min(1)).optional(),
    openQuestions: z.array(z.string().trim().min(1)).optional(),
    risks: structuredBriefPayloadSchema.shape.risks.optional(),
    requirements: z.array(extractedRequirementSchema).optional(),
    deliverables: deliverablesArraySchema.optional(),
    checklist: checklistItemsArraySchema.optional(),
    intelligence: briefIntelligenceSchema.optional(),
    changeSummary: z.string().trim().min(1).max(300).optional(),
  })
  .refine(
    (data) => Object.keys(data).some((key) => key !== 'changeSummary' && key !== 'expectedVersion'),
    {
      message: 'At least one field must be provided for update',
    }
  );

export const briefIdParamSchema = z.object({
  briefId: z.string().uuid('briefId must be a valid UUID'),
});

export const briefVersionParamSchema = z.object({
  briefId: z.string().uuid('briefId must be a valid UUID'),
  version: versionIdentifierSchema,
});

export const listBriefsQuerySchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID').optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const listBriefVersionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const versionReferenceInputSchema = z.preprocess(
  (val) => (typeof val === 'number' && Number.isInteger(val) ? String(val) : val),
  versionIdentifierSchema
);

export const compareBriefVersionsBodySchema = z
  .object({
    previousVersion: versionReferenceInputSchema,
    currentVersion: versionReferenceInputSchema,
  })
  .refine((data) => data.previousVersion !== data.currentVersion, {
    message: 'previousVersion and currentVersion must refer to different versions',
    path: ['currentVersion'],
  });

export type BriefIntelligencePayload = z.infer<typeof briefIntelligenceSchema>;
export type StructuredBriefPayload = z.infer<typeof structuredBriefPayloadSchema>;
export type AnalyzeBriefInput = z.infer<typeof analyzeBriefBodySchema>;
export type CreateBriefInput = z.infer<typeof createBriefBodySchema>;
export type UpdateBriefInput = z.infer<typeof updateBriefBodySchema>;
export type ListBriefsQuery = z.infer<typeof listBriefsQuerySchema>;
export type ListBriefVersionsQuery = z.infer<typeof listBriefVersionsQuerySchema>;
export type CompareBriefVersionsInput = z.infer<typeof compareBriefVersionsBodySchema>;
