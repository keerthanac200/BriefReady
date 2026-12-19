import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, beforeEach, describe, it } from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  getBriefById,
  getBriefVersion,
  updateBrief,
} from '../src/controllers/brief.controller';
import {
  getProjectById,
  getProjectVersion,
  saveProject,
  updateChecklistItem,
  updateProject,
  updateTask,
} from '../src/controllers/project.controller';
import { errorHandler } from '../src/middlewares/error.middleware';
import { validateRequest } from '../src/middlewares/validate.middleware';
import { briefRepository } from '../src/repositories/brief.repo';
import {
  briefIdParamSchema,
  briefVersionParamSchema,
  updateBriefBodySchema,
} from '../src/schemas/brief.schema';
import {
  checklistItemIdParamSchema,
  getProjectVersionQuerySchema,
  projectIdParamSchema,
  projectVersionParamSchema,
  saveProjectBodySchema,
  taskIdParamSchema,
  updateChecklistItemBodySchema,
  updateProjectBodySchema,
  updateTaskBodySchema,
} from '../src/schemas/project.schema';
import {
  createMockDatabase,
  createMockSupabaseClient,
  type MockDatabase,
} from './helpers/mock-supabase';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

const INITIAL_ANALYSIS = {
  title: 'Progress Safe Portal v1',
  summary: 'Executive summary for client onboarding portal with milestone tracking.',
  problemStatement: 'Onboarding milestones are currently tracked across email.',
  goals: ['Centralize deliverables', 'Track completion'],
  scope: {
    inScope: ['Auth module', 'Reporting dashboard'],
    outOfScope: ['Mobile apps'],
  },
  requirements: [
    {
      title: 'Role-Based Auth',
      description: 'Email/password authentication with owner isolation.',
      category: 'functional' as const,
      priority: 'high' as const,
    },
  ],
  deliverables: [
    {
      title: 'Auth Module',
      description: 'Phase: Engineering',
      acceptanceCriteria: ['Sign in works'],
      estimatedEffort: '1 week',
    },
    {
      title: 'Reporting UI',
      description: 'Phase: Design',
      acceptanceCriteria: ['Charts render'],
      estimatedEffort: '2 weeks',
    },
  ],
  checklist: [
    {
      label: 'Sign NDA',
      category: 'Legal',
      isRequired: true,
    },
    {
      label: 'Share brand assets',
      category: 'Discovery',
      isRequired: true,
    },
  ],
  assumptions: ['Client provides API keys'],
  openQuestions: ['Which SSO provider?'],
  risks: [
    {
      description: 'Asset delays',
      severity: 'medium' as const,
      mitigation: 'Use placeholder tokens',
    },
  ],
};

function createTestServer(db: MockDatabase, rpcMode: 'none' | 'pgrst202' = 'none') {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use((req: Request, _res: Response, next: NextFunction) => {
    const auth = req.headers.authorization;
    const attach = (userId: string, email: string) => {
      req.user = { id: userId, email };
      const client = createMockSupabaseClient(db, userId) as any;
      if (rpcMode === 'pgrst202') {
        client.rpc = async () => ({
          data: null,
          error: {
            code: 'PGRST202',
            message: 'Could not find the function public.update_brief_versioned',
          },
        });
      }
      req.supabase = client;
    };

    if (auth === 'Bearer token-user-a') {
      attach(USER_A, 'a@example.com');
    } else if (auth === 'Bearer token-user-b') {
      attach(USER_B, 'b@example.com');
    }
    next();
  });

  app.post('/api/projects/save', validateRequest({ body: saveProjectBodySchema }), saveProject);
  app.get('/api/projects/:projectId', validateRequest({ params: projectIdParamSchema }), getProjectById);
  app.patch(
    '/api/projects/:projectId',
    validateRequest({ params: projectIdParamSchema, body: updateProjectBodySchema }),
    updateProject
  );
  app.patch(
    '/api/projects/tasks/:taskId',
    validateRequest({ params: taskIdParamSchema, body: updateTaskBodySchema }),
    updateTask
  );
  app.patch(
    '/api/projects/checklist/:itemId',
    validateRequest({ params: checklistItemIdParamSchema, body: updateChecklistItemBodySchema }),
    updateChecklistItem
  );
  app.get(
    '/api/projects/:projectId/versions/:version',
    validateRequest({ params: projectVersionParamSchema, query: getProjectVersionQuerySchema }),
    getProjectVersion
  );

  app.get('/api/briefs/:briefId', validateRequest({ params: briefIdParamSchema }), getBriefById);
  app.patch(
    '/api/briefs/:briefId',
    validateRequest({ params: briefIdParamSchema, body: updateBriefBodySchema }),
    updateBrief
  );
  app.get(
    '/api/briefs/:briefId/versions/:version',
    validateRequest({ params: briefVersionParamSchema }),
    getBriefVersion
  );

  app.use(errorHandler);
  return app;
}

