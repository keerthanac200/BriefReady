import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, beforeEach, describe, it } from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  BriefComparisonSchema,
  BriefVersionComparisonService,
  BriefVersionSnapshotSchema,
  type IGeminiClient,
  type ModelBriefComparison,
} from '@briefready/ai';
import { createApp } from '../src/app';
import { compareBriefVersions } from '../src/controllers/brief.controller';
import { compareProjectVersions, saveProject, updateProject } from '../src/controllers/project.controller';
import {
  GeminiVersionComparisonClient,
  mapStoredBriefVersionToSnapshot,
  type StoredBriefVersionRow,
} from '../src/integrations/ai/version-comparison.client';
import { errorHandler } from '../src/middlewares/error.middleware';
import { validateRequest } from '../src/middlewares/validate.middleware';
import { briefIdParamSchema, compareBriefVersionsBodySchema } from '../src/schemas/brief.schema';
import {
  compareProjectVersionsBodySchema,
  projectIdParamSchema,
  saveProjectBodySchema,
  updateProjectBodySchema,
} from '../src/schemas/project.schema';
import { versionComparisonService } from '../src/services/version-comparison.service';
import {
  createMockDatabase,
  createMockSupabaseClient,
  type MockDatabase,
} from './helpers/mock-supabase';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

const BASE_STRUCTURED_ANALYSIS = {
  title: 'Client Portal MVP',
  summary: 'Centralized client portal for project milestones, deliverables, and feedback.',
  problemStatement: 'Updates and approvals are currently fragmented across email threads.',
  targetAudience: 'Digital agency account managers and SMB clients',
  goals: ['Centralize milestone tracking', 'Eliminate email guesswork'],
  scope: {
    inScope: ['Client dashboard', 'Milestone sign-off flow'],
    outOfScope: ['Native iOS mobile app'],
  },
  requirements: [
    {
      title: 'Milestone Timeline View',
      description: 'Clients can inspect upcoming milestones and approval status.',
      category: 'functional' as const,
      priority: 'high' as const,
    },
    {
      title: 'TLS Encryption',
      description: 'All API traffic must use TLS 1.3 and JWT bearer auth.',
      category: 'technical' as const,
      priority: 'high' as const,
    },
  ],
  deliverables: [
    {
      title: 'Client Dashboard Web App',
      description: 'Responsive React dashboard backed by Express APIs.',
      acceptanceCriteria: ['Displays active milestones', 'Enforces auth'],
      estimatedEffort: '3 weeks',
    },
  ],
  checklist: [{ label: 'Confirm brand logo assets', category: 'Discovery', isRequired: true }],
  assumptions: ['Client provides brand colors before sprint 2'],
  openQuestions: ['Should email digests be sent daily or weekly?'],
  risks: [{ description: 'Unclear email digest cadence', severity: 'low' as const }],
};

function createTestServer(db: MockDatabase) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use((req: Request, _res: Response, next: NextFunction) => {
    const auth = req.headers.authorization;
    if (auth === 'Bearer token-user-a') {
      req.user = { id: USER_A, email: 'a@example.com' };
      req.supabase = createMockSupabaseClient(db, USER_A);
    } else if (auth === 'Bearer token-user-b') {
      req.user = { id: USER_B, email: 'b@example.com' };
      req.supabase = createMockSupabaseClient(db, USER_B);
    }
    next();
  });

  app.post('/api/projects/save', validateRequest({ body: saveProjectBodySchema }), saveProject);
  app.patch(
    '/api/projects/:projectId',
    validateRequest({ params: projectIdParamSchema, body: updateProjectBodySchema }),
    updateProject
  );
  app.post(
    '/api/projects/:projectId/versions/compare',
    validateRequest({ params: projectIdParamSchema, body: compareProjectVersionsBodySchema }),
    compareProjectVersions
  );
  app.post(
    '/api/briefs/:briefId/versions/compare',
    validateRequest({ params: briefIdParamSchema, body: compareBriefVersionsBodySchema }),
    compareBriefVersions
  );

  app.use(errorHandler);
  return app;
}

