import type { SupabaseClient } from '@supabase/supabase-js';
import type { CreateBriefInput, ListBriefsQuery, UpdateBriefInput } from '../schemas/brief.schema';
import { mapSupabaseError, unwrapSingle } from './supabase-error';

export class BriefRepository {
  async listBriefs(supabase: SupabaseClient, query: ListBriefsQuery) {
    let builder = supabase
      .from('briefs')
      .select('*')
      .order('created_at', { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.projectId) {
      builder = builder.eq('project_id', query.projectId);
    }

    const { data, error } = await builder;
    if (error) throw mapSupabaseError(error, 'Briefs');
    return data ?? [];
  }

  async getBriefById(supabase: SupabaseClient, briefId: string) {
    const { data: brief, error } = await supabase
      .from('briefs')
      .select('*')
      .eq('id', briefId)
      .single();

    const verifiedBrief = unwrapSingle(brief, error, 'Brief');

    const [requirementsRes, tasksRes, checklistRes] = await Promise.all([
      supabase.from('requirements').select('*').eq('brief_id', briefId).order('created_at', { ascending: true }),
      supabase.from('tasks').select('*').eq('brief_id', briefId).order('created_at', { ascending: true }),
      supabase.from('checklist_items').select('*').eq('brief_id', briefId).order('created_at', { ascending: true }),
    ]);

    if (requirementsRes.error) throw mapSupabaseError(requirementsRes.error, 'Requirements');
    if (tasksRes.error) throw mapSupabaseError(tasksRes.error, 'Tasks');
    if (checklistRes.error) throw mapSupabaseError(checklistRes.error, 'Checklist items');

    return {
      ...verifiedBrief,
      requirements: requirementsRes.data ?? [],
      deliverables: tasksRes.data ?? [],
      checklist: checklistRes.data ?? [],
    };
  }

  async createBriefWithChildren(
    supabase: SupabaseClient,
    ownerId: string,
    input: CreateBriefInput
  ) {
    const { structuredBrief } = input;

    const { data: createdBrief, error: briefError } = await supabase
      .from('briefs')
      .insert({
        project_id: input.projectId,
        owner_id: ownerId,
        raw_request: input.rawRequest,
        title: structuredBrief.title,
        summary: structuredBrief.summary,
        problem_statement: structuredBrief.problemStatement,
        target_audience: structuredBrief.targetAudience ?? null,
        goals: structuredBrief.goals,
        scope: structuredBrief.scope,
        assumptions: structuredBrief.assumptions,
        open_questions: structuredBrief.openQuestions,
        risks: structuredBrief.risks,
      })
      .select('*')
      .single();

    const brief = unwrapSingle(createdBrief, briefError, 'Brief');

    const requirementsRows = structuredBrief.requirements.map((req) => ({
      project_id: input.projectId,
      brief_id: brief.id,
      owner_id: ownerId,
      title: req.title,
      description: req.description,
      category: req.category,
      priority: req.priority,
    }));

    const taskRows = structuredBrief.deliverables.map((deliverable) => ({
      project_id: input.projectId,
      brief_id: brief.id,
      owner_id: ownerId,
      title: deliverable.title,
      description: deliverable.description,
      acceptance_criteria: deliverable.acceptanceCriteria,
      estimated_effort: deliverable.estimatedEffort ?? null,
      priority: 'medium',
      status: 'todo',
    }));

    const checklistRows = structuredBrief.checklist.map((item) => ({
      project_id: input.projectId,
      brief_id: brief.id,
      owner_id: ownerId,
      label: item.label,
      category: item.category ?? null,
      is_required: item.isRequired,
    }));

    const [reqInsert, taskInsert, checklistInsert] = await Promise.all([
      requirementsRows.length > 0
        ? supabase.from('requirements').insert(requirementsRows).select('*')
        : Promise.resolve({ data: [], error: null }),
      taskRows.length > 0
        ? supabase.from('tasks').insert(taskRows).select('*')
        : Promise.resolve({ data: [], error: null }),
      checklistRows.length > 0
        ? supabase.from('checklist_items').insert(checklistRows).select('*')
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (reqInsert.error) throw mapSupabaseError(reqInsert.error, 'Requirements');
    if (taskInsert.error) throw mapSupabaseError(taskInsert.error, 'Deliverables');
    if (checklistInsert.error) throw mapSupabaseError(checklistInsert.error, 'Checklist items');

    return {
      ...brief,
      requirements: reqInsert.data ?? [],
      deliverables: taskInsert.data ?? [],
      checklist: checklistInsert.data ?? [],
    };
  }

  async updateBrief(supabase: SupabaseClient, briefId: string, input: UpdateBriefInput) {
    const payload: Record<string, unknown> = {};
    if (input.title !== undefined) payload.title = input.title;
    if (input.summary !== undefined) payload.summary = input.summary;
    if (input.problemStatement !== undefined) payload.problem_statement = input.problemStatement;
    if (input.targetAudience !== undefined) payload.target_audience = input.targetAudience;
    if (input.goals !== undefined) payload.goals = input.goals;
    if (input.scope !== undefined) payload.scope = input.scope;
    if (input.assumptions !== undefined) payload.assumptions = input.assumptions;
    if (input.openQuestions !== undefined) payload.open_questions = input.openQuestions;

    const { data, error } = await supabase
      .from('briefs')
      .update(payload)
      .eq('id', briefId)
      .select('*')
      .single();

    return unwrapSingle(data, error, 'Brief');
  }
}

export const briefRepository = new BriefRepository();
