import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  structuredBriefPayloadSchema,
  updateBriefBodySchema,
} from '../src/schemas/brief.schema';
import { updateProjectBodySchema } from '../src/schemas/project.schema';
import { AppError } from '../src/utils/app-error';
import {
  reconcileChecklistItems,
  reconcileDeliverables,
  type ReconcilableChecklistRow,
  type ReconcilableTaskRow,
} from '../src/utils/brief-item-reconciler';

const BRIEF_A = '11111111-1111-4111-8111-111111111111';
const BRIEF_B = '22222222-2222-4222-8222-222222222222';
const OWNER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const ID_1 = '00000001-0000-4000-8000-000000000001';
const ID_2 = '00000002-0000-4000-8000-000000000002';
const ID_3 = '00000003-0000-4000-8000-000000000003';
const ID_FOREIGN = '99999999-9999-4999-8999-999999999999';

const BASE_STRUCTURED_BRIEF = {
  title: 'Client Portal Brief',
  summary: 'Executive summary describing the client portal MVP goals and deliverables.',
  problemStatement: 'Clients lack a single place to review briefs and deliverables.',
  goals: ['Launch portal MVP'],
  scope: { inScope: ['Auth', 'Portal'], outOfScope: ['Native apps'] },
  requirements: [],
  deliverables: [
    {
      title: 'Web App',
      description: 'Phase: Engineering',
      acceptanceCriteria: ['Login works'],
      estimatedEffort: '2 weeks',
    },
  ],
  checklist: [
    {
      label: 'Confirm brand guidelines',
      category: 'Discovery',
      isRequired: true,
    },
  ],
  assumptions: [],
  openQuestions: [],
  risks: [],
};

describe('Phase 1 brief schemas: optional item IDs and duplicate-ID rejection', () => {
  it('accepts requests without deliverable or checklist IDs for backward compatibility', () => {
    const parsedBrief = structuredBriefPayloadSchema.safeParse(BASE_STRUCTURED_BRIEF);
    assert.equal(parsedBrief.success, true);

    const parsedProjectPatch = updateProjectBodySchema.safeParse({
      structuredAnalysis: BASE_STRUCTURED_BRIEF,
    });
    assert.equal(parsedProjectPatch.success, true);
  });

  it('accepts valid UUID IDs on deliverables and checklist items', () => {
    const parsed = structuredBriefPayloadSchema.safeParse({
      ...BASE_STRUCTURED_BRIEF,
      deliverables: [
        { ...BASE_STRUCTURED_BRIEF.deliverables[0], id: ID_1 },
        {
          id: ID_2,
          title: 'Admin Console',
          description: 'Internal moderation view',
          acceptanceCriteria: [],
        },
      ],
      checklist: [
        { ...BASE_STRUCTURED_BRIEF.checklist[0], id: ID_3 },
      ],
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.deliverables[0]?.id, ID_1);
      assert.equal(parsed.data.checklist[0]?.id, ID_3);
    }
  });

  it('rejects non-UUID deliverable and checklist IDs', () => {
    const badDeliverable = updateBriefBodySchema.safeParse({
      deliverables: [
        {
          id: 'not-a-uuid',
          title: 'Web App',
          description: 'Phase: Engineering',
          acceptanceCriteria: [],
        },
      ],
    });
    assert.equal(badDeliverable.success, false);

    const badChecklist = updateBriefBodySchema.safeParse({
      checklist: [
        {
          id: '12345',
          label: 'Confirm brand guidelines',
          isRequired: true,
        },
      ],
    });
    assert.equal(badChecklist.success, false);
  });

  it('rejects duplicate IDs within deliverables and within checklist arrays (case-insensitive)', () => {
    const dupDeliverables = structuredBriefPayloadSchema.safeParse({
      ...BASE_STRUCTURED_BRIEF,
      deliverables: [
        { ...BASE_STRUCTURED_BRIEF.deliverables[0], id: ID_1.toLowerCase() },
        {
          id: ID_1.toUpperCase(),
          title: 'Second Deliverable',
          description: 'Another item accidentally reusing ID',
          acceptanceCriteria: [],
        },
      ],
    });
    assert.equal(dupDeliverables.success, false);

    const dupChecklist = updateBriefBodySchema.safeParse({
      checklist: [
        { id: ID_2, label: 'Item A', isRequired: true },
        { id: ID_2, label: 'Item B', isRequired: false },
      ],
    });
    assert.equal(dupChecklist.success, false);
  });
});

