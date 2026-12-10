import type { Request, Response } from 'express';
import { getAuthContext } from '../middlewares/auth.middleware';
import type { UpdateApprovalInput } from '../schemas/approval.schema';
import { approvalService } from '../services/approval.service';

export async function getBriefApproval(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const approval = await approvalService.getBriefApproval(supabase, briefId);

  res.status(200).json({
    success: true,
    data: approval,
  });
}

export async function updateBriefApproval(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const input = req.validated?.body as UpdateApprovalInput;
  const approval = await approvalService.updateBriefApproval(supabase, briefId, userId, input);

  res.status(200).json({
    success: true,
    data: approval,
  });
}
