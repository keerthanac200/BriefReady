import { z } from 'zod';
import { priorityLevelSchema, requirementCategorySchema } from './brief.schema';

export const projectStatusSchema = z.enum(['draft', 'active', 'completed', 'archived']);
export const taskStatusSchema = z.enum(['todo', 'in_progress', 'done', 'blocked']);

export const projectIdParamSchema = z.object({
  projectId: z.string().uuid('projectId must be a valid UUID'),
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

export const createProjectBodySchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(160),
  clientName: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  projectType: z.string().trim().min(2).max(80).optional(),
});

export const updateProjectBodySchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    clientName: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    projectType: z.string().trim().min(2).max(80).optional(),
    status: projectStatusSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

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

export type CreateProjectInput = z.infer<typeof createProjectBodySchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectBodySchema>;
export type CreateRequirementInput = z.infer<typeof createRequirementBodySchema>;
export type UpdateRequirementInput = z.infer<typeof updateRequirementBodySchema>;
export type CreateTaskInput = z.infer<typeof createTaskBodySchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskBodySchema>;
export type CreateChecklistItemInput = z.infer<typeof createChecklistItemBodySchema>;
export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemBodySchema>;
