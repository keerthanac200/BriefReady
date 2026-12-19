# Migration 007 Canonical Hash Provenance — Implementation Review Notes

- **Target branch:** `integration/round3-backend`
- **Repository review path:** `C:\Users\GOD\OneDrive\Desktop\Brief-Ready\backend\reviews\migration-007` (verified present inside the active repository workspace).
- **Review package files (`backend/reviews/migration-007/`):**
  - Verbatim SQL migration: [`migration-007-review.sql`](./migration-007-review.sql) (1,052 lines, byte-identical copy of `backend/supabase/migrations/007_idempotency_hardening.sql`)
  - Full implementation patch: [`canonical-hash-provenance-implementation.patch`](./canonical-hash-provenance-implementation.patch)
  - Review notes: [`canonical-hash-provenance-review-notes.md`](./canonical-hash-provenance-review-notes.md) (this file)

---

## 1. Complete Migration 007 SQL

The complete verbatim contents of `backend/supabase/migrations/007_idempotency_hardening.sql` (1,052 lines, zero omissions or edits) are archived in [`migration-007-review.sql`](./migration-007-review.sql).

Summary of structure in `migration-007-review.sql`:
1. **Lines 20–52:** `ALTER TABLE public.brief_versions` adding `raw_request_hash TEXT` and `canonical_hash_version INTEGER`, plus `brief_versions_canonical_hash_version_check` and `brief_versions_provenance_pair_check`.
2. **Lines 54–99:** `public.protect_brief_version_provenance()` and `BEFORE UPDATE` trigger `trg_protect_brief_version_provenance` on `public.brief_versions`.
3. **Lines 101–466:** `DROP FUNCTION IF EXISTS` for the prior 13-arg `public.save_project_with_brief` overload, followed by replacement 14-arg `public.save_project_with_brief(..., p_canonical_hash_version INTEGER DEFAULT 1)`.
4. **Lines 468–1052:** `DROP FUNCTION IF EXISTS` for the prior 22-arg `public.update_brief_versioned` overload, followed by replacement 23-arg `public.update_brief_versioned(..., p_canonical_hash_version INTEGER DEFAULT 1)` preserving Migration 005 3-pass task/checklist reconciliation and Migration 006 `snapshot.intelligence`.

---

## 2. Canonical Hash Implementation (`backend/src/utils/hash.ts`)

Complete current source code of `backend/src/utils/hash.ts` (lines 1–102):

```ts
import { createHash } from 'node:crypto';
import { AppError } from './app-error';

/**
 * Current canonical request-hash version persisted alongside version-1 brief provenance.
 */
export const CANONICAL_HASH_VERSION = 1 as const;

export const SUPPORTED_CANONICAL_HASH_VERSIONS = [CANONICAL_HASH_VERSION] as const;

export type CanonicalHashVersion = (typeof SUPPORTED_CANONICAL_HASH_VERSIONS)[number];

export interface CanonicalRequestHashResult {
  hash: string;
  version: CanonicalHashVersion;
}

/**
 * Canonicalization Version 1 Contract:
 * 1. Coerce undefined/null parts to empty string.
 * 2. Normalize each part to Unicode NFC so composed/decomposed forms match deterministically.
 * 3. Collapse runs of explicit Unicode whitespace codepoints (ASCII C0/space, NEL U+0085,
 *    NBSP U+00A0, Ogham space U+1680, Unicode spaces U+2000..U+200A, line/paragraph separators
 *    U+2028/U+2029, narrow NBSP U+202F, medium math space U+205F, ideographic space U+3000,
 *    BOM/ZWNBSP U+FEFF) to a single ASCII space (U+0020).
 * 4. Trim leading and trailing spaces from each normalized part.
 * 5. Apply deterministic JS String.prototype.toLowerCase() folding.
 * 6. Join parts using U+241F (SYMBOL FOR UNIT SEPARATOR) without shifting part boundaries.
 * 7. Hash the resulting UTF-8 byte sequence using SHA-256 and output 64 lowercase hex characters.
 */
const CANONICAL_V1_WHITESPACE_REGEX =
  /[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+/g;
const CANONICAL_PART_SEPARATOR = '\u241f';

export function isSupportedCanonicalHashVersion(version: unknown): version is CanonicalHashVersion {
  return (
    typeof version === 'number' &&
    Number.isInteger(version) &&
    (SUPPORTED_CANONICAL_HASH_VERSIONS as readonly number[]).includes(version)
  );
}

export function assertSupportedCanonicalHashVersion(
  version: unknown
): asserts version is CanonicalHashVersion {
  if (!isSupportedCanonicalHashVersion(version)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Unsupported canonical hash version: ${String(version)}`
    );
  }
}

