import { z } from 'zod';

export const approvalStatusSchema = z.enum([
  'draft',
  'in_review',
  'changes_requested',
  'approved',
  'rejected',
]);

export const updateApprovalBodySchema = z
  .object({
    status: approvalStatusSchema,
    comment: z.string().trim().max(2000).optional(),
  })
  .refine(
    (data) => {
      if (data.status === 'changes_requested' || data.status === 'rejected') {
        return Boolean(data.comment && data.comment.length > 0);
      }
      return true;
    },
    {
      message: 'A review comment is required when requesting changes or rejecting a brief',
      path: ['comment'],
    }
  );

export type UpdateApprovalInput = z.infer<typeof updateApprovalBodySchema>;
