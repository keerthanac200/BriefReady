import type { SupabaseClient } from '@supabase/supabase-js';
import { projectRepository } from '../repositories/project.repo';
import type {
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

/**
 * Handles project, saving/history, version tracking, requirement, task/deliverable, and checklist workflows.
 */
export class ProjectService {
  listProjects(supabase: SupabaseClient, userId: string, query: ListProjectsQuery) {
    return projectRepository.listProjects(supabase, userId, query);
  }

  getProjectById(supabase: SupabaseClient, userId: string, projectId: string) {
    return projectRepository.getProjectById(supabase, userId, projectId);
  }

  createProject(supabase: SupabaseClient, userId: string, input: CreateProjectInput) {
    return projectRepository.createProject(supabase, userId, input);
  }

  saveProject(supabase: SupabaseClient, userId: string, input: SaveProjectInput) {
    return projectRepository.saveProjectWithBrief(supabase, userId, input);
  }

  updateProject(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    input: UpdateProjectInput
  ) {
    return projectRepository.updateProject(supabase, userId, projectId, input);
  }

  deleteProject(supabase: SupabaseClient, userId: string, projectId: string) {
    return projectRepository.deleteProject(supabase, userId, projectId);
  }

  listProjectVersions(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    query: ListProjectVersionsQuery
  ) {
    return projectRepository.listProjectVersions(supabase, userId, projectId, query);
  }

  getProjectVersion(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    versionIdentifier: string,
    query?: GetProjectVersionQuery
  ) {
    return projectRepository.getProjectVersion(supabase, userId, projectId, versionIdentifier, query);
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
    input: UpdateRequirementInput,
    userId?: string
  ) {
    return projectRepository.updateRequirement(supabase, requirementId, input, userId);
  }

  addTask(supabase: SupabaseClient, userId: string, projectId: string, input: CreateTaskInput) {
    return projectRepository.addTask(supabase, userId, projectId, input);
  }

  updateTask(
    supabase: SupabaseClient,
    taskId: string,
    input: UpdateTaskInput,
    userId?: string
  ) {
    return projectRepository.updateTask(supabase, taskId, input, userId);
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
    input: UpdateChecklistItemInput,
    userId?: string
  ) {
    return projectRepository.updateChecklistItem(supabase, itemId, input, userId);
  }
}

export const projectService = new ProjectService();
