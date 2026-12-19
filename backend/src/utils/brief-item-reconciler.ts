import type { StructuredBriefPayload } from '../schemas/brief.schema';
import { AppError } from './app-error';

export type ReconcileMatchStrategy = 'id' | 'composite_key' | 'primary_key';

export interface ReconcileScope {
  briefId: string;
  ownerId: string;
}

export interface ReconcilableTaskRow {
  id: string;
  project_id?: string;
  brief_id?: string | null;
  owner_id?: string;
  title: string;
  description?: string | null;
  acceptance_criteria?: string[] | null;
  priority?: 'low' | 'medium' | 'high' | 'critical';
  status?: 'todo' | 'in_progress' | 'done' | 'blocked';
  estimated_effort?: string | null;
  due_date?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ReconcilableChecklistRow {
  id: string;
  project_id?: string;
  brief_id?: string | null;
  owner_id?: string;
  label: string;
  category?: string | null;
  is_required?: boolean | null;
  is_completed?: boolean | null;
  created_at?: string;
  updated_at?: string;
}

export type ReconcilableDeliverableInput = StructuredBriefPayload['deliverables'][number];
export type ReconcilableChecklistInput = StructuredBriefPayload['checklist'][number];

export interface MatchedItemPair<TExisting, TIncoming> {
  existing: TExisting;
  incoming: TIncoming;
  matchStrategy: ReconcileMatchStrategy;
}

export interface ReconciliationResult<TExisting, TIncoming> {
  matched: Array<MatchedItemPair<TExisting, TIncoming>>;
  added: TIncoming[];
  removed: TExisting[];
}

export interface ReconcileConfig<
  TExisting extends { id: string; brief_id?: string | null; owner_id?: string; created_at?: string },
  TIncoming extends { id?: string },
> {
  itemLabel: string;
  getCompositeKey: (item: { primary: string; secondary?: string | null }) => string;
  extractExistingKeys: (row: TExisting) => { primary: string; secondary?: string | null };
  extractIncomingKeys: (item: TIncoming) => { primary: string; secondary?: string | null };
  stripIncomingId: (item: TIncoming) => TIncoming;
}

/**
 * Normalizes brief item text for case- and whitespace-insensitive natural-key comparison.
 */
export function normalizeReconcileText(value: string | null | undefined): string {
  if (!value) return '';
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function buildCompositeKey(primary: string, secondary?: string | null): string {
  return JSON.stringify([normalizeReconcileText(primary), normalizeReconcileText(secondary)]);
}

function validateReconcileScope(scope: ReconcileScope): void {
  if (!scope || !scope.briefId?.trim() || !scope.ownerId?.trim()) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Reconciliation scope must include non-empty briefId and ownerId'
    );
  }
}

function isRowInScope<
  TExisting extends { brief_id?: string | null; owner_id?: string },
>(row: TExisting, scope: ReconcileScope): boolean {
  return row.brief_id === scope.briefId && row.owner_id === scope.ownerId;
}

function sortExistingRowsDeterministically<
  TExisting extends { id: string; created_at?: string },
