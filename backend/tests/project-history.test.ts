import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, beforeEach, describe, it } from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createApp } from '../src/app';
import {
  analyzeBrief,
  getBriefById,
  getBriefVersion,
  listBriefs,
  listBriefVersions,
  updateBrief,
} from '../src/controllers/brief.controller';
import {
  createProject,
  deleteProject,
  getProjectById,
  getProjectVersion,
  listProjects,
  listProjectVersions,
  saveProject,
  updateProject,
} from '../src/controllers/project.controller';
import type { AiAnalyzer } from '../src/integrations/ai/ai.interface';
import { errorHandler } from '../src/middlewares/error.middleware';
import { validateRequest } from '../src/middlewares/validate.middleware';
import {
  analyzeBriefBodySchema,
  briefIdParamSchema,
  briefVersionParamSchema,
  listBriefsQuerySchema,
  listBriefVersionsQuerySchema,
  updateBriefBodySchema,
} from '../src/schemas/brief.schema';
import {
  createProjectBodySchema,
  getProjectVersionQuerySchema,
  listProjectsQuerySchema,
  listProjectVersionsQuerySchema,
  projectIdParamSchema,
  projectVersionParamSchema,
  saveProjectBodySchema,
  updateProjectBodySchema,
} from '../src/schemas/project.schema';
import { createRateLimiter } from '../src/middlewares/rate-limit.middleware';
import { projectRepository } from '../src/repositories/project.repo';
import { briefService } from '../src/services/brief.service';
import type { AiAnalysisResult } from '../src/types/ai-contract.types';
import {
  createMockDatabase,
  createMockSupabaseClient,
  type MockDatabase,
} from './helpers/mock-supabase';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

const SAMPLE_ANALYSIS: AiAnalysisResult = {
  title: 'SaaS Client Portal MVP',
  summary: 'Build a client-facing onboarding and invoice tracking portal with role-based access.',
  problemStatement: 'Clients currently track onboarding milestones over scattered email threads.',
  targetAudience: 'B2B consulting clients and internal account managers',
  goals: ['Centralize client onboarding', 'Automate milestone notifications'],
  scope: {
    inScope: ['Client login', 'Milestone dashboard', 'Invoice PDF downloads'],
    outOfScope: ['Native mobile apps'],
  },
  requirements: [
    {
      title: 'Role-Based Client Login',
      description: 'Clients can sign in with email and view only their assigned projects.',
      category: 'functional',
      priority: 'high',
    },
    {
      title: 'HTTPS & Encrypted Storage',
      description: 'All uploaded onboarding files must be stored securely with private access.',
      category: 'non_functional',
      priority: 'critical',
    },
  ],
  deliverables: [
    {
      title: 'Client Portal Web App',
      description: 'Responsive web portal deployed to production.',
      acceptanceCriteria: ['Login works', 'Dashboard loads under 2s'],
      estimatedEffort: '3 weeks',
    },
  ],
  checklist: [
    {
      label: 'Confirm branding assets and domain',
      category: 'Discovery',
      isRequired: true,
    },
  ],
  assumptions: ['Client will provide Stripe API keys before milestone 2.'],
  openQuestions: ['Should clients be able to invite additional team members?'],
  risks: [
    {
      description: 'Delayed brand guidelines could delay UI polish.',
      severity: 'medium',
      mitigation: 'Start with neutral design tokens.',
    },
  ],
  modelMetadata: {
    provider: 'google-gemini',
    model: 'gemini-3.5-flash-lite',
    processedAt: '2026-12-17T06:00:00.000Z',
  },
};

