import { describe, expect, it } from "vitest";
import { calculateClarityScore } from "../src/services/clarityScorer";
import { verifyAnalysisEvidence } from "../src/services/evidenceVerifier";
import {
  CLEAR_MODEL_RESPONSE,
  CLEAR_REQUEST_INPUT,
  CONTRADICTORY_MODEL_RESPONSE,
  CONTRADICTORY_REQUEST_INPUT,
  VAGUE_MODEL_RESPONSE,
  VAGUE_REQUEST_INPUT,
} from "./fixtures/sampleRequests";

describe("calculateClarityScore", () => {
  it("computes deterministic 5-dimensional score summing to overallScore for a clear request", () => {
    const verified = verifyAnalysisEvidence(
      CLEAR_REQUEST_INPUT.rawRequest,
      CLEAR_MODEL_RESPONSE
    );
    const scoreA = calculateClarityScore(CLEAR_MODEL_RESPONSE, verified);
    const scoreB = calculateClarityScore(CLEAR_MODEL_RESPONSE, verified);

    expect(scoreA).toEqual(scoreB);
    expect(scoreA.isSupportingMetric).toBe(true);

    const { dimensions } = scoreA;
    const sum =
      dimensions.goalSpecificity +
      dimensions.functionalCompleteness +
      dimensions.technicalConstraints +
      dimensions.deliveryConstraints +
      dimensions.internalConsistency;

    expect(scoreA.overallScore).toBe(sum);
    expect(scoreA.rating).toBe("ready");
    expect(dimensions.deliveryConstraints).toBe(20);
  });

  it("scores vague requests significantly lower than clear requests", () => {
    const clearVerified = verifyAnalysisEvidence(
      CLEAR_REQUEST_INPUT.rawRequest,
      CLEAR_MODEL_RESPONSE
    );
    const vagueVerified = verifyAnalysisEvidence(
      VAGUE_REQUEST_INPUT.rawRequest,
      VAGUE_MODEL_RESPONSE
    );

    const clearScore = calculateClarityScore(CLEAR_MODEL_RESPONSE, clearVerified);
    const vagueScore = calculateClarityScore(VAGUE_MODEL_RESPONSE, vagueVerified);

    expect(vagueScore.overallScore).toBeLessThan(clearScore.overallScore);
    expect(vagueScore.dimensions.goalSpecificity).toBeLessThan(
      clearScore.dimensions.goalSpecificity
    );
    expect(vagueScore.dimensions.deliveryConstraints).toBe(0);
  });

  it("penalizes internalConsistency more heavily for logical contradictions than potential conflicts", () => {
    const verified = verifyAnalysisEvidence(
      CONTRADICTORY_REQUEST_INPUT.rawRequest,
      CONTRADICTORY_MODEL_RESPONSE
    );
    const score = calculateClarityScore(
      CONTRADICTORY_MODEL_RESPONSE,
      verified
    );

    expect(score.dimensions.internalConsistency).toBeLessThan(10);
  });
});
