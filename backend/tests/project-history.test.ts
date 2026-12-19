import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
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
  addChecklistItem,
  addRequirement,
  addTask,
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
  createChecklistItemBodySchema,
  createProjectBodySchema,
  createRequirementBodySchema,
  createTaskBodySchema,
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
import { computeRequestHash } from '../src/utils/hash';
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
  app.post(
    '/api/projects/:projectId/requirements',
    validateRequest({ params: projectIdParamSchema, body: createRequirementBodySchema }),
    addRequirement
  );
  app.post(
    '/api/projects/:projectId/tasks',
    validateRequest({ params: projectIdParamSchema, body: createTaskBodySchema }),
    addTask
  );
  app.post(
    '/api/projects/:projectId/checklist',
    validateRequest({ params: projectIdParamSchema, body: createChecklistItemBodySchema }),
    addChecklistItem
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

  it('hardens JS fallback saveProjectWithBrief() with formatDetailedBrief() and matches exact existingBrief.id on idempotency replay', async () => {
    const jsClient = createMockSupabaseClient(db, USER_A);
    const now = new Date().toISOString();

    // 1. Initial project + brief creation over JS fallback returns formatDetailedBrief fields (rawRequest + structuredAnalysis.intelligence)
    const firstCreate = await projectRepository.saveProjectWithBrief(jsClient, USER_A, {
      projectTitle: 'JS Fallback Multi-Brief Project',
      rawRequest: 'Initial brief raw request for multi-brief idempotency verification.',
      structuredAnalysis: {
        ...SAMPLE_ANALYSIS,
        title: 'Primary Brief v2 Title',
        intelligence: {
          meta: {
            analysisId: 'analysis-js-v2',
            analyzedAt: now,
            modelUsed: 'gemini-3.5-flash-lite',
            verifiedQuoteRate: 0.88,
          },
          requirements: { confirmed: [], unclear: [] },
          unverifiedClaimWarnings: [],
        },
      },
      idempotencyKey: 'idem-proj-primary',
      allowDuplicate: false,
    });

    assert.equal(firstCreate.deduplicated, false);
    const projectId = firstCreate.project.id;
    const primaryBriefId = firstCreate.brief!.id;
    assert.equal(firstCreate.brief?.rawRequest, 'Initial brief raw request for multi-brief idempotency verification.');
    assert.equal(firstCreate.brief?.structuredAnalysis.title, 'Primary Brief v2 Title');
    assert.equal(firstCreate.brief?.structuredAnalysis.intelligence?.meta.verifiedQuoteRate, 0.88);

    // Bump primary brief to version 2 so project.latestBrief always selects primaryBriefId
    const briefRow = db.briefs.find((b) => b.id === primaryBriefId);
    assert.ok(briefRow);
    briefRow.version = 2;

    // 2. Attach a second v1 brief under the same project with its own idempotencyKey
    const secondAttachInput = {
      projectId,
      projectTitle: 'JS Fallback Multi-Brief Project',
      rawRequest: 'Second v1 brief raw request attached with its own idempotency key.',
      structuredAnalysis: {
        ...SAMPLE_ANALYSIS,
        title: 'Secondary Brief v1 Title',
        intelligence: {
          meta: {
            analysisId: 'analysis-js-secondary-v1',
            analyzedAt: now,
            modelUsed: 'gemini-3.5-flash-lite',
            verifiedQuoteRate: 0.92,
          },
          requirements: { confirmed: [], unclear: [] },
          unverifiedClaimWarnings: [],
        },
      },
      idempotencyKey: 'idem-brief-secondary',
      allowDuplicate: true,
    };

    const secondCreate = await projectRepository.saveProjectWithBrief(
      jsClient,
      USER_A,
      secondAttachInput
    );
    assert.equal(secondCreate.deduplicated, false);
    const secondaryBriefId = secondCreate.brief!.id;
    assert.notEqual(secondaryBriefId, primaryBriefId);
    assert.equal(secondCreate.project.latestBrief?.id, primaryBriefId);
    assert.equal(secondCreate.brief?.version, 1);
    assert.equal(
      secondCreate.brief?.rawRequest,
      'Second v1 brief raw request attached with its own idempotency key.'
    );
    assert.equal(secondCreate.brief?.structuredAnalysis.title, 'Secondary Brief v1 Title');
    assert.equal(
      secondCreate.brief?.structuredAnalysis.intelligence?.meta.analysisId,
      'analysis-js-secondary-v1'
    );

    // 3. Replay with idem-brief-secondary hits existingBrief branch and must return secondaryBriefId (NOT latestBrief v2 primaryBriefId)
    const secondReplay = await projectRepository.saveProjectWithBrief(
      jsClient,
      USER_A,
      secondAttachInput
    );
    assert.equal(secondReplay.deduplicated, true);
    assert.equal(secondReplay.project.latestBrief?.id, primaryBriefId);
    assert.equal(secondReplay.brief?.id, secondaryBriefId);
    assert.equal(secondReplay.brief?.version, 1);
    assert.equal(
      secondReplay.brief?.rawRequest,
      'Second v1 brief raw request attached with its own idempotency key.'
    );
    assert.equal(secondReplay.brief?.structuredAnalysis.title, 'Secondary Brief v1 Title');
    assert.equal(
      secondReplay.brief?.structuredAnalysis.intelligence?.meta.analysisId,
      'analysis-js-secondary-v1'
    );

    // 4. Even if secondary brief later reaches version 3, replaying idem-proj-primary still returns primaryBriefId
    const secondBriefRow = db.briefs.find((b) => b.id === secondaryBriefId);
    assert.ok(secondBriefRow);
    secondBriefRow.version = 3;

    const primaryReplay = await projectRepository.saveProjectWithBrief(jsClient, USER_A, {
      projectTitle: 'JS Fallback Multi-Brief Project',
      rawRequest: 'Initial brief raw request for multi-brief idempotency verification.',
      structuredAnalysis: {
        ...SAMPLE_ANALYSIS,
        title: 'Primary Brief v2 Title',
      },
      idempotencyKey: 'idem-proj-primary',
      allowDuplicate: false,
    });
    assert.equal(primaryReplay.deduplicated, true);
    assert.equal(primaryReplay.project.latestBrief?.id, secondaryBriefId);
    assert.equal(primaryReplay.brief?.id, primaryBriefId);
    assert.equal(primaryReplay.brief?.structuredAnalysis.title, 'Primary Brief v2 Title');
  });

  it('validates edited-brief idempotency against immutable v1 provenance and fails closed when v1 snapshot is missing', async () => {
    const originalRaw = 'Build an onboarding portal with role-based permissions and audit logs.';
    const editedRaw = 'Edited v2 scope: add native iOS app and multi-region SSO cluster.';
    const initialPayload = {
      projectTitle: 'Edited Idem Portal',
      clientName: 'Acme Corp',
      projectType: 'Web App',
      rawRequest: originalRaw,
      structuredAnalysis: {
        ...SAMPLE_ANALYSIS,
        title: 'Edited Idem Brief v1',
      },
      idempotencyKey: 'edited-idem-key-1',
      allowDuplicate: false,
    };

    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify(initialPayload),
    });
    assert.equal(saveRes.status, 201);
    const saved = (await saveRes.json()) as any;
    const projectId = saved.data.project.id as string;
    const briefId = saved.data.brief.id as string;

    // Edit brief to v2 (mutates briefs.raw_request, briefs.title, and briefs.raw_request_hash)
    const patchRes = await fetch(`${baseUrl}/api/briefs/${briefId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        expectedVersion: 1,
        rawRequest: editedRaw,
        title: 'Edited Idem Brief v2',
        summary: 'Updated executive summary for v2 edited brief.',
      }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal(((await patchRes.json()) as any).data.version, 2);

    // 1. Legitimate retry with original v1 request succeeds (200 deduplicated: true) even though brief is now v2
    const retryV1Save = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify(initialPayload),
    });
    assert.equal(retryV1Save.status, 200);
    const retryV1Body = (await retryV1Save.json()) as any;
    assert.equal(retryV1Body.data.deduplicated, true);
    assert.equal(retryV1Body.data.brief.id, briefId);

    const retryAnalyzeV1 = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        rawRequest: originalRaw,
        save: true,
        idempotencyKey: 'edited-idem-key-1',
      }),
    });
    assert.equal(retryAnalyzeV1.status, 200);
    const retryAnalyzeV1Body = (await retryAnalyzeV1.json()) as any;
    assert.equal(retryAnalyzeV1Body.data.deduplicated, true);
    assert.equal(retryAnalyzeV1Body.data.briefId, briefId);

    // 2. Reusing key with v2 edited text OR brand-new text rejects with 409 IDEMPOTENCY_CONFLICT (both /projects/save & /briefs/analyze)
    for (const conflictingRaw of [editedRaw, 'Brand new unrelated crypto exchange project request.']) {
      const saveConflict = await fetch(`${baseUrl}/api/projects/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          ...initialPayload,
          rawRequest: conflictingRaw,
          structuredAnalysis: {
            ...SAMPLE_ANALYSIS,
            title: conflictingRaw === editedRaw ? 'Edited Idem Brief v2' : 'Unrelated Brief',
          },
        }),
      });
      assert.equal(saveConflict.status, 409);
      const saveConflictBody = (await saveConflict.json()) as any;
      assert.equal(saveConflictBody.error.code, 'IDEMPOTENCY_CONFLICT');

      const analyzeConflict = await fetch(`${baseUrl}/api/briefs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          rawRequest: conflictingRaw,
          save: true,
          idempotencyKey: 'edited-idem-key-1',
        }),
      });
      assert.equal(analyzeConflict.status, 409);
      const analyzeConflictBody = (await analyzeConflict.json()) as any;
      assert.equal(analyzeConflictBody.error.code, 'IDEMPOTENCY_CONFLICT');
    }

    assert.equal(db.projects.length, 1);
    assert.equal(db.briefs.length, 1);

    // 3. Edited brief (version > 1) missing its immutable v1 snapshot fails closed without inventing a hash
    db.brief_versions = db.brief_versions.filter(
      (v) => !(v.brief_id === briefId && v.version === 1)
    );
    const missingV1Res = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify(initialPayload),
    });
    assert.equal(missingV1Res.status, 409);
    assert.equal(((await missingV1Res.json()) as any).error.code, 'IDEMPOTENCY_CONFLICT');

    // 4. Legacy unhashed v1 brief (no stored provenance): fails closed without inventing a hash
    const jsClient = createMockSupabaseClient(db, USER_A);
    const legacyProjectId = '77777777-7777-4777-8777-777777777771';
    const legacyBriefId = '77777777-7777-4777-8777-777777777772';
    const legacyRaw = 'Legacy unhashed brief request text stored without SHA-256 hash.';
    db.projects.push({
      id: legacyProjectId,
      owner_id: USER_A,
      name: 'Legacy Unhashed Project',
      client_name: null,
      description: null,
      project_type: null,
      status: 'active',
      source_request_hash: null,
      idempotency_key: 'legacy-unhashed-key',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    db.briefs.push({
      id: legacyBriefId,
      project_id: legacyProjectId,
      owner_id: USER_A,
      raw_request: legacyRaw,
      title: 'Legacy Unhashed Brief',
      summary: 'Legacy summary text for unhashed idempotency check.',
      problem_statement: 'Legacy problem statement.',
      target_audience: null,
      goals: [],
      scope: { inScope: [], outOfScope: [] },
      assumptions: [],
      open_questions: [],
      risks: [],
      structured_analysis: null,
      raw_request_hash: null,
      idempotency_key: 'legacy-unhashed-key',
      approval_status: 'draft',
      version: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(jsClient, USER_A, {
          projectTitle: 'Legacy Unhashed Project',
          rawRequest: legacyRaw,
          structuredAnalysis: {
            ...SAMPLE_ANALYSIS,
            title: 'Legacy Unhashed Brief',
          },
          idempotencyKey: 'legacy-unhashed-key',
          allowDuplicate: false,
        }),
      { code: 'IDEMPOTENCY_CONFLICT', statusCode: 409 }
    );

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(jsClient, USER_A, {
          projectTitle: 'Legacy Unhashed Project',
          rawRequest: 'Tampered legacy request using same key.',
          structuredAnalysis: {
            ...SAMPLE_ANALYSIS,
            title: 'Legacy Unhashed Brief',
          },
          idempotencyKey: 'legacy-unhashed-key',
          allowDuplicate: false,
        }),
      { code: 'IDEMPOTENCY_CONFLICT', statusCode: 409 }
    );
    assert.notEqual(projectId, legacyProjectId);
  });

  it('recovers cleanly from concurrent same-key 23505 races in JS fallback/RPC and passes Migration 007 SQL hardening checks', async () => {
    // 1. Verify Migration 007 SQL hardening properties without modifying Migration 006
    const migration007Sql = readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/007_idempotency_hardening.sql'),
      'utf8'
    );
    assert.match(migration007Sql, /CREATE OR REPLACE FUNCTION public\.save_project_with_brief\(/);
    assert.match(migration007Sql, /CREATE OR REPLACE FUNCTION public\.update_brief_versioned\(/);
    assert.match(migration007Sql, /SECURITY INVOKER/);
    assert.match(migration007Sql, /pg_advisory_xact_lock\(/);
    assert.match(migration007Sql, /idx_projects_owner_idempotency/);
    assert.match(migration007Sql, /idx_briefs_owner_idempotency/);
    assert.match(migration007Sql, /FROM public\.brief_versions bv/);
    assert.match(migration007Sql, /bv\.version = 1/);
    assert.match(migration007Sql, /bv\.raw_request_hash/);
    assert.match(migration007Sql, /bv\.canonical_hash_version/);
    assert.match(migration007Sql, /p_canonical_hash_version/);
    assert.match(migration007Sql, /trg_protect_brief_version_provenance/);
    assert.doesNotMatch(migration007Sql, /sha256\(/);
    assert.match(migration007Sql, /IDEMPOTENCY_CONFLICT/);
    assert.match(migration007Sql, /jsonb_build_object\('intelligence'/);

    const jsClient = createMockSupabaseClient(db, USER_A);
    const raceInput = {
      projectTitle: 'Concurrent Retry Portal',
      clientName: 'Concurrent Co',
      projectType: 'Web App',
      rawRequest: 'Build a concurrency-safe billing portal with webhook retries.',
      structuredAnalysis: {
        ...SAMPLE_ANALYSIS,
        title: 'Concurrent Retry Brief',
      },
      idempotencyKey: 'concurrent-race-key-1',
      allowDuplicate: false,
    };

    // 2. Simulate RPC raising IDEMPOTENCY_CONFLICT -> maps to 409 IDEMPOTENCY_CONFLICT
    const baseClient = createMockSupabaseClient(db, USER_A) as any;
    const conflictRpcClient = {
      from: baseClient.from.bind(baseClient),
      rpc: async () => ({
        data: null,
        error: {
          code: '23505',
          message: 'IDEMPOTENCY_CONFLICT:proj-1:brief-1',
        },
      }),
    } as any;
    await assert.rejects(
      () => projectRepository.saveProjectWithBrief(conflictRpcClient, USER_A, raceInput),
      { code: 'IDEMPOTENCY_CONFLICT', statusCode: 409 }
    );

    // 3. Simulate JS fallback concurrent race where T1 commits right before T2's projects.insert() hits PG 23505
    let simulatedRaceOnce = true;
    const raceJsClient = {
      from(table: string) {
        if (table === 'projects') {
          const qb = baseClient.from('projects');
          const origInsert = qb.insert.bind(qb);
          qb.insert = (rows: any) => {
            if (simulatedRaceOnce) {
              simulatedRaceOnce = false;
              // Simulate T1 winning concurrently before T2 hits unique index 23505
              return {
                select: () => ({
                  single: async () => {
                    await projectRepository.saveProjectWithBrief(jsClient, USER_A, raceInput);
                    return {
                      data: null,
                      error: {
                        code: '23505',
                        message:
                          'duplicate key value violates unique constraint "idx_projects_owner_idempotency"',
                      },
                    };
                  },
                }),
              };
            }
            return origInsert(rows);
          };
          return qb;
        }
        return baseClient.from(table);
      },
    } as any;

    const winnerSafeResult = await projectRepository.saveProjectWithBrief(
      raceJsClient,
      USER_A,
      raceInput
    );
    assert.equal(winnerSafeResult.deduplicated, true);
    assert.equal(winnerSafeResult.brief?.structuredAnalysis.title, 'Concurrent Retry Brief');
    assert.equal(db.projects.length, 1);
    assert.equal(db.briefs.length, 1);

    // Same 23505 concurrent race with a different payload must still reject with 409 IDEMPOTENCY_CONFLICT
    let simulatedMismatchRace = true;
    const mismatchRaceJsClient = {
      from(table: string) {
        if (table === 'projects') {
          const qb = baseClient.from('projects');
          const origInsert = qb.insert.bind(qb);
          qb.insert = (rows: any) => {
            if (simulatedMismatchRace) {
              simulatedMismatchRace = false;
              return {
                select: () => ({
                  single: async () => ({
                    data: null,
                    error: {
                      code: '23505',
                      message:
                        'duplicate key value violates unique constraint "idx_projects_owner_idempotency"',
                    },
                  }),
                }),
              };
            }
            return origInsert(rows);
          };
          return qb;
        }
        return baseClient.from(table);
      },
    } as any;

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(mismatchRaceJsClient, USER_A, {
          ...raceInput,
          rawRequest: 'Different conflicting concurrent payload.',
        }),
      { code: 'IDEMPOTENCY_CONFLICT', statusCode: 409 }
    );
  });

  it('fails closed with 409 IDEMPOTENCY_CONFLICT (never brief:null or DUPLICATE_RESOURCE) when an idempotency key matches an existing project without an associated brief', async () => {
    const orphanProjectId = '88888888-8888-4888-8888-888888888881';
    const rawRequest = 'Orphan project original request text without persisted brief.';
    const projectTitle = 'Orphan Idempotent Project';
    const projectType = 'Web App';
    const idemKey = 'orphan-proj-idem-key-1';

    // Static check confirming Migration 007 explicitly fails closed on v_brief_rec.id IS NULL
    const migration007Sql = readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/007_idempotency_hardening.sql'),
      'utf8'
    );
    assert.match(migration007Sql, /IF v_brief_rec\.id IS NULL THEN\s+RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT:%:%'/);

    db.projects.push({
      id: orphanProjectId,
      owner_id: USER_A,
      name: projectTitle,
      client_name: 'Acme Corp',
      description: null,
      project_type: projectType,
      status: 'active',
      source_request_hash: computeRequestHash([rawRequest, projectTitle, projectType]),
      idempotency_key: idemKey,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    assert.equal(db.briefs.length, 0);

    // 1. JS fallback over HTTP: matching payload MUST return 409 IDEMPOTENCY_CONFLICT (not 200 brief:null or 409 DUPLICATE_RESOURCE)
    const jsMatchingRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        projectTitle,
        clientName: 'Acme Corp',
        projectType,
        rawRequest,
        structuredAnalysis: {
          ...SAMPLE_ANALYSIS,
          title: 'Orphan Brief Title',
        },
        idempotencyKey: idemKey,
        allowDuplicate: false,
      }),
    });
    assert.equal(jsMatchingRes.status, 409);
    const jsMatchingBody = (await jsMatchingRes.json()) as any;
    assert.equal(jsMatchingBody.error.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(jsMatchingBody.error.details.existingProjectId, orphanProjectId);

    // 2. JS fallback over HTTP: mismatching payload MUST return 409 IDEMPOTENCY_CONFLICT
    const jsMismatchRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        projectTitle: 'Different Title For Orphan Key',
        clientName: 'Acme Corp',
        projectType,
        rawRequest: 'Tampered request attempting to reuse orphan idempotency key.',
        structuredAnalysis: {
          ...SAMPLE_ANALYSIS,
          title: 'Tampered Brief Title',
        },
        idempotencyKey: idemKey,
        allowDuplicate: false,
      }),
    });
    assert.equal(jsMismatchRes.status, 409);
    const jsMismatchBody = (await jsMismatchRes.json()) as any;
    assert.equal(jsMismatchBody.error.code, 'IDEMPOTENCY_CONFLICT');

    // Confirm no duplicate projects or briefs were created
    assert.equal(db.projects.length, 1);
    assert.equal(db.briefs.length, 0);

    // 3. Simulated Migration 007 SQL RPC behavior for matching & mismatching payloads on briefless idempotency hit
    const baseClient = createMockSupabaseClient(db, USER_A) as any;
    const simulated007RpcClient = {
      from: baseClient.from.bind(baseClient),
      rpc: async (fnName: string, params: Record<string, any>) => {
        assert.equal(fnName, 'save_project_with_brief');
        const matchedProj = db.projects.find(
          (p) => p.owner_id === USER_A && p.idempotency_key === params.p_idempotency_key
        );
        const matchedBrief = db.briefs.find(
          (b) =>
            (b.owner_id === USER_A && b.idempotency_key === params.p_idempotency_key) ||
            (matchedProj && b.project_id === matchedProj.id)
        );
        if (matchedProj && !matchedBrief) {
          // Matches 007: raises IDEMPOTENCY_CONFLICT regardless of whether source_request_hash matches or differs
          return {
            data: null,
            error: {
              code: '23505',
              message: `IDEMPOTENCY_CONFLICT:${matchedProj.id}:`,
            },
          };
        }
        throw new Error('Expected briefless project idempotency hit');
      },
    } as any;

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(simulated007RpcClient, USER_A, {
          projectTitle,
          clientName: 'Acme Corp',
          projectType,
          rawRequest,
          structuredAnalysis: {
            ...SAMPLE_ANALYSIS,
            title: 'Orphan Brief Title',
          },
          idempotencyKey: idemKey,
          allowDuplicate: false,
        }),
      {
        code: 'IDEMPOTENCY_CONFLICT',
        statusCode: 409,
        details: { existingProjectId: orphanProjectId },
      }
    );

    await assert.rejects(
      () =>
        projectRepository.saveProjectWithBrief(simulated007RpcClient, USER_A, {
          projectTitle: 'Different Title For Orphan Key',
          clientName: 'Acme Corp',
          projectType,
          rawRequest: 'Tampered request reusing key.',
          structuredAnalysis: {
            ...SAMPLE_ANALYSIS,
            title: 'Tampered Brief Title',
          },
          idempotencyKey: idemKey,
          allowDuplicate: false,
        }),
      {
        code: 'IDEMPOTENCY_CONFLICT',
        statusCode: 409,
        details: { existingProjectId: orphanProjectId },
      }
    );
  });

  it('creates briefless projects with manual brief_id=null items and later attaches briefs + filters brief versions cleanly', async () => {
    // 1. Create a Round 2 project without a brief and add a task + checklist item (brief_id: null)
    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        name: 'Briefless Container Project',
        clientName: 'Manual Client',
        projectType: 'Web App',
      }),
    });
    assert.equal(projRes.status, 201);
    const projBody = (await projRes.json()) as any;
    const projectId = projBody.data.id as string;

    const addTaskRes = await fetch(`${baseUrl}/api/projects/${projectId}/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        title: 'Standalone Task Without Brief',
        description: 'Added directly to project without briefId',
        priority: 'high',
      }),
    });
    assert.equal(addTaskRes.status, 201);
    const addedTask = (await addTaskRes.json()) as any;
    assert.equal(addedTask.data.brief_id, null);

    const addCheckRes = await fetch(`${baseUrl}/api/projects/${projectId}/checklist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        label: 'Standalone Checklist Without Brief',
        category: 'Discovery',
        isRequired: true,
      }),
    });
    assert.equal(addCheckRes.status, 201);
    const addedCheck = (await addCheckRes.json()) as any;
    assert.equal(addedCheck.data.brief_id, null);

    // Zero briefs exist while 1 project, 1 task, and 1 checklist item exist
    assert.equal(db.projects.length, 1);
    assert.equal(db.briefs.length, 0);
    assert.equal(db.tasks.length, 1);
    assert.equal(db.checklist_items.length, 1);

    const listRes = await fetch(`${baseUrl}/api/projects`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    const listBody = (await listRes.json()) as any;
    assert.equal(listBody.data[0].briefCount, 0);
    assert.equal(listBody.data[0].latestBrief, null);

    // 2. Attach first brief via POST /api/projects/save using existing projectId -> creates v1 + preserves manual task/check
    const attach1Res = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectId,
        projectTitle: 'Briefless Container Project',
        rawRequest: 'Attach the first structured brief to an existing briefless project.',
        structuredAnalysis: SAMPLE_ANALYSIS,
      }),
    });
    assert.equal(attach1Res.status, 201);
    const attach1Body = (await attach1Res.json()) as any;
    const brief1Id = attach1Body.data.brief.id as string;
    assert.equal(attach1Body.data.brief.version, 1);

    // Attach a second brief under the same project and retrieve brief-level versions directly
    const attach2Res = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectId,
        projectTitle: 'Briefless Container Project',
        rawRequest: 'Attach a second brief for mobile extension under the same project.',
        structuredAnalysis: {
          ...SAMPLE_ANALYSIS,
          title: 'Mobile Companion Extension',
        },
        allowDuplicate: true,
      }),
    });
    assert.equal(attach2Res.status, 201);
    const attach2Body = (await attach2Res.json()) as any;
    const brief2Id = attach2Body.data.brief.id as string;
    assert.notEqual(brief1Id, brief2Id);

    // Brief-scoped version list and direct GET /api/briefs/:briefId/versions/:version (integer & UUID)
    const brief2VersionsRes = await fetch(`${baseUrl}/api/briefs/${brief2Id}/versions`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(brief2VersionsRes.status, 200);
    const brief2Versions = (await brief2VersionsRes.json()) as any;
    assert.equal(brief2Versions.data.length, 1);
    const brief2V1Id = brief2Versions.data[0].id as string;

    const byIntRes = await fetch(`${baseUrl}/api/briefs/${brief2Id}/versions/1`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(byIntRes.status, 200);
    const byIntBody = (await byIntRes.json()) as any;
    assert.equal(byIntBody.data.title, 'Mobile Companion Extension');

    const byUuidRes = await fetch(`${baseUrl}/api/briefs/${brief2Id}/versions/${brief2V1Id}`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(byUuidRes.status, 200);
    const byUuidBody = (await byUuidRes.json()) as any;
    assert.equal(byUuidBody.data.id, brief2V1Id);

    // Project versions filtered by ?briefId= returns only that brief's snapshots
    const filteredProjVersions = await fetch(
      `${baseUrl}/api/projects/${projectId}/versions?briefId=${brief1Id}`,
      { headers: { Authorization: 'Bearer token-user-a' } }
    );
    assert.equal(filteredProjVersions.status, 200);
    const filteredBody = (await filteredProjVersions.json()) as any;
    assert.equal(filteredBody.data.length, 1);
    assert.equal(filteredBody.data[0].brief_id, brief1Id);
  });

  it('validates optional briefId ownership and project association for addRequirement, addTask, and addChecklistItem', async () => {
    const createSavedProject = async (token: string, title: string, rawRequest: string) => {
      const res = await fetch(`${baseUrl}/api/projects/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectTitle: title,
          rawRequest,
          structuredAnalysis: {
            ...SAMPLE_ANALYSIS,
            title: `${title} Brief`,
          },
          allowDuplicate: true,
        }),
      });
      assert.equal(res.status, 201);
      const body = (await res.json()) as any;
      return {
        projectId: body.data.project.id as string,
        briefId: body.data.brief.id as string,
      };
    };

    const projA1 = await createSavedProject(
      'token-user-a',
      'Owner A Primary Project',
      'Owner A primary project with initial structured brief.'
    );
    const projA2 = await createSavedProject(
      'token-user-a',
      'Owner A Secondary Project',
      'Owner A secondary project with separate brief.'
    );
    const projB = await createSavedProject(
      'token-user-b',
      'Owner B Project',
      'Owner B private project and private brief.'
    );

    const nonexistentBriefId = '99999999-9999-4999-8999-999999999999';

    // 1. Valid briefId belonging to the correct project and owner
    const validReqRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/requirements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        briefId: projA1.briefId,
        title: 'Valid Scoped Requirement',
        description: 'Linked cleanly to matching brief and project.',
        category: 'functional',
        priority: 'high',
      }),
    });
    assert.equal(validReqRes.status, 201);
    assert.equal(((await validReqRes.json()) as any).data.brief_id, projA1.briefId);

    const validTaskRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        briefId: projA1.briefId,
        title: 'Valid Scoped Task',
        priority: 'medium',
      }),
    });
    assert.equal(validTaskRes.status, 201);
    assert.equal(((await validTaskRes.json()) as any).data.brief_id, projA1.briefId);

    const validChkRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/checklist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        briefId: projA1.briefId,
        label: 'Valid Scoped Checklist Item',
        isRequired: true,
      }),
    });
    assert.equal(validChkRes.status, 201);
    assert.equal(((await validChkRes.json()) as any).data.brief_id, projA1.briefId);

    // 2-4. Invalid HTTP briefId cases (nonexistent, other project, other owner) must return 404 RESOURCE_NOT_FOUND
    const invalidBriefCases = [
      { label: 'nonexistent', briefId: nonexistentBriefId },
      { label: 'another project', briefId: projA2.briefId },
      { label: 'another owner', briefId: projB.briefId },
    ];

    for (const testCase of invalidBriefCases) {
      const reqCountBefore = db.requirements.length;
      const taskCountBefore = db.tasks.length;
      const chkCountBefore = db.checklist_items.length;

      const badReqRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/requirements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          briefId: testCase.briefId,
          title: `Rejected Req (${testCase.label})`,
          description: 'Must fail brief ownership validation.',
          category: 'functional',
          priority: 'medium',
        }),
      });
      assert.equal(badReqRes.status, 404);
      const badReqBody = (await badReqRes.json()) as any;
      assert.equal(badReqBody.error.code, 'RESOURCE_NOT_FOUND');

      const badTaskRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          briefId: testCase.briefId,
          title: `Rejected Task (${testCase.label})`,
        }),
      });
      assert.equal(badTaskRes.status, 404);
      const badTaskBody = (await badTaskRes.json()) as any;
      assert.equal(badTaskBody.error.code, 'RESOURCE_NOT_FOUND');

      const badChkRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/checklist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          briefId: testCase.briefId,
          label: `Rejected Checklist (${testCase.label})`,
        }),
      });
      assert.equal(badChkRes.status, 404);
      const badChkBody = (await badChkRes.json()) as any;
      assert.equal(badChkBody.error.code, 'RESOURCE_NOT_FOUND');

      assert.equal(db.requirements.length, reqCountBefore);
      assert.equal(db.tasks.length, taskCountBefore);
      assert.equal(db.checklist_items.length, chkCountBefore);
    }

    // 5. Missing briefId preserves existing behavior (brief_id = null)
    const missingReqRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/requirements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        title: 'Req Without Brief',
        description: 'Direct project requirement without briefId.',
        category: 'functional',
        priority: 'low',
      }),
    });
    assert.equal(missingReqRes.status, 201);
    assert.equal(((await missingReqRes.json()) as any).data.brief_id, null);

    // 6. Null briefId: rejected by strict UUID optional schema over HTTP; supported cleanly if passed directly to repo
    const nullHttpTaskRes = await fetch(`${baseUrl}/api/projects/${projA1.projectId}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({
        briefId: null,
        title: 'Task With Null BriefId Over HTTP',
      }),
    });
    assert.equal(nullHttpTaskRes.status, 400);
    assert.equal(((await nullHttpTaskRes.json()) as any).error.code, 'VALIDATION_ERROR');

    // Direct repository spy proving invalid briefId NEVER reaches insert() on requirements/tasks/checklist_items
    let childInsertAttempts = 0;
    let briefLookupQueries = 0;
    const baseClient = createMockSupabaseClient(db, USER_A) as any;
    const spyClient = {
      from(table: string) {
        const builder = baseClient.from(table);
        if (table === 'briefs') {
          briefLookupQueries += 1;
        }
        if (table === 'requirements' || table === 'tasks' || table === 'checklist_items') {
          const origInsert = builder.insert.bind(builder);
          builder.insert = (...args: unknown[]) => {
            childInsertAttempts += 1;
            return origInsert(...args);
          };
        }
        return builder;
      },
    } as any;

    for (const badId of [nonexistentBriefId, projA2.briefId, projB.briefId]) {
      await assert.rejects(
        () =>
          projectRepository.addRequirement(spyClient, USER_A, projA1.projectId, {
            briefId: badId,
            title: 'Blocked Repo Req',
            description: 'Should never hit insert.',
            category: 'functional',
            priority: 'medium',
          }),
        { code: 'RESOURCE_NOT_FOUND', statusCode: 404 }
      );
      await assert.rejects(
        () =>
          projectRepository.addTask(spyClient, USER_A, projA1.projectId, {
            briefId: badId,
            title: 'Blocked Repo Task',
            acceptanceCriteria: [],
            priority: 'medium',
          }),
        { code: 'RESOURCE_NOT_FOUND', statusCode: 404 }
      );
      await assert.rejects(
        () =>
          projectRepository.addChecklistItem(spyClient, USER_A, projA1.projectId, {
            briefId: badId,
            label: 'Blocked Repo Checklist',
            isRequired: true,
          }),
        { code: 'RESOURCE_NOT_FOUND', statusCode: 404 }
      );
    }
    assert.equal(childInsertAttempts, 0);

    // Direct repository calls with briefId: null skip brief lookup and persist brief_id: null
    const briefLookupsBeforeNull = briefLookupQueries;
    const nullRepoReq = await projectRepository.addRequirement(spyClient, USER_A, projA1.projectId, {
      briefId: null as any,
      title: 'Null Brief Repo Req',
      description: 'Direct repo call with explicit null briefId.',
      category: 'functional',
      priority: 'low',
    });
    const nullRepoTask = await projectRepository.addTask(spyClient, USER_A, projA1.projectId, {
      briefId: null as any,
      title: 'Null Brief Repo Task',
      acceptanceCriteria: [],
      priority: 'medium',
    });
    const nullRepoChk = await projectRepository.addChecklistItem(spyClient, USER_A, projA1.projectId, {
      briefId: null as any,
      label: 'Null Brief Repo Checklist',
      isRequired: true,
    });
    assert.equal(nullRepoReq.brief_id, null);
    assert.equal(nullRepoTask.brief_id, null);
    assert.equal(nullRepoChk.brief_id, null);
    assert.equal(briefLookupQueries, briefLookupsBeforeNull);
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
