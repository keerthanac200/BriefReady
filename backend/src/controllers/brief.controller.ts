import type { Request, Response } from 'express';
import { getAuthContext } from '../middlewares/auth.middleware';
import type {
  AnalyzeBriefInput,
  CreateBriefInput,
  ListBriefsQuery,
  UpdateBriefInput,
} from '../schemas/brief.schema';
import { briefService } from '../services/brief.service';

export async function analyzeBrief(req: Request, res: Response): Promise<void> {
  const input = req.validated?.body as AnalyzeBriefInput;
  const result = await briefService.analyzeClientRequest(input, {
    supabase: req.supabase,
    userId: req.user?.id,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
}

export async function listBriefs(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const query = req.validated?.query as ListBriefsQuery;
  const briefs = await briefService.listBriefs(supabase, query);

  res.status(200).json({
    success: true,
    data: briefs,
  });
}

export async function getBriefById(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const brief = await briefService.getBriefById(supabase, briefId);

  res.status(200).json({
    success: true,
    data: brief,
  });
}

export async function createBrief(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const input = req.validated?.body as CreateBriefInput;
  const created = await briefService.createBrief(supabase, userId, input);

  res.status(201).json({
    success: true,
    data: created,
  });
}

export async function updateBrief(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const input = req.validated?.body as UpdateBriefInput;
  const updated = await briefService.updateBrief(supabase, briefId, input);

  res.status(200).json({
    success: true,
    data: updated,
  });
}
