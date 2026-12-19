import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import { briefRepository } from '../src/repositories/brief.repo';
import { projectRepository } from '../src/repositories/project.repo';
import { AppError } from '../src/utils/app-error';
import { backfillMissingV1BriefProvenance } from '../src/utils/brief-provenance-backfill';
import {
  CANONICAL_HASH_VERSION,
  assertSupportedCanonicalHashVersion,
  canonicalizeRequestParts,
  computeCanonicalRequestHash,
  computeRequestHash,
  isSupportedCanonicalHashVersion,
} from '../src/utils/hash';
import {
  createMockDatabase,
  createMockSupabaseClient,
  type MockDatabase,
} from './helpers/mock-supabase';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

const BASE_ANALYSIS = {
  title: 'Café Portal MVP',
  summary: 'Build a client onboarding portal with audit trails and encrypted document vaults.',
  problemStatement: 'Client onboarding requests arrive over scattered messages without structure.',
  targetAudience: 'B2B delivery teams',
  goals: ['Centralize onboarding'],
  scope: { inScope: ['Client portal'], outOfScope: ['Mobile apps'] },
  requirements: [
    {
      title: 'Role-Based Auth',
      description: 'Users only see their own workspaces.',
      category: 'functional' as const,
      priority: 'high' as const,
    },
  ],
  deliverables: [
    {
      title: 'Onboarding UI',
      description: 'Responsive onboarding checklist flow.',
      acceptanceCriteria: ['Auth enforced'],
      estimatedEffort: '2 weeks',
    },
  ],
  checklist: [
    {
      label: 'Confirm domain name',
      category: 'Setup',
      isRequired: true,
    },
  ],
  assumptions: ['Email auth enabled'],
  openQuestions: ['Custom branding colors?'],
  risks: [{ description: 'Scope creep', severity: 'medium' as const }],
};

describe('Canonical request hash version 1', () => {
  it('produces identical SHA-256 hex for ASCII, Unicode whitespace variants, and leading/trailing padding', () => {
    const plain = computeCanonicalRequestHash([
      'Build a Client Portal for Cafe Onboarding',
      'Client Portal MVP',
    ]);
    const unicodeSpaces = computeCanonicalRequestHash([
      '\uFEFF\u00A0Build\u2003\u2009a\u3000Client\n\t\u0085Portal\u202Ffor\u2028Cafe\u1680Onboarding\u2002',
      '  Client\u00A0\u200APortal\tMVP  ',
    ]);

    assert.equal(plain.version, CANONICAL_HASH_VERSION);
    assert.equal(CANONICAL_HASH_VERSION, 1);
    assert.equal(plain.hash, unicodeSpaces.hash);
    assert.match(plain.hash, /^[0-9a-f]{64}$/);
    assert.equal(
      computeRequestHash(['Build a Client Portal for Cafe Onboarding', 'Client Portal MVP']),
      plain.hash
    );
  });

  it('normalizes Unicode NFC and NFD accented text identically in rawRequest and title', () => {
    const nfcRaw = 'Créer un portail client pour Café Résumé';
    const nfdRaw = nfcRaw.normalize('NFD');
    const nfcTitle = 'Café Résumé — V1';
    const nfdTitle = nfcTitle.normalize('NFD');

    assert.notEqual(nfcRaw, nfdRaw);
    assert.notEqual(nfcTitle, nfdTitle);

    const nfcResult = computeCanonicalRequestHash([nfcRaw, nfcTitle]);
    const nfdResult = computeCanonicalRequestHash([nfdRaw, nfdTitle]);

    assert.equal(nfcResult.hash, nfdResult.hash);
    assert.equal(nfcResult.version, 1);
    assert.equal(
      canonicalizeRequestParts([nfcRaw, nfcTitle]),
      canonicalizeRequestParts([nfdRaw, nfdTitle])
    );
  });

  it('preserves field boundaries with U+241F unit separator', () => {
    const first = canonicalizeRequestParts(['alpha', 'beta gamma']);
    const second = canonicalizeRequestParts(['alpha beta', 'gamma']);
    assert.equal(first, 'alpha\u241fbeta gamma');
    assert.equal(second, 'alpha beta\u241fgamma');
    assert.notEqual(
      computeCanonicalRequestHash(['alpha', 'beta gamma']).hash,
      computeCanonicalRequestHash(['alpha beta', 'gamma']).hash
    );
  });

  it('rejects unsupported canonicalization versions cleanly', () => {
    assert.equal(isSupportedCanonicalHashVersion(1), true);
    assert.equal(isSupportedCanonicalHashVersion(2), false);
    assert.equal(isSupportedCanonicalHashVersion(0), false);
    assert.equal(isSupportedCanonicalHashVersion('1'), false);
    assert.throws(() => assertSupportedCanonicalHashVersion(2), {
      code: 'VALIDATION_ERROR',
      statusCode: 400,
    });
    assert.throws(() => computeCanonicalRequestHash(['a', 'b'], 99), {
      code: 'VALIDATION_ERROR',
      statusCode: 400,
    });
  });
});

