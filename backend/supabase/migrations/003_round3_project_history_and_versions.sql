-- BriefReady Round 3 Migration: Project Saving Deduplication, Full Structured Analysis, Brief Version History & Transactional RPCs
-- Run after 001_initial_schema.sql and 002_rls_policies.sql.

-- 1. Extend public.projects with deduplication metadata and history query indexes
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS source_request_hash TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_projects_owner_request_hash
  ON public.projects(owner_id, source_request_hash)
  WHERE source_request_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_owner_idempotency
  ON public.projects(owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_projects_owner_type_updated
  ON public.projects(owner_id, project_type, updated_at DESC);

-- 2. Extend public.briefs with full structured analysis JSON, deduplication hash, and idempotency key
ALTER TABLE public.briefs
  ADD COLUMN IF NOT EXISTS structured_analysis JSONB,
  ADD COLUMN IF NOT EXISTS raw_request_hash TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_briefs_project_version
  ON public.briefs(project_id, version DESC);

CREATE INDEX IF NOT EXISTS idx_briefs_owner_hash
  ON public.briefs(owner_id, raw_request_hash)
  WHERE raw_request_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_briefs_owner_idempotency
  ON public.briefs(owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 3. Immutable Brief Version History table
CREATE TABLE IF NOT EXISTS public.brief_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES public.briefs(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version >= 1),
  change_summary TEXT,
  raw_request TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  target_audience TEXT,
  goals JSONB NOT NULL DEFAULT '[]'::jsonb,
  scope JSONB NOT NULL DEFAULT '{"inScope":[],"outOfScope":[]}'::jsonb,
  assumptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  open_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  risks JSONB NOT NULL DEFAULT '[]'::jsonb,
  structured_analysis JSONB,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brief_id, version)
);

CREATE INDEX IF NOT EXISTS idx_brief_versions_brief_version
  ON public.brief_versions(brief_id, version DESC);

CREATE INDEX IF NOT EXISTS idx_brief_versions_project_created
  ON public.brief_versions(project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_brief_versions_owner_id
  ON public.brief_versions(owner_id);

-- 4. Enable RLS on brief_versions (owner-only read and append)
ALTER TABLE public.brief_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "brief_versions_select_own" ON public.brief_versions;
CREATE POLICY "brief_versions_select_own" ON public.brief_versions
  FOR SELECT USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "brief_versions_insert_own" ON public.brief_versions;
CREATE POLICY "brief_versions_insert_own" ON public.brief_versions
  FOR INSERT WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

-- 5. Backfill initial snapshots for any existing Round 2 briefs (including child requirements, tasks, checklist)
INSERT INTO public.brief_versions (
  brief_id,
  project_id,
  owner_id,
  version,
  change_summary,
  raw_request,
  title,
  summary,
  problem_statement,
  target_audience,
  goals,
  scope,
  assumptions,
  open_questions,
  risks,
  structured_analysis,
  snapshot,
  created_by,
  created_at
)
SELECT
  b.id,
  b.project_id,
  b.owner_id,
  b.version,
  'Initial saved brief',
  b.raw_request,
  b.title,
  b.summary,
  b.problem_statement,
  b.target_audience,
  b.goals,
  b.scope,
  b.assumptions,
  b.open_questions,
  b.risks,
  b.structured_analysis,
  jsonb_build_object(
    'version', b.version,
    'approvalStatus', b.approval_status,
    'rawRequest', b.raw_request,
    'title', b.title,
    'summary', b.summary,
    'problemStatement', b.problem_statement,
    'targetAudience', b.target_audience,
    'goals', b.goals,
    'scope', b.scope,
    'assumptions', b.assumptions,
    'openQuestions', b.open_questions,
    'risks', b.risks,
    'requirements', COALESCE(
      (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at ASC) FROM public.requirements r WHERE r.brief_id = b.id),
      '[]'::jsonb
    ),
    'deliverables', COALESCE(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at ASC) FROM public.tasks t WHERE t.brief_id = b.id),
      '[]'::jsonb
    ),
    'checklist', COALESCE(
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.created_at ASC) FROM public.checklist_items c WHERE c.brief_id = b.id),
      '[]'::jsonb
    )
  ),
  b.owner_id,
  b.created_at
FROM public.briefs b
ON CONFLICT (brief_id, version) DO NOTHING;

