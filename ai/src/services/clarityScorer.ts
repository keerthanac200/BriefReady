import type {
  ClarityScore,
  ModelBriefAnalysis,
} from "../schemas/analysisSchema";
import type { EvidenceVerificationResult } from "./evidenceVerifier";

const IMPACT_PENALTY: Record<"blocker" | "high" | "medium" | "low", number> = {
  blocker: 6,
  high: 4,
  medium: 2,
  low: 1,
};

/**
 * Deterministically calculates the supporting clarity score (0-100) in TypeScript
 * from verified requirements, missing information, vagueness flags, and conflicts.
 */
export function calculateClarityScore(
  modelOutput: ModelBriefAnalysis,
  verified: EvidenceVerificationResult
): ClarityScore {
  const confirmedCount = verified.confirmedRequirements.length;
  const unclearCount = verified.unclearRequirements.length;
  const totalReqs = confirmedCount + unclearCount;

  // 1. Goal Specificity (0-20)
  let goalSpecificity = verified.confirmedRequirements.length > 0 ? 16 : 6;
  if (modelOutput.projectBrief.confirmedFacts.length >= 3) {
    goalSpecificity += 4;
  } else if (modelOutput.projectBrief.confirmedFacts.length >= 1) {
    goalSpecificity += 2;
  }
  const goalVagueCount = verified.vaguenessFlags.filter(
    (v) =>
      v.issueType === "buzzword_analogy" ||
      v.issueType === "ambiguous_scope" ||
      v.issueType === "subjective_quality"
  ).length;
  goalSpecificity -= goalVagueCount * 3;
  goalSpecificity -= Math.min(6, unclearCount * 2);
  goalSpecificity = clampScore(goalSpecificity, 0, 20);

  // 2. Functional Completeness (0-20)
  let functionalCompleteness =
    totalReqs === 0
      ? 4
      : Math.round((confirmedCount / totalReqs) * 16) +
        (confirmedCount >= 3 ? 4 : confirmedCount >= 1 ? 2 : 0);
  for (const miss of modelOutput.missingInformation) {
    if (miss.category === "functional" || miss.category === "ux") {
      functionalCompleteness -= IMPACT_PENALTY[miss.impact];
    }
  }
  functionalCompleteness = clampScore(functionalCompleteness, 0, 20);

  // 3. Technical Constraints (0-20)
  const hasTechConstraints =
    modelOutput.projectBrief.constraints.technical.length > 0 ||
    verified.confirmedRequirements.some(
      (r) =>
        r.category === "technical" ||
        r.category === "non_functional" ||
        r.category === "compliance"
    );
  let technicalConstraints = hasTechConstraints ? 18 : 10;
  for (const miss of modelOutput.missingInformation) {
    if (miss.category === "technical" || miss.category === "compliance") {
      technicalConstraints -= IMPACT_PENALTY[miss.impact];
    }
  }
  technicalConstraints = clampScore(technicalConstraints, 0, 20);

  // 4. Delivery Constraints: Timeline & Budget (0-20)
  let deliveryConstraints = 0;
  if (modelOutput.projectBrief.constraints.timeline) {
    deliveryConstraints += 10;
  }
  if (modelOutput.projectBrief.constraints.budget) {
    deliveryConstraints += 10;
  }
  for (const miss of modelOutput.missingInformation) {
    if (
      miss.category === "timeline" ||
      miss.category === "budget" ||
      miss.category === "business"
    ) {
      deliveryConstraints -= IMPACT_PENALTY[miss.impact];
    }
  }
  const unquantifiedConstraints = verified.vaguenessFlags.filter(
    (v) => v.issueType === "unquantified_constraint"
  ).length;
  deliveryConstraints -= unquantifiedConstraints * 3;
  deliveryConstraints = clampScore(deliveryConstraints, 0, 20);

  // 5. Internal Consistency (0-20)
  let internalConsistency = 20;
  for (const conflict of verified.contradictions) {
    if (conflict.conflictType === "logical_contradiction") {
      internalConsistency -=
        conflict.severity === "critical"
          ? 10
          : conflict.severity === "moderate"
            ? 7
            : 4;
    } else {
      internalConsistency -=
        conflict.severity === "critical"
          ? 5
          : conflict.severity === "moderate"
            ? 3
            : 2;
    }
  }
  internalConsistency -= Math.min(4, verified.unverifiedClaimWarnings.length * 2);
  internalConsistency = clampScore(internalConsistency, 0, 20);

  const overallScore =
    goalSpecificity +
    functionalCompleteness +
    technicalConstraints +
    deliveryConstraints +
    internalConsistency;

  const rating = getClarityRating(overallScore);
  const summary = buildClaritySummary(
    rating,
    confirmedCount,
    unclearCount,
    modelOutput.missingInformation.length,
    verified.contradictions.length
  );

  return {
    isSupportingMetric: true,
    overallScore,
    rating,
    summary,
    dimensions: {
      goalSpecificity,
      functionalCompleteness,
      technicalConstraints,
      deliveryConstraints,
      internalConsistency,
    },
  };
}

function getClarityRating(score: number): ClarityScore["rating"] {
  if (score >= 80) return "ready";
  if (score >= 60) return "good";
  if (score >= 40) return "fair";
  return "poor";
}

function buildClaritySummary(
  rating: ClarityScore["rating"],
  confirmedCount: number,
  unclearCount: number,
  missingCount: number,
  conflictCount: number
): string {
  const parts = [
    `${confirmedCount} confirmed requirement(s)`,
    `${unclearCount} unclear item(s)`,
    `${missingCount} missing detail(s)`,
    `${conflictCount} conflict(s) detected`,
  ];
  return `Supporting clarity rating is "${rating}" based on ${parts.join(", ")}.`;
}

function clampScore(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)));
}
