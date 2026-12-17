import { describe, expect, it, vi } from "vitest";
import type {
  GeminiGenerationResult,
  IGeminiClient,
} from "../src/client/geminiClient";
import { DEFAULT_GEMINI_MODEL } from "../src/config/geminiConfig";
import { BriefAnalysisSchema } from "../src/schemas/analysisSchema";
import { BriefAnalysisService } from "../src/services/analyzerService";
import {
  VOICE_INFORMAL_INPUT,
  VOICE_INFORMAL_MODEL_RESPONSE,
} from "./fixtures/round3Fixtures";
import {
  CLEAR_MODEL_RESPONSE,
  CLEAR_REQUEST_INPUT,
  INCOMPLETE_MODEL_RESPONSE,
  INCOMPLETE_REQUEST_INPUT,
} from "./fixtures/sampleRequests";

function createMockClient(
  responses: GeminiGenerationResult[],
  model = DEFAULT_GEMINI_MODEL
): IGeminiClient {
  let idx = 0;
  return {
    model,
    generateStructuredAnalysis: vi.fn(async () => {
      const next = responses[Math.min(idx, responses.length - 1)]!;
      idx += 1;
      return next;
    }),
  };
}

describe("Voice-Based Requirement Input (reusing BriefAnalysisService)", () => {
  it("processes informal spoken requirements with filler words and returns verified BriefAnalysis", async () => {
    const client = createMockClient([
      { payload: VOICE_INFORMAL_MODEL_RESPONSE },
    ]);
    const service = new BriefAnalysisService(client);

    const res = await service.analyze(VOICE_INFORMAL_INPUT);

    expect(res.success).toBe(true);
    if (res.success) {
      expect(() => BriefAnalysisSchema.parse(res.data)).not.toThrow();
      expect(res.data.requirements.confirmed).toHaveLength(2);
      expect(res.data.requirements.unclear).toHaveLength(1);
      expect(res.data.missingInformation).toHaveLength(1);
      expect(res.data.clarificationQuestions).toHaveLength(1);
      expect(res.data.meta.verifiedQuoteRate).toBe(1);
    }

    const promptArg = vi.mocked(client.generateStructuredAnalysis).mock
      .calls[0]?.[0];
    expect(promptArg?.userPrompt).toContain("<input_source>");
    expect(promptArg?.userPrompt).toContain("Spoken voice transcript");
    expect(promptArg?.userPrompt).toContain("User Reviewed & Edited Transcript: Yes");
  });

  it("reuses standard analysis pipeline for clear spoken requirements and technical terminology", async () => {
    const client = createMockClient([{ payload: CLEAR_MODEL_RESPONSE }]);
    const service = new BriefAnalysisService(client);

    const res = await service.analyze({
      ...CLEAR_REQUEST_INPUT,
      inputSource: "voice_transcript",
      voiceMetadata: {
        wasTranscriptEdited: false,
        language: "en-US",
      },
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.clarityScore.overallScore).toBeGreaterThanOrEqual(80);
      expect(res.data.requirements.confirmed).toHaveLength(5);
    }
  });

  it("handles incomplete spoken requirements without fabricating missing details", async () => {
    const client = createMockClient([{ payload: INCOMPLETE_MODEL_RESPONSE }]);
    const service = new BriefAnalysisService(client);

    const res = await service.analyze({
      ...INCOMPLETE_REQUEST_INPUT,
      inputSource: "voice_transcript",
      voiceMetadata: { wasTranscriptEdited: true },
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.missingInformation.length).toBeGreaterThanOrEqual(3);
      expect(res.data.projectBrief.constraints.timeline).toBeNull();
      expect(res.data.projectBrief.constraints.budget).toBeNull();
    }
  });

  it("omits <input_source> tag for standard text requests to preserve Round 2 prompt parity", async () => {
    const client = createMockClient([{ payload: CLEAR_MODEL_RESPONSE }]);
    const service = new BriefAnalysisService(client);

    await service.analyze(CLEAR_REQUEST_INPUT);

    const promptArg = vi.mocked(client.generateStructuredAnalysis).mock
      .calls[0]?.[0];
    expect(promptArg?.userPrompt).not.toContain("<input_source>");
  });
});