function createTestServer(db: MockDatabase, aiMock: AiAnalyzer) {
  briefService.setAiService(aiMock);

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Simulated verified auth middleware mapping test bearer tokens to user-scoped mock Supabase clients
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

  app.post('/api/briefs/analyze', validateRequest({ body: analyzeBriefBodySchema }), analyzeBrief);
  app.get('/api/briefs', validateRequest({ query: listBriefsQuerySchema }), listBriefs);
  app.get('/api/briefs/:briefId', validateRequest({ params: briefIdParamSchema }), getBriefById);
  app.patch(
    '/api/briefs/:briefId',
    validateRequest({ params: briefIdParamSchema, body: updateBriefBodySchema }),
    updateBrief
  );
  app.get(
    '/api/briefs/:briefId/versions',
    validateRequest({ params: briefIdParamSchema, query: listBriefVersionsQuerySchema }),
    listBriefVersions
  );
  app.get(
    '/api/briefs/:briefId/versions/:version',
    validateRequest({ params: briefVersionParamSchema }),
    getBriefVersion
  );

  app.get('/api/projects', validateRequest({ query: listProjectsQuerySchema }), listProjects);
  app.post('/api/projects', validateRequest({ body: createProjectBodySchema }), createProject);
  app.post('/api/projects/save', validateRequest({ body: saveProjectBodySchema }), saveProject);
  app.get('/api/projects/:projectId', validateRequest({ params: projectIdParamSchema }), getProjectById);
  app.patch(
    '/api/projects/:projectId',
    validateRequest({ params: projectIdParamSchema, body: updateProjectBodySchema }),
    updateProject
  );
  app.delete('/api/projects/:projectId', validateRequest({ params: projectIdParamSchema }), deleteProject);
  app.get(
    '/api/projects/:projectId/versions',
    validateRequest({ params: projectIdParamSchema, query: listProjectVersionsQuerySchema }),
    listProjectVersions
  );
  app.get(
    '/api/projects/:projectId/versions/:version',
    validateRequest({ params: projectVersionParamSchema, query: getProjectVersionQuerySchema }),
    getProjectVersion
  );

  app.use(errorHandler);
  return app;
}