export function canonicalizeTextPart(
  value: string | undefined | null,
  version: number = CANONICAL_HASH_VERSION
): string {
  assertSupportedCanonicalHashVersion(version);
  return (value ?? '')
    .normalize('NFC')
    .replace(CANONICAL_V1_WHITESPACE_REGEX, ' ')
    .replace(/^ +| +$/g, '')
    .toLowerCase();
}

export function canonicalizeRequestParts(
  parts: Array<string | undefined | null>,
  version: number = CANONICAL_HASH_VERSION
): string {
  assertSupportedCanonicalHashVersion(version);
  return parts
    .map((part) => canonicalizeTextPart(part, version))
    .join(CANONICAL_PART_SEPARATOR);
}

export function computeCanonicalRequestHash(
  parts: Array<string | undefined | null>,
  version: number = CANONICAL_HASH_VERSION
): CanonicalRequestHashResult {
  assertSupportedCanonicalHashVersion(version);
  const canonicalPayload = canonicalizeRequestParts(parts, version);
  const hash = createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
  return {
    hash,
    version,
  };
}

/**
 * Computes the deterministic canonical SHA-256 hash using the current canonicalization version.
 */
export function computeRequestHash(parts: Array<string | undefined | null>): string {
  return computeCanonicalRequestHash(parts, CANONICAL_HASH_VERSION).hash;
}

