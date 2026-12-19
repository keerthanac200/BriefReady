# Migration 006 Complete SQL Review & RPC Comparison Report

- **Migration under review:** `backend/supabase/migrations/006_preserve_snapshot_intelligence.sql`
- **Verbatim SQL extract:** [migration-006-review.sql](./migration-006-review.sql)
- **Preceding SQL sources compared (repository migrations, NOT live Supabase `pg_proc`):**
  - `public.save_project_with_brief(...)`: `backend/supabase/migrations/003_round3_project_history_and_versions.sql` (lines 153–398)
  - `public.update_brief_versioned(...)`: `backend/supabase/migrations/005_preserve_task_checklist_progress.sql` (lines 7–555)
- **Important Provenance Notice:** All "Original definitions before Migration 006" below are extracted verbatim from repository migrations `003` and `005`. Because no live SQL queries were executed against Supabase in this review, live database `pg_proc` definitions before Migration 006 are **NOT VERIFIED** directly against the live database and should be captured via `pg_get_functiondef(...)` before deployment (see Section 5).

---

## 1. Exact Summary of Differences (Before Migration 006 vs Migration 006)

| Object / Section | Before Migration 006 (`003` / `005`) | Introduced by Migration 006 (`006`) | Impact |
| :--- | :--- | :--- | :--- |
| `public.save_project_with_brief(...)` signature, defaults, return type, `SECURITY INVOKER`, `SET search_path = public` | 13 parameters (`p_project_id` .. `p_allow_duplicate`), returns `JSONB`, `SECURITY INVOKER` (`003` L153–L171) | Identical (`006` L10–L28) | Zero breaking change |
| `public.save_project_with_brief(...)` idempotency lookup | Checked `public.projects.idempotency_key` (`ORDER BY b.version DESC` for brief) first, then `public.briefs.idempotency_key` (`003` L188–L220) | Checks `public.briefs.idempotency_key` first, then falls back to `public.projects.idempotency_key` (`006` L45–L77) | Prevents multi-brief replays from returning another brief with higher `version`; aligns with JS fallback (`project.repo.ts`) |
| `public.save_project_with_brief(...)` `brief_versions.snapshot` | Built `jsonb_build_object(...)` without `'intelligence'` (`003` L370–L386) | Appends `'intelligence', v_brief.structured_analysis->'intelligence'` when `structured_analysis->'intelligence'` is a JSON `object` (`006` L243–L249) | Preserves `snapshot.intelligence` on v1 creation (`POST /api/projects/save`, `POST /api/briefs/analyze` with `save: true`) |
| `public.update_brief_versioned(...)` signature, defaults, return type, `SECURITY INVOKER`, `SET search_path = public` | 22 parameters (`p_brief_id` .. `p_change_summary`), returns `JSONB`, `SECURITY INVOKER` (`005` L7–L34) | Identical (`006` L264–L291) | Zero breaking change |
| `public.update_brief_versioned(...)` `FOR UPDATE` locking & Migration 005 3-pass task/checklist reconciliation | Locks `briefs` + ordered child rows (`requirements`, `tasks`, `checklist_items`), runs 3-pass ID/composite/primary FIFO reconciliation (`005` L61–L497) | Identical verbatim (`006` L318–L760) | Preserves all progress, IDs, statuses, priorities, due dates, and concurrency guarantees |
| `public.update_brief_versioned(...)` missing-snapshot backfill `INSERT` (`ON CONFLICT DO NOTHING`) | Built `snapshot` without `'intelligence'` (`005` L119–L135) | Appends `'intelligence', v_brief.structured_analysis->'intelligence'` when it is a JSON `object` (`006` L392–L398) | Preserves `snapshot.intelligence` if a pre-update row lacked a version snapshot |
| `public.update_brief_versioned(...)` new version `INSERT` | Built `snapshot` without `'intelligence'` (`005` L528–L544) | Appends `'intelligence', v_updated.structured_analysis->'intelligence'` when it is a JSON `object` (`006` L807–L813) | Preserves `snapshot.intelligence` on every subsequent brief/project update |
| `public.brief_versions` one-time backfill `UPDATE` | None | Sets `snapshot = COALESCE(snapshot, '{}'::jsonb) \|\| jsonb_build_object('intelligence', structured_analysis->'intelligence')` only where `structured_analysis->'intelligence'` is a JSON `object` and `NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence')` (`006` L828–L833) | Backfills existing rows safely without overwriting existing `snapshot` keys or `snapshot.intelligence` |

---

## 2. Complete RPC Definitions: Original (Pre-006) vs Replacement (Migration 006)

### A. `public.save_project_with_brief(...)`

#### A.1 Original Definition Before Migration 006 (`003_round3_project_history_and_versions.sql`, lines 153–398)

```sql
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
```

#### A.2 Replacement Definition Introduced by Migration 006 (`006_preserve_snapshot_intelligence.sql`, lines 10–261)

```sql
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
```

---

### B. `public.update_brief_versioned(...)`

#### B.1 Original Definition Before Migration 006 (`005_preserve_task_checklist_progress.sql`, lines 7–555)