-- 6. Atomic SECURITY INVOKER RPC: save project + brief + children + v1 snapshot in one transaction
CREATE OR REPLACE FUNCTION public.save_project_with_brief(
  p_project_id UUID DEFAULT NULL,
  p_project_title TEXT DEFAULT NULL,
  p_client_name TEXT DEFAULT NULL,
  p_project_type TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'active',
  p_raw_request TEXT DEFAULT NULL,
  p_structured_analysis JSONB DEFAULT NULL,
  p_request_hash TEXT DEFAULT NULL,
  p_brief_hash TEXT DEFAULT NULL,
  p_change_summary TEXT DEFAULT 'Initial saved brief',
  p_idempotency_key TEXT DEFAULT NULL,
  p_allow_duplicate BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_project_id UUID := p_project_id;
  v_brief public.briefs%ROWTYPE;
  v_existing_project_id UUID;
  v_existing_brief_id UUID;
  v_reqs JSONB;
  v_tasks JSONB;
  v_checklist JSONB;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT p.id INTO v_existing_project_id
    FROM public.projects p
    WHERE p.owner_id = v_owner_id AND p.idempotency_key = p_idempotency_key
    LIMIT 1;

    IF v_existing_project_id IS NOT NULL THEN
      SELECT b.id INTO v_existing_brief_id
      FROM public.briefs b
      WHERE b.project_id = v_existing_project_id AND b.owner_id = v_owner_id
      ORDER BY b.version DESC, b.created_at DESC
      LIMIT 1;

      RETURN jsonb_build_object(
        'projectId', v_existing_project_id,
        'briefId', v_existing_brief_id,
        'deduplicated', TRUE
      );
    END IF;

    SELECT b.id, b.project_id INTO v_existing_brief_id, v_existing_project_id
    FROM public.briefs b
    WHERE b.owner_id = v_owner_id AND b.idempotency_key = p_idempotency_key
    LIMIT 1;

    IF v_existing_brief_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'projectId', v_existing_project_id,
        'briefId', v_existing_brief_id,
        'deduplicated', TRUE
      );
    END IF;
  END IF;

  -- Verify or create project
  IF v_project_id IS NOT NULL THEN
    SELECT p.id INTO v_existing_project_id
    FROM public.projects p
    WHERE p.id = v_project_id AND p.owner_id = v_owner_id;

    IF v_existing_project_id IS NULL THEN
      RAISE EXCEPTION 'Project not found' USING ERRCODE = 'P0002';
    END IF;

    IF NOT p_allow_duplicate AND p_brief_hash IS NOT NULL THEN
      SELECT b.id INTO v_existing_brief_id
      FROM public.briefs b
      WHERE b.owner_id = v_owner_id
        AND b.project_id = v_project_id
        AND b.raw_request_hash = p_brief_hash
      LIMIT 1;

      IF v_existing_brief_id IS NOT NULL THEN
        RAISE EXCEPTION 'DUPLICATE_BRIEF:%:%', v_project_id, v_existing_brief_id USING ERRCODE = '23505';
      END IF;
    END IF;
  ELSE
    IF NOT p_allow_duplicate AND p_request_hash IS NOT NULL THEN
      SELECT p.id INTO v_existing_project_id
      FROM public.projects p
      WHERE p.owner_id = v_owner_id AND p.source_request_hash = p_request_hash
      LIMIT 1;

      IF v_existing_project_id IS NOT NULL THEN
        SELECT b.id INTO v_existing_brief_id
        FROM public.briefs b
        WHERE b.project_id = v_existing_project_id AND b.owner_id = v_owner_id
        ORDER BY b.version DESC, b.created_at DESC
        LIMIT 1;

        RAISE EXCEPTION 'DUPLICATE_PROJECT:%:%', v_existing_project_id, COALESCE(v_existing_brief_id::text, '') USING ERRCODE = '23505';
      END IF;
    END IF;

    INSERT INTO public.projects (
      owner_id, name, client_name, project_type, description, status, source_request_hash, idempotency_key
    )
    VALUES (
      v_owner_id,
      p_project_title,
      p_client_name,
      p_project_type,
      p_description,
      COALESCE(p_status, 'active'),
      p_request_hash,
      p_idempotency_key
    )
    RETURNING id INTO v_project_id;
  END IF;

  INSERT INTO public.briefs (
    project_id, owner_id, raw_request, title, summary, problem_statement, target_audience,
    goals, scope, assumptions, open_questions, risks, structured_analysis, raw_request_hash, idempotency_key, version
  )
  VALUES (
    v_project_id,
    v_owner_id,
    p_raw_request,
    p_structured_analysis->>'title',
    p_structured_analysis->>'summary',
    p_structured_analysis->>'problemStatement',
    NULLIF(p_structured_analysis->>'targetAudience', ''),
    COALESCE(p_structured_analysis->'goals', '[]'::jsonb),
    COALESCE(p_structured_analysis->'scope', '{"inScope":[],"outOfScope":[]}'::jsonb),
    COALESCE(p_structured_analysis->'assumptions', '[]'::jsonb),
    COALESCE(p_structured_analysis->'openQuestions', '[]'::jsonb),
    COALESCE(p_structured_analysis->'risks', '[]'::jsonb),
    p_structured_analysis,
    p_brief_hash,
    p_idempotency_key,
    1
  )
  RETURNING * INTO v_brief;

  WITH inserted_reqs AS (
    INSERT INTO public.requirements (project_id, brief_id, owner_id, title, description, category, priority)
    SELECT
      v_project_id,
      v_brief.id,
      v_owner_id,
      elem->>'title',
      elem->>'description',
      elem->>'category',
      elem->>'priority'
    FROM jsonb_array_elements(COALESCE(p_structured_analysis->'requirements', '[]'::jsonb)) AS elem
    RETURNING *
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(inserted_reqs)), '[]'::jsonb) INTO v_reqs FROM inserted_reqs;

  WITH inserted_tasks AS (
    INSERT INTO public.tasks (project_id, brief_id, owner_id, title, description, acceptance_criteria, estimated_effort, priority, status)
    SELECT
      v_project_id,
      v_brief.id,
      v_owner_id,
      elem->>'title',
      elem->>'description',
      COALESCE(elem->'acceptanceCriteria', '[]'::jsonb),
      NULLIF(elem->>'estimatedEffort', ''),
      'medium',
      'todo'
    FROM jsonb_array_elements(COALESCE(p_structured_analysis->'deliverables', '[]'::jsonb)) AS elem
    RETURNING *
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(inserted_tasks)), '[]'::jsonb) INTO v_tasks FROM inserted_tasks;

  WITH inserted_checklist AS (
    INSERT INTO public.checklist_items (project_id, brief_id, owner_id, label, category, is_required)
    SELECT
      v_project_id,
      v_brief.id,
      v_owner_id,
      elem->>'label',
      NULLIF(elem->>'category', ''),
      COALESCE((elem->>'isRequired')::boolean, TRUE)
    FROM jsonb_array_elements(COALESCE(p_structured_analysis->'checklist', '[]'::jsonb)) AS elem
    RETURNING *
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(inserted_checklist)), '[]'::jsonb) INTO v_checklist FROM inserted_checklist;

  INSERT INTO public.brief_versions (
    brief_id, project_id, owner_id, version, change_summary, raw_request, title, summary,
    problem_statement, target_audience, goals, scope, assumptions, open_questions, risks,
    structured_analysis, snapshot, created_by
  )
  VALUES (
    v_brief.id,
    v_project_id,
    v_owner_id,
    v_brief.version,
    COALESCE(p_change_summary, 'Initial saved brief'),
    v_brief.raw_request,
    v_brief.title,
    v_brief.summary,
    v_brief.problem_statement,
    v_brief.target_audience,
    v_brief.goals,
    v_brief.scope,
    v_brief.assumptions,
    v_brief.open_questions,
    v_brief.risks,
    p_structured_analysis,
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
      'requirements', v_reqs,
      'deliverables', v_tasks,
      'checklist', v_checklist
    ),
    v_owner_id
  );

  UPDATE public.projects SET updated_at = NOW() WHERE id = v_project_id AND owner_id = v_owner_id;

  RETURN jsonb_build_object(
    'projectId', v_project_id,
    'briefId', v_brief.id,
    'deduplicated', FALSE
  );