/**
 * Escapes LIKE/ILIKE wildcard characters (%, _, \) in user-supplied search strings.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
```

### Normalization & Validation Details
- **Canonical Hash Version `1`:** Pinned via `CANONICAL_HASH_VERSION = 1 as const` and `SUPPORTED_CANONICAL_HASH_VERSIONS = [1] as const`. `computeCanonicalRequestHash` returns `{ hash, version: 1 }`.
- **Unicode Normalization:** `canonicalizeTextPart` coerces `null`/`undefined` to `''` and calls `.normalize('NFC')` before whitespace or case folding so composed (`é`, `U+00E9`) and decomposed (`e\u0301`) sequences canonicalize identically.
- **Whitespace Normalization:** Replaces runs matching `CANONICAL_V1_WHITESPACE_REGEX` (`U+0009..U+000D`, `U+0020`, `U+0085`, `U+00A0`, `U+1680`, `U+2000..U+200A`, `U+2028`, `U+2029`, `U+202F`, `U+205F`, `U+3000`, `U+FEFF`) with `' '` (`U+0020`), then trims leading/trailing ASCII spaces with `.replace(/^ +| +$/g, '')`.
- **Case Normalization:** `.toLowerCase()` applied after NFC + whitespace folding.
- **Field Separator:** `CANONICAL_PART_SEPARATOR = '\u241f'` (`U+241F` SYMBOL FOR UNIT SEPARATOR) joins parts in `canonicalizeRequestParts` so boundaries between `rawRequest`, `projectTitle`/`title`, and `projectType` remain distinct.
- **SHA-256 Generation:** `createHash('sha256').update(canonicalPayload, 'utf8').digest('hex')` produces a 64-character lowercase hexadecimal digest over UTF-8 bytes.
- **Unsupported-Version Validation:**
  - `isSupportedCanonicalHashVersion(version)` requires a finite integer present in `[1]`.
  - `assertSupportedCanonicalHashVersion(version)` throws `AppError(400, 'VALIDATION_ERROR', ...)` when invoked for any unsupported version (`0`, `2`, strings, `null`, etc.).
  - When verifying *stored* `brief_versions(version = 1)` provenance in `BriefRepository.assertBriefIdempotencyMatch` (`backend/src/repositories/brief.repo.ts:334–338`), an unsupported `canonical_hash_version` on the persisted v1 row fails closed with `409 IDEMPOTENCY_CONFLICT` rather than silently succeeding or recomputing a hash.

---

## 3. Immutable Version-1 Provenance & Protection Trigger

Exact SQL definitions from `backend/supabase/migrations/007_idempotency_hardening.sql` (lines 20–99):

```sql
-- 1. Add canonical provenance columns and constraints to public.brief_versions
ALTER TABLE public.brief_versions
  ADD COLUMN IF NOT EXISTS raw_request_hash TEXT,
  ADD COLUMN IF NOT EXISTS canonical_hash_version INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'brief_versions_canonical_hash_version_check'
      AND conrelid = 'public.brief_versions'::regclass
  ) THEN
    ALTER TABLE public.brief_versions
      ADD CONSTRAINT brief_versions_canonical_hash_version_check
      CHECK (canonical_hash_version IS NULL OR canonical_hash_version >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'brief_versions_provenance_pair_check'
      AND conrelid = 'public.brief_versions'::regclass
  ) THEN
    ALTER TABLE public.brief_versions
      ADD CONSTRAINT brief_versions_provenance_pair_check
      CHECK (
        (raw_request_hash IS NULL AND canonical_hash_version IS NULL)
        OR (raw_request_hash IS NOT NULL AND canonical_hash_version IS NOT NULL)
      );
  END IF;
END
$$;

-- 2. Database-level immutability protection for brief_versions provenance
CREATE OR REPLACE FUNCTION public.protect_brief_version_provenance()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Allow non-overwriting backfill ONLY on version-1 rows whose provenance was previously NULL
  -- and without mutating identity or source request/title columns.
  IF OLD.version = 1
     AND OLD.raw_request_hash IS NULL
     AND OLD.canonical_hash_version IS NULL
     AND NEW.brief_id IS NOT DISTINCT FROM OLD.brief_id
     AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id
     AND NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id
     AND NEW.version IS NOT DISTINCT FROM OLD.version
     AND NEW.raw_request IS NOT DISTINCT FROM OLD.raw_request
     AND NEW.title IS NOT DISTINCT FROM OLD.title
     AND NEW.raw_request_hash IS NOT NULL
     AND NEW.canonical_hash_version IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.version = 1 THEN
    RAISE EXCEPTION 'Immutable version 1 brief_versions provenance cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.raw_request_hash IS NOT NULL
     AND (
       NEW.raw_request_hash IS DISTINCT FROM OLD.raw_request_hash
       OR NEW.canonical_hash_version IS DISTINCT FROM OLD.canonical_hash_version
     ) THEN
    RAISE EXCEPTION 'Immutable brief_versions provenance cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_brief_version_provenance ON public.brief_versions;
CREATE TRIGGER trg_protect_brief_version_provenance
  BEFORE UPDATE ON public.brief_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_brief_version_provenance();
```

### Trigger & Protection Behavior
1. **RLS & Grant Layer (`003` + `004`):** Role `authenticated` only holds `SELECT, INSERT` privileges and RLS policies on `public.brief_versions`; it has no `UPDATE` grant or policy.
2. **Constraint Layer (`007`):** `brief_versions_canonical_hash_version_check` requires positive integer versions when set; `brief_versions_provenance_pair_check` guarantees `raw_request_hash` and `canonical_hash_version` are always populated together or both `NULL` (preventing half-written provenance).
3. **Allowed Updates (`protect_brief_version_provenance`):**
   - **One-time v1 backfill ONLY:** An `UPDATE` on a `version = 1` row is permitted **only** when `OLD.raw_request_hash IS NULL AND OLD.canonical_hash_version IS NULL`, both `NEW.raw_request_hash` and `NEW.canonical_hash_version` are non-null, and none of (`brief_id`, `project_id`, `owner_id`, `version`, `raw_request`, `title`) are modified.
   - Updates on `version > 1` rows that do **not** alter already-populated `raw_request_hash` or `canonical_hash_version` (or set null provenance where previously null).
4. **Rejected Updates (`SQLSTATE 23514`):**
   - Any `UPDATE` on a `version = 1` row whose `raw_request_hash` or `canonical_hash_version` is already non-null (even if setting the same or different values, or altering other columns such as `raw_request`, `title`, or `snapshot`).
   - Any `UPDATE` on a `version = 1` row that tries to mutate `raw_request`, `title`, `version`, `brief_id`, `project_id`, or `owner_id`, or leaves either provenance column `NULL`.
   - Any `UPDATE` on a `version > 1` row that modifies an already-populated `raw_request_hash` or `canonical_hash_version`.
   - **`DELETE` cascade preserved:** Only `BEFORE UPDATE` is guarded, so deleting a parent project/brief still cascades cleanly.

---

## 4. Legacy Backfill Utility (`backend/src/utils/brief-provenance-backfill.ts`)

Complete current source code of `backend/src/utils/brief-provenance-backfill.ts` (lines 1–207):

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CANONICAL_HASH_VERSION,
  computeCanonicalRequestHash,
  type CanonicalHashVersion,
} from './hash';

export interface BackfillBriefProvenanceOptions {
  ownerId?: string;
  dryRun?: boolean;
  batchSize?: number;
}

export interface BackfillBriefProvenanceReport {
  dryRun: boolean;
  canonicalHashVersion: CanonicalHashVersion;
  scannedV1Rows: number;
  backfilledIds: string[];
  skippedExistingIds: string[];
  skippedPartialIds: string[];
  skippedMissingSourceIds: string[];
  unrecoverableEditedBriefIds: string[];
}

interface BriefVersionV1Row {
  id: string;
  brief_id: string;
  owner_id: string;
  version: number;
  raw_request: string | null;
  title: string | null;
  raw_request_hash: string | null;
  canonical_hash_version: number | null;
}

interface EditedBriefRow {
  id: string;
  owner_id: string;
  version: number;
}

/**
 * Safely and repeatably backfills canonical v1 request-hash provenance onto existing
 * `public.brief_versions` (version = 1) rows whose provenance columns are both NULL.
 *
 * Safety invariants:
 * - Uses the single application canonical hash authority (`computeCanonicalRequestHash`).
 * - Never overwrites existing non-null `raw_request_hash` or `canonical_hash_version`.
 * - Flags partially populated provenance rows without modifying them.
 * - Never invents hashes when original v1 `raw_request` or `title` is missing/blank.
 * - Never reconstructs v1 provenance from overwritten `version > 1` `briefs` rows; reports
 *   edited briefs missing a version-1 snapshot as unrecoverable (they remain fail-closed).
 */
