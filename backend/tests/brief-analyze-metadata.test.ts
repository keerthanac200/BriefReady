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
  updateBrief,
} from '../src/controllers/brief.controller';
import {
  createProject,
  getProjectById,
  getProjectVersion,
  saveProject,
  updateProject,
} from '../src/controllers/project.controller';
import { GeminiBriefAiAdapter } from '../src/integrations/ai/gemini.adapter';
import { errorHandler } from '../src/middlewares/error.middleware';
import { validateRequest } from '../src/middlewares/validate.middleware';
import {
  analyzeBriefBodySchema,
  briefIdParamSchema,
  briefIntelligenceSchema,
  briefVersionParamSchema,
  updateBriefBodySchema,
} from '../src/schemas/brief.schema';
import {
  createProjectBodySchema,
  getProjectVersionQuerySchema,
  projectIdParamSchema,
  projectVersionParamSchema,
  saveProjectBodySchema,
  updateProjectBodySchema,
} from '../src/schemas/project.schema';
import { briefService } from '../src/services/brief.service';
import {
  createMockDatabase,
  createMockSupabaseClient,
  type MockDatabase,
} from './helpers/mock-supabase';

function makeStubAiAnalysis() {
  return {
    success: true as const,
    data: {
      meta: {
        analysisId: 'analysis-stage2-1',
        analyzedAt: '2026-12-17T09:00:00.000Z',
        modelUsed: 'gemini-3.5-flash-lite',
        verifiedQuoteRate: 1,
      },
      requirements: {
        confirmed: [
          {
            id: 'req-1',
            title: 'User Authentication',
            description: 'Support role-based login for freelancers and clients.',
            category: 'functional' as const,
            priority: 'high' as const,
            evidence: [{ quote: 'role-based login', quoteVerified: true }],
          },
        ],
        unclear: [],
      },
      missingInformation: [],
      vaguenessFlags: [],
      contradictions: [],
      clarificationQuestions: [
        {
          id: 'q-1',
          question: 'Which OAuth providers should be enabled at launch?',
          targetAudience: 'client' as const,
          priority: 'should_ask' as const,
          whyAsking: 'Auth providers were not specified.',
        },
      ],
      projectBrief: {
        title: 'Client Portal MVP',
        executiveSummary: 'Portal with role-based login and milestone tracking.',
        problemStatement: 'Client updates are scattered across email threads.',
        targetUsers: ['Freelancers', 'Clients'],
        confirmedFacts: ['Role-based login required'],
        aiAssumptionsAndSuggestions: [],
        confirmedScope: ['Authentication', 'Milestone tracking'],
        outOfScopeOrDeferred: [],
        constraints: { timeline: null, budget: null, technical: [] },
        openRisks: [],
      },
      deliverablesChecklist: [
        {
          id: 'del-1',
          title: 'Auth & Portal Foundation',
          description: 'Implement role-based login and dashboard.',
          phase: 'Engineering',
          basis: 'confirmed_requirement' as const,
          acceptanceCriteria: ['Users can sign in securely'],
        },
      ],
      toolkitRecommendations: [],
      evidenceHighlights: [],
      unverifiedClaimWarnings: [],
      clarityScore: { overallScore: 84, rating: 'clear', summary: 'Clear project scope.' },
    },
  };
}

