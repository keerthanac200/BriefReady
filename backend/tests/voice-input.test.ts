import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app';
import { GeminiBriefAiAdapter } from '../src/integrations/ai/gemini.adapter';
import { GeminiVoiceTranscriberClient } from '../src/integrations/ai/voice-transcriber.client';
import { briefService } from '../src/services/brief.service';
import { voiceService } from '../src/services/voice.service';

/**
 * Builds a minimal valid RIFF/WAVE header + PCM bytes for audio upload tests.
 */
function createDummyWavBuffer(payloadBytes = 128): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + payloadBytes, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(payloadBytes, 40);
  return Buffer.concat([header, Buffer.alloc(payloadBytes, 0x01)]);
}

describe('Round 3 Feature 3: Voice-Based Requirement Input', () => {
  let server: Server;
  let baseUrl: string;
  let lastTranscribeCall: any = null;
  let lastAnalyzeCall: any = null;

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    lastTranscribeCall = null;
    lastAnalyzeCall = null;
    const app = createApp();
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

  it('transcribes multipart audio uploads (wav/webm with codecs) and returns a brief-analyze-compatible transcript', async () => {
    voiceService.setTranscriber(
      new GeminiVoiceTranscriberClient({
        apiKey: 'test-key',
        model: 'gemini-3.5-transcribe',
        timeoutMs: 30000,
        client: {
          interactions: {
            create: async (params: any) => {
              lastTranscribeCall = params;
              return {
                output_text:
                  'We need an internal inventory management dashboard with barcode scanning, supplier alerts, and weekly CSV reports.',
              };
            },
          },
        } as any,
      })
    );

    briefService.setAiService(
      new GeminiBriefAiAdapter({
        apiKey: 'test-key',
        service: {
          analyze: async (aiInput: any) => {
            lastAnalyzeCall = aiInput;
            return {
            success: true as const,
            data: {
              meta: {
                analysisId: 'analysis-voice-1',
                analyzedAt: '2026-12-17T06:00:00.000Z',
                modelUsed: 'gemini-3.5-flash-lite',
                verifiedQuoteRate: 1,
              },
              requirements: {
                confirmed: [
                  {
                    id: 'req-1',
                    title: 'Barcode Scanning',
                    description: 'Scan inventory barcodes to update stock counts.',
                    category: 'functional' as const,
                    priority: 'high' as const,
                    evidence: [{ quote: 'barcode scanning', quoteVerified: true }],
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
                  question: 'Which suppliers need automated email alerts?',
                  targetAudience: 'client' as const,
                  priority: 'should_ask' as const,
                  whyAsking: 'Alert recipients were not listed.',
                },
              ],
              projectBrief: {
                title: 'Inventory Management Dashboard',
                executiveSummary:
                  'Internal inventory dashboard supporting barcode scanning, supplier alerts, and CSV reporting.',
                problemStatement: 'Manual inventory tracking lacks barcode scanning and alerts.',
                targetUsers: ['Warehouse operations team'],
                confirmedFacts: ['Automate stock alerts'],
                aiAssumptionsAndSuggestions: [],
                confirmedScope: ['Barcode scanning', 'Supplier alerts', 'Weekly CSV reports'],
                outOfScopeOrDeferred: [],
                constraints: { timeline: null, budget: null, technical: [] },
                openRisks: [],
              },
              deliverablesChecklist: [
                {
                  id: 'del-1',
                  title: 'Inventory Dashboard MVP',
                  description: 'Web dashboard with scanning, alerts, and CSV export.',
                  phase: 'Engineering',
                  basis: 'confirmed_requirement' as const,
                  acceptanceCriteria: ['CSV downloads cleanly'],
                },
              ],
              toolkitRecommendations: [],
              evidenceHighlights: [],
              unverifiedClaimWarnings: [],
              clarityScore: { overallScore: 80, rating: 'clear', summary: 'Clear voice brief.' },
            },
          };
          },
        },
      })
    );

    const wavBytes = createDummyWavBuffer(256);
    const form = new FormData();
    form.append('audio', new Blob([wavBytes], { type: 'audio/webm;codecs=opus' }), 'voice-note.webm');
    form.append('mode', 'smart');
    form.append('languageCodes', 'en-US');
    form.append('durationSeconds', '42');

    const transcribeRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: form,
    });

    assert.equal(transcribeRes.status, 200);
    const transcribeBody = (await transcribeRes.json()) as any;
    assert.equal(transcribeBody.success, true);
    assert.equal(transcribeBody.data.mimeType, 'audio/webm');
    assert.equal(transcribeBody.data.mode, 'smart');
    assert.equal(transcribeBody.data.durationSeconds, 42);
    assert.equal(transcribeBody.data.analysisPayloadTemplate.inputSource, 'voice_transcript');
    assert.deepEqual(transcribeBody.data.analysisPayloadTemplate.voiceMetadata, {
      language: 'en-US',
      durationSeconds: 42,
    });
    assert.ok(transcribeBody.data.transcript.includes('barcode scanning'));
    assert.equal(lastTranscribeCall.store, false);
    assert.equal(lastTranscribeCall.input[0].mime_type, 'audio/webm');

    // Feed transcript directly into existing POST /api/briefs/analyze endpoint
    const analyzeRes = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawRequest: transcribeBody.data.analysisPayloadTemplate.rawRequest,
        additionalContext: transcribeBody.data.analysisPayloadTemplate.additionalContext,
        inputSource: transcribeBody.data.analysisPayloadTemplate.inputSource,
        voiceMetadata: transcribeBody.data.analysisPayloadTemplate.voiceMetadata,
        save: false,
      }),
    });
    assert.equal(analyzeRes.status, 200);
    const analyzeBody = (await analyzeRes.json()) as any;
    assert.equal(analyzeBody.data.analysis.title, 'Inventory Management Dashboard');
    assert.equal(lastAnalyzeCall.inputSource, 'voice_transcript');
    assert.deepEqual(lastAnalyzeCall.voiceMetadata, {
      language: 'en-US',
      durationSeconds: 42,
    });
  });

  it('supports JSON base64 audio payloads for supported formats', async () => {
    voiceService.setTranscriber(
      new GeminiVoiceTranscriberClient({
        apiKey: 'test-key',
        model: 'gemini-3.5-transcribe',
        timeoutMs: 30000,
        client: {
          interactions: {
            create: async () => ({
              output_text: 'Create a booking app for yoga classes with Stripe memberships.',
            }),
          },
        } as any,
      })
    );

    const wavBase64 = createDummyWavBuffer(128).toString('base64');
    const res = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: wavBase64,
        mimeType: 'audio/x-wav',
        mode: 'verbatim',
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.data.mimeType, 'audio/wav');
    assert.equal(body.data.mode, 'verbatim');
    assert.ok(body.data.transcript.includes('yoga classes'));
  });

  it('rejects unsupported audio formats, non-audio disguised files, empty audio, and oversized duration', async () => {
    voiceService.setTranscriber(
      new GeminiVoiceTranscriberClient({
        apiKey: 'test-key',
        model: 'gemini-3.5-transcribe',
        timeoutMs: 30000,
        client: {
          interactions: { create: async () => ({ output_text: 'unused' }) },
        } as any,
      })
    );

    // Unsupported MIME type -> 415 UNSUPPORTED_AUDIO_FORMAT
    const badMimeForm = new FormData();
    badMimeForm.append(
      'audio',
      new Blob([Buffer.from('hello world binary data')], { type: 'application/pdf' }),
      'brief.pdf'
    );
    const badMimeRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: badMimeForm,
    });
    assert.equal(badMimeRes.status, 415);
    const badMimeBody = (await badMimeRes.json()) as any;
    assert.equal(badMimeBody.error.code, 'UNSUPPORTED_AUDIO_FORMAT');

    // Disguised PDF header claiming audio/wav -> 400 INVALID_AUDIO_DATA
    const disguisedForm = new FormData();
    disguisedForm.append(
      'audio',
      new Blob([Buffer.from('%PDF-1.7 fake audio payload')], { type: 'audio/wav' }),
      'fake.wav'
    );
    const disguisedRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: disguisedForm,
    });
    assert.equal(disguisedRes.status, 400);
    const disguisedBody = (await disguisedRes.json()) as any;
    assert.equal(disguisedBody.error.code, 'INVALID_AUDIO_DATA');

    // Empty file -> 400 EMPTY_AUDIO_FILE
    const emptyForm = new FormData();
    emptyForm.append('audio', new Blob([], { type: 'audio/wav' }), 'empty.wav');
    const emptyRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: emptyForm,
    });
    assert.equal(emptyRes.status, 400);
    const emptyBody = (await emptyRes.json()) as any;
    assert.equal(emptyBody.error.code, 'EMPTY_AUDIO_FILE');

    // Exceeds duration limit -> 400 VALIDATION_ERROR
    const durationForm = new FormData();
    durationForm.append('audio', new Blob([createDummyWavBuffer(64)], { type: 'audio/wav' }), 'long.wav');
    durationForm.append('durationSeconds', '9999');
    const durationRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: durationForm,
    });
    assert.equal(durationRes.status, 400);
    const durationBody = (await durationRes.json()) as any;
    assert.equal(durationBody.error.code, 'VALIDATION_ERROR');

    // Exceeds 15 MB file size limit -> 413 AUDIO_FILE_TOO_LARGE
    const oversizedBuf = Buffer.alloc(15 * 1024 * 1024 + 1024, 0x01);
    const oversizedForm = new FormData();
    oversizedForm.append('audio', new Blob([oversizedBuf], { type: 'audio/wav' }), 'huge.wav');
    const oversizedRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: oversizedForm,
    });
    assert.equal(oversizedRes.status, 413);
    const oversizedBody = (await oversizedRes.json()) as any;
    assert.equal(oversizedBody.error.code, 'AUDIO_FILE_TOO_LARGE');
  });

  it('handles empty speech detection and transcription provider failures cleanly', async () => {
    // Empty transcript -> 422 TRANSCRIPTION_EMPTY
    voiceService.setTranscriber(
      new GeminiVoiceTranscriberClient({
        apiKey: 'test-key',
        model: 'gemini-3.5-transcribe',
        timeoutMs: 30000,
        client: {
          interactions: { create: async () => ({ output_text: '   ' }) },
        } as any,
      })
    );

    const silentForm = new FormData();
    silentForm.append('audio', new Blob([createDummyWavBuffer(64)], { type: 'audio/wav' }), 'silent.wav');
    const silentRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: silentForm,
    });
    assert.equal(silentRes.status, 422);
    const silentBody = (await silentRes.json()) as any;
    assert.equal(silentBody.error.code, 'TRANSCRIPTION_EMPTY');

    // Timeout failure -> 504 AI_SERVICE_TIMEOUT
    const timeoutErr = new Error('Request timed out');
    timeoutErr.name = 'TimeoutError';
    voiceService.setTranscriber(
      new GeminiVoiceTranscriberClient({
        apiKey: 'test-key',
        model: 'gemini-3.5-transcribe',
        timeoutMs: 1000,
        client: {
          interactions: {
            create: async () => {
              throw timeoutErr;
            },
          },
        } as any,
      })
    );

    const timeoutForm = new FormData();
    timeoutForm.append('audio', new Blob([createDummyWavBuffer(64)], { type: 'audio/wav' }), 'clip.wav');
    const timeoutRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      body: timeoutForm,
    });
    assert.equal(timeoutRes.status, 504);
    const timeoutBody = (await timeoutRes.json()) as any;
    assert.equal(timeoutBody.error.code, 'AI_SERVICE_TIMEOUT');
  });
});
