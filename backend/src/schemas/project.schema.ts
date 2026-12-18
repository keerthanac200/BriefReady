import { z } from 'zod';
import {
  compareBriefVersionsBodySchema,
  priorityLevelSchema,
  requirementCategorySchema,
  structuredBriefPayloadSchema,
  structuredBriefUpdatePayloadSchema,
  updateBriefBodySchema,
  versionIdentifierSchema,
} from './brief.schema';

export const projectStatusSchema = z.enum(['draft', 'active', 'completed', 'archived']);
export const taskStatusSchema = z.enum(['todo', 'in_progress', 'done', 'blocked']);

export const projectIdParamSchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID'),
});

export const projectVersionParamSchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID'),
  version: versionIdentifierSchema,
});

export const getProjectVersionQuerySchema = z.object({
  briefId: z.string().uuid('briefId must be a valid UUID').optional(),
});

export const requirementIdParamSchema = z.object({
  requirementId: z.string().uuid('requirementId must be a valid UUID'),
});

export const taskIdParamSchema = z.object({
  taskId: z.string().uuid('taskId must be a valid UUID'),
});

export const checklistItemIdParamSchema = z.object({
  itemId: z.string().uuid('itemId must be a valid UUID'),
});

export const listProjectsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().max(120).optional(),
  projectType: z.string().trim().max(80).optional(),
  status: projectStatusSchema.optional(),
  sortBy: z.enum(['updated_at', 'created_at', 'name']).default('updated_at'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const listProjectVersionsQuerySchema = z.object({
  briefId: z.string().uuid('briefId must be a valid UUID').optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const createProjectBodySchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(160),
  clientName: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  projectType: z.string().trim().min(2).max(80).optional(),
});

export const saveProjectBodySchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID').optional(),
  projectTitle: z.string().trim().min(2, 'Project title must be at least 2 characters').max(160),
  clientName: z.string().trim().min(2).max(120).optional(),
  projectType: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(2000).optional(),
  status: projectStatusSchema.optional(),
  rawRequest: z
    .string()
    .trim()
    .min(10, 'Raw request must be at least 10 characters')
    .max(25000, 'Raw request cannot exceed 25,000 characters'),
  structuredAnalysis: structuredBriefPayloadSchema,
  changeSummary: z.string().trim().min(1).max(300).optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
  allowDuplicate: z.boolean().default(false),
});

export const updateProjectBodySchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    clientName: z.string().trim().min(2).max(120).nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    projectType: z.string().trim().min(2).max(80).nullable().optional(),
    status: projectStatusSchema.optional(),
    expectedVersion: z.number().int().min(1).max(2147483647).optional(),
    rawRequest: z.string().trim().min(10).max(25000).optional(),
    structuredAnalysis: structuredBriefUpdatePayloadSchema.optional(),
    brief: updateBriefBodySchema.optional(),
    changeSummary: z.string().trim().min(1).max(300).optional(),
  })
  .refine(
    (data) => Object.keys(data).some((key) => key !== 'changeSummary' && key !== 'expectedVersion'),
    {
      message: 'At least one field must be provided for update',
    }
  );

export const createRequirementBodySchema = z.object({
  briefId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(2000),
  category: requirementCategorySchema.default('functional'),
  priority: priorityLevelSchema.default('medium'),
});

export const updateRequirementBodySchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().min(2).max(2000).optional(),
    category: requirementCategorySchema.optional(),
    priority: priorityLevelSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const createTaskBodySchema = z.object({
  briefId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
  acceptanceCriteria: z.array(z.string().trim().min(1)).default([]),
  priority: priorityLevelSchema.default('medium'),
  estimatedEffort: z.string().trim().max(100).optional(),
  dueDate: z.string().datetime({ offset: true }).optional(),
});

export const updateTaskBodySchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    acceptanceCriteria: z.array(z.string().trim().min(1)).optional(),
    priority: priorityLevelSchema.optional(),
    status: taskStatusSchema.optional(),
    estimatedEffort: z.string().trim().max(100).optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const createChecklistItemBodySchema = z.object({
  briefId: z.string().uuid().optional(),
  label: z.string().trim().min(2).max(300),
  category: z.string().trim().max(100).optional(),
  isRequired: z.boolean().default(true),
});

export const updateChecklistItemBodySchema = z
  .object({
    label: z.string().trim().min(2).max(300).optional(),
    category: z.string().trim().max(100).optional(),
    isRequired: z.boolean().optional(),
    isCompleted: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const compareProjectVersionsBodySchema = compareBriefVersionsBodySchema.extend({
  briefId: z.string().uuid('briefId must be a valid UUID').optional(),
});

export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
export type ListProjectVersionsQuery = z.infer<typeof listProjectVersionsQuerySchema>;
export type GetProjectVersionQuery = z.infer<typeof getProjectVersionQuerySchema>;
export type CompareProjectVersionsInput = z.infer<typeof compareProjectVersionsBodySchema>;
export type CreateProjectInput = z.infer<typeof createProjectBodySchema>;
export type SaveProjectInput = z.infer<typeof saveProjectBodySchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectBodySchema>;
export type CreateRequirementInput = z.infer<typeof createRequirementBodySchema>;
export type UpdateRequirementInput = z.infer<typeof updateRequirementBodySchema>;
export type CreateTaskInput = z.infer<typeof createTaskBodySchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskBodySchema>;
export type CreateChecklistItemInput = z.infer<typeof createChecklistItemBodySchema>;
export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemBodySchema>;