async function seedProjectWithCompletedItems(baseUrl: string) {
  const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-user-a',
    },
    body: JSON.stringify({
      projectTitle: 'Progress Portal',
      projectType: 'Web App',
      rawRequest: 'Build an onboarding portal with Auth Module and Reporting UI.',
      structuredAnalysis: INITIAL_ANALYSIS,
    }),
  });
  assert.equal(saveRes.status, 201);
  const saved = (await saveRes.json()) as any;
  const projectId = saved.data.project.id as string;
  const briefId = saved.data.brief.id as string;
  const authTaskId = saved.data.brief.deliverables[0].id as string;
  const reportingTaskId = saved.data.brief.deliverables[1].id as string;
  const ndaCheckId = saved.data.brief.checklist[0].id as string;
  const brandCheckId = saved.data.brief.checklist[1].id as string;

  // Progress Task 1 ("Auth Module") -> done, critical priority, due_date set
  const taskPatch = await fetch(`${baseUrl}/api/projects/tasks/${authTaskId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-user-a',
    },
    body: JSON.stringify({
      status: 'done',
      priority: 'critical',
      dueDate: '2027-04-01T12:00:00.000Z',
    }),
  });
  assert.equal(taskPatch.status, 200);

  // Progress Task 2 ("Reporting UI") -> in_progress
  const task2Patch = await fetch(`${baseUrl}/api/projects/tasks/${reportingTaskId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-user-a',
    },
    body: JSON.stringify({ status: 'in_progress', priority: 'high' }),
  });
  assert.equal(task2Patch.status, 200);

  // Progress Checklist 1 ("Sign NDA") -> completed
  const checkPatch = await fetch(`${baseUrl}/api/projects/checklist/${ndaCheckId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-user-a',
    },
    body: JSON.stringify({ isCompleted: true }),
  });
  assert.equal(checkPatch.status, 200);

  return { projectId, briefId, authTaskId, reportingTaskId, ndaCheckId, brandCheckId };
}

describe('Phase 2A: Repository JS fallback progress preservation & partial PATCH protection', () => {
  let db: MockDatabase;
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    db = createMockDatabase();
    const app = createTestServer(db, 'none');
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

  it('preserves task/checklist rows and progress on metadata-only project updates', async () => {
    const seeded = await seedProjectWithCompletedItems(baseUrl);

    const patchRes = await fetch(`${baseUrl}/api/projects/${seeded.projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        name: 'Progress Portal Renamed Metadata',
        status: 'completed',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as any;
    assert.equal(patched.data.name, 'Progress Portal Renamed Metadata');
    assert.equal(patched.data.tasks.find((t: any) => t.id === seeded.authTaskId)?.status, 'done');
    assert.equal(
      patched.data.checklist.find((c: any) => c.id === seeded.ndaCheckId)?.is_completed,
      true
    );
  });

  it('keeps omitted collections untouched in PATCH /api/projects/:projectId (structuredAnalysis) and PATCH /api/briefs/:briefId', async () => {
    const seeded = await seedProjectWithCompletedItems(baseUrl);

    // Partial structuredAnalysis omitting `checklist`, `deliverables`, and `requirements`
    const partialStructuredRes = await fetch(`${baseUrl}/api/projects/${seeded.projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        structuredAnalysis: {
          title: 'Updated Brief Title Without Arrays',
          summary: 'Updated executive summary while leaving deliverables and checklist omitted.',
          problemStatement: 'Updated problem statement with sufficient characters.',
        },
      }),
    });
    assert.equal(partialStructuredRes.status, 200);
    const partialBody = (await partialStructuredRes.json()) as any;
    assert.equal(partialBody.data.tasks.length, 2);
    assert.equal(partialBody.data.checklist.length, 2);
    assert.equal(partialBody.data.requirements.length, 1);
    assert.equal(partialBody.data.tasks.find((t: any) => t.id === seeded.authTaskId)?.status, 'done');
    assert.equal(
      partialBody.data.checklist.find((c: any) => c.id === seeded.ndaCheckId)?.is_completed,
      true
    );

    // Supplying ONLY deliverables in PATCH /api/briefs/:briefId leaves checklist untouched
    const partialBriefRes = await fetch(`${baseUrl}/api/briefs/${seeded.briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        deliverables: [
          {
            title: 'Auth Module',
            description: 'Phase: Engineering — updated acceptance',
            acceptanceCriteria: ['Sign in & MFA works'],
          },
          {
            title: 'Reporting UI',
            description: 'Phase: Design',
            acceptanceCriteria: ['Charts render'],
          },
        ],
      }),
    });
    assert.equal(partialBriefRes.status, 200);
    const briefBody = (await partialBriefRes.json()) as any;
    assert.equal(briefBody.data.checklist.length, 2);
    assert.equal(
      briefBody.data.checklist.find((c: any) => c.id === seeded.ndaCheckId)?.is_completed,
      true
    );
    const authTask = briefBody.data.deliverables.find((t: any) => t.id === seeded.authTaskId);
    assert.equal(authTask.status, 'done');
    assert.equal(authTask.priority, 'critical');
    assert.equal(authTask.due_date, '2027-04-01T12:00:00.000Z');
  });

  it('removes all items when an explicit empty array [] is passed for that collection only', async () => {
    const seeded = await seedProjectWithCompletedItems(baseUrl);

    // Clear checklist explicitly via structuredAnalysis: { ..., checklist: [] }, omitting deliverables
    const clearChecklistRes = await fetch(`${baseUrl}/api/projects/${seeded.projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        structuredAnalysis: {
          title: 'Checklist Cleared Explicitly',
          summary: 'Checklist cleared explicitly while deliverables remain omitted and intact.',
          problemStatement: 'Updated problem statement after clearing checklist.',
          checklist: [],
        },
      }),
    });
    assert.equal(clearChecklistRes.status, 200);
    const clearedChecklistBody = (await clearChecklistRes.json()) as any;
    assert.equal(clearedChecklistBody.data.checklist.length, 0);
    assert.equal(clearedChecklistBody.data.tasks.length, 2);
    assert.equal(
      clearedChecklistBody.data.tasks.find((t: any) => t.id === seeded.authTaskId)?.status,
      'done'
    );

    // Clear deliverables explicitly on PATCH /api/briefs/:briefId
    const clearDeliverablesRes = await fetch(`${baseUrl}/api/briefs/${seeded.briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ deliverables: [] }),
    });
    assert.equal(clearDeliverablesRes.status, 200);
    const clearedDelBody = (await clearDeliverablesRes.json()) as any;
    assert.equal(clearedDelBody.data.deliverables.length, 0);
  });

  it('reorders items, edits content, adds new items with defaults, removes deleted items, and keeps version snapshots accurate (exercising in-memory JS repository path)', async () => {
    const seeded = await seedProjectWithCompletedItems(baseUrl);

    const patchRes = await fetch(`${baseUrl}/api/projects/${seeded.projectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        changeSummary: 'Reordered items, edited Auth, removed Brand check, added Deployment',
        structuredAnalysis: {
          ...INITIAL_ANALYSIS,
          deliverables: [
            // Reordered: Reporting UI first (unchanged), Auth Module second (content edited), Deployment API new
            {
              title: 'Reporting UI',
              description: 'Phase: Design',
              acceptanceCriteria: ['Charts render'],
              estimatedEffort: '2 weeks',
            },
            {
              title: 'Auth Module',
              description: 'Phase: Engineering — hardened OAuth + RBAC',
              acceptanceCriteria: ['Sign in works', 'Role guards enforced'],
              estimatedEffort: '10 days',
            },
            {
              title: 'Deployment Pipeline',
              description: 'CI/CD deploy to staging and prod',
              acceptanceCriteria: ['Zero-downtime release'],
              estimatedEffort: '3 days',
            },
          ],
          checklist: [
            // Sign NDA content edited (`category` & `isRequired` changed), Share brand assets removed, Go-Live added
            {
              label: 'Sign NDA',
              category: 'Compliance & Legal',
              isRequired: false,
            },
            {
              label: 'Approve staging deploy',
              category: 'QA & Launch',
              isRequired: true,
            },
          ],
        },
      }),
    });
    assert.equal(patchRes.status, 200);
    const body = (await patchRes.json()) as any;

    const tasks = body.data.tasks as any[];
    const checklist = body.data.checklist as any[];
    assert.equal(tasks.length, 3);
    assert.equal(checklist.length, 2);

    // Existing deliverables keep IDs, status, priority, due_date while updating content
    const reporting = tasks.find((t) => t.title === 'Reporting UI');
    assert.equal(reporting.id, seeded.reportingTaskId);
    assert.equal(reporting.status, 'in_progress');
    assert.equal(reporting.priority, 'high');

    const auth = tasks.find((t) => t.title === 'Auth Module');
    assert.equal(auth.id, seeded.authTaskId);
    assert.equal(auth.status, 'done');
    assert.equal(auth.priority, 'critical');
    assert.equal(auth.due_date, '2027-04-01T12:00:00.000Z');
    assert.equal(auth.description, 'Phase: Engineering — hardened OAuth + RBAC');
    assert.deepEqual(auth.acceptance_criteria, ['Sign in works', 'Role guards enforced']);
    assert.equal(auth.estimated_effort, '10 days');

    // New deliverable gets fresh UUID and defaults
    const deployTask = tasks.find((t) => t.title === 'Deployment Pipeline');
    assert.ok(deployTask.id);
    assert.notEqual(deployTask.id, seeded.authTaskId);
    assert.notEqual(deployTask.id, seeded.reportingTaskId);
    assert.equal(deployTask.status, 'todo');
    assert.equal(deployTask.priority, 'medium');
    assert.equal(deployTask.due_date, null);

    // Existing checklist item keeps ID and is_completed=true despite category/isRequired edits
    const nda = checklist.find((c) => c.label === 'Sign NDA');
    assert.equal(nda.id, seeded.ndaCheckId);
    assert.equal(nda.is_completed, true);
    assert.equal(nda.category, 'Compliance & Legal');
    assert.equal(nda.is_required, false);

    // Removed checklist item is deleted, new item gets default is_completed=false
    assert.equal(
      checklist.some((c) => c.id === seeded.brandCheckId),
      false
    );
    const goLive = checklist.find((c) => c.label === 'Approve staging deploy');
    assert.ok(goLive.id);
    assert.equal(goLive.is_completed, false);

    // v2 snapshot contains resulting DB rows (excluding removed Share brand assets, preserving done/completed)
    const v2Res = await fetch(`${baseUrl}/api/projects/${seeded.projectId}/versions/2`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(v2Res.status, 200);
    const v2Body = (await v2Res.json()) as any;
    assert.equal(v2Body.data.snapshot.deliverables.length, 3);
    assert.equal(
      v2Body.data.snapshot.deliverables.find((t: any) => t.id === seeded.authTaskId)?.status,
      'done'
    );
    assert.equal(v2Body.data.snapshot.checklist.length, 2);
    assert.equal(
      v2Body.data.snapshot.checklist.find((c: any) => c.id === seeded.ndaCheckId)?.is_completed,
      true
    );
  });

  it('preserves progress on renamed items when explicit owned IDs are provided, and resets when omitted', async () => {
    const seeded = await seedProjectWithCompletedItems(baseUrl);

    // 1) Rename WITH explicit IDs -> preserves ID, status, priority, due_date, is_completed
    const withIdRes = await fetch(`${baseUrl}/api/briefs/${seeded.briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        deliverables: [
          {
            id: seeded.authTaskId,
            title: 'Enterprise SSO & Auth',
            description: 'Renamed with ID',
            acceptanceCriteria: ['SSO works'],
          },
        ],
        checklist: [
          {
            id: seeded.ndaCheckId,
            label: 'Execute Mutual NDA',
            category: 'Legal',
            isRequired: true,
          },
        ],
      }),
    });
    assert.equal(withIdRes.status, 200);
    const withIdBody = (await withIdRes.json()) as any;
    assert.equal(withIdBody.data.deliverables[0].id, seeded.authTaskId);
    assert.equal(withIdBody.data.deliverables[0].title, 'Enterprise SSO & Auth');
    assert.equal(withIdBody.data.deliverables[0].status, 'done');
    assert.equal(withIdBody.data.deliverables[0].priority, 'critical');
    assert.equal(withIdBody.data.deliverables[0].due_date, '2027-04-01T12:00:00.000Z');

    assert.equal(withIdBody.data.checklist[0].id, seeded.ndaCheckId);
    assert.equal(withIdBody.data.checklist[0].label, 'Execute Mutual NDA');
    assert.equal(withIdBody.data.checklist[0].is_completed, true);

    // 2) Rename WITHOUT explicit IDs -> treated as removed old row + brand-new row with fresh defaults
    const withoutIdRes = await fetch(`${baseUrl}/api/briefs/${seeded.briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        deliverables: [
          {
            title: 'Unrelated Analytics Engine',
            description: 'Completely different deliverable without ID',
            acceptanceCriteria: [],
          },
        ],
        checklist: [
          {
            label: 'Unrelated Penetration Test',
            category: 'Security',
            isRequired: true,
          },
        ],
      }),
    });
    assert.equal(withoutIdRes.status, 200);
    const withoutIdBody = (await withoutIdRes.json()) as any;
    assert.notEqual(withoutIdBody.data.deliverables[0].id, seeded.authTaskId);
    assert.equal(withoutIdBody.data.deliverables[0].status, 'todo');
    assert.equal(withoutIdBody.data.deliverables[0].priority, 'medium');
    assert.equal(withoutIdBody.data.deliverables[0].due_date, null);

    assert.notEqual(withoutIdBody.data.checklist[0].id, seeded.ndaCheckId);
    assert.equal(withoutIdBody.data.checklist[0].is_completed, false);
  });

  it('prevents foreign or unknown incoming IDs from claiming another owner row or persisting invalid IDs', async () => {
    const seededA = await seedProjectWithCompletedItems(baseUrl);

    // Save a project for USER_B
    const saveBRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({
        projectTitle: 'User B Project',
        rawRequest: 'Private User B project request with deliverable and check.',
        structuredAnalysis: INITIAL_ANALYSIS,
      }),
    });
    assert.equal(saveBRes.status, 201);
    const savedB = (await saveBRes.json()) as any;
    const taskBId = savedB.data.brief.deliverables[0].id as string;
    const checkBId = savedB.data.brief.checklist[0].id as string;

    // USER_B marks their task/check done so we can also confirm their progress/row isn't modified
    await fetch(`${baseUrl}/api/projects/tasks/${taskBId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({ status: 'done' }),
    });
    await fetch(`${baseUrl}/api/projects/checklist/${checkBId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({ isCompleted: true }),
    });

    const unknownUuid = '88888888-8888-4888-8888-888888888888';

    // USER_A attempts to pass USER_B's IDs and an unknown UUID
    const hijackRes = await fetch(`${baseUrl}/api/briefs/${seededA.briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        deliverables: [
          {
            id: taskBId,
            title: 'Attempt Steal Task B',
            description: 'Should become new row for User A',
            acceptanceCriteria: [],
          },
          {
            id: unknownUuid,
            title: 'Auth Module',
            description: 'Phase: Engineering',
            acceptanceCriteria: [],
          },
        ],
        checklist: [
          {
            id: checkBId,
            label: 'Attempt Steal Check B',
            category: 'Legal',
            isRequired: true,
          },
        ],
      }),
    });
    assert.equal(hijackRes.status, 200);
    const hijackBody = (await hijackRes.json()) as any;

    // Foreign IDs are stripped & inserted as fresh todo/false rows, never stealing Auth Module or Task B
    const createdTaskIds = hijackBody.data.deliverables.map((t: any) => t.id);
    assert.equal(createdTaskIds.includes(taskBId), false);
    assert.equal(createdTaskIds.includes(unknownUuid), false);
    assert.equal(createdTaskIds.includes(seededA.authTaskId), false);
    assert.ok(hijackBody.data.deliverables.every((t: any) => t.status === 'todo'));
    assert.equal(hijackBody.data.structured_analysis.deliverables[0].id, undefined);
    assert.equal(hijackBody.data.structured_analysis.deliverables[1].id, undefined);

    const createdCheckIds = hijackBody.data.checklist.map((c: any) => c.id);
    assert.equal(createdCheckIds.includes(checkBId), false);
    assert.equal(hijackBody.data.checklist[0].is_completed, false);
    assert.equal(hijackBody.data.structured_analysis.checklist[0].id, undefined);

    // Verify USER_B's original task and checklist rows remain untouched
    const taskBRow = db.tasks.find((t) => t.id === taskBId);
    const checkBRow = db.checklist_items.find((c) => c.id === checkBId);
    assert.equal(taskBRow?.title, 'Auth Module');
    assert.equal(taskBRow?.status, 'done');
    assert.equal(checkBRow?.label, 'Sign NDA');
    assert.equal(checkBRow?.is_completed, true);
  });

  it('scopes getBriefById child queries to ownerId and reverts brief scalar row cleanly on mid-fallback DB failure', async () => {
    const seeded = await seedProjectWithCompletedItems(baseUrl);

    // Inject an unrelated task on the same brief_id owned by USER_B to verify getBriefById owner scoping
    db.tasks.push({
      id: '99999999-9999-4999-8999-999999999999',
      project_id: seeded.projectId,
      brief_id: seeded.briefId,
      owner_id: USER_B,
      title: 'Cross-owner rogue row',
      description: 'Should be filtered out',
      acceptance_criteria: [],
      priority: 'low',
      status: 'todo',
      due_date: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const supaA = createMockSupabaseClient(db, USER_A) as any;
    const fetched = await briefRepository.getBriefById(supaA, seeded.briefId, USER_A);
    assert.equal(
      fetched.deliverables.some((t) => t.owner_id === USER_B),
      false
    );
    assert.equal(fetched.deliverables.length, 2);

    // Remove the rogue row before failure simulation
    db.tasks = db.tasks.filter((t) => t.owner_id === USER_A);

    // Simulate failure during checklist_items update on JS fallback -> updateBrief MUST reject and revert brief scalar row
    const originalFrom = supaA.from.bind(supaA);
    const failingClient = {
      from(tableName: string) {
        const qb = originalFrom(tableName);
        if (tableName === 'checklist_items') {
          qb.update = () => ({
            eq: () => failingChain(),
          });
          function failingChain(): any {
            return {
              eq: () => failingChain(),
              select: () => ({
                single: async () => ({
                  data: null,
                  error: { code: '23514', message: 'simulated checklist update failure' },
                }),
              }),
            };
          }
        }
        return qb;
      },
    };

    const briefBefore = { ...db.briefs[0] };
    await assert.rejects(
      () =>
        briefRepository.updateBrief(
          failingClient as any,
          seeded.briefId,
          {
            title: 'Should Revert Scalar Brief Title',
            deliverables: INITIAL_ANALYSIS.deliverables,
            checklist: INITIAL_ANALYSIS.checklist,
          },
          USER_A
        ),
      (err: any) => Boolean(err)
    );

    // Failure is NOT reported as success, brief version & title revert cleanly, and no v2 snapshot is created
    assert.equal(db.briefs[0].version, briefBefore.version);
    assert.equal(db.briefs[0].title, briefBefore.title);
    assert.equal(db.brief_versions.length, 1);
  });

  it('forwards sanitized deliverables and checklist (matching p_structured_analysis) to update_brief_versioned RPC on success', async () => {
    const seededA = await seedProjectWithCompletedItems(baseUrl);

    // Seed USER_B to obtain real cross-owner item IDs
    const saveBRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({
        projectTitle: 'User B RPC Isolation Project',
        rawRequest: 'Private User B project request for RPC sanitization test.',
        structuredAnalysis: INITIAL_ANALYSIS,
      }),
    });
    assert.equal(saveBRes.status, 201);
    const savedB = (await saveBRes.json()) as any;
    const taskBId = savedB.data.brief.deliverables[0].id as string;
    const checkBId = savedB.data.brief.checklist[0].id as string;

    const unknownDelUuid = '77777777-7777-4777-8777-777777777777';
    const unknownCheckUuid = '66666666-6666-4666-8666-666666666666';

    const rpcCalls: Array<{ fnName: string; params: Record<string, any> }> = [];
    const baseClientA = createMockSupabaseClient(db, USER_A) as any;
    const rpcSuccessClient = {
      from: baseClientA.from.bind(baseClientA),
      rpc: async (fnName: string, params: Record<string, any>) => {
        rpcCalls.push({ fnName, params });
        const briefRow = db.briefs.find(
          (b) => b.id === params.p_brief_id && b.owner_id === USER_A
        );
        assert.ok(briefRow);
        briefRow.version = briefRow.version + 1;
        briefRow.structured_analysis = params.p_structured_analysis;
        return {
          data: { briefId: briefRow.id, version: briefRow.version },
          error: null,
        };
      },
    };

    // 1) Omitted collections -> p_replace_* false and empty arrays
    const omittedResult = await briefRepository.updateBrief(
      rpcSuccessClient as any,
      seededA.briefId,
      {
        title: 'RPC Omitted Collections Update',
      },
      USER_A
    );
    assert.equal(omittedResult.version, 2);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0]?.fnName, 'update_brief_versioned');
    assert.equal(rpcCalls[0]?.params.p_replace_deliverables, false);
    assert.deepEqual(rpcCalls[0]?.params.p_deliverables, []);
    assert.equal(rpcCalls[0]?.params.p_replace_checklist, false);
    assert.deepEqual(rpcCalls[0]?.params.p_checklist, []);

    // 2) Mixed valid owned IDs + foreign/unknown IDs -> owned IDs kept, foreign/unknown stripped consistently
    const mixedResult = await briefRepository.updateBrief(
      rpcSuccessClient as any,
      seededA.briefId,
      {
        deliverables: [
          {
            id: seededA.authTaskId.toUpperCase(),
            title: 'Owned Deliverable Renamed via RPC',
            description: 'Phase: Engineering',
            acceptanceCriteria: ['Works'],
          },
          {
            id: taskBId,
            title: 'Foreign User B Deliverable ID',
            description: 'Should have id stripped',
            acceptanceCriteria: [],
          },
          {
            id: unknownDelUuid,
            title: 'Unknown Deliverable ID',
            description: 'Should have id stripped',
            acceptanceCriteria: [],
          },
        ],
        checklist: [
          {
            id: seededA.ndaCheckId.toUpperCase(),
            label: 'Owned Checklist Renamed via RPC',
            category: 'Legal',
            isRequired: true,
          },
          {
            id: checkBId,
            label: 'Foreign User B Checklist ID',
            category: 'Legal',
            isRequired: true,
          },
          {
            id: unknownCheckUuid,
            label: 'Unknown Checklist ID',
            category: 'Discovery',
            isRequired: false,
          },
        ],
      },
      USER_A
    );

    assert.equal(mixedResult.version, 3);
    assert.equal(rpcCalls.length, 2);
    const rpcParams = rpcCalls[1]?.params;
    assert.ok(rpcParams);
    assert.equal(rpcCalls[1]?.fnName, 'update_brief_versioned');
    assert.equal(rpcParams.p_replace_deliverables, true);
    assert.equal(rpcParams.p_replace_checklist, true);

    // Consistency with p_structured_analysis
    assert.deepEqual(
      rpcParams.p_deliverables,
      rpcParams.p_structured_analysis.deliverables
    );
    assert.deepEqual(
      rpcParams.p_checklist,
      rpcParams.p_structured_analysis.checklist
    );

    // Valid owned IDs are retained; foreign and unknown IDs are stripped
    assert.equal(rpcParams.p_deliverables.length, 3);
    assert.equal(rpcParams.p_deliverables[0].id, seededA.authTaskId.toUpperCase());
    assert.equal(rpcParams.p_deliverables[1].id, undefined);
    assert.equal(rpcParams.p_deliverables[2].id, undefined);

    assert.equal(rpcParams.p_checklist.length, 3);
    assert.equal(rpcParams.p_checklist[0].id, seededA.ndaCheckId.toUpperCase());
    assert.equal(rpcParams.p_checklist[1].id, undefined);
    assert.equal(rpcParams.p_checklist[2].id, undefined);
  });

  it('preserves other fields on task/checklist PATCH, enforces ownership, and supports idempotent retry', async () => {
    const seeded = await seedProjectWithCompletedItems(baseUrl);

    // 1) Task status-only update preserves title, description, acceptance_criteria, priority, estimated_effort, due_date
    const taskStatusRes = await fetch(`${baseUrl}/api/projects/tasks/${seeded.authTaskId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ status: 'in_progress' }),
    });
    assert.equal(taskStatusRes.status, 200);
    const taskStatusBody = (await taskStatusRes.json()) as any;
    assert.equal(taskStatusBody.data.status, 'in_progress');
    assert.equal(taskStatusBody.data.title, 'Auth Module');
    assert.equal(taskStatusBody.data.description, 'Phase: Engineering');
    assert.deepEqual(taskStatusBody.data.acceptance_criteria, ['Sign in works']);
    assert.equal(taskStatusBody.data.priority, 'critical');
    assert.equal(taskStatusBody.data.estimated_effort, '1 week');
    assert.equal(taskStatusBody.data.due_date, '2027-04-01T12:00:00.000Z');

    // 2) Checklist isCompleted update preserves label, category, is_required (and retries idempotently)
    for (const _attempt of [1, 2]) {
      const checkRes = await fetch(`${baseUrl}/api/projects/checklist/${seeded.ndaCheckId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-user-a',
        },
        body: JSON.stringify({ isCompleted: false }),
      });
      assert.equal(checkRes.status, 200);
      const checkBody = (await checkRes.json()) as any;
      assert.equal(checkBody.data.is_completed, false);
      assert.equal(checkBody.data.label, 'Sign NDA');
      assert.equal(checkBody.data.category, 'Legal');
      assert.equal(checkBody.data.is_required, true);
    }

    // 3) Non-owner cannot PATCH User A's task or checklist item
    const nonOwnerTaskRes = await fetch(`${baseUrl}/api/projects/tasks/${seeded.authTaskId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({ status: 'blocked' }),
    });
    assert.equal(nonOwnerTaskRes.status, 404);

    const nonOwnerCheckRes = await fetch(`${baseUrl}/api/projects/checklist/${seeded.ndaCheckId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-b',
      },
      body: JSON.stringify({ isCompleted: true }),
    });
    assert.equal(nonOwnerCheckRes.status, 404);

    // Verify User A's state remained untouched after cross-owner attempts
    const detailRes = await fetch(`${baseUrl}/api/projects/${seeded.projectId}`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    const detailBody = (await detailRes.json()) as any;
    assert.equal(
      detailBody.data.tasks.find((t: any) => t.id === seeded.authTaskId)?.status,
      'in_progress'
    );
    assert.equal(
      detailBody.data.checklist.find((c: any) => c.id === seeded.ndaCheckId)?.is_completed,
      false
    );
  });

  it('reconciles duplicate-named tasks and checklist items FIFO via HTTP PATCH while handling extra additions cleanly', async () => {
    const saveRes = await fetch(`${baseUrl}/api/projects/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        projectTitle: 'Duplicate FIFO Portal',
        rawRequest: 'Build two API endpoints and two repeated checklist reviews.',
        structuredAnalysis: {
          ...INITIAL_ANALYSIS,
          deliverables: [
            {
              title: 'API Integration',
              description: 'First integration phase',
              acceptanceCriteria: ['Auth webhook works'],
            },
            {
              title: 'API Integration',
              description: 'Second integration phase',
              acceptanceCriteria: ['Billing webhook works'],
            },
          ],
          checklist: [
            { label: 'Security Review', category: 'Backend', isRequired: true },
            { label: 'Security Review', category: 'Frontend', isRequired: true },
          ],
        },
      }),
    });
    assert.equal(saveRes.status, 201);
    const saved = (await saveRes.json()) as any;
    const briefId = saved.data.brief.id as string;
    const task1Id = saved.data.brief.deliverables[0].id as string;
    const task2Id = saved.data.brief.deliverables[1].id as string;
    const check1Id = saved.data.brief.checklist[0].id as string;
    const check2Id = saved.data.brief.checklist[1].id as string;

    // Distinct progress states on the two duplicate-named items
    await fetch(`${baseUrl}/api/projects/tasks/${task1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({ status: 'done', priority: 'critical' }),
    });
    await fetch(`${baseUrl}/api/projects/tasks/${task2Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({ status: 'in_progress', priority: 'high' }),
    });
    await fetch(`${baseUrl}/api/projects/checklist/${check1Id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
      body: JSON.stringify({ isCompleted: true }),
    });

    // Update via PATCH /api/briefs/:briefId with whitespace/case variation + a 3rd same-named item
    const patchRes = await fetch(`${baseUrl}/api/briefs/${briefId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({
        expectedVersion: 1,
        deliverables: [
          {
            title: '  api   integration ',
            description: 'First integration phase updated',
            acceptanceCriteria: ['Auth webhook works'],
          },
          {
            title: 'API Integration',
            description: 'Second integration phase updated',
            acceptanceCriteria: ['Billing webhook works'],
          },
          {
            title: 'API Integration',
            description: 'Third brand-new integration phase',
            acceptanceCriteria: ['Analytics webhook works'],
          },
        ],
        checklist: [
          { label: ' security   review ', category: 'Backend', isRequired: true },
          { label: 'Security Review', category: 'Frontend', isRequired: false },
          { label: 'Security Review', category: 'Infra', isRequired: true },
        ],
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as any;
    assert.equal(patched.data.deliverables.length, 3);
    assert.equal(patched.data.checklist.length, 3);

    const t1 = patched.data.deliverables.find((t: any) => t.id === task1Id);
    const t2 = patched.data.deliverables.find((t: any) => t.id === task2Id);
    const t3 = patched.data.deliverables.find((t: any) => t.id !== task1Id && t.id !== task2Id);
    assert.equal(t1.status, 'done');
    assert.equal(t1.priority, 'critical');
    assert.equal(t2.status, 'in_progress');
    assert.equal(t2.priority, 'high');
    assert.equal(t3.status, 'todo');
    assert.equal(t3.priority, 'medium');

    const c1 = patched.data.checklist.find((c: any) => c.id === check1Id);
    const c2 = patched.data.checklist.find((c: any) => c.id === check2Id);
    const c3 = patched.data.checklist.find((c: any) => c.id !== check1Id && c.id !== check2Id);
    assert.equal(c1.is_completed, true);
    assert.equal(c2.is_completed, false);
    assert.equal(c3.is_completed, false);
  });
});
