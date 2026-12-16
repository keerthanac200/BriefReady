const { createBriefAnalysisService } = require("../dist/index.js");

const SAMPLE_CLIENT_REQUEST =
  "We need a simple fitness app like Uber for personal trainers. Should launch next month, no login hassle, users should save their workout history and pay trainers in-app, maybe add AI coaching too, tight budget.";

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error(
      "GEMINI_API_KEY is not set in the environment. Configure it locally before running live smoke tests."
    );
    process.exit(1);
  }

  const service = createBriefAnalysisService({
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL,
  });

  const result = await service.analyze({
    rawRequest: SAMPLE_CLIENT_REQUEST,
    projectContext: {
      domain: "Fitness Marketplace",
      requesterRole: "Founder",
    },
  });

  if (!result.success) {
    console.error(JSON.stringify(result, null, 2));
    process.exit(1);
  }

  const { data } = result;
  const usage = data.meta.tokenUsage;

  // Estimate cost for gemini-3.5-flash-lite standard paid tier ($0.30/1M input, $2.50/1M output)
  const estimatedCostUsd =
    usage && data.meta.modelUsed.includes("3.5-flash-lite")
      ? Number(
          (
            (usage.promptTokens / 1_000_000) * 0.3 +
            ((usage.outputTokens + (usage.thoughtsTokens ?? 0)) / 1_000_000) *
              2.5
          ).toFixed(6)
        )
      : null;

  console.log(
    JSON.stringify(
      {
        success: true,
        modelUsed: data.meta.modelUsed,
        verifiedQuoteRate: data.meta.verifiedQuoteRate,
        tokenUsage: usage ?? null,
        estimatedPaidTierCostUsd: estimatedCostUsd,
        clarityScore: data.clarityScore,
        counts: {
          confirmedRequirements: data.requirements.confirmed.length,
          unclearRequirements: data.requirements.unclear.length,
          missingInformation: data.missingInformation.length,
          vaguenessFlags: data.vaguenessFlags.length,
          contradictions: data.contradictions.length,
          clarificationQuestions: data.clarificationQuestions.length,
          deliverables: data.deliverablesChecklist.length,
          toolkits: data.toolkitRecommendations.length,
          evidenceHighlights: data.evidenceHighlights.length,
          unverifiedClaimWarnings: data.unverifiedClaimWarnings.length,
        },
        briefTitle: data.projectBrief.title,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("Live smoke test error:", err?.message ?? err);
  process.exit(1);
});