export async function backfillMissingV1BriefProvenance(
  supabase: SupabaseClient,
  options: BackfillBriefProvenanceOptions = {}
): Promise<BackfillBriefProvenanceReport> {
  const dryRun = options.dryRun ?? false;
  const batchSize = Math.max(1, Math.min(options.batchSize ?? 200, 1000));

  const report: BackfillBriefProvenanceReport = {
    dryRun,
    canonicalHashVersion: CANONICAL_HASH_VERSION,
    scannedV1Rows: 0,
    backfilledIds: [],
    skippedExistingIds: [],
    skippedPartialIds: [],
    skippedMissingSourceIds: [],
    unrecoverableEditedBriefIds: [],
  };

  let offset = 0;
  const v1BriefIdsPresent = new Set<string>();

  while (true) {
    let query = supabase
      .from('brief_versions')
      .select(
        'id, brief_id, owner_id, version, raw_request, title, raw_request_hash, canonical_hash_version'
      )
      .eq('version', 1)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (options.ownerId) {
      query = query.eq('owner_id', options.ownerId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to scan brief_versions (version = 1): ${error.message}`);
    }

    const rows = (data ?? []) as BriefVersionV1Row[];
    if (rows.length === 0) {
      break;
    }

    for (const row of rows) {
      report.scannedV1Rows += 1;
      v1BriefIdsPresent.add(row.brief_id);

      const hasHash = row.raw_request_hash !== null && row.raw_request_hash !== undefined;
      const hasVersion =
        row.canonical_hash_version !== null && row.canonical_hash_version !== undefined;

      // Preserve existing non-null provenance (never overwrite)
      if (hasHash && hasVersion) {
        report.skippedExistingIds.push(row.id);
        continue;
      }

      // Partial provenance indicates an inconsistent legacy/manual row; never overwrite blindly
      if (hasHash || hasVersion) {
        report.skippedPartialIds.push(row.id);
        continue;
      }

      if (
        typeof row.raw_request !== 'string' ||
        row.raw_request.trim().length === 0 ||
        typeof row.title !== 'string' ||
        row.title.trim().length === 0
      ) {
        report.skippedMissingSourceIds.push(row.id);
        continue;
      }

      const { hash, version } = computeCanonicalRequestHash(
        [row.raw_request, row.title],
        CANONICAL_HASH_VERSION
      );

      if (!dryRun) {
        const { data: updatedRows, error: updateError } = await supabase
          .from('brief_versions')
          .update({
            raw_request_hash: hash,
            canonical_hash_version: version,
          })
          .eq('id', row.id)
          .eq('owner_id', row.owner_id)
          .eq('version', 1)
          .is('raw_request_hash', null)
          .is('canonical_hash_version', null)
          .select('id');

        if (updateError) {
          throw new Error(
            `Failed to backfill provenance for brief_versions(${row.id}): ${updateError.message}`
          );
        }

        if (!updatedRows || updatedRows.length === 0) {
          report.skippedExistingIds.push(row.id);
          continue;
        }
      }

      report.backfilledIds.push(row.id);
    }

    if (rows.length < batchSize) {
      break;
    }
    offset += rows.length;
  }

  // Audit edited briefs (version > 1) that lack a v1 snapshot: never invent provenance from v2+ text
  let briefOffset = 0;
  while (true) {
    let briefQuery = supabase
      .from('briefs')
      .select('id, owner_id, version')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(briefOffset, briefOffset + batchSize - 1);

    if (options.ownerId) {
      briefQuery = briefQuery.eq('owner_id', options.ownerId);
    }

    const { data: briefData, error: briefError } = await briefQuery;
    if (briefError) {
      throw new Error(`Failed to audit briefs for missing v1 snapshots: ${briefError.message}`);
    }

    const briefRows = (briefData ?? []) as EditedBriefRow[];
    if (briefRows.length === 0) {
      break;
    }

    for (const briefRow of briefRows) {
      if (briefRow.version > 1 && !v1BriefIdsPresent.has(briefRow.id)) {
        report.unrecoverableEditedBriefIds.push(briefRow.id);
      }
    }

    if (briefRows.length < batchSize) {
      break;
    }
    briefOffset += briefRows.length;
  }

  return report;
}
```

### Backfill Mechanics & Safety Guarantees
- **Execution status:** **NOT executed against live Supabase.** Tested only against the in-memory mock database in `backend/tests/canonical-hash-provenance.test.ts`.
- **Eligible v1 identification:** Paginates `brief_versions` filtered to `.eq('version', 1)` ordered deterministically by `(created_at ASC, id ASC)`. Only rows where **both** `raw_request_hash` and `canonical_hash_version` are `NULL` AND both `raw_request` and `title` are non-empty strings after `.trim()` are backfilled.
- **Dry-run mode:** When `options.dryRun === true`, computes candidate provenance and returns the full `BackfillBriefProvenanceReport` without executing any `.update(...)` call.
- **Existing non-null protection:** Rows with both `raw_request_hash` and `canonical_hash_version` non-null are recorded in `skippedExistingIds` and skipped. In addition, non-dry-run updates filter `.is('raw_request_hash', null).is('canonical_hash_version', null)` so concurrent updates or repeats cannot overwrite existing provenance (`updatedRows.length === 0` falls into `skippedExistingIds`).
- **Partial provenance:** Rows with only one of `(raw_request_hash, canonical_hash_version)` non-null are recorded in `skippedPartialIds` and never touched.
- **Edited briefs without a v1 snapshot:** A second read-only scan over `briefs` records any `version > 1` brief whose `id` never appeared in `v1BriefIdsPresent` under `unrecoverableEditedBriefIds` instead of deriving a false v1 hash from overwritten v2+ text.
- **Database-level guarantee:** Because `trg_protect_brief_version_provenance` rejects any `UPDATE` on `version = 1` once `raw_request_hash` or `canonical_hash_version` is non-null (and `authenticated` lacks `UPDATE` grants, so staging execution uses a privileged backend/admin client), even an accidental re-invocation without `.is(..., null)` filters cannot overwrite established v1 provenance.

---

## 5. Updated RPC Signatures & Caller Compatibility

### 5.1 `public.save_project_with_brief`

Old 13-arg overload is explicitly dropped first (`backend/supabase/migrations/007_idempotency_hardening.sql:102–125`) to prevent PostgreSQL overloading / PostgREST `PGRST203` ambiguity:

```sql
DROP FUNCTION IF EXISTS public.save_project_with_brief(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, BOOLEAN
);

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
  p_allow_duplicate BOOLEAN DEFAULT FALSE,
  p_canonical_hash_version INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
```

**Application caller:** `ProjectRepository.saveProjectWithBrief` (`backend/src/repositories/project.repo.ts:260–371`, paired with `backend/src/repositories/rpc-contract.ts`):

```ts
    const { hash: requestHash, version: canonicalHashVersion } = computeCanonicalRequestHash([
      input.rawRequest,
      input.projectTitle,
      input.projectType,
    ]);
    const { hash: briefHash } = computeCanonicalRequestHash([
      input.rawRequest,
      input.structuredAnalysis.title,
    ]);

    // Prefer single-transaction PostgreSQL RPC when deployed on Supabase
    if (typeof (supabase as { rpc?: unknown }).rpc === 'function') {
      const { data: rpcData, error: rpcError } = await supabase.rpc('save_project_with_brief', {
        p_project_id: input.projectId ?? null,
        p_project_title: input.projectTitle,
        p_client_name: input.clientName ?? null,
        p_project_type: input.projectType ?? null,
        p_description: input.description ?? null,
        p_status: input.status ?? 'active',
        p_raw_request: input.rawRequest,
        p_structured_analysis: input.structuredAnalysis,
        p_request_hash: requestHash,
        p_brief_hash: briefHash,
        p_change_summary: input.changeSummary ?? 'Initial saved brief',
        p_idempotency_key: input.idempotencyKey ?? null,
        p_allow_duplicate: input.allowDuplicate,
        p_canonical_hash_version: canonicalHashVersion,
      });

      if (rpcError) {
        if (rpcError.code === 'PGRST202') {
          throw createRpcSchemaIncompatibleError('save_project_with_brief');
        }
        // ... P0002, 23505 (IDEMPOTENCY_CONFLICT / DUPLICATE_* / read-only concurrent recovery),
        // 23514 Unsupported canonical hash version, mapSupabaseError
      }

      const result = parseSaveProjectRpcResult(rpcData);
      const project = await this.getProjectById(supabase, ownerId, result.projectId);
      const savedBrief = await this.resolveBriefFromProject(
        supabase,
        ownerId,
        project,
        result.briefId
      );

      return {
        project,
        brief: savedBrief,
        deduplicated: result.deduplicated,
      };
    }

    if (process.env.NODE_ENV === 'production') {
      throw createMissingRpcCapabilityError('atomic project saves');
    }
```

| RPC Parameter | SQL Type & Default | Application Argument Passed | Notes |
| :--- | :--- | :--- | :--- |
| `p_project_id` | `UUID DEFAULT NULL` | `input.projectId ?? null` | Unchanged |
| `p_project_title` | `TEXT DEFAULT NULL` | `input.projectTitle` | Unchanged |
| `p_client_name` | `TEXT DEFAULT NULL` | `input.clientName ?? null` | Unchanged |
| `p_project_type` | `TEXT DEFAULT NULL` | `input.projectType ?? null` | Unchanged |
| `p_description` | `TEXT DEFAULT NULL` | `input.description ?? null` | Unchanged |
| `p_status` | `TEXT DEFAULT 'active'` | `input.status ?? 'active'` | Unchanged |
| `p_raw_request` | `TEXT DEFAULT NULL` | `input.rawRequest` | Unchanged |
| `p_structured_analysis` | `JSONB DEFAULT NULL` | `input.structuredAnalysis` | Unchanged |
| `p_request_hash` | `TEXT DEFAULT NULL` | `requestHash` (`computeCanonicalRequestHash([rawRequest, projectTitle, projectType]).hash`) | Now Unicode NFC + whitespace canonical v1 |
| `p_brief_hash` | `TEXT DEFAULT NULL` | `briefHash` (`computeCanonicalRequestHash([rawRequest, structuredAnalysis.title]).hash`) | Now Unicode NFC + whitespace canonical v1 |
| `p_change_summary` | `TEXT DEFAULT 'Initial saved brief'` | `input.changeSummary ?? 'Initial saved brief'` | Unchanged |
| `p_idempotency_key` | `TEXT DEFAULT NULL` | `input.idempotencyKey ?? null` | Unchanged |
| `p_allow_duplicate` | `BOOLEAN DEFAULT FALSE` | `input.allowDuplicate` | Unchanged |
| `p_canonical_hash_version` | `INTEGER DEFAULT 1` | `canonicalHashVersion` (`1`) | New trailing defaulted parameter |

### 5.2 `public.update_brief_versioned`

Old 22-arg overload is explicitly dropped first (`backend/supabase/migrations/007_idempotency_hardening.sql:470–502`):

```sql
DROP FUNCTION IF EXISTS public.update_brief_versioned(
  UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, BOOLEAN, JSONB, BOOLEAN, JSONB, BOOLEAN, JSONB, TEXT
);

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
  p_change_summary TEXT DEFAULT 'Updated project brief',
  p_canonical_hash_version INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
```

**Application caller:** `BriefRepository.updateBrief` (`backend/src/repositories/brief.repo.ts:632–695`, paired with `backend/src/repositories/rpc-contract.ts`):

```ts
    const { hash: rawRequestHash, version: canonicalHashVersion } = computeCanonicalRequestHash([
      nextRawRequest,
      nextTitle,
    ]);

    // Prefer true single-transaction PostgreSQL RPC when deployed on Supabase
    if (typeof (supabase as { rpc?: unknown }).rpc === 'function') {
      const { data: rpcData, error: rpcError } = await supabase.rpc('update_brief_versioned', {
        p_brief_id: briefId,
        p_expected_version: input.expectedVersion ?? existingWithChildren.version,
        p_raw_request: input.rawRequest ?? null,
        p_raw_request_hash: rawRequestHash,
        p_title: input.title ?? null,
        p_summary: input.summary ?? null,
        p_problem_statement: input.problemStatement ?? null,
        p_set_target_audience: input.targetAudience !== undefined,
        p_target_audience: input.targetAudience ?? null,
        p_goals: input.goals ?? null,
        p_scope: input.scope ?? null,
        p_assumptions: input.assumptions ?? null,
        p_open_questions: input.openQuestions ?? null,
        p_risks: input.risks ?? null,
        p_structured_analysis: updatedStructuredAnalysis,
        p_replace_requirements: input.requirements !== undefined,
        p_requirements: input.requirements ?? [],
        p_replace_deliverables: input.deliverables !== undefined,
        p_deliverables: sanitizedDeliverables ?? [],
        p_replace_checklist: input.checklist !== undefined,
        p_checklist: sanitizedChecklist ?? [],
        p_change_summary: input.changeSummary ?? 'Updated project brief',
        p_canonical_hash_version: canonicalHashVersion,
      });

      if (rpcError) {
        if (rpcError.code === 'PGRST202') {
          throw createRpcSchemaIncompatibleError('update_brief_versioned');
        }
        // ... 40001 VERSION_CONFLICT, 23514 Unsupported canonical hash version, P0002, mapSupabaseError
      }

      parseUpdateBriefRpcResult(rpcData, briefId);
      return this.getBriefById(supabase, briefId, ownerId);
    }

    if (process.env.NODE_ENV === 'production') {
      throw createMissingRpcCapabilityError('atomic versioned brief updates');
    }
```

| RPC Parameter | SQL Type & Default | Application Argument Passed | Notes |
| :--- | :--- | :--- | :--- |
| `p_brief_id` | `UUID` | `briefId` | Required |
| `p_expected_version` | `INTEGER DEFAULT NULL` | `input.expectedVersion ?? existingWithChildren.version` | Optimistic lock |
| `p_raw_request` | `TEXT DEFAULT NULL` | `input.rawRequest ?? null` | Unchanged |
| `p_raw_request_hash` | `TEXT DEFAULT NULL` | `rawRequestHash` (`computeCanonicalRequestHash([nextRawRequest, nextTitle]).hash`) | Now canonical v1 hash |
| `p_title` .. `p_change_summary` | Same 18 middle params & defaults as `005`/`006` | Unchanged (`sanitizedDeliverables`, `sanitizedChecklist`, `updatedStructuredAnalysis`) | Preserves 3-pass reconciliation & `snapshot.intelligence` |
| `p_canonical_hash_version` | `INTEGER DEFAULT 1` | `canonicalHashVersion` (`1`) | New trailing defaulted parameter |

### 5.3 Fail-Closed `PGRST202` Handling & RPC Response Contract Validation (`backend/src/repositories/rpc-contract.ts`)

1. **No silent `PGRST202` fallback to JS or legacy RPC signatures:**
   - When `typeof supabase.rpc === 'function'` and PostgREST returns `PGRST202` for either `public.save_project_with_brief` or `public.update_brief_versioned`, both `ProjectRepository.saveProjectWithBrief` and `BriefRepository.updateBrief` fail closed via `createRpcSchemaIncompatibleError(...)` with **HTTP `503 DATABASE_SCHEMA_INCOMPATIBLE`** naming the RPC, `PGRST202`, and `007_idempotency_hardening.sql`.
   - Neither path drops to the prior 13-arg / 22-arg RPC overload or silently falls through to non-transactional JS multi-statement writes.
   - When `typeof supabase.rpc !== 'function'` under `NODE_ENV === 'production'`, both methods also fail closed with **`503 DATABASE_SCHEMA_INCOMPATIBLE`** (`createMissingRpcCapabilityError`). Pure in-memory unit tests without `.rpc` (`createMockSupabaseClient`) continue exercising the repository JS helpers directly outside production.
2. **Explicit validation of successful RPC payloads (no silent fallthrough or empty returns):**
   - `parseSaveProjectRpcResult(rpcData)` rejects `null`, `undefined`, arrays, primitives, `{}` or missing/non-UUID `projectId`/`briefId`, and missing/non-boolean `deduplicated` with **`500 INVALID_RPC_RESPONSE`**.
   - `parseUpdateBriefRpcResult(rpcData, briefId)` rejects `null`, `undefined`, arrays, primitives, `{}`, missing/mismatched `briefId`, and missing/non-integer/non-positive `version` with **`500 INVALID_RPC_RESPONSE`**.

### 5.4 Full Repository Call-Site & Compatibility Audit

Searched `backend/src`, `backend/tests`, `backend/supabase`, `frontend/src`, and `ai/src` for `.rpc`, `save_project_with_brief`, `update_brief_versioned`, and generated Supabase `Database` type files:

1. **Production code call sites (only 2 total in the entire repository):**
   - `backend/src/repositories/project.repo.ts:277` (`save_project_with_brief`): Updated to pass `p_canonical_hash_version: canonicalHashVersion` (`1`), fail closed on `PGRST202` (`503 DATABASE_SCHEMA_INCOMPATIBLE`), validate `{ projectId, briefId, deduplicated }` strictly (`500 INVALID_RPC_RESPONSE`), and handle `23514 Unsupported canonical hash version` errors. **Compatible.**
   - `backend/src/repositories/brief.repo.ts:639` (`update_brief_versioned`): Updated to pass `p_canonical_hash_version: canonicalHashVersion` (`1`), fail closed on `PGRST202` (`503 DATABASE_SCHEMA_INCOMPATIBLE`), validate `{ briefId, version }` strictly (`500 INVALID_RPC_RESPONSE`), and handle `23514 Unsupported canonical hash version` errors. **Compatible.**
   - `frontend/src/` and `ai/src/`: **0** `.rpc(...)` calls. Frontend interacts strictly over backend REST endpoints.
2. **Generated Supabase TypeScript types:**
   - Inspected `backend/src/config/supabase.ts` (`getSupabaseAuthClient`, `createUserSupabaseClient`, `getSupabaseAdminClient` return untyped `SupabaseClient`) and searched the repo: **no generated `Database` schema types exist in the codebase.** (If `supabase gen types typescript` is introduced later after deploying Migration 007, regenerate types so `brief_versions` and both RPC signatures include the new columns/parameter.)
3. **Test suite RPC mocks (`backend/tests/`):**
   - `backend/tests/project-history.test.ts` (L991, L1573): Mock `save_project_with_brief` returns `{ projectId, briefId, deduplicated }` and handles Migration 007 signature. **Compatible.**
   - `backend/tests/brief-update-progress-preservation.test.ts` (L241, L782): Pure JS reconciliation suite updated to run in `'none'` mode (without pretending `PGRST202` falls back); RPC test asserts `p_replace_*`, `p_deliverables`, `p_checklist`, `p_structured_analysis` and returns valid `{ briefId, version }`. **Compatible.**
   - `backend/tests/brief-analyze-metadata.test.ts` (L953–1070): Mock `save_project_with_brief` and `update_brief_versioned` updated to store `raw_request_hash` and `canonical_hash_version` (`1`) on `brief_versions` snapshots consistently with Migration 007 and return `{ projectId, briefId, deduplicated }` / `{ briefId, version }`. **Compatible.**
   - `backend/tests/canonical-hash-provenance.test.ts`: Exercises Unicode normalization, immutability guard, backfill repeatability, missing/unsupported provenance parity, `PGRST202` fail-closed compatibility (`503 DATABASE_SCHEMA_INCOMPATIBLE`), and malformed/empty RPC responses (`500 INVALID_RPC_RESPONSE`). **Compatible.**
4. **Strict release sequence requirement (cannot be verified without live database execution):**
   - Because the backend fails closed on `PGRST202`, **Migrations `006_preserve_snapshot_intelligence.sql` → `007_idempotency_hardening.sql` (plus legacy v1 provenance backfill if unhashed v1 rows exist) MUST be applied in Supabase before deploying this backend release.** Live PostgreSQL runtime behavior (advisory locks, PostgREST schema cache reload for 14-arg/23-arg functions, and trigger enforcement in real Postgres) remains unverified without a live Supabase/Postgres run.

---

## 6. Exact Verification

| Check | Result | Evidence |
| :--- | :--- | :--- |
| Backend checks (`typecheck`, `npm test`, `build`, `git diff --check`) | **PASS** | `tsc --noEmit` exit `0`; `89/89` tests across `11` suites (`0` failed, `0` skipped); `tsc` build exit `0`; `git diff --check` exit `0` |
| Migration 006 byte-identical | **PASS** | SHA-256 of `backend/supabase/migrations/006_preserve_snapshot_intelligence.sql` = `D371E1BA268212A4E3F91BCEDF5142486CCCB9A3E45D2E68A2AE33EF0927547C` |
| Extracted Migration 007 exact match | **PASS** | SHA-256 of `backend/supabase/migrations/007_idempotency_hardening.sql` = `8A42AA12E2744E0E0E0EA3F38C99C55F0B902B728AC74D51031E8CBC21C03D42`; SHA-256 of `backend/reviews/migration-007/migration-007-review.sql` = `8A42AA12E2744E0E0E0EA3F38C99C55F0B902B728AC74D51031E8CBC21C03D42` |
| Review package location | **PASS** | All three files verified directly in `backend/reviews/migration-007/` in this repository workspace |
| Secrets / credentials included | **None** | Zero tokens, passwords, or `.env` keys in code or review files |
| Database migrations executed | **None** | No Supabase connection or SQL execution performed; waiting on Honnushree's next read-only review approval and independent staging identity confirmation |