```sql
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
```

#### B.2 Replacement Definition Introduced by Migration 006 (`006_preserve_snapshot_intelligence.sql`, lines 264–824)

```sql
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
```

---

### C. One-Time Snapshot Backfill Statement (`006_preserve_snapshot_intelligence.sql`, lines 826–833)

```sql
-- 3. Backfill existing brief_versions rows whose structured_analysis has intelligence
--    but whose snapshot omitted it.
UPDATE public.brief_versions
SET snapshot = COALESCE(snapshot, '{}'::jsonb) || jsonb_build_object('intelligence', structured_analysis->'intelligence')
WHERE structured_analysis IS NOT NULL
  AND structured_analysis ? 'intelligence'
  AND jsonb_typeof(structured_analysis->'intelligence') = 'object'
  AND NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence');
```

---

## 3. Verification Evidence

| # | Check | Status | Evidence & Notes |
| :- | :--- | :--- | :--- |
| 1 | Intelligence metadata preserved across initial creation, version updates, and snapshot backfills | **PASS (Static + Simulated RPC) / NOT VERIFIED (Live Supabase)** | Verified in `006` at `save_project_with_brief` (`L243–L249`), `update_brief_versioned` pre-update backfill (`L392–L398`), `update_brief_versioned` version increment (`L807–L813`), and table backfill (`L828–L833`). Simulated SQL-RPC parity test passes in `backend/tests/brief-analyze-metadata.test.ts`. Live Supabase execution awaits Migration 006 deployment. |
| 2 | Idempotency replay returns the correct original brief and metadata without duplicates | **PASS (Static + JS Mocked) / NOT VERIFIED (Live Supabase)** | `006` (`L45–L77`) queries `public.briefs` by `(owner_id, idempotency_key)` before `public.projects`, returning `{ projectId, briefId, deduplicated: TRUE }` without inserts. Matched by JS fallback hardening in `backend/src/repositories/project.repo.ts` and `backend/tests/project-history.test.ts`. Live SQL execution pending deployment. |
| 3 | Migration 005 three-pass task/checklist reconciliation remains intact | **PASS** | Byte-for-byte inspection of `006` (`L420–L760`) confirms Pass 1 (explicit UUID scoped to `brief_id` & `owner_id`, blocking fallthrough via `v_has_explicit_id`), Pass 2 (composite normalized FIFO), Pass 3 (primary normalized FIFO), unmatched deletion, and preservation of `status`, `priority`, `due_date`, and `is_completed` match `005` (`L157–L497`). Automated tests in `backend/tests/brief-update-progress-preservation.test.ts` pass. |
| 4 | `SECURITY INVOKER` is preserved | **PASS (Static) / NOT VERIFIED (Live Supabase)** | Both functions declare `LANGUAGE plpgsql SECURITY INVOKER SET search_path = public` (`006` L26–L28, L289–L291) and enforce `v_owner_id := auth.uid()` + `owner_id = v_owner_id` predicates. Live `pg_proc.prosecdef = false` verification recommended after deployment. |
| 5 | RPC signatures and defaults are unchanged | **PASS** | Exact parameter names, types, defaults, and `RETURNS JSONB` match `003` (`L153–L168`) and `005` (`L7–L31`). Backend calls in `project.repo.ts` (`L264–L278`) and `brief.repo.ts` (`L491–L514`) remain fully compatible; `backend` typecheck (`tsc --noEmit`) & build (`tsc`) pass. |
| 6 | `FOR UPDATE` row locking is preserved | **PASS** | `update_brief_versioned` in `006` retains `SELECT ... FOR UPDATE` on `public.briefs` (`L318–L321`) followed by deterministic `ORDER BY created_at ASC, id ASC FOR UPDATE` locks on `requirements`, `tasks`, and `checklist_items` (`L332–L348`), identical to `005` (`L61–L91`). |
| 7 | Existing JSONB `snapshot` properties are not overwritten | **PASS** | All three `INSERT` statements append `\|\| CASE WHEN ... THEN jsonb_build_object('intelligence', ...) ELSE '{}'::jsonb END` onto a new base `jsonb_build_object(...)` that contains no `'intelligence'` key. The backfill `UPDATE` (`L828–L833`) filters `NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence')`, so any row that already has an `'intelligence'` key (even via JS fallback or prior backfill) is skipped, and all existing `snapshot` keys (`version`, `rawRequest`, `requirements`, `deliverables`, `checklist`, etc.) remain untouched. |
| 8 | Backfill affects only eligible records missing `intelligence` | **PASS** | `WHERE structured_analysis IS NOT NULL AND structured_analysis ? 'intelligence' AND jsonb_typeof(structured_analysis->'intelligence') = 'object' AND NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence')` restricts updates strictly to rows with valid object `structured_analysis.intelligence` that do not yet have `'intelligence'` in `snapshot`. |

---

## 4. Rollback Review

