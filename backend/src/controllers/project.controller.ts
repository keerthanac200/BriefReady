import type { Request, Response } from 'express';
import { getAuthContext } from '../middlewares/auth.middleware';
import type {
  CompareProjectVersionsInput,
  CreateChecklistItemInput,
  CreateProjectInput,
  CreateRequirementInput,
  CreateTaskInput,
  GetProjectVersionQuery,
  ListProjectsQuery,
  ListProjectVersionsQuery,
  SaveProjectInput,
  UpdateChecklistItemInput,
  UpdateProjectInput,
  UpdateRequirementInput,
  UpdateTaskInput,
} from '../schemas/project.schema';
import { projectService } from '../services/project.service';
import { versionComparisonService } from '../services/version-comparison.service';

export async function listProjects(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const query = req.validated?.query as ListProjectsQuery;
  const result = await projectService.listProjects(supabase, userId, query);
  res.status(200).json({
    success: true,
    data: result.items,
    meta: result.meta,
  });
}

export async function getProjectById(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const project = await projectService.getProjectById(supabase, userId, projectId);
  res.status(200).json({ success: true, data: project });
}

export async function createProject(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const input = req.validated?.body as CreateProjectInput;
  const project = await projectService.createProject(supabase, userId, input);
  res.status(201).json({ success: true, data: project });
}

export async function saveProject(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const body = req.validated?.body as SaveProjectInput;
  const headerIdempotencyKey =
    typeof req.headers['idempotency-key'] === 'string' &&
    req.headers['idempotency-key'].trim().length >= 4
      ? req.headers['idempotency-key'].trim()
      : undefined;

  const result = await projectService.saveProject(supabase, userId, {
    ...body,
    idempotencyKey: body.idempotencyKey ?? headerIdempotencyKey,
  });

  res.status(result.deduplicated ? 200 : 201).json({
    success: true,
    data: result,
  });
}

export async function updateProject(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const input = req.validated?.body as UpdateProjectInput;
  const project = await projectService.updateProject(supabase, userId, projectId, input);
  res.status(200).json({ success: true, data: project });
}

export async function deleteProject(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const result = await projectService.deleteProject(supabase, userId, projectId);
  res.status(200).json({ success: true, data: result });
}

export async function listProjectVersions(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const query = req.validated?.query as ListProjectVersionsQuery;
  const result = await projectService.listProjectVersions(supabase, userId, projectId, query);
  res.status(200).json({
    success: true,
    data: result.items,
    meta: result.meta,
  });
}

export async function getProjectVersion(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId, version } = req.validated?.params as {
    projectId: string;
    version: string;
  };
  const query = req.validated?.query as GetProjectVersionQuery | undefined;
  const snapshot = await projectService.getProjectVersion(
    supabase,
    userId,
    projectId,
    version,
    query
  );
  res.status(200).json({ success: true, data: snapshot });
}

export async function compareProjectVersions(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const input = req.validated?.body as CompareProjectVersionsInput;
  const result = await versionComparisonService.compareProjectVersions(
    supabase,
    userId,
    projectId,
    input
  );
  res.status(200).json({ success: true, data: result });
}

export async function addRequirement(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const input = req.validated?.body as CreateRequirementInput;
  const requirement = await projectService.addRequirement(supabase, userId, projectId, input);
  res.status(201).json({ success: true, data: requirement });
}

export async function updateRequirement(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { requirementId } = req.validated?.params as { requirementId: string };
  const input = req.validated?.body as UpdateRequirementInput;
  const requirement = await projectService.updateRequirement(supabase, requirementId, input, userId);
  res.status(200).json({ success: true, data: requirement });
}

export async function addTask(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const input = req.validated?.body as CreateTaskInput;
  const task = await projectService.addTask(supabase, userId, projectId, input);
  res.status(201).json({ success: true, data: task });
}

export async function updateTask(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { taskId } = req.validated?.params as { taskId: string };
  const input = req.validated?.body as UpdateTaskInput;
  const task = await projectService.updateTask(supabase, taskId, input, userId);
  res.status(200).json({ success: true, data: task });
}

export async function addChecklistItem(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const input = req.validated?.body as CreateChecklistItemInput;
  const item = await projectService.addChecklistItem(supabase, userId, projectId, input);
  res.status(201).json({ success: true, data: item });
}

export async function updateChecklistItem(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { itemId } = req.validated?.params as { itemId: string };
  const input = req.validated?.body as UpdateChecklistItemInput;
  const item = await projectService.updateChecklistItem(supabase, itemId, input, userId);
  res.status(200).json({ success: true, data: item });
}
