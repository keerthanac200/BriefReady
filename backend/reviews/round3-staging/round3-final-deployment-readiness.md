# BriefReady Round 3 — Final Staging Deployment-Readiness Report

**Final Status:** `BLOCKED` *(cannot confirm staging database identity or execute read-only Q1–Q5 baseline queries from this workspace; additionally awaiting Honnushree's Task 4/5 hardening decision and explicit approval before applying Migration 006).*

**Repository:** `C:\Users\GOD\OneDrive\Desktop\Brief-Ready`
**Branch:** `integration/round3-backend` (`HEAD` `3b6bf8f`, synchronized with `origin/integration/round3-backend`)
**Migration Reviewed:** `backend/supabase/migrations/006_preserve_snapshot_intelligence.sql` (SHA-256: `D371E1BA268212A4E3F91BCEDF5142486CCCB9A3E45D2E68A2AE33EF0927547C`)

---

## 1. TASK 1 — Project & Automated Test Audit

- **Git State (Preserved Unchanged):**
  - Current branch: `integration/round3-backend` (`0` staged changes, `0` commits created/pushed, `@briefready/ai` and `frontend/` untouched).
  - Uncommitted tracked changes (`15`): `backend/API_CONTRACTS.md`, `backend/src/controllers/project.controller.ts`, `backend/src/integrations/ai/chat-cleaner.client.ts`, `backend/src/integrations/ai/gemini.adapter.ts`, `backend/src/integrations/ai/version-comparison.client.ts`, `backend/src/repositories/brief.repo.ts`, `backend/src/repositories/project.repo.ts`, `backend/src/schemas/brief.schema.ts`, `backend/src/schemas/chat-cleaner.schema.ts`, `backend/src/services/brief.service.ts`, `backend/src/services/project.service.ts`, `backend/tests/brief-analyze-metadata.test.ts`, `backend/tests/brief-update-progress-preservation.test.ts`, `backend/tests/chat-cleaner.test.ts`, `backend/tests/project-history.test.ts`.
  - Untracked directories/files: `backend/src/integrations/ai/ai-error.mapper.ts`, `backend/supabase/migrations/006_preserve_snapshot_intelligence.sql`, `backend/reviews/`.
- **Automated Checks Executed Fresh (`task-2874`):**

| Check | Command | Scope / Environment | Result |
| :--- | :--- | :--- | :--- |
| AI module tests | `cd ai && npm test` | Vitest (`7` files, mocked Gemini client) | **PASS — 53/53 passed** |
| Backend tests | `cd backend && npm test` | `node --import tsx --test` (`9` suites, mocked Supabase & AI clients) | **PASS — 76/76 passed, 0 failed, 0 skipped** |
| Typecheck | `cd backend && npm run typecheck` | `tsc --noEmit` | **PASS — exit 0** |
| Production build | `cd backend && npm run build` | `tsc` | **PASS — exit 0** |
| Diff hygiene | `git diff --check` | Full working tree | **PASS — exit 0** |

---

## 2. TASK 2 — Staging Environment Confirmation & Q1–Q5 Baseline

### Staging Confirmation & Access Audit
Checked repository & process environment without exposing secret values (`task-2877`, `task-2871`):
- `rootEnvFiles`: `[]`
- `backendEnvFiles`: `[ '.env', '.env.backup', '.env.example' ]` (no `.env.staging`, no `.env.production`)
- `backend/.env` keys present: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY` (`DATABASE_URL: false`, `SUPABASE_STAGING_URL: false`, `SUPABASE_DB_URL: false`, `SUPABASE_SERVICE_ROLE_KEY: false`)
- Root `supabase/` directory: `false`; `backend/supabase/` contains only `migrations/` (no `.temp/project-ref` or `config.toml`).

**Conclusion:**
1. **Staging database cannot be positively identified** from local workspace files (only a single unlabeled `backend/.env` exists, which must not be treated as confirmed staging or substituted for production).
2. **Direct SQL read access is unavailable** locally (no `DATABASE_URL` or service/SQL-Editor Postgres connection). Earlier probe over authenticated PostgREST REST failed with `PGRST205` (`pg_proc` is not exposed via PostgREST).
3. Per strict rules, database execution was **STOPPED** before running Q1–Q5.

### Q1–Q5 Baseline Status

| Query | Purpose | Status | Result |
| :--- | :--- | :--- | :--- |
| **Q1** | Capture live `pg_get_functiondef(...)` for `save_project_with_brief` & `update_brief_versioned` | **BLOCKED** | Not executed — no confirmed staging Postgres SQL connection. |
| **Q2** | Capture RPC signatures, defaults, return types, `prosecdef`, `proconfig` (`search_path`), and ACLs | **BLOCKED** | Not executed — no confirmed staging Postgres SQL connection. |
| **Q3** | Capture total `brief_versions` count, snapshot types, missing-intelligence count, and backfill eligibility count | **BLOCKED** | Not executed — requires staging SQL Editor / Postgres read access across RLS. |
| **Q4** | Capture eligible `brief_versions.id` list and recovery sources (`structured_analysis` vs `snapshot`) | **BLOCKED** | Not executed — requires staging SQL Editor / Postgres read access across RLS. |
| **Q5** | Capture multi-brief `idempotency_key` overlaps (`COUNT(*) > 1` on `projects` / `briefs`) | **BLOCKED** | Not executed — requires staging SQL Editor / Postgres read access across RLS. |

---

## 3. TASK 3 — Migration 006 Static Review Findings

*(Compared `backend/supabase/migrations/006_preserve_snapshot_intelligence.sql` statically against repository originals `003` and `005` because live staging Q1 is unavailable. Source review package: `backend/reviews/migration-006/migration-006-review.sql` and `backend/reviews/migration-006/migration-006-comparison-report.md`.)*

- **Live Q1 Comparison:** `BLOCKED` (pending staging SQL Q1 output).
- **Signatures, Defaults & Return Types (`PASS — Static`):**
  - `public.save_project_with_brief`: preserves all 13 parameters/defaults and `RETURNS JSONB` from Migration `003`.
  - `public.update_brief_versioned`: preserves all 22 parameters/defaults and `RETURNS JSONB` from Migration `005`.
- **Security & Search Path (`PASS — Static`):** Both functions specify `LANGUAGE plpgsql SECURITY INVOKER SET search_path = public` and scope queries by `v_owner_id := auth.uid()` and `owner_id = v_owner_id`.
- **Row Locking (`PASS — Static`):** `update_brief_versioned` preserves `FOR UPDATE` on `public.briefs` followed by deterministic `ORDER BY created_at ASC, id ASC FOR UPDATE` locks on `requirements`, `tasks`, and `checklist_items`.
- **Migration 005 Task/Checklist Reconciliation (`PASS — Static`):** All 3 passes (explicit UUID scoped to `(p_brief_id, v_owner_id)` without natural-key fallthrough, normalized composite `(title,description)` / `(label,category)` FIFO, normalized primary `(title)` / `(label)` FIFO, unmatched deletions, and preservation of `status`, `priority`, `due_date`, `is_completed`) remain byte-identical to Migration `005`.
- **Snapshot Intelligence Persistence & Backfill (`PASS — Static`):**
  - Injects `'intelligence'` into `brief_versions.snapshot` in `save_project_with_brief` (`v1`), `update_brief_versioned` (missing-snapshot backfill `INSERT`), and `update_brief_versioned` (new version `INSERT`) whenever `structured_analysis->'intelligence'` is a JSON object.
  - Backfill `UPDATE public.brief_versions` appends `'intelligence'` only where `structured_analysis ? 'intelligence' AND jsonb_typeof(structured_analysis->'intelligence') = 'object' AND NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence')`. Existing `snapshot` keys are never overwritten.
- **Backfill Eligibility Count & IDs Agreement:** **NOT VERIFIED** (awaits live staging Q3 and Q4).

---

## 4. TASK 4 — Edited-Brief Idempotency Hardening Investigation

### Root Cause Confirmed in Current Codebase
Inspecting all HTTP, service, repository, hash, and SQL paths confirms Honnushree's report:
1. **No request-equivalence validation on idempotency hit:**
   - **SQL RPC (`003` L188–L220 & `006` L44–L77):** As soon as `p_idempotency_key` matches a row in `public.briefs` or `public.projects`, `save_project_with_brief` immediately returns `{ projectId, briefId, deduplicated: TRUE }` without comparing `p_raw_request`, `p_brief_hash`, `p_request_hash`, or `p_project_id`.
   - **JS Fallback (`backend/src/repositories/project.repo.ts` L341–L377):** Matches `projects.idempotency_key` or `briefs.idempotency_key` and returns `{ deduplicated: true }` without checking request equivalence.
   - **Analyze Endpoint (`backend/src/services/brief.service.ts` L45–L73):** `POST /api/briefs/analyze` (`save: true`) checks `briefRepository.findBriefByIdempotencyKey` before invoking Gemini and returns `deduplicated: true` without comparing `input.rawRequest` against the original request.
2. **Edited briefs overwrite `briefs.raw_request` and `briefs.raw_request_hash` (`version > 1`):**
   - `BriefRepository.updateBrief` (`backend/src/repositories/brief.repo.ts` L487, L569–L580) and SQL `update_brief_versioned` (`005`/`006` L762–L778) overwrite `briefs.raw_request`, `briefs.title`, and `briefs.raw_request_hash` with the new version's values.
   - Meanwhile, **`public.brief_versions`** (`003` L38–L60) does **not** have a `raw_request_hash` column, **but** its `version = 1` row is immutable (RLS `SELECT` + `INSERT` only) and retains the exact original v1 `raw_request` (`TEXT`) and `title` (`TEXT`). Additionally, `public.projects.source_request_hash` is never modified after creation.

### Authoritative Comparison Source
- **Original Brief (`briefs`) when `version > 1`:** The **`version = 1` row in `public.brief_versions`** (`v1.raw_request`, `v1.title`) is the authoritative immutable source (falling back to `briefs.raw_request` / `briefs.title` / `briefs.raw_request_hash` only if `b.version = 1` or if a legacy `version = 1` snapshot row is absent).
- **Authoritative comparison rules:**
  1. **When matching a project (`p_project_id IS NULL`):** `projects.source_request_hash` is immutable across brief edits -> require `p.source_request_hash IS NOT DISTINCT FROM p_request_hash` (when `p_request_hash` is supplied; otherwise compare normalized `p_raw_request` and `p_project_title` against v1 / project metadata).
  2. **When matching a brief (`b.idempotency_key = p_idempotency_key`):**
     - Recompute the canonical SHA-256 hash (`backend/src/utils/hash.ts`: normalized `[rawRequest, title]` joined with `\u241f`) in SQL using `pgcrypto` (`encode(digest(convert_to(...), 'sha256'), 'hex')`) from `v1.raw_request` and `v1.title` (or `b.raw_request_hash` if `v1` missing and `b.version = 1`), and require it to equal `p_brief_hash` (when `p_brief_hash IS NOT NULL`).
     - If a direct SQL RPC caller omits `p_brief_hash` (`DEFAULT NULL`), compare normalized `COALESCE(v1.raw_request, b.raw_request)` directly against normalized `p_raw_request`!
     - If `p_project_id IS NOT NULL` and `b.project_id <> p_project_id`, also reject as a conflicting idempotency reuse.
  3. **In `briefService.analyzeClientRequest` (`save: true`):** Before calling AI, compare normalized `input.rawRequest` against normalized `v1.raw_request` (via `getBriefVersion(..., 1)` when `existingBrief.version > 1`, or `existingBrief.raw_request` when `version === 1`), plus `input.projectId` if provided (`existingBrief.project_id === input.projectId`).

### Proposed SQL Hardening (For Honnushree's Review — NOT Applied)
```sql
-- Inside public.save_project_with_brief(...) after finding v_existing_brief_id / v_existing_project_id:
-- Normalize helper expression: lower(btrim(regexp_replace(COALESCE(val, ''), '[[:space:]]+', ' ', 'g')))
-- Canonical hash (matches backend/src/utils/hash.ts computeRequestHash([rawRequest, title])):
--   v_v1_brief_hash := encode(digest(convert_to(
--     lower(btrim(regexp_replace(COALESCE(v_v1_raw_request, ''), '[[:space:]]+', ' ', 'g')))
--     || E'\u241f' ||
--     lower(btrim(regexp_replace(COALESCE(v_v1_title, ''), '[[:space:]]+', ' ', 'g'))),
--     'UTF8'
--   ), 'sha256'), 'hex');
--
-- Check:
--   1. If v_brief_rec found:
--      SELECT bv.raw_request, bv.title INTO v_v1_raw_request, v_v1_title
--      FROM public.brief_versions bv
--      WHERE bv.brief_id = v_brief_rec.id AND bv.owner_id = v_owner_id AND bv.version = 1
--      LIMIT 1;
--      IF NOT FOUND AND v_brief_rec.version = 1 THEN
--        v_v1_raw_request := v_brief_rec.raw_request;
--        v_v1_title := v_brief_rec.title;
--        v_v1_brief_hash := v_brief_rec.raw_request_hash;
--      ELSIF NOT FOUND THEN
--        RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT:Missing immutable version 1 record for idempotent brief %', v_brief_rec.id USING ERRCODE = '23505';
--      ELSE
--        v_v1_brief_hash := encode(digest(convert_to(
--          lower(btrim(regexp_replace(COALESCE(v_v1_raw_request, ''), '[[:space:]]+', ' ', 'g')))
--          || E'\u241f' ||
--          lower(btrim(regexp_replace(COALESCE(v_v1_title, ''), '[[:space:]]+', ' ', 'g'))),
--          'UTF8'
--        ), 'sha256'), 'hex');
--      END IF;
--
--      IF (p_project_id IS NOT NULL AND v_brief_rec.project_id <> p_project_id)
--         OR (p_brief_hash IS NOT NULL AND v_v1_brief_hash IS DISTINCT FROM p_brief_hash)
--         OR (p_brief_hash IS NULL AND lower(btrim(regexp_replace(COALESCE(v_v1_raw_request, ''), '[[:space:]]+', ' ', 'g')))
--             <> lower(btrim(regexp_replace(COALESCE(p_raw_request, ''), '[[:space:]]+', ' ', 'g')))) THEN
--        RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT:%:%', v_brief_rec.project_id, v_brief_rec.id USING ERRCODE = '23505';
--      END IF;
```
*(In backend TypeScript `project.repo.ts`, `brief.service.ts`, and `supabase-error.ts`: map `IDEMPOTENCY_CONFLICT` to HTTP `409 IDEMPOTENCY_CONFLICT` so clients distinguish idempotency key payload conflicts from duplicate-content `409 DUPLICATE_RESOURCE`.)*

### Proposed Test Cases (For Task 4)
1. Save v1 brief with `idempotencyKey = K` and `rawRequest = R1` -> `201`.
2. Update brief to `v2` (`rawRequest = R2`, title `T2`) via `PATCH /api/briefs/:briefId`.
3. Replay `POST /api/projects/save` (and `POST /api/briefs/analyze` with `save: true`) using `K` + **original `R1`** -> must succeed (`200`, `deduplicated: true`, returns existing `briefId` cleanly — does NOT false-reject due to `v2` edits).
4. Reuse `K` with **modified `R3`** (`!= R1`) -> must reject with `409 IDEMPOTENCY_CONFLICT` and create zero new projects/briefs/versions.
5. Reuse `K` with **`R2`** (matching current v2 text, **not** original v1 `R1`) -> must still reject with `409 IDEMPOTENCY_CONFLICT`!
6. Direct RPC test omitting `p_brief_hash` (`p_brief_hash = NULL`) with same vs altered `p_raw_request` on a `v2` brief.

### Placement Recommendation: Include in Migration 006 vs New Migration 007
- **Deployment history context:** Migrations `001`–`005` exist in `backend/supabase/migrations/`; **`006_preserve_snapshot_intelligence.sql` has NOT been applied anywhere yet** (neither staging nor production).
- **Recommendation (Honnushree to approve):** Keep `006_preserve_snapshot_intelligence.sql` scoped strictly to snapshot intelligence preservation + brief-first lookup (already audited with verified SHA-256 `D371E1B...` and clean rollback boundaries), and deliver **Task 4 + Task 5 together in `007_idempotency_hardening.sql`** paired with synchronized backend error-handling updates (`project.repo.ts`, `brief.service.ts`, `API_CONTRACTS.md`).
- *Alternative (only if Honnushree prefers one combined RPC rollout):* Since `006` is not yet deployed to staging or production, Task 4 + Task 5 SQL changes *could* be folded into a revised `006` before any staging deployment — provided both `API_CONTRACTS.md` and backend JS fallback / `brief.service.ts` are updated in tandem.

---

## 5. TASK 5 — Concurrent Idempotency Investigation

- **Unique Indexes Confirmed (`003` L13–L15, L33–L35):**
  - `idx_projects_owner_idempotency` (`UNIQUE (owner_id, idempotency_key) WHERE idempotency_key IS NOT NULL`)
  - `idx_briefs_owner_idempotency` (`UNIQUE (owner_id, idempotency_key) WHERE idempotency_key IS NOT NULL`)
- **Race Behavior Confirmed:**
  - Under PostgreSQL default `READ COMMITTED`, two concurrent new-project (or existing-project) `POST /api/projects/save` calls sharing `(owner_id, idempotency_key)` both evaluate `IF p_idempotency_key IS NOT NULL` before either commits, see zero matching rows, and proceed to `INSERT INTO public.projects` / `public.briefs`.
  - Transaction 2 blocks on Transaction 1's uncommitted index tuple, then raises SQLSTATE **`23505` (`unique_violation`)** on `idx_projects_owner_idempotency` / `idx_briefs_owner_idempotency` upon T1 commit.
  - Because `save_project_with_brief` (`003` / `006`) has no advisory lock and no `EXCEPTION WHEN unique_violation` handler, `23505` propagates out to `project.repo.ts` (`L329–L350`), fails the `^DUPLICATE_(?:PROJECT|BRIEF):` regex, and maps via `mapSupabaseError` to **HTTP `409 DUPLICATE_RESOURCE`** (`"Project already exists"`) instead of **`200 { deduplicated: true }`**. The same `409` race exists in the JS fallback (`createProject` / `createBriefWithChildren`).
- **Recommendation — Advisory-Lock Hardening:**
  - **Transaction-scoped advisory lock (`pg_advisory_xact_lock(hashtextextended(v_owner_id::text || ':' || p_idempotency_key, 0))`)** inside `IF p_idempotency_key IS NOT NULL` is **recommended** (paired with a `unique_violation` catch fallback on `idx_projects_owner_idempotency` / `idx_briefs_owner_idempotency` as defense-in-depth, and `23505` recovery in the JS fallback).
  - Why: It serializes *only* requests sharing the exact same `(owner_id, idempotency_key)` (zero contention across distinct users or keys), auto-releases at commit/rollback, avoids subtransaction XID overhead on normal retries, and cleanly forces T2 to inspect T1's committed v1 record (returning `200 deduplicated: true` if identical or `409 IDEMPOTENCY_CONFLICT` if mismatched).
- **Proposed Staging Concurrency Test (Isolated User A / User B records):**
  - Issue `Promise.all([POST /api/projects/save, POST /api/projects/save])` simultaneously with the same fresh `idempotencyKey = BR_TEST_<ts>_CONCURRENT` and identical payload:
    - Expect one `201 Created` (`deduplicated: false`) and one `200 OK` (`deduplicated: true`) — *never* `409 DUPLICATE_RESOURCE` — returning the exact same `project.id` and `brief.id` with `1` project, `1` brief, and `1` `brief_versions` row created.
  - Also test concurrent `POST /api/projects/save` attaching a brief to an existing `projectId` with matching `idempotencyKey` (`1x 201` + `1x 200 deduplicated: true`), and two concurrent requests with the same `idempotencyKey` but **different** payloads (`1x 201` + `1x 409 IDEMPOTENCY_CONFLICT`).

---

## 6. TASK 6 — Complete Staging Execution & Post-Deployment Verification Sequence

*(Execute ONLY after staging DB identity is positively confirmed, Q1–Q5 baseline is saved, and Honnushree approves Migration 006 and the Task 4/5 deployment plan.)*

### Exact Pre-Migration & Deployment Sequence
1. **Confirm Staging Target & Capture Q1–Q5 Baseline (Read-Only):**
   - Verify staging Supabase project ref/URL in Supabase Dashboard / CLI (confirm non-production).
   - Execute Honnushree's read-only Q1 (`pg_get_functiondef`), Q2 (`pg_proc` metadata & ACLs), Q3 (total/missing-intelligence/eligible counts), Q4 (eligible `brief_versions.id` list + recovery sources), and Q5 (multi-brief `idempotency_key` overlaps); save raw outputs verbatim.
2. **Review Backfill Eligibility & Snapshot Types:**
   - Compare Q3 count against Q4 row count, confirm every eligible row has `jsonb_typeof(structured_analysis->'intelligence') = 'object'` and lacks `snapshot ? 'intelligence'`.
3. **Apply Approved Migration to Staging (`006_preserve_snapshot_intelligence.sql`):**
   - Execute inside Supabase SQL Editor (recording exact affected row count from Section 3 `UPDATE public.brief_versions`).
4. **Verify Backfill Update Count:**
   - Confirm Section 3 `UPDATE` count matches Q3/Q4's exact eligible row count.
5. **Verify Idempotency of Backfill (Second Pass Updates Zero Rows):**
   - Re-run the `SELECT COUNT(*)` eligibility query (or re-verify `UPDATE ... WHERE ... AND NOT (COALESCE(snapshot, '{}'::jsonb) ? 'intelligence')`) -> must match/affect **0 rows**.
6. **Recheck Q2 (`pg_proc` Signatures, Security & ACLs):**
   - Confirm `prosecdef = false` (`SECURITY INVOKER`), `proconfig` includes `search_path=public`, parameter lists/defaults unchanged, and ACL grants remain intact.

### Exact Post-Deployment Functional & Isolation Verification Sequence (Isolated Staging Test Accounts Only)
7. **Brief Creation & Intelligence Persistence:** User A `POST /api/projects/save` (`intelligence` payload) AND briefless `POST /api/projects` -> `PATCH /api/projects/:id` -> confirm `201`/`200`, `briefs.structured_analysis.intelligence`, `brief_versions.structured_analysis.intelligence`, AND `brief_versions.snapshot.intelligence` all match.
8. **Idempotency Retry vs Conflicting Key:** Replay same `idempotencyKey` + same payload (`200 deduplicated: true`, exact original `briefId`); once Task 4 hardening (`007` or approved bundle) is applied, edit brief to `v2`, confirm original v1 payload still returns `200 deduplicated: true` while altered payload or `v2` payload returns `409 IDEMPOTENCY_CONFLICT` with zero duplicates.
9. **Prior & Updated Version Snapshots:** `PATCH /api/briefs/:briefId` (`v1 -> v2`, `v2 -> v3`) -> confirm `GET /api/briefs/:briefId/versions/1` and `versions/2` both retain `structured_analysis.intelligence` and `snapshot.intelligence`.
10. **Task & Checklist Preservation (Migration 005 Parity):** Update task `status`/`priority` and checklist `isCompleted` -> structurally reconcile deliverables/checklist via `PATCH /api/briefs/:briefId` -> confirm matched IDs, task progress, and checklist completion remain intact while version increments.
11. **Owner Isolation (User A <-> User B):** Confirm cross-user `GET`/`PATCH`/`DELETE`/version/child-attach calls return `404`/`403` with zero data leaks.
12. **Concurrent Existing-Project & New-Project Brief Additions:** Execute concurrent (`Promise.all`) same-key retries (`1x 201` + `1x 200 deduplicated: true` after Task 5 hardening) and distinct-key concurrent existing-project `POST /api/projects/save` (`allowDuplicate: true`) -> verify both distinct briefs persist cleanly (`version = 1`), `data.brief.id` returns each call's own brief, and clean up all `BR_TEST_*` test projects via each user's `DELETE /api/projects/:id`.

---

## 7. Missing Checks, Blockers & Staging vs Production Readiness

- **Staging Readiness:** Currently **`BLOCKED`** due to:
  1. Absence of a positively confirmed staging Supabase target / read-only SQL connection in the workspace to capture **Q1–Q5** baseline outputs.
  2. Pending decision & approval from **Honnushree** on whether to:
     - Deploy `006_preserve_snapshot_intelligence.sql` as-is first and ship Task 4 + Task 5 in **`007_idempotency_hardening.sql`** (recommended), OR fold Task 4 + Task 5 into `006` before any staging rollout.
- **Production Readiness:** **`NOT READY / BLOCKED`**. Production deployment must NOT occur until:
  1. Confirmed staging Q1–Q5 baseline is captured.
  2. Migration 006 (and approved Task 4/5 hardening) is deployed to **staging** first.
  3. All 12 post-deployment staging verification steps pass end-to-end on live staging.
  4. Final commit/push to integration/release branch and explicit production deployment sign-off are completed.