END;
$$;

-- 7. Atomic SECURITY INVOKER RPC: lock brief row, check optimistic version, update brief + children + snapshot
CREATE OR REPLACE FUNCTION public.update_brief_versioned(
  p_brief_id UUID,
  p_expected_version INTEGER DEFAULT NULL,
  p_raw_request TEXT DEFAULT NULL,
  p_raw_request_hash TEXT DEFAULT NULL,
  p_title TEXT DEFAULT NULL,
  p_summary TEXT DEFAULT NULL,
  p_problem_statement TEXT DEFAULT NULL,
  p_set_target_audience BOOLEAN DEFAULT FALSE,
  p_target_audience TEXT DEFAULT NULL,
  p_goals JSONB DEFAULT NULL,
  p_scope JSONB DEFAULT NULL,
  p_assumptions JSONB DEFAULT NULL,
  p_open_questions JSONB DEFAULT NULL,
  p_risks JSONB DEFAULT NULL,
  p_structured_analysis JSONB DEFAULT NULL,
  p_replace_requirements BOOLEAN DEFAULT FALSE,
  p_requirements JSONB DEFAULT '[]'::jsonb,
  p_replace_deliverables BOOLEAN DEFAULT FALSE,
  p_deliverables JSONB DEFAULT '[]'::jsonb,
  p_replace_checklist BOOLEAN DEFAULT FALSE,
  p_checklist JSONB DEFAULT '[]'::jsonb,
  p_change_summary TEXT DEFAULT 'Updated project brief'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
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
$$;
