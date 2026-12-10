import type { SupabaseClient } from '@supabase/supabase-js';
import { projectRepository } from '../repositories/project.repo';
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

/**
 * Handles project, requirement, task/deliverable, and checklist workflows.
 */
export class ProjectService {
  listProjects(supabase: SupabaseClient) {
    return projectRepository.listProjects(supabase);
  }

  getProjectById(supabase: SupabaseClient, projectId: string) {
    return projectRepository.getProjectById(supabase, projectId);
  }

  createProject(supabase: SupabaseClient, userId: string, input: CreateProjectInput) {
    return projectRepository.createProject(supabase, userId, input);
  }

  updateProject(supabase: SupabaseClient, projectId: string, input: UpdateProjectInput) {
    return projectRepository.updateProject(supabase, projectId, input);
  }

  addRequirement(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    input: CreateRequirementInput
  ) {
    return projectRepository.addRequirement(supabase, userId, projectId, input);
  }

  updateRequirement(
    supabase: SupabaseClient,
    requirementId: string,
    input: UpdateRequirementInput
  ) {
    return projectRepository.updateRequirement(supabase, requirementId, input);
  }

  addTask(supabase: SupabaseClient, userId: string, projectId: string, input: CreateTaskInput) {
    return projectRepository.addTask(supabase, userId, projectId, input);
  }

  updateTask(supabase: SupabaseClient, taskId: string, input: UpdateTaskInput) {
    return projectRepository.updateTask(supabase, taskId, input);
  }

  addChecklistItem(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    input: CreateChecklistItemInput
  ) {
    return projectRepository.addChecklistItem(supabase, userId, projectId, input);
  }

  updateChecklistItem(
    supabase: SupabaseClient,
    itemId: string,
    input: UpdateChecklistItemInput
  ) {
    return projectRepository.updateChecklistItem(supabase, itemId, input);
  }
}

export const projectService = new ProjectService();
