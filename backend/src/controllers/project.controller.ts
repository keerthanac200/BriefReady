import type { Request, Response } from 'express';
import { getAuthContext } from '../middlewares/auth.middleware';
import type {
  CreateChecklistItemInput,
  CreateProjectInput,
  CreateRequirementInput,
  CreateTaskInput,
  UpdateChecklistItemInput,
  UpdateProjectInput,
  UpdateRequirementInput,
  UpdateTaskInput,
} from '../schemas/project.schema';
import { projectService } from '../services/project.service';

export async function listProjects(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const projects = await projectService.listProjects(supabase);
  res.status(200).json({ success: true, data: projects });
}

export async function getProjectById(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const project = await projectService.getProjectById(supabase, projectId);
  res.status(200).json({ success: true, data: project });
}

export async function createProject(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const input = req.validated?.body as CreateProjectInput;
  const project = await projectService.createProject(supabase, userId, input);
  res.status(201).json({ success: true, data: project });
}

export async function updateProject(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const input = req.validated?.body as UpdateProjectInput;
  const project = await projectService.updateProject(supabase, projectId, input);
  res.status(200).json({ success: true, data: project });
}

export async function addRequirement(req: Request, res: Response): Promise<void> {
  const { supabase, userId } = getAuthContext(req);
  const { projectId } = req.validated?.params as { projectId: string };
  const input = req.validated?.body as CreateRequirementInput;
  const requirement = await projectService.addRequirement(supabase, userId, projectId, input);
  res.status(201).json({ success: true, data: requirement });
}

export async function updateRequirement(req: Request, res: Response): Promise<void> {
  const { supabase } = getAuthContext(req);
  const { requirementId } = req.validated?.params as { requirementId: string };
  const input = req.validated?.body as UpdateRequirementInput;
  const requirement = await projectService.updateRequirement(supabase, requirementId, input);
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
  const { supabase } = getAuthContext(req);
  const { taskId } = req.validated?.params as { taskId: string };
  const input = req.validated?.body as UpdateTaskInput;
  const task = await projectService.updateTask(supabase, taskId, input);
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
  const { supabase } = getAuthContext(req);
  const { itemId } = req.validated?.params as { itemId: string };
  const input = req.validated?.body as UpdateChecklistItemInput;
  const item = await projectService.updateChecklistItem(supabase, itemId, input);
  res.status(200).json({ success: true, data: item });
}
