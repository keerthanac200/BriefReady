import { describe, expect, it, vi } from "vitest";
import type {
  GeminiGenerationResult,
  IGeminiClient,
} from "../src/client/geminiClient";
import { DEFAULT_GEMINI_MODEL } from "../src/config/geminiConfig";
import { BriefComparisonSchema } from "../src/schemas/versionComparisonSchema";
import { BriefAnalysisService } from "../src/services/analyzerService";
import {
  BriefVersionComparisonService,
  compareBriefVersions,
  snapshotFromBriefAnalysis,
} from "../src/services/versionComparisonService";
import {
  VERSION_1_SNAPSHOT,
  VERSION_2_SNAPSHOT,
  VERSION_DIFF_MODEL_RESPONSE,
} from "./fixtures/round3Fixtures";
import { CLEAR_MODEL_RESPONSE, CLEAR_REQUEST_INPUT } from "./fixtures/sampleRequests";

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

describe("BriefVersionComparisonService", () => {
  it("detects added, removed, modified requirements, deadline changes, deliverable changes, constraints, and unchanged items", async () => {
    const client = createMockClient([{ payload: VERSION_DIFF_MODEL_RESPONSE }]);
    const service = new BriefVersionComparisonService(client);

    const res = await service.compareVersions({
      previousVersion: VERSION_1_SNAPSHOT,
      currentVersion: VERSION_2_SNAPSHOT,
      projectTitle: "Clinic Appointment Portal",
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(() => BriefComparisonSchema.parse(res.data)).not.toThrow();
      expect(res.data.meta.hasChanges).toBe(true);
      expect(res.data.meta.shortCircuitedNoDiff).toBe(false);
      expect(res.data.newRequirements).toHaveLength(1);
      expect(res.data.removedRequirements).toHaveLength(1);
      expect(res.data.modifiedRequirements).toHaveLength(1);
      expect(res.data.deadlineChanges[0]?.changeType).toBe("shortened");
      expect(res.data.deliverableChanges).toHaveLength(2);
      expect(res.data.constraintChanges).toHaveLength(2);
      expect(res.data.unchangedRequirements).toHaveLength(1);
      expect(res.data.changeSummary).toContain("Email Magic-Link Login");
    }
  });

  it("short-circuits deterministically without calling Gemini when versions are identical", async () => {
    const client = createMockClient([{ payload: VERSION_DIFF_MODEL_RESPONSE }]);
    const service = new BriefVersionComparisonService(client);

    const res = await service.compareVersions({
      previousVersion: { ...VERSION_1_SNAPSHOT, versionLabel: "v1" },
      currentVersion: { ...VERSION_1_SNAPSHOT, versionLabel: "v2" },
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.meta.hasChanges).toBe(false);
      expect(res.data.meta.shortCircuitedNoDiff).toBe(true);
      expect(res.data.newRequirements).toHaveLength(0);
      expect(res.data.removedRequirements).toHaveLength(0);
      expect(res.data.modifiedRequirements).toHaveLength(0);
      expect(res.data.unchangedRequirements).toHaveLength(3);
      expect(res.data.changeSummary).toContain("No substantive changes");
    }
    expect(client.generateStructuredAnalysis).not.toHaveBeenCalled();
  });

  it("builds a valid BriefVersionSnapshot directly from Round 2 BriefAnalysis output", async () => {
    const client = createMockClient([{ payload: CLEAR_MODEL_RESPONSE }]);
    const analysisService = new BriefAnalysisService(client);
    const analysisRes = await analysisService.analyze(CLEAR_REQUEST_INPUT);

    expect(analysisRes.success).toBe(true);
    if (analysisRes.success) {
      const snapshot = snapshotFromBriefAnalysis(analysisRes.data, {
        versionLabel: "v1",
      });
      expect(snapshot.versionLabel).toBe("v1");
      expect(snapshot.confirmedRequirements).toHaveLength(5);
      expect(snapshot.deadlines[0]?.dateOrTimeframe).toBe("10 weeks from today");
      expect(snapshot.constraints?.budget).toBe("$25,000 fixed budget");
    }
  });

  it("retries once on Zod validation failure and preserves version contradictions", async () => {
    const withContradiction = {
      ...VERSION_DIFF_MODEL_RESPONSE,
      contradictions: [
        {
          id: "VC-1",
          summary: "Offline-only v1 constraint conflicts with live cloud sync in v2.",
          severity: "critical" as const,
          previousStatement: "Must operate 100% offline.",
          currentStatement: "Requires real-time cloud dashboard sync.",
          resolutionNeeded: "Confirm whether delayed sync replaces strict offline mode.",
        },
      ],
    };

    const client = createMockClient([
      { payload: { invalid: true } },
      { payload: withContradiction },
    ]);
    const service = new BriefVersionComparisonService(client);

    const res = await service.compareVersions({
      previousVersion: VERSION_1_SNAPSHOT,
      currentVersion: VERSION_2_SNAPSHOT,
    });

    expect(res.success).toBe(true);
    expect(client.generateStructuredAnalysis).toHaveBeenCalledTimes(2);
    if (res.success) {
      expect(res.data.contradictions).toHaveLength(1);
    }
  });

  it("returns 400 INVALID_INPUT when version snapshots are malformed", async () => {
    const client = createMockClient([{ payload: VERSION_DIFF_MODEL_RESPONSE }]);
    const service = new BriefVersionComparisonService(client);

    const res = await service.compareVersions({
      previousVersion: { title: "" },
      currentVersion: VERSION_2_SNAPSHOT,
    });

    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.code).toBe("INVALID_INPUT");
      expect(res.error.statusCodeHint).toBe(400);
    }
  });

  it("returns 500 MISSING_CONFIG cleanly via compareBriefVersions when key is unset", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await compareBriefVersions(
        {
          previousVersion: VERSION_1_SNAPSHOT,
          currentVersion: VERSION_2_SNAPSHOT,
        },
        {}
      );
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.code).toBe("MISSING_CONFIG");
      }
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});
