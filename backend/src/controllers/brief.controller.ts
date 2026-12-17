import type { Request, Response } from 'express';
import { getAuthContext } from '../middlewares/auth.middleware';
import type {
  AnalyzeBriefInput,
  CompareBriefVersionsInput,
  CreateBriefInput,
  ListBriefsQuery,
  ListBriefVersionsQuery,
  UpdateBriefInput,
} from '../schemas/brief.schema';
import { briefService } from '../services/brief.service';
import { versionComparisonService } from '../services/version-comparison.service';

export async function analyzeBrief(req: Request, res: Response): Promise<void> {
  const input = req.validated?.body as AnalyzeBriefInput;
  const headerIdempotencyKey =
    typeof req.headers['idempotency-key'] === 'string' &&
    req.headers['idempotency-key'].trim().length >= 4
      ? req.headers['idempotency-key'].trim()
      : undefined;

  const result = await briefService.analyzeClientRequest(
    {
      ...input,
      idempotencyKey: input.idempotencyKey ?? headerIdempotencyKey,
    },
    {
      supabase: req.supabase,
      userId: req.user?.id,
    }
  );

  res.status(200).json({
    success: true,
    data: result,
  });
}

export async function listBriefs(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const query = req.validated?.query as ListBriefsQuery;
  const briefs = await briefService.listBriefs(supabase, query, userId);

  res.status(200).json({
    success: true,
    data: briefs,
  });
}

export async function getBriefById(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const brief = await briefService.getBriefById(supabase, briefId, userId);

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
  const { supabase, userId } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const input = req.validated?.body as UpdateBriefInput;
  const updated = await briefService.updateBrief(supabase, briefId, input, userId);

  res.status(200).json({
    success: true,
    data: updated,
  });
}

export async function listBriefVersions(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const query = req.validated?.query as ListBriefVersionsQuery;
  const result = await briefService.listBriefVersions(supabase, userId, briefId, query);

  res.status(200).json({
    success: true,
    data: result.items,
    meta: result.meta,
  });
}

export async function getBriefVersion(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { briefId, version } = req.validated?.params as {
    briefId: string;
    version: string;
  };
  const snapshot = await briefService.getBriefVersion(supabase, userId, briefId, version);

  res.status(200).json({
    success: true,
    data: snapshot,
  });
}

export async function compareBriefVersions(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { briefId } = req.validated?.params as { briefId: string };
  const input = req.validated?.body as CompareBriefVersionsInput;
  const result = await versionComparisonService.compareBriefVersions(
    supabase,
    userId,
    briefId,
    input
  );

  res.status(200).json({
    success: true,
    data: result,
  });
}
