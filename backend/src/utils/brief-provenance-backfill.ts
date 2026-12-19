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
