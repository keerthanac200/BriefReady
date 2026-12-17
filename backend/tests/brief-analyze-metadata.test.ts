import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app';
import { GeminiBriefAiAdapter } from '../src/integrations/ai/gemini.adapter';
import { briefService } from '../src/services/brief.service';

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

    // Combined rawRequest + "\n\nAdditional context:\n" (21 chars) + additionalContext > 15000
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
});
