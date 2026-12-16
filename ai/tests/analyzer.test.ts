import { describe, expect, it, vi } from "vitest";
import type {
  GeminiGenerationResult,
  IGeminiClient,
} from "../src/client/geminiClient";
import {
  DEFAULT_GEMINI_MODEL,
  resolveGeminiConfig,
} from "../src/config/geminiConfig";
import { BriefAnalysisSchema } from "../src/schemas/analysisSchema";
import {
  analyzeBriefRequest,
  BriefAnalysisService,
} from "../src/services/analyzerService";
import {
  CLEAR_MODEL_RESPONSE,
  CLEAR_REQUEST_INPUT,
  CONTRADICTORY_MODEL_RESPONSE,
  CONTRADICTORY_REQUEST_INPUT,
  INCOMPLETE_MODEL_RESPONSE,
  INCOMPLETE_REQUEST_INPUT,
  VAGUE_MODEL_RESPONSE,
  VAGUE_REQUEST_INPUT,
} from "./fixtures/sampleRequests";

function createMockGeminiClient(
  responses: GeminiGenerationResult[],
  model = DEFAULT_GEMINI_MODEL
): IGeminiClient {
  let callIndex = 0;
  return {
    model,
    generateStructuredAnalysis: vi.fn(async () => {
      const next = responses[Math.min(callIndex, responses.length - 1)]!;
      callIndex += 1;
      return next;
    }),
  };
}

describe("resolveGeminiConfig", () => {
  it("throws MISSING_CONFIG when GEMINI_API_KEY is not provided", () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      expect(() => resolveGeminiConfig({})).toThrowError(
        /Missing Gemini API credentials/
      );
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });

  it("uses GEMINI_MODEL from environment when no explicit override is passed", () => {
    const prevModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_MODEL = "gemini-3.1-flash-lite";
    try {
      const resolved = resolveGeminiConfig({ apiKey: "test-key" });
      expect(resolved.model).toBe("gemini-3.1-flash-lite");
    } finally {
      if (prevModel !== undefined) {
        process.env.GEMINI_MODEL = prevModel;
      } else {
        delete process.env.GEMINI_MODEL;
      }
    }
  });

  it("defaults to affordable Gemini Flash-Lite model when GEMINI_MODEL is unset", () => {
    const prevModel = process.env.GEMINI_MODEL;
    delete process.env.GEMINI_MODEL;
    try {
      const resolved = resolveGeminiConfig({ apiKey: "test-key" });
      expect(resolved.model).toBe(DEFAULT_GEMINI_MODEL);
    } finally {
      if (prevModel !== undefined) {
        process.env.GEMINI_MODEL = prevModel;
      }
    }
  });
});

describe("analyzeBriefRequest with missing key", () => {
  it("returns serialized 500 MISSING_CONFIG error cleanly when GEMINI_API_KEY is absent", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const result = await analyzeBriefRequest(CLEAR_REQUEST_INPUT, {});
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.code).toBe("MISSING_CONFIG");
        expect(result.error.statusCodeHint).toBe(500);
      }
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });
});

