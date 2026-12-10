import type { SupabaseClient } from '@supabase/supabase-js';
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
import { mapSupabaseError, unwrapSingle } from './supabase-error';

export class ProjectRepository {
  async listProjects(supabase: SupabaseClient) {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw mapSupabaseError(error, 'Projects');
    return data ?? [];
  }

  async getProjectById(supabase: SupabaseClient, projectId: string) {
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .single();

    const verifiedProject = unwrapSingle(project, projectError, 'Project');

    const [briefsRes, requirementsRes, tasksRes, checklistRes] = await Promise.all([
      supabase.from('briefs').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
      supabase.from('requirements').select('*').eq('project_id', projectId).order('created_at', { ascending: true }),
      supabase.from('tasks').select('*').eq('project_id', projectId).order('created_at', { ascending: true }),
      supabase.from('checklist_items').select('*').eq('project_id', projectId).order('created_at', { ascending: true }),
    ]);

    if (briefsRes.error) throw mapSupabaseError(briefsRes.error, 'Briefs');
    if (requirementsRes.error) throw mapSupabaseError(requirementsRes.error, 'Requirements');
    if (tasksRes.error) throw mapSupabaseError(tasksRes.error, 'Tasks');
    if (checklistRes.error) throw mapSupabaseError(checklistRes.error, 'Checklist items');

    return {
      ...verifiedProject,
      briefs: briefsRes.data ?? [],
      requirements: requirementsRes.data ?? [],
      tasks: tasksRes.data ?? [],
      checklist: checklistRes.data ?? [],
    };
  }

  async createProject(supabase: SupabaseClient, ownerId: string, input: CreateProjectInput) {
    const { data, error } = await supabase
      .from('projects')
      .insert({
        owner_id: ownerId,
        name: input.name,
        client_name: input.clientName ?? null,
        description: input.description ?? null,
        project_type: input.projectType ?? null,
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Project');
  }

  async updateProject(supabase: SupabaseClient, projectId: string, input: UpdateProjectInput) {
    const payload: Record<string, unknown> = {};
    if (input.name !== undefined) payload.name = input.name;
    if (input.clientName !== undefined) payload.client_name = input.clientName;
    if (input.description !== undefined) payload.description = input.description;
    if (input.projectType !== undefined) payload.project_type = input.projectType;
    if (input.status !== undefined) payload.status = input.status;

    const { data, error } = await supabase
      .from('projects')
      .update(payload)
      .eq('id', projectId)
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Project');
  }

  async addRequirement(
    supabase: SupabaseClient,
    ownerId: string,
    projectId: string,
    input: CreateRequirementInput
  ) {
    const { data, error } = await supabase
      .from('requirements')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        brief_id: input.briefId ?? null,
        title: input.title,
        description: input.description,
        category: input.category,
        priority: input.priority,
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Requirement');
  }

  async updateRequirement(
    supabase: SupabaseClient,
    requirementId: string,
    input: UpdateRequirementInput
  ) {
    const payload: Record<string, unknown> = {};
    if (input.title !== undefined) payload.title = input.title;
    if (input.description !== undefined) payload.description = input.description;
    if (input.category !== undefined) payload.category = input.category;
    if (input.priority !== undefined) payload.priority = input.priority;

    const { data, error } = await supabase
      .from('requirements')
      .update(payload)
      .eq('id', requirementId)
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Requirement');
  }

  async addTask(
    supabase: SupabaseClient,
    ownerId: string,
    projectId: string,
    input: CreateTaskInput
  ) {
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        brief_id: input.briefId ?? null,
        title: input.title,
        description: input.description ?? null,
        acceptance_criteria: input.acceptanceCriteria,
        priority: input.priority,
        estimated_effort: input.estimatedEffort ?? null,
        due_date: input.dueDate ?? null,
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Task');
  }

  async updateTask(supabase: SupabaseClient, taskId: string, input: UpdateTaskInput) {
    const payload: Record<string, unknown> = {};
    if (input.title !== undefined) payload.title = input.title;
    if (input.description !== undefined) payload.description = input.description;
    if (input.acceptanceCriteria !== undefined) payload.acceptance_criteria = input.acceptanceCriteria;
    if (input.priority !== undefined) payload.priority = input.priority;
    if (input.status !== undefined) payload.status = input.status;
    if (input.estimatedEffort !== undefined) payload.estimated_effort = input.estimatedEffort;
    if (input.dueDate !== undefined) payload.due_date = input.dueDate;

    const { data, error } = await supabase
      .from('tasks')
      .update(payload)
      .eq('id', taskId)
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Task');
  }

  async addChecklistItem(
    supabase: SupabaseClient,
    ownerId: string,
    projectId: string,
    input: CreateChecklistItemInput
  ) {
    const { data, error } = await supabase
      .from('checklist_items')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        brief_id: input.briefId ?? null,
        label: input.label,
        category: input.category ?? null,
        is_required: input.isRequired,
      })
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Checklist item');
  }

  async updateChecklistItem(
    supabase: SupabaseClient,
    itemId: string,
    input: UpdateChecklistItemInput
  ) {
    const payload: Record<string, unknown> = {};
    if (input.label !== undefined) payload.label = input.label;
    if (input.category !== undefined) payload.category = input.category;
    if (input.isRequired !== undefined) payload.is_required = input.isRequired;
    if (input.isCompleted !== undefined) payload.is_completed = input.isCompleted;

    const { data, error } = await supabase
      .from('checklist_items')
      .update(payload)
      .eq('id', itemId)
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Checklist item');
  }
}

export const projectRepository = new ProjectRepository();
