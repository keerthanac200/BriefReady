-- BriefReady Migration 006: Preserve snapshot.intelligence in Version History RPCs
-- Updates public.save_project_with_brief(...) and public.update_brief_versioned(...)
-- so brief_versions.snapshot includes 'intelligence' consistently with
-- brief_versions.structured_analysis and JS buildVersionSnapshot().
-- Preserves all function signatures, SECURITY INVOKER settings, locking, and
-- 3-pass task/checklist reconciliation behavior from Migrations 003 and 005.
-- Do NOT apply automatically without review.

-- 1. Update save_project_with_brief to persist snapshot.intelligence when present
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

  -- Idempotency check (prefer exact brief match first for multi-brief safety)
  IF p_idempotency_key IS NOT NULL THEN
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
    ) || CASE
      WHEN v_brief.structured_analysis IS NOT NULL
        AND v_brief.structured_analysis ? 'intelligence'
        AND jsonb_typeof(v_brief.structured_analysis->'intelligence') = 'object'
        THEN jsonb_build_object('intelligence', v_brief.structured_analysis->'intelligence')
      ELSE '{}'::jsonb
    END,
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

-- 2. Update update_brief_versioned to persist snapshot.intelligence consistently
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

  v_incoming JSONB;
  v_incoming_count INTEGER;
  v_matched_ids UUID[];
  v_has_explicit_id BOOLEAN[];
  v_claimed_ids UUID[];
  v_dup_id TEXT;
  v_candidate_id UUID;
  v_in RECORD;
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

  -- Lock brief-scoped child rows in deterministic order before capturing snapshots or reconciling
  PERFORM 1
  FROM public.requirements r
  WHERE r.brief_id = p_brief_id AND r.owner_id = v_owner_id
  ORDER BY r.created_at ASC, r.id ASC
  FOR UPDATE;

  PERFORM 1
  FROM public.tasks t
  WHERE t.brief_id = p_brief_id AND t.owner_id = v_owner_id
  ORDER BY t.created_at ASC, t.id ASC
  FOR UPDATE;

  PERFORM 1
  FROM public.checklist_items c
  WHERE c.brief_id = p_brief_id AND c.owner_id = v_owner_id
  ORDER BY c.created_at ASC, c.id ASC
  FOR UPDATE;

  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at ASC, r.id ASC), '[]'::jsonb)
    INTO v_prior_reqs
  FROM public.requirements r
  WHERE r.brief_id = p_brief_id AND r.owner_id = v_owner_id;

  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at ASC, t.id ASC), '[]'::jsonb)
    INTO v_prior_tasks
  FROM public.tasks t
  WHERE t.brief_id = p_brief_id AND t.owner_id = v_owner_id;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.created_at ASC, c.id ASC), '[]'::jsonb)
    INTO v_prior_checklist
  FROM public.checklist_items c
  WHERE c.brief_id = p_brief_id AND c.owner_id = v_owner_id;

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
    ) || CASE
      WHEN v_brief.structured_analysis IS NOT NULL
        AND v_brief.structured_analysis ? 'intelligence'
        AND jsonb_typeof(v_brief.structured_analysis->'intelligence') = 'object'
        THEN jsonb_build_object('intelligence', v_brief.structured_analysis->'intelligence')
      ELSE '{}'::jsonb
    END,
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

  -- Deliverables (public.tasks) 3-pass reconciliation
  IF p_replace_deliverables THEN
    v_incoming := COALESCE(p_deliverables, '[]'::jsonb);
    IF jsonb_typeof(v_incoming) <> 'array' THEN
      RAISE EXCEPTION 'p_deliverables must be a JSON array' USING ERRCODE = '23514';
    END IF;

    v_incoming_count := jsonb_array_length(v_incoming);
    v_matched_ids := array_fill(NULL::UUID, ARRAY[v_incoming_count]);
    v_has_explicit_id := array_fill(FALSE, ARRAY[v_incoming_count]);
    v_claimed_ids := ARRAY[]::UUID[];
    v_dup_id := NULL;
    v_candidate_id := NULL;

    IF v_incoming_count > 0 THEN
      -- Reject duplicate non-empty incoming IDs (case-insensitive)
      SELECT lower(btrim(elem->>'id')) INTO v_dup_id
      FROM jsonb_array_elements(v_incoming) AS elem
      WHERE NULLIF(btrim(elem->>'id'), '') IS NOT NULL
      GROUP BY lower(btrim(elem->>'id'))
      HAVING COUNT(*) > 1
      LIMIT 1;

      IF v_dup_id IS NOT NULL THEN
        RAISE EXCEPTION 'Duplicate deliverable id ''%'' in update payload', v_dup_id USING ERRCODE = '23514';
      END IF;

      -- Pass 1: Explicit UUID match scoped to (p_brief_id, v_owner_id).
      -- Any explicit ID (valid, invalid, unknown, or foreign) marks has_explicit_id = TRUE
      -- so an unmatched explicit ID never falls through to natural-key matching.
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          NULLIF(btrim(t.elem->>'id'), '') AS raw_id
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_in.raw_id IS NOT NULL THEN
          v_has_explicit_id[v_in.idx] := TRUE;
          IF v_in.raw_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            v_candidate_id := NULL;
            SELECT tk.id INTO v_candidate_id
            FROM public.tasks tk
            WHERE tk.id = v_in.raw_id::UUID
              AND tk.brief_id = p_brief_id
              AND tk.owner_id = v_owner_id
              AND NOT (tk.id = ANY(v_claimed_ids))
            ORDER BY tk.created_at ASC, tk.id ASC
            LIMIT 1;

            IF v_candidate_id IS NOT NULL THEN
              v_matched_ids[v_in.idx] := v_candidate_id;
              v_claimed_ids := array_append(v_claimed_ids, v_candidate_id);
            END IF;
          END IF;
        END IF;
      END LOOP;

      -- Pass 2: Normalized composite key FIFO match: (title, description)
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          lower(btrim(regexp_replace(COALESCE(t.elem->>'title', ''), '[[:space:]]+', ' ', 'g'))) AS norm_primary,
          lower(btrim(regexp_replace(COALESCE(t.elem->>'description', ''), '[[:space:]]+', ' ', 'g'))) AS norm_secondary
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_matched_ids[v_in.idx] IS NULL
          AND NOT v_has_explicit_id[v_in.idx]
          AND v_in.norm_primary <> '' THEN
          v_candidate_id := NULL;
          SELECT tk.id INTO v_candidate_id
          FROM public.tasks tk
          WHERE tk.brief_id = p_brief_id
            AND tk.owner_id = v_owner_id
            AND NOT (tk.id = ANY(v_claimed_ids))
            AND lower(btrim(regexp_replace(COALESCE(tk.title, ''), '[[:space:]]+', ' ', 'g'))) = v_in.norm_primary
            AND lower(btrim(regexp_replace(COALESCE(tk.description, ''), '[[:space:]]+', ' ', 'g'))) = v_in.norm_secondary
          ORDER BY tk.created_at ASC, tk.id ASC
          LIMIT 1;

          IF v_candidate_id IS NOT NULL THEN
            v_matched_ids[v_in.idx] := v_candidate_id;
            v_claimed_ids := array_append(v_claimed_ids, v_candidate_id);
          END IF;
        END IF;
      END LOOP;

      -- Pass 3: Normalized primary natural key FIFO match: (title)
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          lower(btrim(regexp_replace(COALESCE(t.elem->>'title', ''), '[[:space:]]+', ' ', 'g'))) AS norm_primary
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_matched_ids[v_in.idx] IS NULL
          AND NOT v_has_explicit_id[v_in.idx]
          AND v_in.norm_primary <> '' THEN
          v_candidate_id := NULL;
          SELECT tk.id INTO v_candidate_id
          FROM public.tasks tk
          WHERE tk.brief_id = p_brief_id
            AND tk.owner_id = v_owner_id
            AND NOT (tk.id = ANY(v_claimed_ids))
            AND lower(btrim(regexp_replace(COALESCE(tk.title, ''), '[[:space:]]+', ' ', 'g'))) = v_in.norm_primary
          ORDER BY tk.created_at ASC, tk.id ASC
          LIMIT 1;

          IF v_candidate_id IS NOT NULL THEN
            v_matched_ids[v_in.idx] := v_candidate_id;
            v_claimed_ids := array_append(v_claimed_ids, v_candidate_id);
          END IF;
        END IF;
      END LOOP;
    END IF;

    -- Delete only unmatched rows belonging to this brief and authenticated owner
    DELETE FROM public.tasks tk
    WHERE tk.brief_id = p_brief_id
      AND tk.owner_id = v_owner_id
      AND NOT (tk.id = ANY(v_claimed_ids));

    IF v_incoming_count > 0 THEN
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          t.elem
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_matched_ids[v_in.idx] IS NOT NULL THEN
          -- Preserve id, status, priority, due_date, created_at; update content only
          UPDATE public.tasks tk
          SET
            title = v_in.elem->>'title',
            description = v_in.elem->>'description',
            acceptance_criteria = CASE
              WHEN jsonb_typeof(v_in.elem->'acceptanceCriteria') = 'array'
                THEN v_in.elem->'acceptanceCriteria'
              ELSE '[]'::jsonb
            END,
            estimated_effort = NULLIF(v_in.elem->>'estimatedEffort', '')
          WHERE tk.id = v_matched_ids[v_in.idx]
            AND tk.brief_id = p_brief_id
            AND tk.owner_id = v_owner_id;
        ELSE
          -- Unmatched items (including foreign/unknown/invalid IDs) are inserted with fresh DB defaults
          INSERT INTO public.tasks (
            project_id, brief_id, owner_id, title, description, acceptance_criteria, estimated_effort, priority, status
          )
          VALUES (
            v_brief.project_id,
            p_brief_id,
            v_owner_id,
            v_in.elem->>'title',
            v_in.elem->>'description',
            CASE
              WHEN jsonb_typeof(v_in.elem->'acceptanceCriteria') = 'array'
                THEN v_in.elem->'acceptanceCriteria'
              ELSE '[]'::jsonb
            END,
            NULLIF(v_in.elem->>'estimatedEffort', ''),
            'medium',
            'todo'
          );
        END IF;
      END LOOP;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(tk) ORDER BY tk.created_at ASC, tk.id ASC), '[]'::jsonb)
      INTO v_tasks
    FROM public.tasks tk
    WHERE tk.brief_id = p_brief_id AND tk.owner_id = v_owner_id;
  ELSE
    v_tasks := v_prior_tasks;
  END IF;

  -- Checklist items (public.checklist_items) 3-pass reconciliation
  IF p_replace_checklist THEN
    v_incoming := COALESCE(p_checklist, '[]'::jsonb);
    IF jsonb_typeof(v_incoming) <> 'array' THEN
      RAISE EXCEPTION 'p_checklist must be a JSON array' USING ERRCODE = '23514';
    END IF;

    v_incoming_count := jsonb_array_length(v_incoming);
    v_matched_ids := array_fill(NULL::UUID, ARRAY[v_incoming_count]);
    v_has_explicit_id := array_fill(FALSE, ARRAY[v_incoming_count]);
    v_claimed_ids := ARRAY[]::UUID[];
    v_dup_id := NULL;
    v_candidate_id := NULL;

    IF v_incoming_count > 0 THEN
      -- Reject duplicate non-empty incoming IDs (case-insensitive)
      SELECT lower(btrim(elem->>'id')) INTO v_dup_id
      FROM jsonb_array_elements(v_incoming) AS elem
      WHERE NULLIF(btrim(elem->>'id'), '') IS NOT NULL
      GROUP BY lower(btrim(elem->>'id'))
      HAVING COUNT(*) > 1
      LIMIT 1;

      IF v_dup_id IS NOT NULL THEN
        RAISE EXCEPTION 'Duplicate checklist item id ''%'' in update payload', v_dup_id USING ERRCODE = '23514';
      END IF;

      -- Pass 1: Explicit UUID match scoped to (p_brief_id, v_owner_id).
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          NULLIF(btrim(t.elem->>'id'), '') AS raw_id
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_in.raw_id IS NOT NULL THEN
          v_has_explicit_id[v_in.idx] := TRUE;
          IF v_in.raw_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            v_candidate_id := NULL;
            SELECT ci.id INTO v_candidate_id
            FROM public.checklist_items ci
            WHERE ci.id = v_in.raw_id::UUID
              AND ci.brief_id = p_brief_id
              AND ci.owner_id = v_owner_id
              AND NOT (ci.id = ANY(v_claimed_ids))
            ORDER BY ci.created_at ASC, ci.id ASC
            LIMIT 1;

            IF v_candidate_id IS NOT NULL THEN
              v_matched_ids[v_in.idx] := v_candidate_id;
              v_claimed_ids := array_append(v_claimed_ids, v_candidate_id);
            END IF;
          END IF;
        END IF;
      END LOOP;

      -- Pass 2: Normalized composite key FIFO match: (label, category)
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          lower(btrim(regexp_replace(COALESCE(t.elem->>'label', ''), '[[:space:]]+', ' ', 'g'))) AS norm_primary,
          lower(btrim(regexp_replace(COALESCE(t.elem->>'category', ''), '[[:space:]]+', ' ', 'g'))) AS norm_secondary
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_matched_ids[v_in.idx] IS NULL
          AND NOT v_has_explicit_id[v_in.idx]
          AND v_in.norm_primary <> '' THEN
          v_candidate_id := NULL;
          SELECT ci.id INTO v_candidate_id
          FROM public.checklist_items ci
          WHERE ci.brief_id = p_brief_id
            AND ci.owner_id = v_owner_id
            AND NOT (ci.id = ANY(v_claimed_ids))
            AND lower(btrim(regexp_replace(COALESCE(ci.label, ''), '[[:space:]]+', ' ', 'g'))) = v_in.norm_primary
            AND lower(btrim(regexp_replace(COALESCE(ci.category, ''), '[[:space:]]+', ' ', 'g'))) = v_in.norm_secondary
          ORDER BY ci.created_at ASC, ci.id ASC
          LIMIT 1;

          IF v_candidate_id IS NOT NULL THEN
            v_matched_ids[v_in.idx] := v_candidate_id;
            v_claimed_ids := array_append(v_claimed_ids, v_candidate_id);
          END IF;
        END IF;
      END LOOP;

      -- Pass 3: Normalized primary natural key FIFO match: (label)
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          lower(btrim(regexp_replace(COALESCE(t.elem->>'label', ''), '[[:space:]]+', ' ', 'g'))) AS norm_primary
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_matched_ids[v_in.idx] IS NULL
          AND NOT v_has_explicit_id[v_in.idx]
          AND v_in.norm_primary <> '' THEN
          v_candidate_id := NULL;
          SELECT ci.id INTO v_candidate_id
          FROM public.checklist_items ci
          WHERE ci.brief_id = p_brief_id
            AND ci.owner_id = v_owner_id
            AND NOT (ci.id = ANY(v_claimed_ids))
            AND lower(btrim(regexp_replace(COALESCE(ci.label, ''), '[[:space:]]+', ' ', 'g'))) = v_in.norm_primary
          ORDER BY ci.created_at ASC, ci.id ASC
          LIMIT 1;

          IF v_candidate_id IS NOT NULL THEN
            v_matched_ids[v_in.idx] := v_candidate_id;
            v_claimed_ids := array_append(v_claimed_ids, v_candidate_id);
          END IF;
        END IF;
      END LOOP;
    END IF;

    -- Delete only unmatched rows belonging to this brief and authenticated owner
    DELETE FROM public.checklist_items ci
    WHERE ci.brief_id = p_brief_id
      AND ci.owner_id = v_owner_id
      AND NOT (ci.id = ANY(v_claimed_ids));

    IF v_incoming_count > 0 THEN
      FOR v_in IN
        SELECT
          t.ord::INTEGER AS idx,
          t.elem
        FROM jsonb_array_elements(v_incoming) WITH ORDINALITY AS t(elem, ord)
        ORDER BY t.ord ASC
      LOOP
        IF v_matched_ids[v_in.idx] IS NOT NULL THEN
          -- Preserve id, is_completed, created_at; update content only
          UPDATE public.checklist_items ci
          SET
            label = v_in.elem->>'label',
            category = NULLIF(v_in.elem->>'category', ''),
            is_required = COALESCE((v_in.elem->>'isRequired')::boolean, TRUE)
          WHERE ci.id = v_matched_ids[v_in.idx]
            AND ci.brief_id = p_brief_id
            AND ci.owner_id = v_owner_id;
        ELSE
          -- Unmatched items (including foreign/unknown/invalid IDs) are inserted with fresh DB defaults
          INSERT INTO public.checklist_items (
            project_id, brief_id, owner_id, label, category, is_required
          )
          VALUES (
            v_brief.project_id,
            p_brief_id,
            v_owner_id,
            v_in.elem->>'label',
            NULLIF(v_in.elem->>'category', ''),
            COALESCE((v_in.elem->>'isRequired')::boolean, TRUE)
          );
        END IF;
      END LOOP;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(ci) ORDER BY ci.created_at ASC, ci.id ASC), '[]'::jsonb)
      INTO v_checklist
    FROM public.checklist_items ci
    WHERE ci.brief_id = p_brief_id AND ci.owner_id = v_owner_id;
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
    ) || CASE
      WHEN v_updated.structured_analysis IS NOT NULL
        AND v_updated.structured_analysis ? 'intelligence'
        AND jsonb_typeof(v_updated.structured_analysis->'intelligence') = 'object'
        THEN jsonb_build_object('intelligence', v_updated.structured_analysis->'intelligence')
      ELSE '{}'::jsonb
    END,
    v_owner_id
  );

  UPDATE public.projects SET updated_at = NOW() WHERE id = v_updated.project_id AND owner_id = v_owner_id;

  RETURN jsonb_build_object(
    'briefId', v_updated.id,
    'version', v_updated.version
  );
END;
$$;

-- 3. Backfill existing brief_versions rows whose structured_analysis has intelligence
--    but whose snapshot omitted it.
UPDATE public.brief_versions
SET snapshot = COALESCE(snapshot, '{}'::jsonb) || jsonb_build_object('intelligence', structured_analysis->'intelligence')
WHERE structured_analysis IS NOT NULL
  AND structured_analysis ? 'intelligence'
  AND jsonb_typeof(structured_analysis->'intelligence') = 'object'
  AND NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence');