### 4.1 Original Function Restoration Approach
Because PostgreSQL replaces functions atomically via `CREATE OR REPLACE FUNCTION` without altering table schemas, columns, indexes, or RLS policies:
1. To revert `public.save_project_with_brief(...)` to pre-006 behavior, re-execute `CREATE OR REPLACE FUNCTION public.save_project_with_brief(...)` from `backend/supabase/migrations/003_round3_project_history_and_versions.sql` (lines 153–398) inside a single transaction.
2. To revert `public.update_brief_versioned(...)` to pre-006 behavior, re-execute `CREATE OR REPLACE FUNCTION public.update_brief_versioned(...)` from `backend/supabase/migrations/005_preserve_task_checklist_progress.sql` (lines 7–555) inside a single transaction.
3. Keep `Migration 004` (`GRANT SELECT, INSERT ON public.brief_versions TO authenticated`) untouched; do not drop or recreate tables.

### 4.2 Backfill Rollback Considerations
- **Recommendation:** Do **not** blindly run `UPDATE public.brief_versions SET snapshot = snapshot - 'intelligence'` globally if rolling back `006`, because:
  1. Rows created through the JS fallback (`buildVersionSnapshot()`) legitimately contained `snapshot.intelligence` before Migration 006 was applied.
  2. Versions inserted while Migration 006 was active would also be indistinguishable from pre-006 JS-fallback rows unless pre-deployment eligible row IDs were recorded.
- If a strict rollback of only the Migration 006 backfill rows is ever desired, record the eligible `brief_versions.id` list **before** running Migration 006 (Section 4.4 checkpoint), then run a targeted rollback scoped exclusively to those recorded IDs (running as a privileged SQL Editor role because `authenticated` has no `UPDATE` policy on `brief_versions`):
  ```sql
  UPDATE public.brief_versions
  SET snapshot = snapshot - 'intelligence'
  WHERE id = ANY(ARRAY[/* recorded pre-006 backfill UUIDs */]::uuid[]);
  ```

### 4.3 Potential Data-Loss Risks
- **Applying Migration 006:** **Minimal / None** to existing data — all changes are additive to `snapshot` (`snapshot || jsonb_build_object('intelligence', ...)`), `briefs.structured_analysis` and `brief_versions.structured_analysis` are never overwritten by backfill, and 3-pass task/checklist preservation in `update_brief_versioned` is unchanged.
- **Note on privilege / execution context of backfill:** `public.brief_versions` only grants `SELECT, INSERT` to `authenticated` (with RLS `SELECT`/`INSERT` policies only). Therefore Section 3 (`UPDATE public.brief_versions`) relies on execution by the Supabase SQL Editor / `postgres` migration role and will not run under an `authenticated` JWT.
- **Rolling back functions (`003` / `005`):** Re-introducing `003` removes the brief-first `idempotency_key` ordering on multi-brief replays and omits `snapshot.intelligence` on future SQL-RPC version snapshots. Existing `structured_analysis.intelligence` remains preserved.

### 4.4 Recommended Pre-Deployment Backup / Checkpoint
Run these read-only checks in Supabase SQL Editor **before** applying Migration 006:

```sql
-- 1. Capture live pre-006 RPC definitions verbatim (for instant rollback verification)
SELECT pg_get_functiondef('public.save_project_with_brief(uuid,text,text,text,text,text,text,jsonb,text,text,text,text,boolean)'::regprocedure);
SELECT pg_get_functiondef('public.update_brief_versioned(uuid,integer,text,text,text,text,text,boolean,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,boolean,jsonb,boolean,jsonb,boolean,jsonb,text)'::regprocedure);

-- 2. Verify SECURITY INVOKER and parameter defaults currently deployed
SELECT proname, prosecdef, proconfig
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('save_project_with_brief', 'update_brief_versioned');

-- 3. Count & list brief_versions IDs eligible for the Migration 006 backfill
SELECT id, brief_id, project_id, version, created_at
FROM public.brief_versions
WHERE structured_analysis IS NOT NULL
  AND structured_analysis ? 'intelligence'
  AND jsonb_typeof(structured_analysis->'intelligence') = 'object'
  AND NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence')
ORDER BY created_at ASC;
```

---

## 5. Items Still Requiring Manual Verification

1. **Live pre-deployment `pg_proc` comparison:** Confirm the currently deployed live Supabase functions match repository migrations `003` and `005` (`NOT VERIFIED` in this offline review).
2. **Pre-deployment backfill preview:** Run the eligible-row query in Section 4.4 and save the returned IDs before running Migration 006.
3. **Post-deployment live RPC verification:** After Honnushree approves and deploys `006_preserve_snapshot_intelligence.sql`, verify:
   - `prosecdef = false` (`SECURITY INVOKER`) and `search_path=public` on both functions.
   - Live User A / User B E2E execution of:
     - `POST /api/projects/save` with `intelligence` -> `brief_versions.snapshot->'intelligence'` populated.
     - `PATCH /api/briefs/:briefId` -> `v2` retains `snapshot->'intelligence'` + Migration 005 task/checklist ID & progress preservation.
     - Multi-brief `idempotencyKey` replay via live RPC returns exact `briefId` (`deduplicated: true`).