describe('Stage 2: Brief Analysis Metadata & 15k Limit Alignment', () => {
  let server: Server;
  let baseUrl: string;
  let capturedAnalyzeInputs: any[] = [];

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    capturedAnalyzeInputs = [];

    const app = createApp();
    briefService.setAiService(
      new GeminiBriefAiAdapter({
        apiKey: 'test-key',
        service: {
          analyze: async (aiInput: any) => {
            capturedAnalyzeInputs.push(aiInput);
            return makeStubAiAnalysis();
          },
        },
      })
    );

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

  it('keeps standard text analysis backward compatible and preserves response format', async () => {
    const res = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Build a client portal with role-based login and milestone tracking for our agency.',
        projectTitle: 'Agency Portal',
        save: false,
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.success, true);
    assert.equal(body.data.saved, false);
    assert.equal(body.data.analysis.title, 'Client Portal MVP');
    assert.equal(body.data.intelligence.meta.analysisId, 'analysis-stage2-1');
    assert.deepEqual(Object.keys(body.data).sort(), ['analysis', 'intelligence', 'saved']);

    assert.equal(capturedAnalyzeInputs.length, 1);
    assert.equal(capturedAnalyzeInputs[0].inputSource, undefined);
    assert.equal(capturedAnalyzeInputs[0].voiceMetadata, undefined);
  });

  it('forwards voice_transcript inputSource and voiceMetadata into @briefready/ai', async () => {
    const res = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Need role-based login and weekly milestone status emails for stakeholders.',
        additionalContext: 'Transcribed from voice requirement input',
        inputSource: 'voice_transcript',
        voiceMetadata: {
          wasTranscriptEdited: true,
          language: 'en-US',
          durationSeconds: 75,
        },
        save: false,
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.success, true);
    assert.equal(capturedAnalyzeInputs.length, 1);
    assert.equal(capturedAnalyzeInputs[0].inputSource, 'voice_transcript');
    assert.deepEqual(capturedAnalyzeInputs[0].voiceMetadata, {
      wasTranscriptEdited: true,
      language: 'en-US',
      durationSeconds: 75,
    });
  });

  it('accepts and forwards cleaned_chat inputSource', async () => {
    const res = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Confirmed requirement: implement role-based login and milestone tracker by Q3.',
        inputSource: 'cleaned_chat',
        save: false,
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.success, true);
    assert.equal(capturedAnalyzeInputs.length, 1);
    assert.equal(capturedAnalyzeInputs[0].inputSource, 'cleaned_chat');
  });

  it('rejects invalid inputSource values with 400 VALIDATION_ERROR', async () => {
    const res = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Build a client portal with role-based login and milestone tracking.',
        inputSource: 'whatsapp_dump',
        save: false,
      }),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(capturedAnalyzeInputs.length, 0);
  });

  it('rejects invalid voiceMetadata values with 400 VALIDATION_ERROR', async () => {
    const badPayloads = [
      {
        rawRequest: 'Build a client portal with role-based login and milestone tracking.',
        inputSource: 'voice_transcript',
        voiceMetadata: { durationSeconds: -5 },
        save: false,
      },
      {
        rawRequest: 'Build a client portal with role-based login and milestone tracking.',
        inputSource: 'voice_transcript',
        voiceMetadata: { durationSeconds: 7201 },
        save: false,
      },
      {
        rawRequest: 'Build a client portal with role-based login and milestone tracking.',
        inputSource: 'voice_transcript',
        voiceMetadata: { language: 'x' },
        save: false,
      },
      {
        rawRequest: 'Build a client portal with role-based login and milestone tracking.',
        inputSource: 'voice_transcript',
        voiceMetadata: { wasTranscriptEdited: 'yes' },
        save: false,
      },
    ];

    for (const payload of badPayloads) {
      const res = await fetch(`${baseUrl}/api/briefs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as any;
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    }

    assert.equal(capturedAnalyzeInputs.length, 0);
  });

  it('rejects rawRequest or combined input exceeding 15,000 characters without truncating', async () => {
    const overLimitRaw = 'a'.repeat(15001);
    const res1 = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: overLimitRaw,
        save: false,
      }),
    });
    assert.equal(res1.status, 400);
    const body1 = (await res1.json()) as any;
    assert.equal(body1.success, false);
    assert.equal(body1.error.code, 'VALIDATION_ERROR');

    // Combined rawRequest + "\n\nAdditional context:\n" (22 chars) + additionalContext > 15000
    const res2 = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'b'.repeat(14500),
        additionalContext: 'c'.repeat(480),
        save: false,
      }),
    });
    assert.equal(res2.status, 400);
    const body2 = (await res2.json()) as any;
    assert.equal(body2.success, false);
    assert.equal(body2.error.code, 'VALIDATION_ERROR');

    assert.equal(capturedAnalyzeInputs.length, 0);
  });

  it('accepts exact 10-char min, 15,000-char raw, and 15,000-char combined boundaries without truncating', async () => {
    // Minimum 10 characters passes; 9 characters fails
    const tooShortRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawRequest: '123456789', save: false }),
    });
    assert.equal(tooShortRes.status, 400);

    const exactMinRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawRequest: '1234567890', save: false }),
    });
    assert.equal(exactMinRes.status, 200);

    // Exact 15,000 rawRequest with whitespace-only additionalContext passes and does not add separator
    const exact15kRaw = 'x'.repeat(15000);
    const exactRawRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: exact15kRaw,
        additionalContext: '   ',
        save: false,
      }),
    });
    assert.equal(exactRawRes.status, 200);
    assert.equal(capturedAnalyzeInputs[1].rawRequest.length, 15000);

    // Combined rawRequest (14500) + "\n\nAdditional context:\n" (22) + additionalContext (478) === 15000 passes
    const exactCombinedRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'b'.repeat(14500),
        additionalContext: 'c'.repeat(478),
        save: false,
      }),
    });
    assert.equal(exactCombinedRes.status, 200);
    assert.equal(capturedAnalyzeInputs[2].rawRequest.length, 15000);
    assert.ok(capturedAnalyzeInputs[2].rawRequest.includes('\n\nAdditional context:\n'));
  });

  it('handles explicit text inputSource and missing or partial voiceMetadata cleanly', async () => {
    const textRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Build an invoicing dashboard with Stripe webhooks and PDF export.',
        inputSource: 'text',
        save: false,
      }),
    });
    assert.equal(textRes.status, 200);
    assert.equal(capturedAnalyzeInputs[0].inputSource, 'text');
    assert.equal(capturedAnalyzeInputs[0].voiceMetadata, undefined);

    const voiceOmittedMetaRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Build an invoicing dashboard with Stripe webhooks and PDF export.',
        inputSource: 'voice_transcript',
        save: false,
      }),
    });
    assert.equal(voiceOmittedMetaRes.status, 200);
    assert.equal(capturedAnalyzeInputs[1].inputSource, 'voice_transcript');
    assert.equal(capturedAnalyzeInputs[1].voiceMetadata, undefined);

    const voicePartialMetaRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: 'Build an invoicing dashboard with Stripe webhooks and PDF export.',
        inputSource: 'voice_transcript',
        voiceMetadata: { wasTranscriptEdited: false },
        save: false,
      }),
    });
    assert.equal(voicePartialMetaRes.status, 200);
    assert.deepEqual(capturedAnalyzeInputs[2].voiceMetadata, { wasTranscriptEdited: false });
  });

  it('maps @briefready/ai error codes consistently in GeminiBriefAiAdapter', async () => {
    const cases: Array<{
      aiCode:
        | 'TIMEOUT'
        | 'RATE_LIMITED'
        | 'SCHEMA_VALIDATION_FAILED'
        | 'INVALID_INPUT'
        | 'MISSING_CONFIG'
        | 'PROVIDER_ERROR';
      statusCodeHint: number;
      expectedStatus: number;
      expectedCode: string;
    }> = [
      { aiCode: 'TIMEOUT', statusCodeHint: 504, expectedStatus: 504, expectedCode: 'AI_SERVICE_TIMEOUT' },
      { aiCode: 'RATE_LIMITED', statusCodeHint: 429, expectedStatus: 429, expectedCode: 'AI_RATE_LIMITED' },
      { aiCode: 'SCHEMA_VALIDATION_FAILED', statusCodeHint: 502, expectedStatus: 502, expectedCode: 'INVALID_AI_RESPONSE' },
      { aiCode: 'INVALID_INPUT', statusCodeHint: 400, expectedStatus: 400, expectedCode: 'VALIDATION_ERROR' },
      { aiCode: 'MISSING_CONFIG', statusCodeHint: 500, expectedStatus: 503, expectedCode: 'AI_CONFIGURATION_ERROR' },
      { aiCode: 'PROVIDER_ERROR', statusCodeHint: 502, expectedStatus: 502, expectedCode: 'AI_SERVICE_ERROR' },
    ];

    for (const tc of cases) {
      briefService.setAiService(
        new GeminiBriefAiAdapter({
          apiKey: 'test-key',
          service: {
            analyze: async () => ({
              success: false,
              error: {
                code: tc.aiCode,
                message: `Simulated ${tc.aiCode}`,
                retryable: tc.aiCode === 'TIMEOUT' || tc.aiCode === 'RATE_LIMITED',
                statusCodeHint: tc.statusCodeHint,
              },
            }),
          },
        })
      );

      const res = await fetch(`${baseUrl}/api/briefs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawRequest: 'Build an invoicing dashboard with Stripe webhooks.',
          save: false,
        }),
      });
      assert.equal(res.status, tc.expectedStatus);
      const body = (await res.json()) as any;
      assert.equal(body.error.code, tc.expectedCode);
    }
  });

  it('rejects malformed intelligence metadata with 400 VALIDATION_ERROR while preserving backward compatibility when omitted', () => {
    const validWithoutIntelligence = analyzeBriefBodySchema.safeParse({
      rawRequest: 'Build a client portal with milestone tracking and invoicing.',
    });
    assert.equal(validWithoutIntelligence.success, true);

    const invalidIntelligence = briefIntelligenceSchema.safeParse({
      meta: {
        analysisId: 'a-1',
        analyzedAt: '2026-12-19T10:00:00.000Z',
        modelUsed: 'gemini-3.5-flash-lite',
        verifiedQuoteRate: 1.5,
      },
      requirements: { confirmed: [], unclear: [] },
      unverifiedClaimWarnings: [],
    });
    assert.equal(invalidIntelligence.success, false);
  });

  it('preserves AI verification metadata end-to-end across save:true, idempotency replay, GET, PATCH, version snapshots, and version retrieval', async () => {
    const USER_A = '11111111-1111-4111-8111-111111111111';
    const db: MockDatabase = createMockDatabase();
    let analyzeCalls = 0;

    const richAiPayload = {
      meta: {
        analysisId: 'analysis-persist-1',
        analyzedAt: '2026-12-19T10:00:00.000Z',
        modelUsed: 'gemini-3.5-flash-lite',
        verifiedQuoteRate: 0.75,
      },
      requirements: {
        confirmed: [
          {
            id: 'req-1',
            title: 'User Authentication',
            description: 'Support role-based login for freelancers and clients.',
            category: 'functional' as const,
            priority: 'high' as const,
            isExplicitlyStated: true,
            evidence: [{ quote: 'role-based login', quoteVerified: true, exactMatch: true, normalizedMatch: true, startIndex: 20, endIndex: 36 }],
          },
        ],
        unclear: [
          {
            id: 'req-2',
            title: 'SSO Support',
            description: 'SAML login was not verified verbatim in the request.',
            ambiguityReason: 'Demoted from confirmed because quote was unverified.',
            assumptionRisk: 'May add scope.',
            demotedFromConfirmed: true,
            evidence: [{ quote: 'SAML SSO login', quoteVerified: false, exactMatch: false, normalizedMatch: false, startIndex: null, endIndex: null }],
            relatedQuestionIds: ['q-1'],
          },
        ],
      },
      missingInformation: [],
      vaguenessFlags: [],
      contradictions: [
        {
          id: 'conf-1',
          conflictType: 'potential_conflict' as const,
          summary: 'Launch timeline tension',
          severity: 'moderate' as const,
          statementA: {
            quote: 'launch in two weeks',
            interpretation: 'Two-week launch target',
            exactMatch: true,
            normalizedMatch: true,
            quoteVerified: true,
            startIndex: 45,
            endIndex: 64,
          },
          statementB: {
            quote: 'wait until Q3 enterprise audit',
            interpretation: 'Deferred enterprise launch',
            exactMatch: false,
            normalizedMatch: false,
            quoteVerified: false,
            startIndex: null,
            endIndex: null,
          },
          resolutionNeeded: 'Confirm launch phase.',
        },
      ],
      clarificationQuestions: [
        {
          id: 'q-1',
          question: 'Which SSO provider is needed?',
          targetAudience: 'client' as const,
          priority: 'must_ask' as const,
          whyAsking: 'SSO requirement was demoted pending verification.',
        },
      ],
      projectBrief: {
        title: 'Client Portal MVP',
        executiveSummary: 'Portal with role-based login, timeline alignment, and deliverable tracking.',
        problemStatement: 'Client updates are scattered across email threads.',
        targetUsers: ['Freelancers', 'Clients'],
        confirmedFacts: ['Role-based login required'],
        aiAssumptionsAndSuggestions: [],
        confirmedScope: ['Authentication', 'Milestone tracking'],
        outOfScopeOrDeferred: [],
        constraints: { timeline: '2 weeks', budget: null, technical: [] },
        openRisks: [],
      },
      deliverablesChecklist: [
        {
          id: 'del-1',
          title: 'Auth & Portal Foundation',
          description: 'Implement role-based login and dashboard.',
          phase: 'Engineering',
          basis: 'confirmed_requirement' as const,
          acceptanceCriteria: ['Users can sign in securely'],
        },
      ],
      toolkitRecommendations: [],
      evidenceHighlights: [
        {
          quote: 'role-based login',
          exactMatch: true,
          normalizedMatch: true,
          quoteVerified: true as const,
          startIndex: 20,
          endIndex: 36,
          tagType: 'confirmed' as const,
          targetId: 'req-1',
          label: 'Confirmed: User Authentication',
        },
      ],
      unverifiedClaimWarnings: [
        {
          sourceId: 'req-2',
          sourceType: 'confirmed_requirement' as const,
          quote: 'SAML SSO login',
          reason: 'Quotation could not be verified verbatim.',
        },
      ],
      clarityScore: { overallScore: 81, rating: 'good', summary: 'Clear scope with one demoted claim.' },
    };

    briefService.setAiService(
      new GeminiBriefAiAdapter({
        apiKey: 'test-key',
        service: {
          analyze: async () => {
            analyzeCalls += 1;
            return { success: true as const, data: richAiPayload };
          },
        },
      })
    );

    const authApp = express();
    authApp.use(express.json({ limit: '1mb' }));
    authApp.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.headers.authorization === 'Bearer token-user-a') {
        req.user = { id: USER_A, email: 'a@example.com' };
        req.supabase = createMockSupabaseClient(db, USER_A);
      }
      next();
    });
    authApp.post('/api/briefs/analyze', validateRequest({ body: analyzeBriefBodySchema }), analyzeBrief);
    authApp.get('/api/projects/:projectId', validateRequest({ params: projectIdParamSchema }), getProjectById);
    authApp.get(
      '/api/projects/:projectId/versions/:version',
      validateRequest({ params: projectVersionParamSchema, query: getProjectVersionQuerySchema }),
      getProjectVersion
    );
    authApp.get('/api/briefs/:briefId', validateRequest({ params: briefIdParamSchema }), getBriefById);
    authApp.patch(
      '/api/briefs/:briefId',
      validateRequest({ params: briefIdParamSchema, body: updateBriefBodySchema }),
      updateBrief
    );
    authApp.get(
      '/api/briefs/:briefId/versions/:version',
      validateRequest({ params: briefVersionParamSchema }),
      getBriefVersion
    );
    authApp.use(errorHandler);

    let authServer!: Server;
    await new Promise<void>((resolve) => {
      authServer = authApp.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = authServer.address();
    assert.ok(addr && typeof addr === 'object');
    const authUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Initial save: true with idempotencyKey persists intelligence
      const savePayload = {
        rawRequest: 'Build a client portal with role-based login and launch in two weeks.',
        projectTitle: 'Verified Metadata Portal',
        save: true,
        idempotencyKey: 'idem-meta-001',
      };
      const firstRes = await fetch(`${authUrl}/api/briefs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify(savePayload),
      });
      assert.equal(firstRes.status, 200);
      const firstBody = (await firstRes.json()) as any;
      assert.equal(analyzeCalls, 1);
      assert.equal(firstBody.data.saved, true);
      assert.equal(firstBody.data.intelligence.meta.verifiedQuoteRate, 0.75);
      assert.equal(firstBody.data.intelligence.unverifiedClaimWarnings.length, 1);
      assert.equal(firstBody.data.intelligence.requirements.unclear[0].demotedFromConfirmed, true);

      const projectId = firstBody.data.projectId as string;
      const briefId = firstBody.data.briefId as string;
      const savedBriefStructured =
        firstBody.data.brief.structuredAnalysis ?? firstBody.data.brief.structured_analysis;
      assert.equal(savedBriefStructured.intelligence.meta.verifiedQuoteRate, 0.75);

      // 2. Idempotency replay skips AI call and restores stored intelligence
      const replayRes = await fetch(`${authUrl}/api/briefs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify(savePayload),
      });
      assert.equal(replayRes.status, 200);
      const replayBody = (await replayRes.json()) as any;
      assert.equal(analyzeCalls, 1);
      assert.equal(replayBody.data.deduplicated, true);
      assert.equal(replayBody.data.intelligence.meta.verifiedQuoteRate, 0.75);
      assert.equal(replayBody.data.intelligence.unverifiedClaimWarnings[0].sourceId, 'req-2');
      assert.equal(replayBody.data.intelligence.requirements.unclear[0].demotedFromConfirmed, true);
      assert.equal(replayBody.data.analysis.intelligence.contradictions[0].statementA.quoteVerified, true);

      // 3. Retrieval via GET /api/projects/:projectId and GET /api/briefs/:briefId retains intelligence
      const projGetRes = await fetch(`${authUrl}/api/projects/${projectId}`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      assert.equal(projGetRes.status, 200);
      const projGetBody = (await projGetRes.json()) as any;
      assert.equal(projGetBody.data.latestBrief.structuredAnalysis.intelligence.meta.verifiedQuoteRate, 0.75);
      assert.equal(projGetBody.data.latestBrief.structured_analysis.intelligence.unverifiedClaimWarnings.length, 1);

      const briefGetRes = await fetch(`${authUrl}/api/briefs/${briefId}`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      assert.equal(briefGetRes.status, 200);
      const briefGetBody = (await briefGetRes.json()) as any;
      assert.equal(briefGetBody.data.structured_analysis.intelligence.requirements.unclear[0].demotedFromConfirmed, true);

      // 4. PATCH /api/briefs/:briefId without intelligence retains prior intelligence across v2 and snapshots
      const patchRes = await fetch(`${authUrl}/api/briefs/${briefId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          expectedVersion: 1,
          summary: 'Updated executive summary while preserving existing AI verification metadata.',
          changeSummary: 'Refine executive summary',
        }),
      });
      assert.equal(patchRes.status, 200);
      const patchBody = (await patchRes.json()) as any;
      assert.equal(patchBody.data.version, 2);
      assert.equal(patchBody.data.structured_analysis.intelligence.meta.verifiedQuoteRate, 0.75);
      assert.equal(patchBody.data.structured_analysis.intelligence.unverifiedClaimWarnings.length, 1);
      assert.equal(patchBody.data.structured_analysis.intelligence.requirements.unclear[0].demotedFromConfirmed, true);

      // 5. Both v1 and v2 version retrievals (brief-level and project-level) retain intelligence in structured_analysis and snapshot
      const v1Res = await fetch(`${authUrl}/api/briefs/${briefId}/versions/1`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      assert.equal(v1Res.status, 200);
      const v1Body = (await v1Res.json()) as any;
      assert.equal(v1Body.data.structured_analysis.intelligence.meta.verifiedQuoteRate, 0.75);
      assert.equal(v1Body.data.snapshot.intelligence.unverifiedClaimWarnings[0].quote, 'SAML SSO login');

      const v2Res = await fetch(`${authUrl}/api/projects/${projectId}/versions/2?briefId=${briefId}`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      assert.equal(v2Res.status, 200);
      const v2Body = (await v2Res.json()) as any;
      assert.equal(v2Body.data.structured_analysis.intelligence.requirements.unclear[0].demotedFromConfirmed, true);
      assert.equal(v2Body.data.snapshot.intelligence.meta.verifiedQuoteRate, 0.75);
    } finally {
      await new Promise<void>((resolve) => authServer.close(() => resolve()));
    }
  });

  it('preserves intelligence when PATCH /api/projects/:projectId attaches the first brief to a briefless project', async () => {
    const USER_A = '11111111-1111-4111-8111-111111111111';
    const db: MockDatabase = createMockDatabase();

    const authApp = express();
    authApp.use(express.json({ limit: '1mb' }));
    authApp.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.headers.authorization === 'Bearer token-user-a') {
        req.user = { id: USER_A, email: 'a@example.com' };
        req.supabase = createMockSupabaseClient(db, USER_A);
      }
      next();
    });
    authApp.post('/api/projects', validateRequest({ body: createProjectBodySchema }), createProject);
    authApp.get('/api/projects/:projectId', validateRequest({ params: projectIdParamSchema }), getProjectById);
    authApp.patch(
      '/api/projects/:projectId',
      validateRequest({ params: projectIdParamSchema, body: updateProjectBodySchema }),
      updateProject
    );
    authApp.get(
      '/api/briefs/:briefId/versions/:version',
      validateRequest({ params: briefVersionParamSchema }),
      getBriefVersion
    );
    authApp.use(errorHandler);

    let authServer!: Server;
    await new Promise<void>((resolve) => {
      authServer = authApp.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = authServer.address();
    assert.ok(addr && typeof addr === 'object');
    const authUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const createRes = await fetch(`${authUrl}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          name: 'Briefless Container',
          clientName: 'Acme Corp',
          projectType: 'Web App',
        }),
      });
      assert.equal(createRes.status, 201);
      const createBody = (await createRes.json()) as any;
      const projectId = createBody.data.id as string;

      const patchRes = await fetch(`${authUrl}/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          rawRequest: 'Build a verified client onboarding portal with audit logs and SSO.',
          structuredAnalysis: {
            title: 'Briefless Attach Portal',
            summary: 'Onboarding portal with verified intelligence metadata.',
            problemStatement: 'Manual onboarding workflows lose client context.',
            targetAudience: 'Operations teams',
            goals: ['Automate onboarding'],
            scope: { inScope: ['Audit logs'], outOfScope: [] },
            requirements: [
              {
                title: 'Audit Logs',
                description: 'Track every permission change.',
                category: 'functional',
                priority: 'high',
              },
            ],
            deliverables: [
              {
                title: 'Audit Module',
                description: 'Audit trail backend and UI.',
                acceptanceCriteria: ['Every change recorded'],
              },
            ],
            checklist: [{ label: 'Confirm retention window', category: 'Compliance', isRequired: true }],
            assumptions: [],
            openQuestions: [],
            risks: [],
            intelligence: {
              meta: {
                analysisId: 'analysis-briefless-attach-1',
                analyzedAt: '2026-12-19T13:30:00.000Z',
                modelUsed: 'gemini-3.5-flash-lite',
                verifiedQuoteRate: 0.85,
              },
              requirements: {
                confirmed: [
                  {
                    id: 'req-1',
                    title: 'Audit Logs',
                    description: 'Track every permission change.',
                    category: 'functional',
                    priority: 'high',
                    isExplicitlyStated: true,
                    evidence: [{ quote: 'audit logs', quoteVerified: true }],
                  },
                ],
                unclear: [
                  {
                    id: 'req-2',
                    title: 'SSO SAML',
                    description: 'SSO requirement demoted due to unverified quote.',
                    ambiguityReason: 'Quote not verified verbatim.',
                    demotedFromConfirmed: true,
                    evidence: [{ quote: 'SAML enterprise login', quoteVerified: false }],
                  },
                ],
              },
              unverifiedClaimWarnings: [
                {
                  sourceId: 'req-2',
                  sourceType: 'confirmed_requirement',
                  quote: 'SAML enterprise login',
                  reason: 'Could not verify quote verbatim.',
                },
              ],
            },
          },
          changeSummary: 'Attach initial brief to briefless project',
        }),
      });
      assert.equal(patchRes.status, 200);
      const patchBody = (await patchRes.json()) as any;
      assert.equal(
        patchBody.data.latestBrief.structuredAnalysis.intelligence.meta.analysisId,
        'analysis-briefless-attach-1'
      );
      assert.equal(patchBody.data.latestBrief.structuredAnalysis.intelligence.meta.verifiedQuoteRate, 0.85);
      assert.equal(
        patchBody.data.latestBrief.structured_analysis.intelligence.requirements.unclear[0]
          .demotedFromConfirmed,
        true
      );
      assert.equal(
        patchBody.data.latestBrief.structuredAnalysis.intelligence.unverifiedClaimWarnings.length,
        1
      );

      const briefId = patchBody.data.latestBrief.id as string;
      const v1Res = await fetch(`${authUrl}/api/briefs/${briefId}/versions/1`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      assert.equal(v1Res.status, 200);
      const v1Body = (await v1Res.json()) as any;
      assert.equal(
        v1Body.data.structured_analysis.intelligence.meta.analysisId,
        'analysis-briefless-attach-1'
      );
      assert.equal(v1Body.data.snapshot.intelligence.meta.verifiedQuoteRate, 0.85);
      assert.equal(
        v1Body.data.snapshot.intelligence.unverifiedClaimWarnings[0].sourceId,
        'req-2'
      );
    } finally {
      await new Promise<void>((resolve) => authServer.close(() => resolve()));
    }
  });

  it('maintains SQL migration 006 parity with JS snapshots for intelligence preservation across save_project_with_brief and update_brief_versioned', async () => {
    const migrationSql = readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/006_preserve_snapshot_intelligence.sql'),
      'utf8'
    );

    assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.save_project_with_brief\(/);
    assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.update_brief_versioned\(/);
    assert.match(migrationSql, /SECURITY INVOKER/);
    const snapshotIntelligenceInjections = migrationSql.match(
      /jsonb_build_object\('intelligence', (?:v_brief|v_updated)\.structured_analysis->'intelligence'\)/g
    );
    assert.equal(snapshotIntelligenceInjections?.length, 3);
    assert.match(migrationSql, /UPDATE public\.brief_versions/);
    assert.match(
      migrationSql,
      /WHERE b\.owner_id = v_owner_id AND b\.idempotency_key = p_idempotency_key/
    );

    // Exercise simulated Migration 006 SQL RPC flow end-to-end through saveProject + updateBrief
    const USER_A = '11111111-1111-4111-8111-111111111111';
    const db: MockDatabase = createMockDatabase();
    const baseClient = createMockSupabaseClient(db, USER_A) as any;

    const buildSqlSnapshot006 = (
      briefRow: Record<string, any>,
      reqs: unknown[],
      tasks: unknown[],
      checklist: unknown[]
    ) => ({
      version: briefRow.version,
      approvalStatus: briefRow.approval_status,
      rawRequest: briefRow.raw_request,
      title: briefRow.title,
      summary: briefRow.summary,
      problemStatement: briefRow.problem_statement,
      targetAudience: briefRow.target_audience,
      goals: briefRow.goals,
      scope: briefRow.scope,
      assumptions: briefRow.assumptions,
      openQuestions: briefRow.open_questions,
      risks: briefRow.risks,
      requirements: reqs,
      deliverables: tasks,
      checklist,
      ...(briefRow.structured_analysis &&
      typeof briefRow.structured_analysis.intelligence === 'object' &&
      briefRow.structured_analysis.intelligence !== null
        ? { intelligence: briefRow.structured_analysis.intelligence }
        : {}),
    });

    const rpcClient = {
      from: baseClient.from.bind(baseClient),
      rpc: async (fnName: string, params: Record<string, any>) => {
        if (fnName === 'save_project_with_brief') {
          const projectRes = await baseClient
            .from('projects')
            .insert({
              owner_id: USER_A,
              name: params.p_project_title,
              client_name: params.p_client_name,
              project_type: params.p_project_type,
              description: params.p_description,
              status: params.p_status,
              source_request_hash: params.p_request_hash,
              idempotency_key: params.p_idempotency_key,
            })
            .select('*')
            .single();
          const project = projectRes.data;

          const briefRes = await baseClient
            .from('briefs')
            .insert({
              project_id: project.id,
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
              raw_request_hash: params.p_brief_hash,
              idempotency_key: params.p_idempotency_key,
              version: 1,
            })
            .select('*')
            .single();
          const brief = briefRes.data;

          await baseClient.from('brief_versions').insert({
            brief_id: brief.id,
            project_id: project.id,
            owner_id: USER_A,
            version: 1,
            change_summary: params.p_change_summary,
            raw_request: brief.raw_request,
            title: brief.title,
            summary: brief.summary,
            problem_statement: brief.problem_statement,
            target_audience: brief.target_audience,
            goals: brief.goals,
            scope: brief.scope,
            assumptions: brief.assumptions,
            open_questions: brief.open_questions,
            risks: brief.risks,
            raw_request_hash: params.p_brief_hash ?? null,
            canonical_hash_version:
              params.p_brief_hash != null ? (params.p_canonical_hash_version ?? 1) : null,
            structured_analysis: brief.structured_analysis,
            snapshot: buildSqlSnapshot006(brief, [], [], []),
            created_by: USER_A,
          });

          return {
            data: { projectId: project.id, briefId: brief.id, deduplicated: false },
            error: null,
          };
        }

        if (fnName === 'update_brief_versioned') {
          const existingRes = await baseClient
            .from('briefs')
            .select('*')
            .eq('id', params.p_brief_id)
            .eq('owner_id', USER_A)
            .single();
          const current = existingRes.data;
          const updRes = await baseClient
            .from('briefs')
            .update({
              version: current.version + 1,
              raw_request_hash: params.p_raw_request_hash ?? current.raw_request_hash ?? null,
              summary: params.p_summary ?? current.summary,
              structured_analysis: params.p_structured_analysis ?? current.structured_analysis,
            })
            .eq('id', current.id)
            .eq('owner_id', USER_A)
            .select('*')
            .single();
          const updated = updRes.data;

          await baseClient.from('brief_versions').insert({
            brief_id: updated.id,
            project_id: updated.project_id,
            owner_id: USER_A,
            version: updated.version,
            change_summary: params.p_change_summary,
            raw_request: updated.raw_request,
            title: updated.title,
            summary: updated.summary,
            problem_statement: updated.problem_statement,
            target_audience: updated.target_audience,
            goals: updated.goals,
            scope: updated.scope,
            assumptions: updated.assumptions,
            open_questions: updated.open_questions,
            risks: updated.risks,
            raw_request_hash: updated.raw_request_hash ?? null,
            canonical_hash_version:
              updated.raw_request_hash != null ? (params.p_canonical_hash_version ?? 1) : null,
            structured_analysis: updated.structured_analysis,
            snapshot: buildSqlSnapshot006(updated, [], [], []),
            created_by: USER_A,
          });

          return {
            data: { briefId: updated.id, version: updated.version },
            error: null,
          };
        }

        throw new Error(`Unexpected RPC ${fnName}`);
      },
    } as any;

    const rpcApp = express();
    rpcApp.use(express.json({ limit: '1mb' }));
    rpcApp.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.headers.authorization === 'Bearer token-user-a') {
        req.user = { id: USER_A, email: 'a@example.com' };
        req.supabase = rpcClient;
      }
      next();
    });
    rpcApp.post('/api/projects/save', validateRequest({ body: saveProjectBodySchema }), saveProject);
    rpcApp.patch(
      '/api/briefs/:briefId',
      validateRequest({ params: briefIdParamSchema, body: updateBriefBodySchema }),
      updateBrief
    );
    rpcApp.get(
      '/api/briefs/:briefId/versions/:version',
      validateRequest({ params: briefVersionParamSchema }),
      getBriefVersion
    );
    rpcApp.use(errorHandler);

    let rpcServer!: Server;
    await new Promise<void>((resolve) => {
      rpcServer = rpcApp.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = rpcServer.address();
    assert.ok(addr && typeof addr === 'object');
    const rpcUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const saveRes = await fetch(`${rpcUrl}/api/projects/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          projectTitle: 'Migration 006 Parity Project',
          rawRequest: 'Build a verified client portal via transactional SQL RPCs.',
          structuredAnalysis: {
            title: 'Migration 006 Portal',
            summary: 'Verifies SQL snapshot intelligence parity with JS fallback.',
            problemStatement: 'SQL RPC snapshots previously omitted intelligence metadata.',
            goals: ['Preserve snapshot intelligence'],
            scope: { inScope: ['Version snapshots'], outOfScope: [] },
            requirements: [],
            deliverables: [],
            checklist: [],
            assumptions: [],
            openQuestions: [],
            risks: [],
            intelligence: {
              meta: {
                analysisId: 'analysis-rpc-006',
                analyzedAt: '2026-12-19T14:00:00.000Z',
                modelUsed: 'gemini-3.5-flash-lite',
                verifiedQuoteRate: 0.9,
              },
              requirements: { confirmed: [], unclear: [] },
              unverifiedClaimWarnings: [
                {
                  sourceId: 'req-rpc-1',
                  sourceType: 'confirmed_requirement',
                  quote: 'unverified RPC claim',
                  reason: 'Flagged by verification layer.',
                },
              ],
            },
          },
        }),
      });
      assert.equal(saveRes.status, 201);
      const saved = (await saveRes.json()) as any;
      const briefId = saved.data.brief.id as string;

      const patchRes = await fetch(`${rpcUrl}/api/briefs/${briefId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-user-a' },
        body: JSON.stringify({
          expectedVersion: 1,
          summary: 'Updated executive summary via update_brief_versioned RPC.',
        }),
      });
      assert.equal(patchRes.status, 200);

      for (const versionNum of [1, 2]) {
        const versionRes = await fetch(`${rpcUrl}/api/briefs/${briefId}/versions/${versionNum}`, {
          headers: { Authorization: 'Bearer token-user-a' },
        });
        assert.equal(versionRes.status, 200);
        const versionBody = (await versionRes.json()) as any;
        assert.equal(
          versionBody.data.structured_analysis.intelligence.meta.analysisId,
          'analysis-rpc-006'
        );
        assert.equal(
          versionBody.data.snapshot.intelligence.meta.analysisId,
          'analysis-rpc-006'
        );
        assert.equal(versionBody.data.snapshot.intelligence.meta.verifiedQuoteRate, 0.9);
        assert.equal(
          versionBody.data.snapshot.intelligence.unverifiedClaimWarnings[0].sourceId,
          'req-rpc-1'
        );
      }
    } finally {
      await new Promise<void>((resolve) => rpcServer.close(() => resolve()));
    }
  });
});