>(rows: readonly TExisting[]): TExisting[] {
  return [...rows].sort((a, b) => {
    const aTime = a.created_at ?? '';
    const bTime = b.created_at ?? '';
    if (aTime !== bTime) {
      return aTime < bTime ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function validateUniqueIncomingIds<TIncoming extends { id?: string }>(
  incomingItems: readonly TIncoming[],
  itemLabel: string
): void {
  const seen = new Set<string>();
  incomingItems.forEach((item, index) => {
    const normalizedId = item.id?.trim().toLowerCase();
    if (!normalizedId) return;
    if (seen.has(normalizedId)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Duplicate ${itemLabel} id '${item.id}' in update payload`,
        { index, id: item.id }
      );
    }
    seen.add(normalizedId);
  });
}

function dequeueUnclaimedRow<TExisting extends { id: string }>(
  buckets: Map<string, TExisting[]>,
  key: string,
  claimedIds: Set<string>
): TExisting | undefined {
  if (!key) return undefined;
  const queue = buckets.get(key);
  if (!queue) return undefined;

  for (const candidate of queue) {
    if (!claimedIds.has(candidate.id)) {
      claimedIds.add(candidate.id);
      return candidate;
    }
  }
  return undefined;
}

/**
 * Shared 3-pass item reconciler for deliverables and checklist items:
 * 1) Explicit ID match within the verified `(briefId, ownerId)` scope
 * 2) Exact composite natural-key FIFO match
 * 3) Exact primary-name FIFO match
 *
 * Array indexes are never used for matching, and each existing row can be claimed at most once.
 */
function reconcileBriefItems<
  TExisting extends { id: string; brief_id?: string | null; owner_id?: string; created_at?: string },
  TIncoming extends { id?: string },
>(
  existingRows: readonly TExisting[],
  incomingItems: readonly TIncoming[],
  scope: ReconcileScope,
  config: ReconcileConfig<TExisting, TIncoming>
): ReconciliationResult<TExisting, TIncoming> {
  validateReconcileScope(scope);
  validateUniqueIncomingIds(incomingItems, config.itemLabel);

  const eligibleRows = sortExistingRowsDeterministically(
    existingRows.filter((row) => isRowInScope(row, scope))
  );

  const existingById = new Map<string, TExisting>();
  const byCompositeKey = new Map<string, TExisting[]>();
  const byPrimaryKey = new Map<string, TExisting[]>();

  for (const row of eligibleRows) {
    existingById.set(row.id.toLowerCase(), row);

    const keys = config.extractExistingKeys(row);
    const primary = normalizeReconcileText(keys.primary);
    if (!primary) {
      continue;
    }

    const composite = config.getCompositeKey(keys);
    const compositeQueue = byCompositeKey.get(composite);
    if (compositeQueue) {
      compositeQueue.push(row);
    } else {
      byCompositeKey.set(composite, [row]);
    }

    const primaryQueue = byPrimaryKey.get(primary);
    if (primaryQueue) {
      primaryQueue.push(row);
    } else {
      byPrimaryKey.set(primary, [row]);
    }
  }

  const claimedExistingIds = new Set<string>();
  const matchedByIncomingIndex = new Map<number, MatchedItemPair<TExisting, TIncoming>>();
  const forcedAddedIndexes = new Set<number>();

  // Pass 1: Explicit UUID match scoped to this brief and owner.
  // An explicit ID that does not exist in scope never falls through to steal a different row by name.
  incomingItems.forEach((item, index) => {
    const incomingId = item.id?.trim().toLowerCase();
    if (!incomingId) return;

    const existing = existingById.get(incomingId);
    if (existing && !claimedExistingIds.has(existing.id)) {
      claimedExistingIds.add(existing.id);
      matchedByIncomingIndex.set(index, {
        existing,
        incoming: item,
        matchStrategy: 'id',
      });
    } else {
      forcedAddedIndexes.add(index);
    }
  });

  // Pass 2: Composite content-key FIFO match for items without an explicit ID.
  incomingItems.forEach((item, index) => {
    if (matchedByIncomingIndex.has(index) || forcedAddedIndexes.has(index)) return;

    const keys = config.extractIncomingKeys(item);
    if (!normalizeReconcileText(keys.primary)) return;

    const composite = config.getCompositeKey(keys);
    const matched = dequeueUnclaimedRow(byCompositeKey, composite, claimedExistingIds);
    if (matched) {
      matchedByIncomingIndex.set(index, {
        existing: matched,
        incoming: item,
        matchStrategy: 'composite_key',
      });
    }
  });

  // Pass 3: Primary-name FIFO match for items whose description/category changed without an ID.
  incomingItems.forEach((item, index) => {
    if (matchedByIncomingIndex.has(index) || forcedAddedIndexes.has(index)) return;

    const keys = config.extractIncomingKeys(item);
    const primary = normalizeReconcileText(keys.primary);
    const matched = dequeueUnclaimedRow(byPrimaryKey, primary, claimedExistingIds);
    if (matched) {
      matchedByIncomingIndex.set(index, {
        existing: matched,
        incoming: item,
        matchStrategy: 'primary_key',
      });
    }
  });

  const matched: Array<MatchedItemPair<TExisting, TIncoming>> = [];
  const added: TIncoming[] = [];

  incomingItems.forEach((item, index) => {
    const pair = matchedByIncomingIndex.get(index);
    if (pair) {
      matched.push(pair);
    } else {
      // Strip unknown/foreign client IDs so callers always rely on DB-generated PKs on insert.
      added.push(config.stripIncomingId(item));
    }
  });

  const removed = eligibleRows.filter((row) => !claimedExistingIds.has(row.id));

  return { matched, added, removed };
}

/**
 * Reconciles incoming brief deliverables against existing task rows without array-index matching.
 */
export function reconcileDeliverables(
  existingTasks: readonly ReconcilableTaskRow[],
  incomingDeliverables: readonly ReconcilableDeliverableInput[],
  scope: ReconcileScope
): ReconciliationResult<ReconcilableTaskRow, ReconcilableDeliverableInput> {
  return reconcileBriefItems(existingTasks, incomingDeliverables, scope, {
    itemLabel: 'deliverable',
    getCompositeKey: ({ primary, secondary }) => buildCompositeKey(primary, secondary),
    extractExistingKeys: (row) => ({
      primary: row.title,
      secondary: row.description,
    }),
    extractIncomingKeys: (item) => ({
      primary: item.title,
      secondary: item.description,
    }),
    stripIncomingId: (item) => {
      const { id: _ignored, ...rest } = item;
      return rest;
    },
  });
}

/**
 * Reconciles incoming brief checklist items against existing checklist_items rows without array-index matching.
 */
export function reconcileChecklistItems(
  existingChecklistItems: readonly ReconcilableChecklistRow[],
  incomingChecklistItems: readonly ReconcilableChecklistInput[],
  scope: ReconcileScope
): ReconciliationResult<ReconcilableChecklistRow, ReconcilableChecklistInput> {
  return reconcileBriefItems(existingChecklistItems, incomingChecklistItems, scope, {
    itemLabel: 'checklist item',
    getCompositeKey: ({ primary, secondary }) => buildCompositeKey(primary, secondary),
    extractExistingKeys: (row) => ({
      primary: row.label,
      secondary: row.category,
    }),
    extractIncomingKeys: (item) => ({
      primary: item.label,
      secondary: item.category,
    }),
    stripIncomingId: (item) => {
      const { id: _ignored, ...rest } = item;
      return rest;
    },
  });
}