function makeModelComparison(overrides: Partial<ModelBriefComparison> = {}): ModelBriefComparison {
  return {
    newRequirements: [
      {
        id: 'req-sso',
        title: 'SAML Single Sign-On',
        description: 'Support enterprise SAML 2.0 login for client workspaces.',
        status: 'confirmed',
        category: 'functional',
        currentEvidence: 'SAML Single Sign-On: Support enterprise SAML 2.0 login.',
      },
    ],
    removedRequirements: [],
    modifiedRequirements: [],
    deadlineChanges: [],
    deliverableChanges: [],
    constraintChanges: [],
    contradictions: [],
    unchangedRequirements: [
      { title: 'Milestone Timeline View', status: 'confirmed' },
    ],
    changeSummary: 'Added confirmed SAML Single Sign-On requirement in v2 while preserving milestone timeline.',
    ...overrides,
  };
}

describe('Stage 4: Version Comparison Integration', () => {
  let db: MockDatabase;
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    db = createMockDatabase();
    const app = createTestServer(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('normalizes both modern Round 3 and legacy Round 2 brief_versions rows without truncating text', () => {
    const longRawRequest = 'x'.repeat(24000);
    const modernRow: StoredBriefVersionRow = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      brief_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      project_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      version: 2,
      change_summary: 'Added Phase 2 security deliverables',
      raw_request: longRawRequest,
      title: BASE_STRUCTURED_ANALYSIS.title,
      summary: BASE_STRUCTURED_ANALYSIS.summary,
      problem_statement: BASE_STRUCTURED_ANALYSIS.problemStatement,
      structured_analysis: BASE_STRUCTURED_ANALYSIS,
      snapshot: {
        version: 2,
        deliverables: [
          {
            id: 'task-1',
            title: 'Client Dashboard Web App',
            due_date: '2027-02-01',
          },
        ],
      },
      created_at: '2026-12-17T06:05:00.000Z',
    };

    const modernSnapshot = mapStoredBriefVersionToSnapshot(modernRow);
    assert.equal(BriefVersionSnapshotSchema.safeParse(modernSnapshot).success, true);
    assert.equal(modernSnapshot.versionLabel, 'v2');
    assert.equal(modernSnapshot.rawRequest?.length, 24000);
    assert.equal(modernSnapshot.confirmedRequirements.length, 2);
    assert.equal(modernSnapshot.deliverables[0].dueDate, '2027-02-01');
    assert.deepEqual(modernSnapshot.deadlines, [
      { label: 'Client Dashboard Web App', dateOrTimeframe: '2027-02-01' },
    ]);
    assert.ok(modernSnapshot.constraints?.technical?.some((c) => c.includes('TLS Encryption')));
    assert.deepEqual(modernSnapshot.constraints?.other, ['Native iOS mobile app']);

    const legacyRow: StoredBriefVersionRow = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      brief_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      project_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      version: 1,
      change_summary: 'Initial saved brief',
      raw_request: 'Build a legacy Round 2 invoicing portal for freelance designers.',
      title: 'Legacy Invoicing Portal',
      summary: 'Round 2 brief for an invoicing and tax export portal.',
      problem_statement: 'Designers track invoices in spreadsheets.',
      goals: ['Automate monthly invoice PDFs'],
      scope: { inScope: ['Invoice builder'], outOfScope: ['Payroll automation'] },
      assumptions: ['Stripe keys supplied by client'],
      open_questions: ['Which currencies should launch first?'],
      risks: [],
      structured_analysis: null,
      snapshot: {
        requirements: [
          {
            id: 'legacy-req-1',
            title: 'PDF Invoice Export',
            description: 'Export branded monthly invoices as PDF files.',
            category: 'functional',
            priority: 'high',
          },
          {
            id: 'legacy-req-2',
            title: 'GDPR Retention Window',
            description: 'Retain tax invoice exports for 7 years under EU rules.',
            category: 'constraint',
            priority: 'medium',
          },
        ],
        deliverables: [
          {
            id: 'legacy-task-1',
            title: 'Invoice Export Service',
            description: null,
            acceptance_criteria: ['Generates valid PDFs'],
            estimated_effort: '1 week',
            due_date: '6 weeks',
          },
        ],
        checklist: [{ label: 'Obtain Stripe keys', is_required: true }],
      },
      created_at: '2026-12-10T10:00:00.000Z',
    };

    const legacySnapshot = mapStoredBriefVersionToSnapshot(legacyRow);
    assert.equal(BriefVersionSnapshotSchema.safeParse(legacySnapshot).success, true);
    assert.equal(legacySnapshot.versionLabel, 'v1');
    assert.equal(legacySnapshot.title, 'Legacy Invoicing Portal');
    assert.equal(legacySnapshot.confirmedRequirements.length, 2);
    assert.equal(legacySnapshot.deliverables[0].description, 'Invoice Export Service');
    assert.equal(legacySnapshot.deliverables[0].estimatedEffort, '1 week');
    assert.deepEqual(legacySnapshot.deadlines, [
      { label: 'Invoice Export Service', dateOrTimeframe: '6 weeks' },
    ]);
    assert.deepEqual(legacySnapshot.openQuestions, ['Which currencies should launch first?']);
    assert.ok(legacySnapshot.constraints?.other?.includes('Payroll automation'));
  });

  it('compares versions via both project and brief endpoints using @briefready/ai', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Portal Comparison App',
        rawRequest: 'Build a client portal with milestone tracking and TLS security.',
        structuredAnalysis: BASE_STRUCTURED_ANALYSIS,
      }),
    });
    assert.equal(saveRes.status, 201);
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id as string;
    const briefId = saved.data.brief.id as string;

    const patchRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        expectedVersion: 1,
        changeSummary: 'Added SAML Single Sign-On',
        brief: {
          requirements: [
            ...BASE_STRUCTURED_ANALYSIS.requirements,
            {
              title: 'SAML Single Sign-On',
              description: 'Support enterprise SAML 2.0 login.',
              category: 'functional',
              priority: 'high',
            },
          ],
        },
      }),
    });
    assert.equal(patchRes.status, 200);

    let capturedUserPrompt = '';
    const stubGemini: IGeminiClient = {
      model: 'gemini-3.5-flash-lite',
      generateStructuredAnalysis: async (params) => {
        capturedUserPrompt = params.userPrompt;
        return { payload: makeModelComparison() };
      },
    };

    versionComparisonService.setComparer(
      new GeminiVersionComparisonClient({
        apiKey: 'test-key',
        service: new BriefVersionComparisonService(stubGemini),
      })
    );

    const projectCompareRes = await fetch(`${baseUrl}/api/projects/${projectId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: 1, currentVersion: 2 }),
    });

    assert.equal(projectCompareRes.status, 200);
    const projectCompareBody = (await projectCompareRes.json()) as any;
    assert.equal(projectCompareBody.success, true);
    assert.equal(projectCompareBody.data.briefId, briefId);
    assert.equal(projectCompareBody.data.projectId, projectId);
    assert.equal(projectCompareBody.data.previousVersion.version, 1);
    assert.equal(projectCompareBody.data.currentVersion.version, 2);
    assert.equal(
      BriefComparisonSchema.safeParse(projectCompareBody.data.comparison).success,
      true
    );
    assert.equal(projectCompareBody.data.comparison.meta.hasChanges, true);
    assert.equal(projectCompareBody.data.comparison.meta.shortCircuitedNoDiff, false);
    assert.equal(projectCompareBody.data.comparison.newRequirements[0].title, 'SAML Single Sign-On');
    assert.ok(capturedUserPrompt.includes('Portal Comparison App'));

    // Verify brief-centric endpoint works with UUID version identifiers as well
    const v1Id = projectCompareBody.data.previousVersion.id;
    const v2Id = projectCompareBody.data.currentVersion.id;
    const briefCompareRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: v1Id, currentVersion: v2Id }),
    });
    assert.equal(briefCompareRes.status, 200);
    const briefCompareBody = (await briefCompareRes.json()) as any;
    assert.equal(briefCompareBody.data.previousVersion.id, v1Id);
    assert.equal(briefCompareBody.data.currentVersion.id, v2Id);
  });

  it('short-circuits deterministically when two distinct versions have identical snapshot content', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'No-Diff Project',
        rawRequest: 'Build a lightweight portfolio site with contact form and blog.',
        structuredAnalysis: BASE_STRUCTURED_ANALYSIS,
      }),
    });
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id as string;

    // Create v2 with identical brief content
    const patchRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        expectedVersion: 1,
        changeSummary: 'Re-saved without content edits',
        brief: {
          title: BASE_STRUCTURED_ANALYSIS.title,
        },
      }),
    });
    assert.equal(patchRes.status, 200);

    let geminiCalls = 0;
    versionComparisonService.setComparer(
      new GeminiVersionComparisonClient({
        apiKey: 'test-key',
        service: new BriefVersionComparisonService({
          model: 'gemini-3.5-flash-lite',
          generateStructuredAnalysis: async () => {
            geminiCalls++;
            throw new Error('Gemini should not be called on identical snapshots');
          },
        }),
      })
    );

    const compareRes = await fetch(`${baseUrl}/api/projects/${projectId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: 1, currentVersion: 2 }),
    });

    assert.equal(compareRes.status, 200);
    const body = (await compareRes.json()) as any;
    assert.equal(geminiCalls, 0);
    assert.equal(body.data.comparison.meta.shortCircuitedNoDiff, true);
    assert.equal(body.data.comparison.meta.hasChanges, false);
    assert.equal(body.data.comparison.unchangedRequirements.length, 2);
  });

  it('enforces authentication, user ownership, and same-brief version rules', async () => {
    // Real Express app requires bearer auth on compare endpoints
    const realApp = createApp();
    const realServer = await new Promise<Server>((resolve) => {
      const s = realApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = realServer.address();
      assert.ok(addr && typeof addr === 'object');
      const unauthRes = await fetch(
        `http://127.0.0.1:${addr.port}/api/projects/11111111-1111-4111-8111-111111111111/versions/compare`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ previousVersion: 1, currentVersion: 2 }),
        }
      );
      assert.equal(unauthRes.status, 401);
    } finally {
      await new Promise<void>((resolve) => realServer.close(() => resolve()));
    }

    versionComparisonService.setComparer(
      new GeminiVersionComparisonClient({
        apiKey: 'test-key',
        service: new BriefVersionComparisonService({
          model: 'gemini-3.5-flash-lite',
          generateStructuredAnalysis: async () => ({ payload: makeModelComparison() }),
        }),
      })
    );

    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Owned Project',
        rawRequest: 'Build an analytics portal with role-based permissions.',
        structuredAnalysis: BASE_STRUCTURED_ANALYSIS,
      }),
    });
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id as string;
    const brief1Id = saved.data.brief.id as string;

    await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        expectedVersion: 1,
        brief: { title: 'Owned Project v2' },
      }),
    });

    // Non-owner receives 404 RESOURCE_NOT_FOUND
    const nonOwnerProjectRes = await fetch(
      `${baseUrl}/api/projects/${projectId}/versions/compare`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-b',
        },
        body: JSON.stringify({ previousVersion: 1, currentVersion: 2 }),
      }
    );
    assert.equal(nonOwnerProjectRes.status, 404);

    const nonOwnerBriefRes = await fetch(`${baseUrl}/api/briefs/${brief1Id}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({ previousVersion: 1, currentVersion: 2 }),
    });
    assert.equal(nonOwnerBriefRes.status, 404);

    // Second brief under same project: comparing versions across different briefs must fail with 400
    const brief2Res = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectId,
        projectTitle: 'Owned Project',
        rawRequest: 'Second distinct brief under the same project for mobile companion.',
        structuredAnalysis: {
          ...BASE_STRUCTURED_ANALYSIS,
          title: 'Mobile Companion Brief',
        },
        allowDuplicate: true,
      }),
    });
    assert.equal(brief2Res.status, 201);
    const brief2Body = (await brief2Res.json()) as any;
    const brief2V1Id = db.brief_versions.find((v) => v.brief_id === brief2Body.data.brief.id)?.id;
    const brief1V1Id = db.brief_versions.find((v) => v.brief_id === brief1Id && v.version === 1)?.id;
    assert.ok(brief2V1Id && brief1V1Id);

    const crossBriefRes = await fetch(`${baseUrl}/api/projects/${projectId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: brief1V1Id, currentVersion: brief2V1Id }),
    });
    assert.equal(crossBriefRes.status, 400);
    const crossBriefBody = (await crossBriefRes.json()) as any;
    assert.equal(crossBriefBody.error.code, 'VALIDATION_ERROR');
  });

  it('rejects self-comparisons, invalid version params, missing versions, and maps AI errors', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Validation & Errors Project',
        rawRequest: 'Build a webhook monitoring service with retry alerts.',
        structuredAnalysis: BASE_STRUCTURED_ANALYSIS,
      }),
    });
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id as string;
    const briefId = saved.data.brief.id as string;
    const v1Id = db.brief_versions[0].id as string;

    await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        expectedVersion: 1,
        brief: { title: 'Validation & Errors Project v2' },
      }),
    });

    // Self-comparison via number -> 400 VALIDATION_ERROR
    const sameNumRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: 1, currentVersion: 1 }),
    });
    assert.equal(sameNumRes.status, 400);

    // Self-comparison via mixed number + UUID for v1 -> 400 VALIDATION_ERROR
    const sameRowRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: 1, currentVersion: v1Id }),
    });
    assert.equal(sameRowRes.status, 400);

    // Invalid version parameters -> 400 VALIDATION_ERROR
    for (const bad of [0, -1, 'invalid', '999999999999']) {
      const badRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions/compare`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-a',
        },
        body: JSON.stringify({ previousVersion: bad, currentVersion: 2 }),
      });
      assert.equal(badRes.status, 400);
      const badBody = (await badRes.json()) as any;
      assert.equal(badBody.error.code, 'VALIDATION_ERROR');
    }

    // Missing target version -> 404 RESOURCE_NOT_FOUND
    const missingRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: 1, currentVersion: 99 }),
    });
    assert.equal(missingRes.status, 404);

    // Unconfigured comparer -> 503 AI_SERVICE_NOT_CONNECTED
    versionComparisonService.setComparer(undefined);
    const unconfRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ previousVersion: 1, currentVersion: 2 }),
    });
    assert.equal(unconfRes.status, 503);
    const unconfBody = (await unconfRes.json()) as any;
    assert.equal(unconfBody.error.code, 'AI_SERVICE_NOT_CONNECTED');

    // AI error code mapping
    const errorCases: Array<{
      aiCode: 'TIMEOUT' | 'RATE_LIMITED' | 'SCHEMA_VALIDATION_FAILED' | 'PROVIDER_ERROR';
      statusCodeHint: number;
      expectedStatus: number;
      expectedCode: string;
    }> = [
      { aiCode: 'TIMEOUT', statusCodeHint: 504, expectedStatus: 504, expectedCode: 'AI_SERVICE_TIMEOUT' },
      { aiCode: 'RATE_LIMITED', statusCodeHint: 429, expectedStatus: 429, expectedCode: 'AI_RATE_LIMITED' },
      { aiCode: 'SCHEMA_VALIDATION_FAILED', statusCodeHint: 502, expectedStatus: 502, expectedCode: 'INVALID_AI_RESPONSE' },
      { aiCode: 'PROVIDER_ERROR', statusCodeHint: 502, expectedStatus: 502, expectedCode: 'AI_SERVICE_ERROR' },
    ];

    for (const tc of errorCases) {
      versionComparisonService.setComparer(
        new GeminiVersionComparisonClient({
          apiKey: 'test-key',
          service: {
            compareVersions: async () => ({
              success: false,
              error: {
                code: tc.aiCode,
                message: `Simulated ${tc.aiCode}`,
                retryable: true,
                statusCodeHint: tc.statusCodeHint,
              },
            }),
          },
        })
      );

      const errRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions/compare`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-a',
        },
        body: JSON.stringify({ previousVersion: 1, currentVersion: 2 }),
      });
      assert.equal(errRes.status, tc.expectedStatus);
      const errBody = (await errRes.json()) as any;
      assert.equal(errBody.error.code, tc.expectedCode);
    }
  });
});
