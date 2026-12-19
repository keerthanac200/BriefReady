import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, any>;

export interface MockDatabase {
  projects: Row[];
  briefs: Row[];
  requirements: Row[];
  tasks: Row[];
  checklist_items: Row[];
  brief_versions: Row[];
  approval_logs: Row[];
}

export function createMockDatabase(): MockDatabase {
  return {
    projects: [],
    briefs: [],
    requirements: [],
    tasks: [],
    checklist_items: [],
    brief_versions: [],
    approval_logs: [],
  };
}

function likeToRegex(pattern: string): RegExp {
  let out = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\' && i + 1 < pattern.length) {
      out += pattern[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i++;
    } else if (ch === '%') {
      out += '.*';
    } else if (ch === '_') {
      out += '.';
    } else {
      out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  out += '$';
  return new RegExp(out, 'i');
}

export function createMockSupabaseClient(db: MockDatabase, authUserId: string): SupabaseClient {
  class QueryBuilder {
    private action: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private selectCols = '*';
    private countMode: 'exact' | null = null;
    private headOnly = false;
    private filters: Array<(row: Row) => boolean> = [];
    private orderings: Array<{ col: string; ascending: boolean }> = [];
    private rangeBounds: { from: number; to: number } | null = null;
    private limitCount: number | null = null;
    private payload: Row | Row[] | null = null;
    private expectSingle: 'none' | 'single' | 'maybeSingle' = 'none';

    constructor(private readonly tableName: keyof MockDatabase) {}

    select(cols = '*', options?: { count?: 'exact'; head?: boolean }) {
      if (this.action === 'select') {
        this.selectCols = cols;
      } else {
        // Post-mutation select
        this.selectCols = cols;
      }
      if (options?.count === 'exact') {
        this.countMode = 'exact';
      }
      if (options?.head) {
        this.headOnly = true;
      }
      return this;
    }

    insert(rows: Row | Row[]) {
      this.action = 'insert';
      this.payload = rows;
      return this;
    }

    update(patch: Row) {
      this.action = 'update';
      this.payload = patch;
      return this;
    }

    delete() {
      this.action = 'delete';
      return this;
    }

    eq(col: string, value: unknown) {
      this.filters.push((row) => row[col] === value);
      return this;
    }

    is(col: string, value: unknown) {
      this.filters.push((row) => (row[col] ?? null) === value);
      return this;
    }

    in(col: string, values: unknown[]) {
      const valueSet = new Set(values);
      this.filters.push((row) => valueSet.has(row[col]));
      return this;
    }

    ilike(col: string, pattern: string) {
      const regex = likeToRegex(pattern);
      this.filters.push((row) => typeof row[col] === 'string' && regex.test(row[col]));
      return this;
    }

    order(col: string, opts?: { ascending?: boolean }) {
      this.orderings.push({ col, ascending: opts?.ascending ?? true });
      return this;
    }

    range(from: number, to: number) {
      this.rangeBounds = { from, to };
      return this;
    }

    limit(n: number) {
      this.limitCount = n;
      return this;
    }

    single() {
      this.expectSingle = 'single';
      return this.execute();
    }

    maybeSingle() {
      this.expectSingle = 'maybeSingle';
      return this.execute();
    }

    then<TResult1 = any, TResult2 = never>(
      onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      return this.execute().then(onfulfilled, onrejected);
    }

    private projectRow(row: Row): Row {
      if (!this.selectCols || this.selectCols === '*') {
        return { ...row };
      }

      const result: Row = {};
      // Support simple column lists and one nested relation like briefs(id, title, version, approval_status, updated_at)
      const relationMatch = this.selectCols.match(/([a-z_]+)\(([^)]+)\)/i);
      let baseColsStr = this.selectCols;
      if (relationMatch) {
        baseColsStr = this.selectCols.replace(relationMatch[0], '');
        const relTable = relationMatch[1] as keyof MockDatabase;
        const relCols = relationMatch[2].split(',').map((s) => s.trim()).filter(Boolean);
        const relatedRows = (db[relTable] ?? []).filter(
          (r) => r.project_id === row.id && r.owner_id === authUserId
        );
        result[relTable] = relatedRows.map((rr) => {
          const projected: Row = {};
          for (const rc of relCols) projected[rc] = rr[rc];
          return projected;
        });
      }

      const cols = baseColsStr
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      for (const col of cols) {
        result[col] = row[col];
      }
      return result;
    }

    private async execute(): Promise<{ data: any; error: any; count?: number }> {
      const table = db[this.tableName];
      // Simulate PostgreSQL RLS owner_id filtering
      const rlsFilter = (row: Row) => {
        if ('owner_id' in row) return row.owner_id === authUserId;
        if ('reviewer_id' in row) return row.reviewer_id === authUserId;
        return true;
      };

      const matchesFilters = (row: Row) =>
        rlsFilter(row) && this.filters.every((fn) => fn(row));

      if (this.action === 'insert') {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload!];
        const inserted: Row[] = [];
        for (const item of items) {
          const now = new Date().toISOString();
          if (this.tableName === 'brief_versions') {
            const dup = table.find(
              (r) => r.brief_id === item.brief_id && r.version === item.version
            );
            if (dup) {
              return {
                data: null,
                error: { code: '23505', message: 'duplicate key value violates unique constraint' },
              };
            }
            const hashVal = item.raw_request_hash ?? null;
            const verVal = item.canonical_hash_version ?? null;
            if ((hashVal === null) !== (verVal === null)) {
              return {
                data: null,
                error: {
                  code: '23514',
                  message:
                    'new row for relation "brief_versions" violates check constraint "brief_versions_provenance_pair_check"',
                },
              };
            }
            if (
              verVal !== null &&
              (typeof verVal !== 'number' || !Number.isInteger(verVal) || verVal < 1)
            ) {
              return {
                data: null,
                error: {
                  code: '23514',
                  message:
                    'new row for relation "brief_versions" violates check constraint "brief_versions_canonical_hash_version_check"',
                },
              };
            }
          }
          const tableDefaults: Row =
            this.tableName === 'tasks'
              ? {
                  acceptance_criteria: [],
                  priority: 'medium',
                  status: 'todo',
                  due_date: null,
                }
              : this.tableName === 'checklist_items'
                ? {
                    is_required: true,
                    is_completed: false,
                  }
                : {};
          const newRow: Row = {
            id: randomUUID(),
            created_at: now,
            ...(this.tableName !== 'brief_versions' && this.tableName !== 'approval_logs'
              ? { updated_at: now }
              : {}),
            ...tableDefaults,
            ...item,
          };
          table.push(newRow);
          inserted.push(this.projectRow(newRow));
        }
        if (this.expectSingle === 'single') {
          return { data: inserted[0], error: null };
        }
        return { data: inserted, error: null };
      }

      if (this.action === 'update') {
        const patch = this.payload as Row;
        const matched = table.filter(matchesFilters);
        if (matched.length === 0) {
          if (this.expectSingle === 'single') {
            return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
          }
          return { data: [], error: null };
        }
        if (this.tableName === 'brief_versions') {
          for (const row of matched) {
            const oldHash = row.raw_request_hash ?? null;
            const oldVer = row.canonical_hash_version ?? null;
            const nextHash =
              patch.raw_request_hash !== undefined ? patch.raw_request_hash : oldHash;
            const nextVer =
              patch.canonical_hash_version !== undefined ? patch.canonical_hash_version : oldVer;

            if ((nextHash === null) !== (nextVer === null)) {
              return {
                data: null,
                error: {
                  code: '23514',
                  message:
                    'new row for relation "brief_versions" violates check constraint "brief_versions_provenance_pair_check"',
                },
              };
            }

            if (
              nextVer !== null &&
              (typeof nextVer !== 'number' || !Number.isInteger(nextVer) || nextVer < 1)
            ) {
              return {
                data: null,
                error: {
                  code: '23514',
                  message:
                    'new row for relation "brief_versions" violates check constraint "brief_versions_canonical_hash_version_check"',
                },
              };
            }

            const immutableFieldsUnchanged =
              (patch.brief_id === undefined || patch.brief_id === row.brief_id) &&
              (patch.project_id === undefined || patch.project_id === row.project_id) &&
              (patch.owner_id === undefined || patch.owner_id === row.owner_id) &&
              (patch.version === undefined || patch.version === row.version) &&
              (patch.raw_request === undefined || patch.raw_request === row.raw_request) &&
              (patch.title === undefined || patch.title === row.title);

            const isValidV1Backfill =
              row.version === 1 &&
              oldHash === null &&
              oldVer === null &&
              immutableFieldsUnchanged &&
              nextHash !== null &&
              nextVer !== null;

            if (row.version === 1 && !isValidV1Backfill) {
              return {
                data: null,
                error: {
                  code: '23514',
                  message: 'Immutable version 1 brief_versions provenance cannot be modified',
                },
              };
            }

            if (
              oldHash !== null &&
              (nextHash !== oldHash || nextVer !== oldVer)
            ) {
              return {
                data: null,
                error: {
                  code: '23514',
                  message: 'Immutable brief_versions provenance cannot be modified',
                },
              };
            }
          }
        }

        const now = new Date().toISOString();
        const updated = matched.map((row) => {
          if (this.tableName === 'brief_versions' || this.tableName === 'approval_logs') {
            Object.assign(row, patch);
          } else {
            Object.assign(row, patch, { updated_at: patch.updated_at ?? now });
          }
          return this.projectRow(row);
        });
        if (this.expectSingle === 'single') {
          return { data: updated[0], error: null };
        }
        return { data: updated, error: null };
      }

      if (this.action === 'delete') {
        const matched = table.filter(matchesFilters);
        if (matched.length === 0) {
          if (this.expectSingle === 'single') {
            return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
          }
          return { data: [], error: null };
        }
        const deletedIds = new Set(matched.map((r) => r.id));
        db[this.tableName] = table.filter((r) => !deletedIds.has(r.id)) as any;

        // Simulate ON DELETE CASCADE for projects and briefs
        if (this.tableName === 'projects') {
          db.briefs = db.briefs.filter((r) => !deletedIds.has(r.project_id));
          db.requirements = db.requirements.filter((r) => !deletedIds.has(r.project_id));
          db.tasks = db.tasks.filter((r) => !deletedIds.has(r.project_id));
          db.checklist_items = db.checklist_items.filter((r) => !deletedIds.has(r.project_id));
          db.brief_versions = db.brief_versions.filter((r) => !deletedIds.has(r.project_id));
        } else if (this.tableName === 'briefs') {
          db.brief_versions = db.brief_versions.filter((r) => !deletedIds.has(r.brief_id));
        }

        const projected = matched.map((r) => this.projectRow(r));
        if (this.expectSingle === 'single') {
          return { data: projected[0], error: null };
        }
        return { data: projected, error: null };
      }

      // SELECT
      let rows = table.filter(matchesFilters);
      const totalCount = rows.length;

      if (this.orderings.length > 0) {
        rows = [...rows].sort((a, b) => {
          for (const ord of this.orderings) {
            const av = a[ord.col];
            const bv = b[ord.col];
            if (av === bv) continue;
            if (av === undefined || av === null) return ord.ascending ? -1 : 1;
            if (bv === undefined || bv === null) return ord.ascending ? 1 : -1;
            const cmp = av < bv ? -1 : 1;
            return ord.ascending ? cmp : -cmp;
          }
          return 0;
        });
      }

      if (this.rangeBounds) {
        rows = rows.slice(this.rangeBounds.from, this.rangeBounds.to + 1);
      }
      if (this.limitCount !== null) {
        rows = rows.slice(0, this.limitCount);
      }

      if (this.headOnly) {
        return { data: null, error: null, count: totalCount };
      }

      const projected = rows.map((r) => this.projectRow(r));
      if (this.expectSingle === 'single') {
        if (projected.length !== 1) {
          return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        }
        return { data: projected[0], error: null };
      }
      if (this.expectSingle === 'maybeSingle') {
        return { data: projected[0] ?? null, error: null };
      }

      return {
        data: projected,
        error: null,
        ...(this.countMode === 'exact' ? { count: totalCount } : {}),
      };
    }
  }

  return {
    from(tableName: keyof MockDatabase) {
      return new QueryBuilder(tableName);
    },
  } as unknown as SupabaseClient;
}