describe('Round 3 Feature 1: Project Saving, History, Versioning & Deletion', () => {
  let db: MockDatabase;
  let server: Server;
  let baseUrl: string;
  let aiCallCount = 0;

  const mockAi: AiAnalyzer = {
    async analyzeRequest() {
      aiCallCount++;
      return SAMPLE_ANALYSIS;
    },
  };

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    db = createMockDatabase();
    aiCallCount = 0;
    const app = createTestServer(db, mockAi);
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

  it('saves a project with structured analysis, prevents accidental duplicates, and supports idempotency keys', async () => {
    const payload = {
      projectTitle: 'Acme Client Portal',
      clientName: 'Acme Corp',
      projectType: 'Web App',
      rawRequest: 'We need a client portal for onboarding milestones and downloading invoices.',
      structuredAnalysis: SAMPLE_ANALYSIS,
    };

    const res1 = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ ...payload, idempotencyKey: 'save-req-001' }),
    });
    assert.equal(res1.status, 201);
    const body1 = (await res1.json()) as any;
    assert.equal(body1.success, true);
    assert.equal(body1.data.deduplicated, false);
    assert.equal(body1.data.project.name, 'Acme Client Portal');
    assert.equal(body1.data.project.client_name, 'Acme Corp');
    assert.equal(body1.data.project.project_type, 'Web App');
    assert.equal(body1.data.project.owner_id, USER_A);
    assert.ok(body1.data.project.created_at);
    assert.ok(body1.data.project.updated_at);
    assert.equal(body1.data.brief.version, 1);
    assert.equal(db.brief_versions.length, 1);

    // Retry with same idempotencyKey returns existing record cleanly (200, deduplicated: true)
    const resRetry = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ ...payload, idempotencyKey: 'save-req-001' }),
    });
    assert.equal(resRetry.status, 200);
    const bodyRetry = (await resRetry.json()) as any;
    assert.equal(bodyRetry.data.deduplicated, true);
    assert.equal(bodyRetry.data.project.id, body1.data.project.id);
    assert.equal(db.projects.length, 1);

    // Accidental duplicate without idempotencyKey returns 409 DUPLICATE_RESOURCE
    const resDup = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(resDup.status, 409);
    const bodyDup = (await resDup.json()) as any;
    assert.equal(bodyDup.error.code, 'DUPLICATE_RESOURCE');
    assert.equal(bodyDup.error.details.existingProjectId, body1.data.project.id);
    assert.equal(db.projects.length, 1);
  });

  it('retrieves paginated, searchable, filterable project history with lightweight metadata only', async () => {
    const itemsToSave = [
      { title: 'Alpha E-Commerce Store', type: 'E-Commerce', req: 'Build a Shopify storefront with custom checkout and catalog filters.' },
      { title: 'Beta Mobile Banking', type: 'Mobile App', req: 'Create an iOS and Android banking companion app with biometric auth.' },
      { title: 'Gamma E-Commerce Marketplace', type: 'E-Commerce', req: 'Multi-vendor marketplace with seller payouts and order tracking.' },
    ];

    for (const item of itemsToSave) {
      const res = await fetch(`${baseUrl}/api/projects/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-a',
        },
        body: JSON.stringify({
          projectTitle: item.title,
          projectType: item.type,
          rawRequest: item.req,
          structuredAnalysis: { ...SAMPLE_ANALYSIS, title: item.title },
        }),
      });
      assert.equal(res.status, 201);
    }

    // Also save a project for USER_B to verify isolation
    await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({
        projectTitle: 'User B E-Commerce Secret',
        projectType: 'E-Commerce',
        rawRequest: 'Private user B project requirements for internal portal.',
        structuredAnalysis: SAMPLE_ANALYSIS,
      }),
    });

    // Search + Filter + Pagination for USER_A
    const listRes = await fetch(
      `${baseUrl}/api/projects?search=E-Commerce&projectType=E-Commerce&page=1&limit=1`,
      { headers: { Authorization: 'Bearer token-user-a' } }
    );
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as any;
    assert.equal(listBody.success, true);
    assert.equal(listBody.data.length, 1);
    assert.equal(listBody.meta.total, 2);
    assert.equal(listBody.meta.totalPages, 2);
    assert.equal(listBody.meta.hasMore, true);
    // Ensure heavy fields are NOT returned in list view
    assert.equal(listBody.data[0].raw_request, undefined);
    assert.equal(listBody.data[0].structured_analysis, undefined);
    assert.ok(listBody.data[0].latestBrief);
    assert.equal(listBody.data[0].latestBrief.version, 1);

    // Page 2
    const page2Res = await fetch(
      `${baseUrl}/api/projects?search=E-Commerce&projectType=E-Commerce&page=2&limit=1`,
      { headers: { Authorization: 'Bearer token-user-a' } }
    );
    const page2Body = (await page2Res.json()) as any;
    assert.equal(page2Body.data.length, 1);
    assert.equal(page2Body.meta.hasMore, false);
    assert.notEqual(page2Body.data[0].id, listBody.data[0].id);
  });

  it('retrieves individual project with original request & analysis, and blocks non-owners', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Owner Only Project',
        clientName: 'Client X',
        projectType: 'SaaS',
        rawRequest: 'Original raw client request for SaaS analytics dashboard.',
        structuredAnalysis: SAMPLE_ANALYSIS,
      }),
    });
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id;

    // Owner can retrieve full details including original request & structured analysis
    const getOwnerRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(getOwnerRes.status, 200);
    const getOwnerBody = (await getOwnerRes.json()) as any;
    assert.equal(
      getOwnerBody.data.latestBrief.rawRequest,
      'Original raw client request for SaaS analytics dashboard.'
    );
    assert.equal(getOwnerBody.data.latestBrief.structuredAnalysis.title, SAMPLE_ANALYSIS.title);

    // Another user (USER_B) cannot retrieve USER_A's project
    const getOtherRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(getOtherRes.status, 404);
  });

  it('updates projects & briefs while recording immutable version snapshots and allowing version retrieval', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Versioned App',
        projectType: 'Web App',
        rawRequest: 'Build v1 MVP with authentication and basic reporting.',
        structuredAnalysis: SAMPLE_ANALYSIS,
      }),
    });
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id;
    const briefId = saved.data.brief.id;

    // Update via PATCH /api/projects/:projectId with updated brief requirements
    const patchProjectRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        name: 'Versioned App v2',
        changeSummary: 'Added SSO requirement',
        brief: {
          title: 'SaaS Client Portal MVP - Phase 2',
          goals: ['Centralize onboarding', 'Add SAML SSO'],
        },
      }),
    });
    assert.equal(patchProjectRes.status, 200);
    const patchedProject = (await patchProjectRes.json()) as any;
    assert.equal(patchedProject.data.name, 'Versioned App v2');
    assert.equal(patchedProject.data.latestBrief.version, 2);
    assert.equal(patchedProject.data.versionCount, 2);

    // Update via PATCH /api/briefs/:briefId -> version 3
    const patchBriefRes = await fetch(`${baseUrl}/api/briefs/${briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        summary: 'Updated summary reflecting v3 multi-tenant support and audit logging.',
        changeSummary: 'Added multi-tenancy scope',
      }),
    });
    assert.equal(patchBriefRes.status, 200);
    const patchedBrief = (await patchBriefRes.json()) as any;
    assert.equal(patchedBrief.data.version, 3);

    // Retrieve version history for project
    const versionsRes = await fetch(`${baseUrl}/api/projects/${projectId}/versions`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(versionsRes.status, 200);
    const versionsBody = (await versionsRes.json()) as any;
    assert.equal(versionsBody.data.length, 3);
    assert.deepEqual(
      versionsBody.data.map((v: any) => v.version),
      [3, 2, 1]
    );

    // Retrieve v1 snapshot directly and confirm original v1 title/summary are preserved
    const v1Res = await fetch(`${baseUrl}/api/projects/${projectId}/versions/1`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(v1Res.status, 200);
    const v1Body = (await v1Res.json()) as any;
    assert.equal(v1Body.data.version, 1);
    assert.equal(v1Body.data.title, SAMPLE_ANALYSIS.title);
    assert.equal(v1Body.data.summary, SAMPLE_ANALYSIS.summary);

    // Another user cannot read version history
    const otherVersionsRes = await fetch(`${baseUrl}/api/briefs/${briefId}/versions`, {
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(otherVersionsRes.status, 404);
  });

  it('prevents non-owners from deleting a project and cascades deletion for owner', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Deletable Project',
        rawRequest: 'Create a lightweight landing page with contact form.',
        structuredAnalysis: SAMPLE_ANALYSIS,
      }),
    });
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id;

    // Non-owner cannot delete
    const otherDelRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(otherDelRes.status, 404);
    assert.equal(db.projects.length, 1);

    // Owner deletes project and all child records cascade
    const ownerDelRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(ownerDelRes.status, 200);
    const delBody = (await ownerDelRes.json()) as any;
    assert.equal(delBody.data.deleted, true);
    assert.equal(delBody.data.projectId, projectId);
    assert.equal(db.projects.length, 0);
    assert.equal(db.briefs.length, 0);
    assert.equal(db.brief_versions.length, 0);
    assert.equal(db.requirements.length, 0);
    assert.equal(db.tasks.length, 0);
    assert.equal(db.checklist_items.length, 0);
  });

  it('preserves Round 2 POST /api/briefs/analyze save:false and save:true behavior', async () => {
    // save: false works without auth
    const previewRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Build an appointment booking app for a dental clinic.',
        save: false,
      }),
    });
    assert.equal(previewRes.status, 200);
    const previewBody = (await previewRes.json()) as any;
    assert.equal(previewBody.data.saved, false);
    assert.equal(previewBody.data.analysis.title, SAMPLE_ANALYSIS.title);
    assert.equal(aiCallCount, 1);
    assert.equal(db.projects.length, 0);

    // save: true without auth returns 401
    const unauthSaveRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Build an appointment booking app for a dental clinic.',
        save: true,
      }),
    });
    assert.equal(unauthSaveRes.status, 401);

    // save: true with auth creates project, brief, children, and v1 snapshot
    const authSaveRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        rawRequest: 'Build an appointment booking app for a dental clinic.',
        projectTitle: 'Dental Booking App',
        clientName: 'Smile Care',
        projectType: 'Web App',
        save: true,
      }),
    });
    assert.equal(authSaveRes.status, 200);
    const authSaveBody = (await authSaveRes.json()) as any;
    assert.equal(authSaveBody.data.saved, true);
    assert.ok(authSaveBody.data.projectId);
    assert.ok(authSaveBody.data.briefId);
    assert.equal(db.projects.length, 1);
    assert.equal(db.brief_versions.length, 1);

    // Re-analyzing and saving the same prompt preserves Round 2 behavior (allowDuplicate defaults true on /analyze)
    const repeatSaveRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        rawRequest: 'Build an appointment booking app for a dental clinic.',
        projectTitle: 'Dental Booking App',
        save: true,
      }),
    });
    assert.equal(repeatSaveRes.status, 200);
    assert.equal(db.projects.length, 2);

    // Explicit allowDuplicate: false rejects duplicate save on /analyze
    const dupBlockedRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        rawRequest: 'Build an appointment booking app for a dental clinic.',
        projectTitle: 'Dental Booking App',
        save: true,
        allowDuplicate: false,
      }),
    });
    assert.equal(dupBlockedRes.status, 409);
  });

  it('rolls back orphan project and brief if downstream persistence fails during save', async () => {
    const supabase = createMockSupabaseClient(db, USER_A) as any;
    const originalFrom = supabase.from.bind(supabase);
    let failVersionInsert = true;
    const guardedClient = {
      from(tableName: string) {
        const qb = originalFrom(tableName);
        if (tableName === 'brief_versions') {
          const origInsert = qb.insert.bind(qb);
          qb.insert = (rows: any) => {
            if (failVersionInsert) {
              return {
                then: (onfulfilled: any) =>
                  Promise.resolve({
                    data: null,
                    error: { code: '23514', message: 'simulated version constraint failure' },
                  }).then(onfulfilled),
              };
            }
            return origInsert(rows);
          };
        }
        return qb;
      },
    };

    const { projectRepository } = await import('../src/repositories/project.repo');
    await assert.rejects(() =>
      projectRepository.saveProjectWithBrief(guardedClient as any, USER_A, {
        projectTitle: 'Atomic Rollback Test',
        rawRequest: 'Build an invoicing dashboard with automated reminders.',
        structuredAnalysis: SAMPLE_ANALYSIS,
        idempotencyKey: 'atomic-key-1',
        allowDuplicate: false,
      })
    );

    // No orphan project, brief, or child records remain
    assert.equal(db.projects.length, 0);
    assert.equal(db.briefs.length, 0);
    assert.equal(db.requirements.length, 0);
    assert.equal(db.tasks.length, 0);
    assert.equal(db.checklist_items.length, 0);

    // Retrying with the same idempotencyKey now succeeds cleanly instead of returning brief: null
    failVersionInsert = false;
    const retrySaved = await projectRepository.saveProjectWithBrief(guardedClient as any, USER_A, {
      projectTitle: 'Atomic Rollback Test',
      rawRequest: 'Build an invoicing dashboard with automated reminders.',
      structuredAnalysis: SAMPLE_ANALYSIS,
      idempotencyKey: 'atomic-key-1',
      allowDuplicate: false,
    });
    assert.equal(retrySaved.deduplicated, false);
    assert.ok(retrySaved.brief);
    assert.equal(db.projects.length, 1);
    assert.equal(db.briefs.length, 1);
    assert.equal(db.brief_versions.length, 1);
  });

  it('enforces optimistic locking on concurrent brief updates and rejects invalid version params', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Concurrency Safe Project',
        rawRequest: 'Build a real-time inventory tracker for retail warehouses.',
        structuredAnalysis: SAMPLE_ANALYSIS,
      }),
    });
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id;
    const briefId = saved.data.brief.id;

    // Stale expectedVersion returns 409 VERSION_CONFLICT without mutating state
    const staleRes = await fetch(`${baseUrl}/api/briefs/${briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        expectedVersion: 99,
        summary: 'Should not apply due to stale version.',
      }),
    });
    assert.equal(staleRes.status, 409);
    const staleBody = (await staleRes.json()) as any;
    assert.equal(staleBody.error.code, 'VERSION_CONFLICT');
    assert.equal(db.briefs[0].version, 1);

    // Simultaneous concurrent HTTP updates with expectedVersion: 1 -> one wins v2, one gets 409 VERSION_CONFLICT
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/briefs/${briefId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-a',
        },
        body: JSON.stringify({
          expectedVersion: 1,
          summary: 'Concurrent update A with valid summary length.',
          requirements: [
            {
              title: 'Req A',
              description: 'Requirement A description',
              category: 'functional',
              priority: 'high',
            },
          ],
        }),
      }),
      fetch(`${baseUrl}/api/briefs/${briefId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-a',
        },
        body: JSON.stringify({
          expectedVersion: 1,
          summary: 'Concurrent update B with valid summary length.',
          requirements: [
            {
              title: 'Req B',
              description: 'Requirement B description',
              category: 'functional',
              priority: 'medium',
            },
          ],
        }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(db.briefs[0].version, 2);
    assert.equal(db.brief_versions.length, 2);
    // Live requirements belong solely to the winning update (not corrupted by the loser)
    const winnerBody = r1.status === 200 ? ((await r1.json()) as any) : ((await r2.json()) as any);
    assert.equal(db.requirements.length, 1);
    assert.equal(db.requirements[0].title, winnerBody.data.requirements[0].title);

    // Interleaved concurrent repository updates WITHOUT expectedVersion -> optimistic lock still prevents lost update
    const { briefRepository } = await import('../src/repositories/brief.repo');
    const supa = createMockSupabaseClient(db, USER_A);
    const settled = await Promise.allSettled([
      briefRepository.updateBrief(
        supa,
        briefId,
        {
          summary: 'Interleaved update C with valid summary length.',
          requirements: [
            {
              title: 'Req C',
              description: 'Requirement C description',
              category: 'functional',
              priority: 'high',
            },
          ],
        },
        USER_A
      ),
      briefRepository.updateBrief(
        supa,
        briefId,
        {
          summary: 'Interleaved update D with valid summary length.',
          requirements: [
            {
              title: 'Req D',
              description: 'Requirement D description',
              category: 'functional',
              priority: 'medium',
            },
          ],
        },
        USER_A
      ),
    ]);
    const fulfilled = settled.filter((s) => s.status === 'fulfilled');
    const rejected = settled.filter((s) => s.status === 'rejected') as PromiseRejectedResult[];
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal((rejected[0].reason as any).code, 'VERSION_CONFLICT');
    assert.equal(db.briefs[0].version, 3);
    assert.equal(db.brief_versions.length, 3);
    assert.equal(db.requirements.length, 1);
    assert.equal(
      db.requirements[0].title,
      (fulfilled[0] as PromiseFulfilledResult<any>).value.requirements[0].title
    );

    // Invalid version route params return 400 VALIDATION_ERROR (not 500)
    for (const badVersion of ['0', '-1', '999999999999', 'not-a-version']) {
      const badRes = await fetch(`${baseUrl}/api/projects/${projectId}/versions/${badVersion}`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      assert.equal(badRes.status, 400);
      const badBody = (await badRes.json()) as any;
      assert.equal(badBody.error.code, 'VALIDATION_ERROR');
    }
  });

  it('normalizes legacy Round 2 briefs without structured_analysis on read and update', async () => {
    const projectId = '33333333-3333-4333-8333-333333333333';
    const briefId = '44444444-4444-4444-8444-444444444444';
    const now = new Date().toISOString();

    db.projects.push({
      id: projectId,
      owner_id: USER_A,
      name: 'Legacy Round 2 Project',
      client_name: 'Legacy Co',
      project_type: 'Web App',
      status: 'active',
      created_at: now,
      updated_at: now,
    });
    db.briefs.push({
      id: briefId,
      project_id: projectId,
      owner_id: USER_A,
      raw_request: 'Legacy client request from Round 2 without structured_analysis.',
      title: 'Legacy Brief',
      summary: 'Legacy Round 2 summary for testing normalization.',
      problem_statement: 'Legacy problem statement.',
      target_audience: 'Small businesses',
      goals: ['Launch fast'],
      scope: { inScope: ['Auth'], outOfScope: [] },
      assumptions: ['Client provides logo'],
      open_questions: ['Timeline?'],
      risks: [{ description: 'Scope risk', severity: 'medium' }],
      structured_analysis: null,
      approval_status: 'draft',
      version: 1,
      created_at: now,
      updated_at: now,
    });
    db.requirements.push({
      id: '55555555-5555-4555-8555-555555555555',
      project_id: projectId,
      brief_id: briefId,
      owner_id: USER_A,
      title: 'Legacy Requirement',
      description: 'Must support login',
      category: 'functional',
      priority: 'high',
      created_at: now,
      updated_at: now,
    });
    db.tasks.push({
      id: '66666666-6666-4666-8666-666666666666',
      project_id: projectId,
      brief_id: briefId,
      owner_id: USER_A,
      title: 'Legacy Deliverable',
      description: 'Web application',
      acceptance_criteria: ['User can log in'],
      estimated_effort: '2 weeks',
      priority: 'medium',
      status: 'todo',
      created_at: now,
      updated_at: now,
    });
    db.checklist_items.push({
      id: '77777777-7777-4777-8777-777777777777',
      project_id: projectId,
      brief_id: briefId,
      owner_id: USER_A,
      label: 'Confirm domain',
      category: 'Setup',
      is_required: true,
      is_completed: false,
      created_at: now,
      updated_at: now,
    });

    // GET /api/projects/:projectId returns camelCase normalized structuredAnalysis
    const getRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(getRes.status, 200);
    const getBody = (await getRes.json()) as any;
    const sa = getBody.data.latestBrief.structuredAnalysis;
    assert.deepEqual(sa.deliverables[0].acceptanceCriteria, ['User can log in']);
    assert.equal(sa.deliverables[0].estimatedEffort, '2 weeks');
    assert.equal(sa.checklist[0].isRequired, true);
    assert.equal(sa.requirements[0].title, 'Legacy Requirement');

    // PATCH title only -> preserves existing requirements/deliverables/checklist in structured_analysis
    const patchRes = await fetch(`${baseUrl}/api/briefs/${briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ title: 'Legacy Brief Updated' }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = (await patchRes.json()) as any;
    assert.equal(patchBody.data.version, 2);
    assert.equal(patchBody.data.structured_analysis.requirements.length, 1);
    assert.equal(patchBody.data.structured_analysis.deliverables.length, 1);
    assert.equal(patchBody.data.structured_analysis.checklist.length, 1);
  });

  it('enforces AI rate limiting with 429 RATE_LIMIT_EXCEEDED and Retry-After header', async () => {
    const app = express();
    const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 2, skipInTest: false });
    app.post('/limited', limiter, (_req, res) => {
      res.status(200).json({ success: true });
    });
    app.use(errorHandler);

    const limitedServer = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = limitedServer.address();
    assert.ok(addr && typeof addr === 'object');
    const url = `http://127.0.0.1:${addr.port}/limited`;

    try {
      assert.equal((await fetch(url, { method: 'POST' })).status, 200);
      assert.equal((await fetch(url, { method: 'POST' })).status, 200);
      const blocked = await fetch(url, { method: 'POST' });
      assert.equal(blocked.status, 429);
      assert.ok(blocked.headers.get('retry-after'));
      const blockedBody = (await blocked.json()) as any;
      assert.equal(blockedBody.error.code, 'RATE_LIMIT_EXCEEDED');
    } finally {
      await new Promise<void>((resolve) => limitedServer.close(() => resolve()));
    }
  });

  it('returns the newly created briefId (not an existing v2 latestBrief) when attaching a new brief via RPC', async () => {
    const projectId = '55555555-5555-4555-8555-555555555555';
    const existingV2BriefId = '66666666-6666-4666-8666-666666666666';
    const newV1BriefId = '77777777-7777-4777-8777-777777777777';
    const now = new Date().toISOString();

    db.projects.push({
      id: projectId,
      owner_id: USER_A,
      name: 'Multi-Brief Project',
      client_name: 'Acme Corp',
      description: null,
      project_type: 'SaaS',
      status: 'active',
      created_at: now,
      updated_at: now,
    });
    db.briefs.push({
      id: existingV2BriefId,
      project_id: projectId,
      owner_id: USER_A,
      raw_request: 'Existing v2 brief raw request with sufficient length.',
      title: 'Existing Brief at Version 2',
      summary: 'Existing v2 brief summary for comparison.',
      problem_statement: 'Existing v2 problem statement.',
      target_audience: null,
      goals: [],
      scope: { inScope: [], outOfScope: [] },
      assumptions: [],
      open_questions: [],
      risks: [],
      structured_analysis: {
        ...SAMPLE_ANALYSIS,
        title: 'Existing Brief at Version 2',
      },
      approval_status: 'draft',
      version: 2,
      created_at: now,
      updated_at: now,
    });

    const baseClient = createMockSupabaseClient(db, USER_A) as any;
    const rpcClient = {
      from: baseClient.from.bind(baseClient),
      rpc: async (fnName: string, params: Record<string, any>) => {
        assert.equal(fnName, 'save_project_with_brief');
        assert.equal(params.p_project_id, projectId);
        db.briefs.push({
          id: newV1BriefId,
          project_id: projectId,
          owner_id: USER_A,
          raw_request: params.p_raw_request,
          title: params.p_structured_analysis.title,
          summary: params.p_structured_analysis.summary,
          problem_statement: params.p_structured_analysis.problemStatement,
          target_audience: params.p_structured_analysis.targetAudience ?? null,
          goals: params.p_structured_analysis.goals ?? [],
          scope: params.p_structured_analysis.scope ?? { inScope: [], outOfScope: [] },
          assumptions: params.p_structured_analysis.assumptions ?? [],
          open_questions: params.p_structured_analysis.openQuestions ?? [],
          risks: params.p_structured_analysis.risks ?? [],
          structured_analysis: params.p_structured_analysis,
          approval_status: 'draft',
          version: 1,
          created_at: new Date(Date.now() + 1000).toISOString(),
          updated_at: new Date(Date.now() + 1000).toISOString(),
        });
        return {
          data: {
            projectId,
            briefId: newV1BriefId,
            deduplicated: false,
          },
          error: null,
        };
      },
    } as any;

    const newAnalysis = {
      ...SAMPLE_ANALYSIS,
      title: 'Newly Attached Brief v1',
    };

    const result = await projectRepository.saveProjectWithBrief(rpcClient, USER_A, {
      projectId,
      projectTitle: 'Multi-Brief Project',
      rawRequest: 'Attach a brand new mobile companion brief to the existing v2 project.',
      structuredAnalysis: newAnalysis,
      allowDuplicate: true,
    });

    assert.equal(result.deduplicated, false);
    assert.equal(result.project.latestBrief?.id, existingV2BriefId);
    assert.equal(result.brief?.id, newV1BriefId);
    assert.notEqual(result.brief?.id, existingV2BriefId);
    assert.equal(result.brief?.version, 1);
    assert.equal(result.brief?.title, 'Newly Attached Brief v1');
    assert.equal(result.brief?.structuredAnalysis.title, 'Newly Attached Brief v1');
  });
});

