import type { SupabaseClient } from '@supabase/supabase-js';
import { approvalRepository } from '../repositories/approval.repo';
import type { UpdateApprovalInput } from '../schemas/approval.schema';

/**
 * Manages approval status transitions and audit history for project briefs.
 */
export class ApprovalService {
  getBriefApproval(supabase: SupabaseClient, briefId: string) {
    return approvalRepository.getBriefApproval(supabase, briefId);
  }

  updateBriefApproval(
    supabase: SupabaseClient,
    briefId: string,
    reviewerId: string,
    input: UpdateApprovalInput
  ) {
    return approvalRepository.updateBriefApproval(
      supabase,
      briefId,
      reviewerId,
      input.status,
      input.comment
    );
  }
}

export const approvalService = new ApprovalService();