describe('Immutable v1 canonical hash provenance, DB guard, SQL parity, and safe backfill', () => {
  let db: MockDatabase;

  beforeEach(() => {
    db = createMockDatabase();
  });

  it('stores v1 canonical provenance, keeps it immutable across edits, and blocks overwrite attempts at DB boundary', async () => {
    const client = createMockSupabaseClient(db, USER_A);
    const originalRaw = 'Créer un portail\u00A0client   avec journaux.';
    const originalTitle = 'Café\u2003Portal MVP';

    const saved = await projectRepository.saveProjectWithBrief(client, USER_A, {
      projectTitle: 'Provenance Project',
      projectType: 'Web App',
      rawRequest: originalRaw,
      structuredAnalysis: {
        ...BASE_ANALYSIS,
        title: originalTitle,
      },
      idempotencyKey: 'prov-key-1',
      allowDuplicate: false,
    });

    const expectedV1Hash = computeCanonicalRequestHash([originalRaw, originalTitle]).hash;
    const v1Row = db.brief_versions.find(
      (v) => v.brief_id === saved.brief!.id && v.version === 1
    );
    assert.ok(v1Row);
    assert.equal(v1Row.raw_request_hash, expectedV1Hash);
    assert.equal(v1Row.canonical_hash_version, 1);

    // Edit brief to v2: v1 provenance must remain completely unchanged while v2 records new provenance
    const v2Raw = 'Completely updated v2 scope with billing and SSO.';
    const v2Title = 'Updated Scope v2';
    const updated = await briefRepository.updateBrief(
      client,
      saved.brief!.id,
      {
        expectedVersion: 1,
        rawRequest: v2Raw,
        title: v2Title,
      },
      USER_A
    );
    assert.equal(updated.version, 2);

    const v1AfterEdit = db.brief_versions.find(
      (v) => v.brief_id === saved.brief!.id && v.version === 1
    );
    const v2Row = db.brief_versions.find(
      (v) => v.brief_id === saved.brief!.id && v.version === 2
    );
    assert.equal(v1AfterEdit?.raw_request_hash, expectedV1Hash);
    assert.equal(v1AfterEdit?.canonical_hash_version, 1);
    assert.equal(v1AfterEdit?.raw_request, originalRaw);
    assert.equal(v2Row?.raw_request_hash, computeCanonicalRequestHash([v2Raw, v2Title]).hash);
    assert.equal(v2Row?.canonical_hash_version, 1);

    // DB-level immutability guard blocks modifying/overwriting populated v1 provenance
    const overwriteRes = await client
      .from('brief_versions')
      .update({ raw_request_hash: '0'.repeat(64), canonical_hash_version: 2 })
      .eq('id', v1Row.id);
    assert.ok(overwriteRes.error);
    assert.equal(overwriteRes.error.code, '23514');
    assert.match(overwriteRes.error.message, /Immutable version 1 brief_versions provenance/);

    // Unicode-equivalent retry (NFD accents + NBSP/tabs) succeeds as deduplicated replay even after v2 edit
    const equivalentRetry = await projectRepository.saveProjectWithBrief(client, USER_A, {
      projectTitle: '  PROVENANCE\u00A0PROJECT  ',
      projectType: 'web\tapp',
      rawRequest: originalRaw.normalize('NFD').replace('\u00A0', '\u2009'),
      structuredAnalysis: {
        ...BASE_ANALYSIS,
        title: originalTitle.normalize('NFD').replace('\u2003', ' '),
      },
      idempotencyKey: 'prov-key-1',
      allowDuplicate: false,
    });
    assert.equal(equivalentRetry.deduplicated, true);
    assert.equal(equivalentRetry.brief?.id, saved.brief!.id);

    // Conflicting payload fails with 409 IDEMPOTENCY_CONFLICT
    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(client, USER_A, {
          projectTitle: 'Provenance Project',
          projectType: 'Web App',
          rawRequest: v2Raw,
          structuredAnalysis: {
            ...BASE_ANALYSIS,
            title: v2Title,
          },
          idempotencyKey: 'prov-key-1',
          allowDuplicate: false,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_CONFLICT' && err.statusCode === 409
    );
  });

  it('fails closed when v1 provenance is missing or uses an unsupported canonicalization version (JS fallback & SQL RPC)', async () => {
    const jsClient = createMockSupabaseClient(db, USER_A);
    const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
    const briefId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
    const rawReq = 'Original v1 request with missing canonical provenance.';
    const title = 'Original V1 Title';

    db.projects.push({
      id: projectId,
      owner_id: USER_A,
      name: 'Legacy Missing Provenance Project',
      client_name: null,
      project_type: 'Web App',
      description: null,
      status: 'active',
      source_request_hash: computeCanonicalRequestHash([rawReq, 'Legacy Missing Provenance Project', 'Web App']).hash,
      idempotency_key: 'missing-prov-key',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    db.briefs.push({
      id: briefId,
      project_id: projectId,
      owner_id: USER_A,
      raw_request: rawReq,
      title,
      summary: BASE_ANALYSIS.summary,
      problem_statement: BASE_ANALYSIS.problemStatement,
      target_audience: null,
      goals: [],
      scope: { inScope: [], outOfScope: [] },
      assumptions: [],
      open_questions: [],
      risks: [],
      structured_analysis: { ...BASE_ANALYSIS, title },
      raw_request_hash: null,
      idempotency_key: 'missing-prov-key',
      approval_status: 'draft',
      version: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    db.brief_versions.push({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
      brief_id: briefId,
      project_id: projectId,
      owner_id: USER_A,
      version: 1,
      change_summary: 'Initial',
      raw_request: rawReq,
      title,
      summary: BASE_ANALYSIS.summary,
      problem_statement: BASE_ANALYSIS.problemStatement,
      target_audience: null,
      goals: [],
      scope: { inScope: [], outOfScope: [] },
      assumptions: [],
      open_questions: [],
      risks: [],
      raw_request_hash: null,
      canonical_hash_version: null,
      structured_analysis: { ...BASE_ANALYSIS, title },
      snapshot: {},
      created_by: USER_A,
      created_at: new Date().toISOString(),
    });

    // 1. JS fallback fails closed when v1 canonical hash provenance is NULL
    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(jsClient, USER_A, {
          projectTitle: 'Legacy Missing Provenance Project',
          projectType: 'Web App',
          rawRequest: rawReq,
          structuredAnalysis: { ...BASE_ANALYSIS, title },
          idempotencyKey: 'missing-prov-key',
          allowDuplicate: false,
        }),
      { code: 'IDEMPOTENCY_CONFLICT', statusCode: 409 }
    );

    // 2. Unsupported stored canonical_hash_version (2) also fails closed in JS & RPC parity simulation
    db.brief_versions[0].raw_request_hash = 'f'.repeat(64);
    db.brief_versions[0].canonical_hash_version = 2;

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(jsClient, USER_A, {
          projectTitle: 'Legacy Missing Provenance Project',
          projectType: 'Web App',
          rawRequest: rawReq,
          structuredAnalysis: { ...BASE_ANALYSIS, title },
          idempotencyKey: 'missing-prov-key',
          allowDuplicate: false,
        }),
      { code: 'IDEMPOTENCY_CONFLICT', statusCode: 409 }
    );

    // Simulated Migration 007 SQL RPC behaves identically for missing/unsupported v1 provenance
    const baseClient = createMockSupabaseClient(db, USER_A) as any;
    const sql007SimClient = {
      from: baseClient.from.bind(baseClient),
      rpc: async (fnName: string, params: Record<string, any>) => {
        assert.equal(fnName, 'save_project_with_brief');
        if (params.p_canonical_hash_version !== 1) {
          return {
            data: null,
            error: {
              code: '23514',
              message: `Unsupported canonical hash version: ${String(params.p_canonical_hash_version)}`,
            },
          };
        }
        const v1 = db.brief_versions.find(
          (v) => v.brief_id === briefId && v.owner_id === USER_A && v.version === 1
        );
        if (
          !v1 ||
          !v1.raw_request_hash ||
          v1.canonical_hash_version !== 1 ||
          v1.raw_request_hash !== params.p_brief_hash
        ) {
          return {
            data: null,
            error: {
              code: '23505',
              message: `IDEMPOTENCY_CONFLICT:${projectId}:${briefId}`,
            },
          };
        }
        return {
          data: { projectId, briefId, deduplicated: true },
          error: null,
        };
      },
    } as any;

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(sql007SimClient, USER_A, {
          projectTitle: 'Legacy Missing Provenance Project',
          projectType: 'Web App',
          rawRequest: rawReq,
          structuredAnalysis: { ...BASE_ANALYSIS, title },
          idempotencyKey: 'missing-prov-key',
          allowDuplicate: false,
        }),
      { code: 'IDEMPOTENCY_CONFLICT', statusCode: 409 }
    );
  });

  it('backfills missing v1 provenance safely & repeatably without overwriting existing provenance or inventing hashes', async () => {
    const clientA = createMockSupabaseClient(db, USER_A);
    const customHash = 'a'.repeat(64);
    const now = new Date().toISOString();

    const pBackfill = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
    const bBackfill = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
    const rawBackfill = 'Créer\u00A0backfill\nprovenance   request';
    const titleBackfill = 'Backfill Résumé v1';

    db.projects.push({
      id: pBackfill,
      owner_id: USER_A,
      name: 'Backfill Project',
      client_name: null,
      project_type: 'Web App',
      description: null,
      status: 'active',
      source_request_hash: computeCanonicalRequestHash([rawBackfill, 'Backfill Project', 'Web App']).hash,
      idempotency_key: 'backfill-key-1',
      created_at: now,
      updated_at: now,
    });
    db.briefs.push({
      id: bBackfill,
      project_id: pBackfill,
      owner_id: USER_A,
      raw_request: 'Edited v2 raw request',
      title: 'Edited v2 Title',
      summary: BASE_ANALYSIS.summary,
      problem_statement: BASE_ANALYSIS.problemStatement,
      target_audience: null,
      goals: [],
      scope: { inScope: [], outOfScope: [] },
      assumptions: [],
      open_questions: [],
      risks: [],
      structured_analysis: { ...BASE_ANALYSIS, title: 'Edited v2 Title' },
      raw_request_hash: null,
      idempotency_key: 'backfill-key-1',
      approval_status: 'draft',
      version: 2,
      created_at: now,
      updated_at: now,
    });

    // Candidate v1 row (both provenance columns NULL)
    const bvCandidateId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
    // Existing populated v1 row (must NEVER be overwritten)
    const bvExistingId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4';
    // Blank source v1 row (must NEVER invent a hash)
    const bvMissingSourceId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5';
    // Partial provenance v1 row (flagged, not overwritten)
    const bvPartialId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6';
    // Edited brief (version > 1) with NO v1 snapshot at all (unrecoverable, fail closed)
    const unrecoverableBriefId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7';

    db.brief_versions.push(
      {
        id: bvCandidateId,
        brief_id: bBackfill,
        project_id: pBackfill,
        owner_id: USER_A,
        version: 1,
        change_summary: 'Initial',
        raw_request: rawBackfill,
        title: titleBackfill,
        raw_request_hash: null,
        canonical_hash_version: null,
        created_by: USER_A,
        created_at: now,
      },
      {
        id: bvExistingId,
        brief_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
        project_id: pBackfill,
        owner_id: USER_A,
        version: 1,
        change_summary: 'Initial',
        raw_request: 'Already populated',
        title: 'Already Populated',
        raw_request_hash: customHash,
        canonical_hash_version: 1,
        created_by: USER_A,
        created_at: now,
      },
      {
        id: bvMissingSourceId,
        brief_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
        project_id: pBackfill,
        owner_id: USER_A,
        version: 1,
        change_summary: 'Initial',
        raw_request: '   ',
        title: 'Title Without Raw',
        raw_request_hash: null,
        canonical_hash_version: null,
        created_by: USER_A,
        created_at: now,
      },
      {
        id: bvPartialId,
        brief_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
        project_id: pBackfill,
        owner_id: USER_A,
        version: 1,
        change_summary: 'Initial',
        raw_request: 'Partial source',
        title: 'Partial Title',
        raw_request_hash: customHash,
        canonical_hash_version: null,
        created_by: USER_A,
        created_at: now,
      }
    );
    db.briefs.push({
      id: unrecoverableBriefId,
      project_id: pBackfill,
      owner_id: USER_A,
      raw_request: 'V2 text without v1 snapshot',
      title: 'V2 Without V1',
      summary: 's',
      problem_statement: 'p',
      target_audience: null,
      goals: [],
      scope: { inScope: [], outOfScope: [] },
      assumptions: [],
      open_questions: [],
      risks: [],
      version: 2,
      created_at: now,
      updated_at: now,
    });

    // Dry run reports without mutating
    const dryRun = await backfillMissingV1BriefProvenance(clientA, { dryRun: true });
    assert.deepEqual(dryRun.backfilledIds, [bvCandidateId]);
    assert.deepEqual(dryRun.skippedExistingIds, [bvExistingId]);
    assert.deepEqual(dryRun.skippedMissingSourceIds, [bvMissingSourceId]);
    assert.deepEqual(dryRun.skippedPartialIds, [bvPartialId]);
    assert.deepEqual(dryRun.unrecoverableEditedBriefIds, [unrecoverableBriefId]);
    assert.equal(db.brief_versions.find((r) => r.id === bvCandidateId)?.raw_request_hash, null);

    // Real run backfills only candidate row
    const firstRun = await backfillMissingV1BriefProvenance(clientA);
    assert.deepEqual(firstRun.backfilledIds, [bvCandidateId]);

    const backfilledRow = db.brief_versions.find((r) => r.id === bvCandidateId)!;
    assert.equal(
      backfilledRow.raw_request_hash,
      computeCanonicalRequestHash([rawBackfill, titleBackfill]).hash
    );
    assert.equal(backfilledRow.canonical_hash_version, 1);
    assert.equal(db.brief_versions.find((r) => r.id === bvExistingId)?.raw_request_hash, customHash);

    // Idempotency replay against the edited brief NOW succeeds using backfilled v1 provenance!
    const replayAfterBackfill = await projectRepository.saveProjectWithBrief(clientA, USER_A, {
      projectTitle: 'Backfill Project',
      projectType: 'Web App',
      rawRequest: rawBackfill.normalize('NFD').replace('\u00A0', ' '),
      structuredAnalysis: {
        ...BASE_ANALYSIS,
        title: titleBackfill.normalize('NFD'),
      },
      idempotencyKey: 'backfill-key-1',
      allowDuplicate: false,
    });
    assert.equal(replayAfterBackfill.deduplicated, true);
    assert.equal(replayAfterBackfill.brief?.id, bBackfill);

    // Repeating backfill skips already-backfilled row and touches nothing
    const repeatRun = await backfillMissingV1BriefProvenance(clientA);
    assert.deepEqual(repeatRun.backfilledIds, []);
    assert.deepEqual(repeatRun.skippedExistingIds, [bvCandidateId, bvExistingId]);
  });

  it('keeps Migration 006 byte-identical and enforces immutable canonical provenance SQL invariants in Migration 007', () => {
    const migration006Sql = readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/006_preserve_snapshot_intelligence.sql'),
      'utf8'
    );
    const sha006 = createHash('sha256').update(migration006Sql, 'utf8').digest('hex').toUpperCase();
    assert.equal(
      sha006,
      'D371E1BA268212A4E3F91BCEDF5142486CCCB9A3E45D2E68A2AE33EF0927547C'
    );

    const migration007Sql = readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/007_idempotency_hardening.sql'),
      'utf8'
    );

    // Extract save_project_with_brief body from Migration 007 and ensure zero SQL hash reconstruction
    const saveFnStart = migration007Sql.indexOf('CREATE OR REPLACE FUNCTION public.save_project_with_brief(');
    const updateFnStart = migration007Sql.indexOf('CREATE OR REPLACE FUNCTION public.update_brief_versioned(');
    assert.ok(saveFnStart !== -1 && updateFnStart !== -1 && updateFnStart > saveFnStart);
    const saveFnBody = migration007Sql.slice(saveFnStart, updateFnStart);

    assert.doesNotMatch(saveFnBody, /\[\[:space:]]/);
    assert.doesNotMatch(saveFnBody, /regexp_replace\(/);
    assert.doesNotMatch(saveFnBody, /sha256\(/);
    assert.doesNotMatch(saveFnBody, /\blower\(/);
    assert.match(saveFnBody, /p_canonical_hash_version INTEGER DEFAULT 1/);
    assert.match(saveFnBody, /bv\.raw_request_hash/);
    assert.match(saveFnBody, /bv\.canonical_hash_version/);

    // Verify immutability trigger, constraints, signature drops, 005 reconciliation, and 006 intelligence preservation
    assert.match(migration007Sql, /ALTER TABLE public\.brief_versions/);
    assert.match(migration007Sql, /ADD COLUMN IF NOT EXISTS raw_request_hash TEXT/);
    assert.match(migration007Sql, /ADD COLUMN IF NOT EXISTS canonical_hash_version INTEGER/);
    assert.match(migration007Sql, /CREATE OR REPLACE FUNCTION public\.protect_brief_version_provenance\(\)/);
    assert.match(migration007Sql, /CREATE TRIGGER trg_protect_brief_version_provenance/);
    assert.match(migration007Sql, /DROP FUNCTION IF EXISTS public\.save_project_with_brief\(/);
    assert.match(migration007Sql, /DROP FUNCTION IF EXISTS public\.update_brief_versioned\(/);
    assert.match(migration007Sql, /-- Deliverables \(public\.tasks\) 3-pass reconciliation/);
    assert.match(migration007Sql, /-- Checklist items \(public\.checklist_items\) 3-pass reconciliation/);
    assert.match(migration007Sql, /jsonb_build_object\('intelligence'/);
    assert.match(migration007Sql, /SECURITY INVOKER/);
    assert.match(migration007Sql, /SET search_path = public/);
    assert.match(migration007Sql, /RETURNS JSONB/);
  });

  it('fails closed on PGRST202 without falling back to non-transactional JS writes', async () => {
    const jsClient = createMockSupabaseClient(db, USER_A);
    const seeded = await projectRepository.saveProjectWithBrief(jsClient, USER_A, {
      projectTitle: 'Seeded Project For PGRST202 Check',
      projectType: 'Web App',
      rawRequest: 'Initial request before testing PGRST202 strict fail-closed handling.',
      structuredAnalysis: BASE_ANALYSIS,
      idempotencyKey: 'pgrst202-seed-key',
      allowDuplicate: false,
    });
    const initialProjects = db.projects.length;
    const initialBriefs = db.briefs.length;
    const initialVersions = db.brief_versions.length;

    const baseClient = createMockSupabaseClient(db, USER_A) as any;
    const pgrst202Client = {
      from: baseClient.from.bind(baseClient),
      rpc: async (fnName: string) => ({
        data: null,
        error: {
          code: 'PGRST202',
          message: `Could not find the function public.${fnName}`,
        },
      }),
    } as any;

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(pgrst202Client, USER_A, {
          projectTitle: 'Should Never Fallback Save',
          projectType: 'Web App',
          rawRequest: 'Must reject PGRST202 cleanly without creating non-atomic records.',
          structuredAnalysis: BASE_ANALYSIS,
          idempotencyKey: 'pgrst202-new-key',
          allowDuplicate: false,
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 503 &&
        err.code === 'DATABASE_SCHEMA_INCOMPATIBLE' &&
        err.message.includes('save_project_with_brief')
    );

    await assert.rejects(
      () =>
        briefRepository.updateBrief(
          pgrst202Client,
          seeded.brief!.id,
          {
            expectedVersion: 1,
            title: 'Should Never Fallback Update',
          },
          USER_A
        ),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 503 &&
        err.code === 'DATABASE_SCHEMA_INCOMPATIBLE' &&
        err.message.includes('update_brief_versioned')
    );

    // Zero writes leaked through JS fallback
    assert.equal(db.projects.length, initialProjects);
    assert.equal(db.briefs.length, initialBriefs);
    assert.equal(db.brief_versions.length, initialVersions);
    assert.equal(db.briefs[0]?.version, 1);

    // Production environment without rpc capability also fails closed
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await assert.rejects(
        () =>
          projectRepository.saveProjectWithBrief(jsClient, USER_A, {
            projectTitle: 'Prod Requires RPC',
            rawRequest: 'Production must never bypass atomic RPC.',
            structuredAnalysis: BASE_ANALYSIS,
            allowDuplicate: false,
          }),
        { statusCode: 503, code: 'DATABASE_SCHEMA_INCOMPATIBLE' }
      );
      await assert.rejects(
        () =>
          briefRepository.updateBrief(
            jsClient,
            seeded.brief!.id,
            { expectedVersion: 1, title: 'Prod Requires RPC Update' },
            USER_A
          ),
        { statusCode: 503, code: 'DATABASE_SCHEMA_INCOMPATIBLE' }
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('rejects null, empty, and malformed successful RPC responses instead of falling through or returning incomplete results', async () => {
    const jsClient = createMockSupabaseClient(db, USER_A);
    const seeded = await projectRepository.saveProjectWithBrief(jsClient, USER_A, {
      projectTitle: 'Seeded Project For Malformed RPC Check',
      projectType: 'Web App',
      rawRequest: 'Initial request before testing malformed RPC responses.',
      structuredAnalysis: BASE_ANALYSIS,
      idempotencyKey: 'malformed-rpc-seed',
      allowDuplicate: false,
    });
    const baseClient = createMockSupabaseClient(db, USER_A) as any;

    const malformedSavePayloads: unknown[] = [
      null,
      undefined,
      [],
      {},
      'ok',
      { projectId: seeded.project.id },
      { projectId: seeded.project.id, briefId: null, deduplicated: false },
      { projectId: 'not-a-uuid', briefId: seeded.brief!.id, deduplicated: false },
      { projectId: seeded.project.id, briefId: seeded.brief!.id }, // missing boolean deduplicated
    ];

    for (const payload of malformedSavePayloads) {
      const badSaveClient = {
        from: baseClient.from.bind(baseClient),
        rpc: async () => ({ data: payload, error: null }),
      } as any;

      await assert.rejects(
        () =>
          projectRepository.saveProjectWithBrief(badSaveClient, USER_A, {
            projectTitle: 'Malformed RPC Save Test',
            rawRequest: 'Malformed RPC response must reject without JS fallback.',
            structuredAnalysis: BASE_ANALYSIS,
            idempotencyKey: 'malformed-save-test',
            allowDuplicate: false,
          }),
        { statusCode: 500, code: 'INVALID_RPC_RESPONSE' }
      );
    }

    const malformedUpdatePayloads: unknown[] = [
      null,
      undefined,
      [],
      {},
      true,
      { briefId: seeded.brief!.id }, // missing version
      { version: 2 }, // missing briefId
      { briefId: '99999999-9999-4999-8999-999999999999', version: 2 }, // mismatched briefId
      { briefId: seeded.brief!.id, version: 0 }, // invalid version
      { briefId: seeded.brief!.id, version: '2' }, // non-integer version
    ];

    for (const payload of malformedUpdatePayloads) {
      const badUpdateClient = {
        from: baseClient.from.bind(baseClient),
        rpc: async () => ({ data: payload, error: null }),
      } as any;

      await assert.rejects(
        () =>
          briefRepository.updateBrief(
            badUpdateClient,
            seeded.brief!.id,
            { expectedVersion: 1, title: 'Malformed Update Test' },
            USER_A
          ),
        { statusCode: 500, code: 'INVALID_RPC_RESPONSE' }
      );
    }

    // Confirm no stray fallback writes occurred
    assert.equal(db.projects.length, 1);
    assert.equal(db.briefs.length, 1);
    assert.equal(db.briefs[0]?.version, 1);
    assert.equal(db.brief_versions.length, 1);
  });
});
