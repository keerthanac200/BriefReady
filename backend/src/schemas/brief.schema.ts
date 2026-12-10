import { z } from 'zod';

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
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(2000),
  acceptanceCriteria: z.array(z.string().trim().min(1)).default([]),
  estimatedEffort: z.string().trim().max(100).optional(),
});

export const checklistItemSchema = z.object({
  label: z.string().trim().min(2).max(300),
  category: z.string().trim().max(100).optional(),
  isRequired: z.boolean().default(true),
});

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
  deliverables: z.array(extractedDeliverableSchema).default([]),
  checklist: z.array(checklistItemSchema).default([]),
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
});

export const analyzeBriefBodySchema = z.object({
  rawRequest: z
    .string()
    .trim()
    .min(10, 'Client request must be at least 10 characters')
    .max(25000, 'Client request cannot exceed 25,000 characters'),
  projectTitle: z.string().trim().min(2).max(160).optional(),
  clientName: z.string().trim().min(2).max(120).optional(),
  projectType: z.string().trim().min(2).max(80).optional(),
  additionalContext: z.string().trim().max(5000).optional(),
  projectId: z.string().uuid('projectId must be a valid UUID').optional(),
  save: z.boolean().default(false),
});

export const createBriefBodySchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID'),
  rawRequest: z.string().trim().min(10).max(25000),
  structuredBrief: structuredBriefPayloadSchema,
});

export const updateBriefBodySchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    summary: z.string().trim().min(10).max(5000).optional(),
    problemStatement: z.string().trim().min(5).max(5000).optional(),
    targetAudience: z.string().trim().max(1000).optional(),
    goals: z.array(z.string().trim().min(1)).optional(),
    scope: z
      .object({
        inScope: z.array(z.string().trim().min(1)),
        outOfScope: z.array(z.string().trim().min(1)),
      })
      .optional(),
    assumptions: z.array(z.string().trim().min(1)).optional(),
    openQuestions: z.array(z.string().trim().min(1)).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const briefIdParamSchema = z.object({
  briefId: z.string().uuid('briefId must be a valid UUID'),
});

export const listBriefsQuerySchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID').optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type AnalyzeBriefInput = z.infer<typeof analyzeBriefBodySchema>;
export type CreateBriefInput = z.infer<typeof createBriefBodySchema>;
export type UpdateBriefInput = z.infer<typeof updateBriefBodySchema>;
export type ListBriefsQuery = z.infer<typeof listBriefsQuerySchema>;