describe('Phase 1 brief-item-reconciler: deliverables & checklist items', () => {
  it('matches unchanged deliverables and checklist items without IDs and preserves progress metadata on existing rows', () => {
    const existingTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'API Gateway',
        description: 'Phase: Engineering',
        status: 'done',
        priority: 'high',
        due_date: '2027-02-01T00:00:00.000Z',
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ];
    const existingChecklist: ReconcilableChecklistRow[] = [
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Sign NDA',
        category: 'Legal',
        is_required: true,
        is_completed: true,
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ];

    const taskResult = reconcileDeliverables(
      existingTasks,
      [
        {
          title: '  api   gateway ',
          description: 'PHASE: engineering',
          acceptanceCriteria: ['200 OK'],
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(taskResult.matched.length, 1);
    assert.equal(taskResult.matched[0]?.matchStrategy, 'composite_key');
    assert.equal(taskResult.matched[0]?.existing.id, ID_1);
    assert.equal(taskResult.matched[0]?.existing.status, 'done');
    assert.equal(taskResult.matched[0]?.existing.priority, 'high');
    assert.equal(taskResult.matched[0]?.existing.due_date, '2027-02-01T00:00:00.000Z');
    assert.equal(taskResult.added.length, 0);
    assert.equal(taskResult.removed.length, 0);

    const checklistResult = reconcileChecklistItems(
      existingChecklist,
      [
        {
          label: 'sign nda',
          category: 'legal',
          isRequired: true,
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(checklistResult.matched.length, 1);
    assert.equal(checklistResult.matched[0]?.matchStrategy, 'composite_key');
    assert.equal(checklistResult.matched[0]?.existing.id, ID_2);
    assert.equal(checklistResult.matched[0]?.existing.is_completed, true);
    assert.equal(checklistResult.added.length, 0);
    assert.equal(checklistResult.removed.length, 0);
  });

  it('matches reordered deliverables and checklist items by content rather than array index', () => {
    const existingTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'Task Alpha',
        description: 'First',
        status: 'done',
        created_at: '2026-12-01T00:00:00.000Z',
      },
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'Task Beta',
        description: 'Second',
        status: 'in_progress',
        created_at: '2026-12-02T00:00:00.000Z',
      },
    ];
    const existingChecklist: ReconcilableChecklistRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Check One',
        category: 'Discovery',
        is_completed: true,
        created_at: '2026-12-01T00:00:00.000Z',
      },
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Check Two',
        category: 'Design',
        is_completed: false,
        created_at: '2026-12-02T00:00:00.000Z',
      },
    ];

    const taskResult = reconcileDeliverables(
      existingTasks,
      [
        { title: 'Task Beta', description: 'Second', acceptanceCriteria: [] },
        { title: 'Task Alpha', description: 'First', acceptanceCriteria: [] },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.deepEqual(
      taskResult.matched.map((m) => [m.incoming.title, m.existing.id, m.existing.status]),
      [
        ['Task Beta', ID_2, 'in_progress'],
        ['Task Alpha', ID_1, 'done'],
      ]
    );
    assert.equal(taskResult.added.length, 0);
    assert.equal(taskResult.removed.length, 0);

    const checklistResult = reconcileChecklistItems(
      existingChecklist,
      [
        { label: 'Check Two', category: 'Design', isRequired: true },
        { label: 'Check One', category: 'Discovery', isRequired: true },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.deepEqual(
      checklistResult.matched.map((m) => [m.incoming.label, m.existing.id, m.existing.is_completed]),
      [
        ['Check Two', ID_2, false],
        ['Check One', ID_1, true],
      ]
    );
  });

  it('handles duplicate names deterministically 1-to-1 FIFO without double-matching existing rows', () => {
    const existingTasks: ReconcilableTaskRow[] = [
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'QA Verification',
        description: 'Same description',
        status: 'todo',
        created_at: '2026-12-02T00:00:00.000Z',
      },
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'QA Verification',
        description: 'Same description',
        status: 'done',
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ];

    // Exact 2 -> 3 expansion: first two claim ID_1 (older created_at) and ID_2; 3rd is added
    const expanded = reconcileDeliverables(
      existingTasks,
      [
        { title: 'QA Verification', description: 'Same description', acceptanceCriteria: [] },
        { title: 'QA Verification', description: 'Same description', acceptanceCriteria: [] },
        { title: 'QA Verification', description: 'Same description', acceptanceCriteria: [] },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(expanded.matched.length, 2);
    assert.equal(expanded.matched[0]?.existing.id, ID_1);
    assert.equal(expanded.matched[1]?.existing.id, ID_2);
    assert.equal(expanded.added.length, 1);
    assert.equal(expanded.removed.length, 0);

    // Exact 2 -> 1 contraction: ID_1 is kept, ID_2 is marked removed
    const contracted = reconcileDeliverables(
      existingTasks,
      [{ title: 'QA Verification', description: 'Same description', acceptanceCriteria: [] }],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(contracted.matched.length, 1);
    assert.equal(contracted.matched[0]?.existing.id, ID_1);
    assert.equal(contracted.removed.length, 1);
    assert.equal(contracted.removed[0]?.id, ID_2);
  });

  it('matches items with changed descriptions/categories via primary key after composite matches settle', () => {
    const existingTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'API Integration',
        description: 'SendGrid email',
        status: 'done',
        created_at: '2026-12-01T00:00:00.000Z',
      },
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'API Integration',
        description: 'Stripe billing',
        status: 'in_progress',
        created_at: '2026-12-02T00:00:00.000Z',
      },
    ];

    // Edited Stripe description comes FIRST, unchanged SendGrid comes SECOND.
    // Global Pass 2 must match SendGrid -> ID_1 first so Pass 3 gives Stripe -> ID_2.
    const taskResult = reconcileDeliverables(
      existingTasks,
      [
        { title: 'API Integration', description: 'Stripe billing & webhooks', acceptanceCriteria: [] },
        { title: 'API Integration', description: 'SendGrid email', acceptanceCriteria: [] },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(taskResult.matched.length, 2);
    assert.equal(taskResult.matched[0]?.existing.id, ID_2);
    assert.equal(taskResult.matched[0]?.matchStrategy, 'primary_key');
    assert.equal(taskResult.matched[1]?.existing.id, ID_1);
    assert.equal(taskResult.matched[1]?.matchStrategy, 'composite_key');
    assert.equal(taskResult.added.length, 0);
    assert.equal(taskResult.removed.length, 0);

    const checklistResult = reconcileChecklistItems(
      [
        {
          id: ID_3,
          brief_id: BRIEF_A,
          owner_id: OWNER_A,
          label: 'Security Review',
          category: 'Discovery',
          is_completed: true,
        },
      ],
      [
        {
          label: 'Security Review',
          category: 'QA & Launch',
          isRequired: true,
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(checklistResult.matched.length, 1);
    assert.equal(checklistResult.matched[0]?.existing.id, ID_3);
    assert.equal(checklistResult.matched[0]?.matchStrategy, 'primary_key');
    assert.equal(checklistResult.matched[0]?.existing.is_completed, true);
  });

  it('treats renamed items without IDs as removed + added, and preserves renamed items with valid IDs', () => {
    const existingTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'Legacy Auth Screen',
        description: 'Phase: Design',
        status: 'done',
        priority: 'critical',
        due_date: '2027-04-10T00:00:00.000Z',
      },
    ];
    const existingChecklist: ReconcilableChecklistRow[] = [
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Old Kickoff Task',
        category: 'Discovery',
        is_completed: true,
      },
    ];

    // Without ID: rename must NOT inherit previous completion state (even at index 0)
    const renamedNoIdTask = reconcileDeliverables(
      existingTasks,
      [
        {
          title: 'Enterprise SAML Billing Console',
          description: 'Phase: Design',
          acceptanceCriteria: [],
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(renamedNoIdTask.matched.length, 0);
    assert.equal(renamedNoIdTask.added.length, 1);
    assert.equal(renamedNoIdTask.removed.length, 1);
    assert.equal(renamedNoIdTask.removed[0]?.id, ID_1);

    const renamedNoIdChecklist = reconcileChecklistItems(
      existingChecklist,
      [{ label: 'Completely Different Audit Check', category: 'Discovery', isRequired: true }],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(renamedNoIdChecklist.matched.length, 0);
    assert.equal(renamedNoIdChecklist.added.length, 1);
    assert.equal(renamedNoIdChecklist.removed.length, 1);

    // With explicit ID in same brief/owner scope: matched via ID, progress preserved
    const renamedWithIdTask = reconcileDeliverables(
      existingTasks,
      [
        {
          id: ID_1,
          title: 'Modern OAuth & Passkey Screen',
          description: 'Phase: Design',
          acceptanceCriteria: ['Passkey supported'],
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(renamedWithIdTask.matched.length, 1);
    assert.equal(renamedWithIdTask.matched[0]?.matchStrategy, 'id');
    assert.equal(renamedWithIdTask.matched[0]?.existing.id, ID_1);
    assert.equal(renamedWithIdTask.matched[0]?.existing.status, 'done');
    assert.equal(renamedWithIdTask.matched[0]?.existing.priority, 'critical');
    assert.equal(renamedWithIdTask.matched[0]?.existing.due_date, '2027-04-10T00:00:00.000Z');
    assert.equal(renamedWithIdTask.added.length, 0);
    assert.equal(renamedWithIdTask.removed.length, 0);

    const renamedWithIdChecklist = reconcileChecklistItems(
      existingChecklist,
      [{ id: ID_2, label: 'Updated Kickoff Checklist', category: 'Discovery', isRequired: false }],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(renamedWithIdChecklist.matched.length, 1);
    assert.equal(renamedWithIdChecklist.matched[0]?.matchStrategy, 'id');
    assert.equal(renamedWithIdChecklist.matched[0]?.existing.is_completed, true);
  });

  it('never matches or removes rows from another brief or owner, and strips unknown/foreign IDs from added items', () => {
    const mixedScopeTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'Brief A Task',
        description: 'Owned deliverable',
        status: 'done',
      },
      {
        id: ID_2,
        brief_id: BRIEF_B,
        owner_id: OWNER_A,
        title: 'Brief B Task',
        description: 'Other brief deliverable',
        status: 'done',
      },
      {
        id: ID_3,
        brief_id: BRIEF_A,
        owner_id: OWNER_B,
        title: 'User B Task',
        description: 'Other owner deliverable',
        status: 'done',
      },
      {
        id: ID_FOREIGN,
        brief_id: null,
        owner_id: OWNER_A,
        title: 'Unlinked Task',
        description: 'Legacy project-only task',
        status: 'in_progress',
      },
    ];

    // Attempt to supply ID_2 (Brief B), ID_3 (Owner B), and an unknown ID sharing a title with Brief A's row.
    const result = reconcileDeliverables(
      mixedScopeTasks,
      [
        { id: ID_2, title: 'Attempt Cross-Brief Hijack', description: 'Phase: Eng', acceptanceCriteria: [] },
        { id: ID_3, title: 'Attempt Cross-Owner Hijack', description: 'Phase: Eng', acceptanceCriteria: [] },
        { id: '88888888-8888-4888-8888-888888888888', title: 'Brief A Task', description: 'Owned deliverable', acceptanceCriteria: [] },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(result.matched.length, 0);
    // Only Brief A / Owner A row is eligible for removal; Brief B, Owner B, and brief_id=null are never removed
    assert.deepEqual(
      result.removed.map((r) => r.id),
      [ID_1]
    );
    assert.equal(result.added.length, 3);
    assert.ok(result.added.every((item) => item.id === undefined));
  });

  it('throws 400 VALIDATION_ERROR if duplicate incoming IDs are passed directly to reconcilers', () => {
    assert.throws(
      () =>
        reconcileDeliverables(
          [
            {
              id: ID_1,
              brief_id: BRIEF_A,
              owner_id: OWNER_A,
              title: 'Task',
              description: 'Desc',
            },
          ],
          [
            { id: ID_1, title: 'Task 1', description: 'Desc', acceptanceCriteria: [] },
            { id: ID_1.toUpperCase(), title: 'Task 2', description: 'Desc', acceptanceCriteria: [] },
          ],
          { briefId: BRIEF_A, ownerId: OWNER_A }
        ),
      (err: unknown) => err instanceof AppError && err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
    );

    assert.throws(
      () =>
        reconcileChecklistItems(
          [],
          [
            { id: ID_2, label: 'Check 1', isRequired: true },
            { id: ID_2, label: 'Check 2', isRequired: false },
          ],
          { briefId: BRIEF_A, ownerId: OWNER_A }
        ),
      (err: unknown) => err instanceof AppError && err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
    );
  });

  it('handles mixed valid owned ID and foreign/unknown IDs in the same payload for deliverables and checklist items', () => {
    const existingTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1.toLowerCase(),
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'Owned Deliverable',
        description: 'Original desc',
        status: 'done',
      },
      {
        id: ID_2,
        brief_id: BRIEF_B,
        owner_id: OWNER_A,
        title: 'Other Brief Deliverable',
        description: 'Should not match',
        status: 'done',
      },
    ];

    const taskResult = reconcileDeliverables(
      existingTasks,
      [
        {
          id: ID_1.toUpperCase(),
          title: 'Owned Deliverable Renamed',
          description: 'Updated desc',
          acceptanceCriteria: [],
        },
        {
          id: ID_2,
          title: 'Hijack Brief B Deliverable',
          description: 'Phase: Eng',
          acceptanceCriteria: [],
        },
        {
          id: '77777777-7777-4777-8777-777777777777',
          title: 'Brand New Unknown ID Item',
          description: 'Phase: QA',
          acceptanceCriteria: [],
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(taskResult.matched.length, 1);
    assert.equal(taskResult.matched[0]?.matchStrategy, 'id');
    assert.equal(taskResult.matched[0]?.existing.id, ID_1.toLowerCase());
    assert.equal(taskResult.matched[0]?.existing.status, 'done');
    assert.equal(taskResult.added.length, 2);
    assert.ok(taskResult.added.every((item) => item.id === undefined));
    assert.equal(taskResult.removed.length, 0);

    const existingChecklist: ReconcilableChecklistRow[] = [
      {
        id: ID_1.toLowerCase(),
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Owned Checklist Item',
        category: 'Discovery',
        is_completed: true,
      },
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_B,
        label: 'Other Owner Checklist Item',
        category: 'Discovery',
        is_completed: true,
      },
      {
        id: ID_3,
        brief_id: BRIEF_B,
        owner_id: OWNER_A,
        label: 'Other Brief Checklist Item',
        category: 'Discovery',
        is_completed: true,
      },
    ];

    const checklistResult = reconcileChecklistItems(
      existingChecklist,
      [
        {
          id: ID_1.toUpperCase(),
          label: 'Owned Checklist Renamed',
          category: 'Design',
          isRequired: true,
        },
        {
          id: ID_2,
          label: 'Hijack Owner B Check',
          category: 'Discovery',
          isRequired: true,
        },
        {
          id: ID_3,
          label: 'Hijack Brief B Check',
          category: 'Discovery',
          isRequired: true,
        },
        {
          id: '66666666-6666-4666-8666-666666666666',
          label: 'Owned Checklist Item',
          category: 'Discovery',
          isRequired: true,
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(checklistResult.matched.length, 1);
    assert.equal(checklistResult.matched[0]?.matchStrategy, 'id');
    assert.equal(checklistResult.matched[0]?.existing.id, ID_1.toLowerCase());
    assert.equal(checklistResult.matched[0]?.existing.is_completed, true);
    assert.equal(checklistResult.added.length, 3);
    assert.ok(checklistResult.added.every((item) => item.id === undefined));
    assert.equal(checklistResult.removed.length, 0);
  });

  it('fails closed when existing rows miss owner_id or scope omits briefId/ownerId', () => {
    const rowMissingOwnerTask: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        title: 'Ownerless Task',
        description: 'Should never be matched or removed under explicit scope',
        status: 'done',
      },
    ];
    const rowMissingOwnerChecklist: ReconcilableChecklistRow[] = [
      {
        id: ID_2,
        brief_id: BRIEF_A,
        label: 'Ownerless Check',
        category: 'Discovery',
        is_completed: true,
      },
    ];

    const taskResult = reconcileDeliverables(
      rowMissingOwnerTask,
      [
        {
          id: ID_1,
          title: 'Ownerless Task',
          description: 'Should never be matched or removed under explicit scope',
          acceptanceCriteria: [],
        },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(taskResult.matched.length, 0);
    assert.equal(taskResult.removed.length, 0);
    assert.equal(taskResult.added.length, 1);
    assert.equal(taskResult.added[0]?.id, undefined);

    const checklistResult = reconcileChecklistItems(
      rowMissingOwnerChecklist,
      [{ id: ID_2, label: 'Ownerless Check', category: 'Discovery', isRequired: true }],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(checklistResult.matched.length, 0);
    assert.equal(checklistResult.removed.length, 0);
    assert.equal(checklistResult.added.length, 1);
    assert.equal(checklistResult.added[0]?.id, undefined);

    assert.throws(
      () => reconcileDeliverables(rowMissingOwnerTask, [], { briefId: '', ownerId: OWNER_A }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
    );
    assert.throws(
      () => reconcileChecklistItems(rowMissingOwnerChecklist, [], { briefId: BRIEF_A, ownerId: '  ' }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
    );
  });

  it('handles duplicate checklist names FIFO and enforces global Pass 2 before Pass 3 for checklist items', () => {
    const existingDuplicates: ReconcilableChecklistRow[] = [
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Security Signoff',
        category: 'QA',
        is_completed: false,
        created_at: '2026-12-02T00:00:00.000Z',
      },
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Security Signoff',
        category: 'QA',
        is_completed: true,
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ];

    const expanded = reconcileChecklistItems(
      existingDuplicates,
      [
        { label: 'Security Signoff', category: 'QA', isRequired: true },
        { label: 'Security Signoff', category: 'QA', isRequired: true },
        { label: 'Security Signoff', category: 'QA', isRequired: false },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(expanded.matched.length, 2);
    assert.equal(expanded.matched[0]?.existing.id, ID_1);
    assert.equal(expanded.matched[1]?.existing.id, ID_2);
    assert.equal(expanded.added.length, 1);
    assert.equal(expanded.removed.length, 0);

    // Same label, distinct categories: edited category item appears BEFORE unchanged category item.
    // Global Pass 2 must reserve ID_1 (Legal) before Pass 3 gives ID_2 (Security) to the edited item.
    const passOrderingRows: ReconcilableChecklistRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Compliance Check',
        category: 'Legal',
        is_completed: true,
        created_at: '2026-12-01T00:00:00.000Z',
      },
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        label: 'Compliance Check',
        category: 'Security',
        is_completed: false,
        created_at: '2026-12-02T00:00:00.000Z',
      },
    ];

    const passOrderingResult = reconcileChecklistItems(
      passOrderingRows,
      [
        { label: 'Compliance Check', category: 'Security & SOC2', isRequired: true },
        { label: 'Compliance Check', category: 'Legal', isRequired: true },
      ],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(passOrderingResult.matched.length, 2);
    assert.equal(passOrderingResult.matched[0]?.existing.id, ID_2);
    assert.equal(passOrderingResult.matched[0]?.matchStrategy, 'primary_key');
    assert.equal(passOrderingResult.matched[1]?.existing.id, ID_1);
    assert.equal(passOrderingResult.matched[1]?.matchStrategy, 'composite_key');
    assert.equal(passOrderingResult.added.length, 0);
    assert.equal(passOrderingResult.removed.length, 0);
  });

  it('ignores empty primary keys and avoids delimiter-based composite key collisions', () => {
    const emptyPrimaryTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: '   ',
        description: 'Same Secondary Text',
        status: 'done',
      },
    ];

    const emptyPrimaryResult = reconcileDeliverables(
      emptyPrimaryTasks,
      [{ title: '   ', description: 'Same Secondary Text', acceptanceCriteria: [] }],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );
    assert.equal(emptyPrimaryResult.matched.length, 0);
    assert.equal(emptyPrimaryResult.added.length, 1);
    assert.equal(emptyPrimaryResult.removed.length, 1);

    // Null-byte collision check: ("a\u0000b", "c") must NOT match ("a", "b\u0000c")
    const delimiterTasks: ReconcilableTaskRow[] = [
      {
        id: ID_1,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'a\u0000b',
        description: 'c',
        status: 'done',
      },
      {
        id: ID_2,
        brief_id: BRIEF_A,
        owner_id: OWNER_A,
        title: 'a',
        description: 'different',
        status: 'in_progress',
      },
    ];

    const collisionResult = reconcileDeliverables(
      delimiterTasks,
      [{ title: 'a', description: 'b\u0000c', acceptanceCriteria: [] }],
      { briefId: BRIEF_A, ownerId: OWNER_A }
    );

    assert.equal(collisionResult.matched.length, 1);
    assert.equal(collisionResult.matched[0]?.existing.id, ID_2);
    assert.equal(collisionResult.matched[0]?.matchStrategy, 'primary_key');
    assert.equal(collisionResult.removed.map((r) => r.id).join(','), ID_1);
  });
});
