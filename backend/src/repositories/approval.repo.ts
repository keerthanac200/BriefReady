import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApprovalStatus } from '../types/ai-contract.types';
import { mapSupabaseError, unwrapSingle } from './supabase-error';

interface BriefApprovalRow {
  id: string;
  project_id: string;
  approval_status: ApprovalStatus;
  updated_at: string;
}

export class ApprovalRepository {
  async getBriefApproval(supabase: SupabaseClient, briefId: string) {
    const { data: brief, error: briefError } = await supabase
      .from('briefs')
      .select('id, project_id, approval_status, updated_at')
      .eq('id', briefId)
      .single();

    const verified = unwrapSingle<BriefApprovalRow>(brief, briefError, 'Brief');

    const { data: logs, error: logsError } = await supabase
      .from('approval_logs')
      .select('*')
      .eq('brief_id', briefId)
      .order('created_at', { ascending: false });

    if (logsError) throw mapSupabaseError(logsError, 'Approval logs');

    return {
      briefId: verified.id,
      projectId: verified.project_id,
      status: verified.approval_status,
      updatedAt: verified.updated_at,
      history: logs ?? [],
    };
  }

  async updateBriefApproval(
    supabase: SupabaseClient,
    briefId: string,
    reviewerId: string,
    newStatus: ApprovalStatus,
    comment?: string
  ) {
    const { data: existing, error: fetchError } = await supabase
      .from('briefs')
      .select('id, project_id, approval_status')
      .eq('id', briefId)
      .single();

    const current = unwrapSingle<Pick<BriefApprovalRow, 'id' | 'project_id' | 'approval_status'>>(
      existing,
      fetchError,
      'Brief'
    );

    const { data: updated, error: updateError } = await supabase
      .from('briefs')
      .update({ approval_status: newStatus })
      .eq('id', briefId)
      .select('id, project_id, approval_status, updated_at')
      .single();

    const updatedBrief = unwrapSingle<BriefApprovalRow>(updated, updateError, 'Brief');

    const { data: logEntry, error: logError } = await supabase
      .from('approval_logs')
      .insert({
        brief_id: briefId,
        project_id: current.project_id,
        reviewer_id: reviewerId,
        previous_status: current.approval_status,
        new_status: newStatus,
        comment: comment ?? null,
      })
      .select('*')
      .single();

    const createdLog = unwrapSingle(logEntry, logError, 'Approval log');

    return {
      briefId: updatedBrief.id,
      projectId: updatedBrief.project_id,
      status: updatedBrief.approval_status,
      updatedAt: updatedBrief.updated_at,
      latestLog: createdLog,
    };
  }
}

export const approvalRepository = new ApprovalRepository();
