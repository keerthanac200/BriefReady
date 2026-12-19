# Canonical Request Hash Provenance & Backfill Contract

## 1. Canonicalization Version `1` (`CANONICAL_HASH_VERSION = 1`)

All request deduplication and idempotency provenance hashes are generated exclusively in Node.js by `computeCanonicalRequestHash` (`backend/src/utils/hash.ts`):

1. Coerce `undefined` / `null` text parts to `''`.
2. Normalize each part to Unicode **NFC** (`String.prototype.normalize('NFC')`), ensuring composed (`é`, `U+00E9`) and decomposed (`e\u0301`) representations produce identical bytes.
3. Collapse runs of explicit Unicode whitespace characters (`U+0009..U+000D`, `U+0020`, `U+0085`, `U+00A0`, `U+1680`, `U+2000..U+200A`, `U+2028`, `U+2029`, `U+202F`, `U+205F`, `U+3000`, `U+FEFF`) to a single ASCII space (`U+0020`).
4. Trim leading and trailing ASCII spaces from each part.
5. Fold case deterministically using JavaScript `String.prototype.toLowerCase()`.
6. Join parts using `U+241F` (`SYMBOL FOR UNIT SEPARATOR`) so field boundaries remain unambiguous.
7. Encode as UTF-8 and digest with SHA-256 into 64 lowercase hexadecimal characters paired with `canonical_hash_version = 1`.

SQL must **never** reconstruct canonical hashes from `raw_request` or `title` using PostgreSQL `[[:space:]]` or locale-dependent `lower(...)`.

## 2. Database Storage & Immutability

- Migration `007_idempotency_hardening.sql` adds `raw_request_hash TEXT` and `canonical_hash_version INTEGER` to `public.brief_versions` with:
  - `brief_versions_canonical_hash_version_check`: `canonical_hash_version IS NULL OR canonical_hash_version >= 1`.
  - `brief_versions_provenance_pair_check`: both `raw_request_hash` and `canonical_hash_version` are populated together or both `NULL`.
  - Trigger `trg_protect_brief_version_provenance` (`protect_brief_version_provenance()`): blocks any modification to `version = 1` rows once provenance is populated (or any change to `brief_id`, `project_id`, `owner_id`, `version`, `raw_request`, or `title`), permitting only one-time non-overwriting backfill when both `raw_request_hash` and `canonical_hash_version` are `NULL`.
- `save_project_with_brief(...)` compares incoming canonical hashes and `p_canonical_hash_version` directly against `public.brief_versions` (`version = 1`), failing closed (`409 IDEMPOTENCY_CONFLICT` / SQLSTATE `23505`) whenever v1 provenance is missing, partial, mismatched, or uses an unsupported canonicalization version, or when an idempotency-matched project has no associated brief.
- `update_brief_versioned(...)` writes provenance only to newly created version rows (`v >= 2`) and never alters `version = 1`.

## 3. Safe, Repeatable Backfill Strategy

Use `backfillMissingV1BriefProvenance(supabase, options)` in `backend/src/utils/brief-provenance-backfill.ts`:

1. Always run with `{ dryRun: true }` first to inspect `scannedV1Rows`, `backfilledIds`, `skippedPartialIds`, `skippedMissingSourceIds`, and `unrecoverableEditedBriefIds`.
2. Only `public.brief_versions` rows with `version = 1` where **both** `raw_request_hash IS NULL` and `canonical_hash_version IS NULL` and original non-empty `raw_request` + `title` exist are eligible.
3. Hashes are computed exclusively with `computeCanonicalRequestHash([row.raw_request, row.title], 1)` and written using `.is('raw_request_hash', null).is('canonical_hash_version', null)` guards so re-runs are idempotent and existing non-null provenance is never overwritten.
4. Edited briefs (`briefs.version > 1`) lacking a `version = 1` row in `public.brief_versions` are never assigned fabricated hashes from overwritten v2+ text; idempotency retries on those briefs continue to fail closed (`409 IDEMPOTENCY_CONFLICT`).