describe('Real Express app auth & health checks', () => {
  let realServer: Server;
  let realBaseUrl: string;

  beforeEach(async () => {
    if (realServer) {
      await new Promise<void>((resolve) => realServer.close(() => resolve()));
    }
    const app = createApp();
    await new Promise<void>((resolve) => {
      realServer = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = realServer.address();
    assert.ok(addr && typeof addr === 'object');
    realBaseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (realServer) {
      await new Promise<void>((resolve) => realServer.close(() => resolve()));
    }
  });

  it('GET /api/health returns service readiness metadata', async () => {
    const res = await fetch(`${realBaseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');
    assert.equal(body.data.service, 'briefready-backend');
    assert.equal(typeof body.data.databaseConfigured, 'boolean');
    assert.equal(typeof body.data.aiConfigured, 'boolean');
  });

  it('requireAuth rejects missing or malformed bearer tokens on protected routes', async () => {
    const resMissing = await fetch(`${realBaseUrl}/api/projects`);
    assert.equal(resMissing.status, 401);
    const bodyMissing = (await resMissing.json()) as any;
    assert.equal(bodyMissing.error.code, 'UNAUTHORIZED');

    const resMalformed = await fetch(`${realBaseUrl}/api/projects`, {
      headers: { Authorization: 'Basic abc123' },
    });
    assert.equal(resMalformed.status, 401);
  });
});
