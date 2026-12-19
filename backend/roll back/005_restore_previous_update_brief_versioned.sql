CREATE OR REPLACE FUNCTION public.update_brief_versioned(p_brief_id uuid, p_expected_version integer DEFAULT NULL::integer, p_raw_request text DEFAULT NULL::text, p_raw_request_hash text DEFAULT NULL::text, p_title text DEFAULT NULL::text, p_summary text DEFAULT NULL::text, p_problem_statement text DEFAULT NULL::text, p_set_target_audience boolean DEFAULT false, p_target_audience text DEFAULT NULL::text, p_goals jsonb DEFAULT NULL::jsonb, p_scope jsonb DEFAULT NULL::jsonb, p_assumptions jsonb DEFAULT NULL::jsonb, p_open_questions jsonb DEFAULT NULL::jsonb, p_risks jsonb DEFAULT NULL::jsonb, p_structured_analysis jsonb DEFAULT NULL::jsonb, p_replace_requirements boolean DEFAULT false, p_requirements jsonb DEFAULT '[]'::jsonb, p_replace_deliverables boolean DEFAULT false, p_deliverables jsonb DEFAULT '[]'::jsonb, p_replace_checklist boolean DEFAULT false, p_checklist jsonb DEFAULT '[]'::jsonb, p_change_summary text DEFAULT 'Updated project brief'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_owner_id UUID := auth.uid();
  v_brief public.briefs%ROWTYPE;
  v_updated public.briefs%ROWTYPE;
  v_next_version INTEGER;
  v_reqs JSONB;
  v_tasks JSONB;
  v_checklist JSONB;
  v_prior_reqs JSONB;
  v_prior_tasks JSONB;
  v_prior_checklist JSONB;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_brief
  FROM public.briefs
  WHERE id = p_brief_id AND owner_id = v_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Brief not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_expected_version IS NOT NULL AND v_brief.version <> p_expected_version THEN
    RAISE EXCEPTION 'VERSION_CONFLICT:expected %, actual %', p_expected_version, v_brief.version USING ERRCODE = '40001';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at ASC), '[]'::jsonb)
    INTO v_prior_reqs FROM public.requirements r WHERE r.brief_id = p_brief_id;
  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at ASC), '[]'::jsonb)
    INTO v_prior_tasks FROM public.tasks t WHERE t.brief_id = p_brief_id;
  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.created_at ASC), '[]'::jsonb)
    INTO v_prior_checklist FROM public.checklist_items c WHERE c.brief_id = p_brief_id;

  -- Backfill current version snapshot if missing
  INSERT INTO public.brief_versions (
    brief_id, project_id, owner_id, version, change_summary, raw_request, title, summary,
    problem_statement, target_audience, goals, scope, assumptions, open_questions, risks,
    structured_analysis, snapshot, created_by
  )
  VALUES (
    v_brief.id, v_brief.project_id, v_owner_id, v_brief.version, 'Snapshot before update',
    v_brief.raw_request, v_brief.title, v_brief.summary, v_brief.problem_statement,
    v_brief.target_audience, v_brief.goals, v_brief.scope, v_brief.assumptions,
    v_brief.open_questions, v_brief.risks, v_brief.structured_analysis,
    jsonb_build_object(
      'version', v_brief.version,
      'approvalStatus', v_brief.approval_status,
      'rawRequest', v_brief.raw_request,
      'title', v_brief.title,
      'summary', v_brief.summary,
      'problemStatement', v_brief.problem_statement,
      'targetAudience', v_brief.target_audience,
      'goals', v_brief.goals,
      'scope', v_brief.scope,
      'assumptions', v_brief.assumptions,
      'openQuestions', v_brief.open_questions,
      'risks', v_brief.risks,
      'requirements', v_prior_reqs,
      'deliverables', v_prior_tasks,
      'checklist', v_prior_checklist
    ),
    v_owner_id
  )
  ON CONFLICT (brief_id, version) DO NOTHING;

  v_next_version := v_brief.version + 1;

  IF p_replace_requirements THEN
    DELETE FROM public.requirements WHERE brief_id = p_brief_id AND owner_id = v_owner_id;
    WITH inserted_reqs AS (
      INSERT INTO public.requirements (project_id, brief_id, owner_id, title, description, category, priority)
      SELECT
        v_brief.project_id, p_brief_id, v_owner_id,
        elem->>'title', elem->>'description', elem->>'category', elem->>'priority'
      FROM jsonb_array_elements(COALESCE(p_requirements, '[]'::jsonb)) AS elem
      RETURNING *
    )
    SELECT COALESCE(jsonb_agg(to_jsonb(inserted_reqs)), '[]'::jsonb) INTO v_reqs FROM inserted_reqs;
  ELSE
    v_reqs := v_prior_reqs;
  END IF;

  IF p_replace_deliverables THEN
    DELETE FROM public.tasks WHERE brief_id = p_brief_id AND owner_id = v_owner_id;
    WITH inserted_tasks AS (
      INSERT INTO public.tasks (project_id, brief_id, owner_id, title, description, acceptance_criteria, estimated_effort, priority, status)
      SELECT
        v_brief.project_id, p_brief_id, v_owner_id,
        elem->>'title', elem->>'description', COALESCE(elem->'acceptanceCriteria', '[]'::jsonb),
        NULLIF(elem->>'estimatedEffort', ''), 'medium', 'todo'
      FROM jsonb_array_elements(COALESCE(p_deliverables, '[]'::jsonb)) AS elem
      RETURNING *
    )
    SELECT COALESCE(jsonb_agg(to_jsonb(inserted_tasks)), '[]'::jsonb) INTO v_tasks FROM inserted_tasks;
  ELSE
    v_tasks := v_prior_tasks;
  END IF;

  IF p_replace_checklist THEN
    DELETE FROM public.checklist_items WHERE brief_id = p_brief_id AND owner_id = v_owner_id;
    WITH inserted_checklist AS (
      INSERT INTO public.checklist_items (project_id, brief_id, owner_id, label, category, is_required)
      SELECT
        v_brief.project_id, p_brief_id, v_owner_id,
        elem->>'label', NULLIF(elem->>'category', ''), COALESCE((elem->>'isRequired')::boolean, TRUE)
      FROM jsonb_array_elements(COALESCE(p_checklist, '[]'::jsonb)) AS elem
      RETURNING *
    )
    SELECT COALESCE(jsonb_agg(to_jsonb(inserted_checklist)), '[]'::jsonb) INTO v_checklist FROM inserted_checklist;
  ELSE
    v_checklist := v_prior_checklist;
  END IF;

  UPDATE public.briefs
  SET
    version = v_next_version,
    raw_request = COALESCE(p_raw_request, v_brief.raw_request),
    raw_request_hash = COALESCE(p_raw_request_hash, v_brief.raw_request_hash),
    title = COALESCE(p_title, v_brief.title),
    summary = COALESCE(p_summary, v_brief.summary),
    problem_statement = COALESCE(p_problem_statement, v_brief.problem_statement),
    target_audience = CASE WHEN p_set_target_audience THEN p_target_audience ELSE v_brief.target_audience END,
    goals = COALESCE(p_goals, v_brief.goals),
    scope = COALESCE(p_scope, v_brief.scope),
    assumptions = COALESCE(p_assumptions, v_brief.assumptions),
    open_questions = COALESCE(p_open_questions, v_brief.open_questions),
    risks = COALESCE(p_risks, v_brief.risks),
    structured_analysis = COALESCE(p_structured_analysis, v_brief.structured_analysis)
  WHERE id = p_brief_id AND owner_id = v_owner_id
  RETURNING * INTO v_updated;

  INSERT INTO public.brief_versions (
    brief_id, project_id, owner_id, version, change_summary, raw_request, title, summary,
    problem_statement, target_audience, goals, scope, assumptions, open_questions, risks,
    structured_analysis, snapshot, created_by
  )
  VALUES (
    v_updated.id, v_updated.project_id, v_owner_id, v_updated.version,
    COALESCE(p_change_summary, 'Updated project brief'),
    v_updated.raw_request, v_updated.title, v_updated.summary, v_updated.problem_statement,
    v_updated.target_audience, v_updated.goals, v_updated.scope, v_updated.assumptions,
    v_updated.open_questions, v_updated.risks, v_updated.structured_analysis,
    jsonb_build_object(
      'version', v_updated.version,
      'approvalStatus', v_updated.approval_status,
      'rawRequest', v_updated.raw_request,
      'title', v_updated.title,
      'summary', v_updated.summary,
      'problemStatement', v_updated.problem_statement,
      'targetAudience', v_updated.target_audience,
      'goals', v_updated.goals,
      'scope', v_updated.scope,
      'assumptions', v_updated.assumptions,
      'openQuestions', v_updated.open_questions,
      'risks', v_updated.risks,
      'requirements', v_reqs,
      'deliverables', v_tasks,
      'checklist', v_checklist
    ),
    v_owner_id
  );

  UPDATE public.projects SET updated_at = NOW() WHERE id = v_updated.project_id AND owner_id = v_owner_id;

  RETURN jsonb_build_object(
    'briefId', v_updated.id,
    'version', v_updated.version
  );
END;
$function$;