describe("BriefAnalysisService", () => {
  it("rejects empty or too-short requests with 400 INVALID_INPUT without calling Gemini", async () => {
    const client = createMockGeminiClient([{ payload: CLEAR_MODEL_RESPONSE }]);
    const service = new BriefAnalysisService(client);

    const result = await service.analyze({ rawRequest: "too short" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.code).toBe("INVALID_INPUT");
      expect(result.error.statusCodeHint).toBe(400);
      expect(result.error.retryable).toBe(false);
    }
    expect(client.generateStructuredAnalysis).not.toHaveBeenCalled();
  });

  it("analyzes a VAGUE request: detects buzzwords, missing info, and produces a low supporting clarity score", async () => {
    const client = createMockGeminiClient([{ payload: VAGUE_MODEL_RESPONSE }]);
    const service = new BriefAnalysisService(client);

    const result = await service.analyze(VAGUE_REQUEST_INPUT);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(() => BriefAnalysisSchema.parse(result.data)).not.toThrow();
      expect(result.data.vaguenessFlags.length).toBeGreaterThanOrEqual(3);
      expect(result.data.missingInformation.length).toBeGreaterThanOrEqual(2);
      expect(
        result.data.projectBrief.aiAssumptionsAndSuggestions.length
      ).toBeGreaterThan(0);
      expect(result.data.clarityScore.isSupportingMetric).toBe(true);
      expect(result.data.clarityScore.overallScore).toBeLessThan(60);
    }
  });

  it("analyzes an INCOMPLETE request: extracts confirmed core requirements and highlights missing gaps", async () => {
    const client = createMockGeminiClient([
      { payload: INCOMPLETE_MODEL_RESPONSE },
    ]);
    const service = new BriefAnalysisService(client);

    const result = await service.analyze(INCOMPLETE_REQUEST_INPUT);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.requirements.confirmed).toHaveLength(2);
      expect(result.data.missingInformation.length).toBeGreaterThanOrEqual(3);
      expect(result.data.clarificationQuestions.length).toBeGreaterThanOrEqual(
        2
      );
      expect(result.data.meta.verifiedQuoteRate).toBe(1);
    }
  });

  it("analyzes a CONTRADICTORY request: separates logical_contradiction from potential_conflict", async () => {
    const client = createMockGeminiClient([
      { payload: CONTRADICTORY_MODEL_RESPONSE },
    ]);
    const service = new BriefAnalysisService(client);

    const result = await service.analyze(CONTRADICTORY_REQUEST_INPUT);

    expect(result.success).toBe(true);
    if (result.success) {
      const logical = result.data.contradictions.filter(
        (c) => c.conflictType === "logical_contradiction"
      );
      const potential = result.data.contradictions.filter(
        (c) => c.conflictType === "potential_conflict"
      );
      expect(logical).toHaveLength(1);
      expect(potential).toHaveLength(1);
      expect(result.data.deliverablesChecklist[0]?.basis).toBe(
        "ai_suggestion_pending_confirmation"
      );
    }
  });

  it("analyzes a CLEAR request: computes high deterministic clarity score and preserves tokenUsage", async () => {
    const client = createMockGeminiClient([
      {
        payload: CLEAR_MODEL_RESPONSE,
        tokenUsage: {
          promptTokens: 320,
          outputTokens: 540,
          totalTokens: 860,
        },
      },
    ]);
    const service = new BriefAnalysisService(client);

    const result = await service.analyze(CLEAR_REQUEST_INPUT);

    expect(result.success).toBe(true);
    if (result.success) {
      const { dimensions, overallScore, rating } = result.data.clarityScore;
      const sum =
        dimensions.goalSpecificity +
        dimensions.functionalCompleteness +
        dimensions.technicalConstraints +
        dimensions.deliveryConstraints +
        dimensions.internalConsistency;

      expect(overallScore).toBe(sum);
      expect(overallScore).toBeGreaterThanOrEqual(80);
      expect(rating).toBe("ready");
      expect(result.data.requirements.confirmed).toHaveLength(5);
      expect(result.data.toolkitRecommendations[0]?.suggestionNotice).toBe(
        "AI recommendation — confirm with client/team"
      );
      expect(result.data.meta.tokenUsage).toEqual({
        promptTokens: 320,
        outputTokens: 540,
        totalTokens: 860,
      });
    }
  });

  it("retries once and succeeds when initial model payload fails Zod validation", async () => {
    const invalidPayload = { requirements: { confirmed: "not-an-array" } };
    const client = createMockGeminiClient([
      {
        payload: invalidPayload,
        tokenUsage: { promptTokens: 100, outputTokens: 20, totalTokens: 120 },
      },
      {
        payload: CLEAR_MODEL_RESPONSE,
        tokenUsage: { promptTokens: 200, outputTokens: 500, totalTokens: 700 },
      },
    ]);
    const service = new BriefAnalysisService(client);

    const result = await service.analyze(CLEAR_REQUEST_INPUT);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.meta.tokenUsage).toEqual({
        promptTokens: 300,
        outputTokens: 520,
        totalTokens: 820,
      });
    }
    expect(client.generateStructuredAnalysis).toHaveBeenCalledTimes(2);
  });

  it("returns 502 SCHEMA_VALIDATION_FAILED if both attempts fail Zod validation", async () => {
    const invalidPayload = { broken: true };
    const client = createMockGeminiClient([
      { payload: invalidPayload },
      { payload: invalidPayload },
    ]);
    const service = new BriefAnalysisService(client);

    const result = await service.analyze(CLEAR_REQUEST_INPUT);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.code).toBe("SCHEMA_VALIDATION_FAILED");
      expect(result.error.statusCodeHint).toBe(502);
      expect(result.error.retryable).toBe(true);
    }
    expect(client.generateStructuredAnalysis).toHaveBeenCalledTimes(2);
  });
});
