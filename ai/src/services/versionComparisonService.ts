import { randomUUID } from "node:crypto";
import {
  buildGeminiResponseJsonSchema,
  GeminiClient,
  type IGeminiClient,
} from "../client/geminiClient";
import {
  assertServerEnvironment,
  resolveGeminiConfig,
} from "../config/geminiConfig";
import {
  buildVersionComparisonSystemPrompt,
  buildVersionComparisonUserPrompt,
} from "../prompts/versionComparisonPrompt";
import type { BriefAnalysis } from "../schemas/analysisSchema";
import {
  BriefComparisonSchema,
  CompareBriefVersionsInputSchema,
  ModelBriefComparisonSchema,
  type BriefComparison,
  type BriefVersionSnapshot,
  type ValidatedBriefVersionSnapshot,
} from "../schemas/versionComparisonSchema";
import type {
  AIClientConfig,
  CompareBriefVersionsResponse,
  IBriefVersionComparisonService,
} from "../types/contracts";
import { AIInputValidationError } from "../utils/errors";
import {
  formatZodIssues,
  requestValidatedModelOutput,
  toSerializedAIError,
} from "../utils/serviceHelpers";

const VERSION_COMPARISON_JSON_SCHEMA = buildGeminiResponseJsonSchema(
  ModelBriefComparisonSchema
);

/**
 * Reusable AI service for comparing two saved versions of a project brief
 * and generating a grounded historical change summary.
 */
export class BriefVersionComparisonService
  implements IBriefVersionComparisonService
{
  private readonly client: IGeminiClient;

  constructor(client: IGeminiClient) {
    assertServerEnvironment();
    this.client = client;
  }

  public async compareVersions(
    input: unknown
  ): Promise<CompareBriefVersionsResponse> {
    try {
      assertServerEnvironment();

      const parsedInput = CompareBriefVersionsInputSchema.safeParse(input);
      if (!parsedInput.success) {
        const validationError = new AIInputValidationError(
          "Invalid project version comparison input.",
          formatZodIssues(parsedInput.error)
        );
        return { success: false, error: validationError.toSerialized() };
      }

      const validated = parsedInput.data;
      const previousLabel =
        validated.previousVersion.versionLabel ?? "previous";
      const currentLabel = validated.currentVersion.versionLabel ?? "current";

      // Deterministic short-circuit: avoid redundant Gemini API calls when snapshots match exactly
      if (
        areSnapshotsIdentical(
          validated.previousVersion,
          validated.currentVersion
        )
      ) {
        const unchanged = [
          ...validated.currentVersion.confirmedRequirements.map((r) => ({
            title: r.title,
            status: "confirmed" as const,
          })),
          ...validated.currentVersion.unclearRequirements.map((r) => ({
            title: r.title,
            status: "unclear" as const,
          })),
        ];

        const noDiffComparison: BriefComparison = {
          meta: {
            comparisonId: `cmp_${randomUUID()}`,
            comparedAt: new Date().toISOString(),
            modelUsed: this.client.model,
            previousVersionLabel: previousLabel,
            currentVersionLabel: currentLabel,
            hasChanges: false,
            shortCircuitedNoDiff: true,
            counts: {
              newRequirements: 0,
              removedRequirements: 0,
              modifiedRequirements: 0,
              deadlineChanges: 0,
              deliverableChanges: 0,
              constraintChanges: 0,
              contradictions: 0,
              unchangedRequirements: unchanged.length,
            },
          },
          newRequirements: [],
          removedRequirements: [],
          modifiedRequirements: [],
          deadlineChanges: [],
          deliverableChanges: [],
          constraintChanges: [],
          contradictions: [],
          unchangedRequirements: unchanged,
          changeSummary: `No substantive changes were detected between ${previousLabel} and ${currentLabel}. All ${unchanged.length} tracked requirement(s), deliverables, deadlines, and constraints remain unchanged.`,
        };

        return {
          success: true,
          data: BriefComparisonSchema.parse(noDiffComparison),
        };
      }

      const systemPrompt = buildVersionComparisonSystemPrompt();
      const userPrompt = buildVersionComparisonUserPrompt(validated);

      const { modelOutput, tokenUsage } = await requestValidatedModelOutput({
        client: this.client,
        systemPrompt,
        userPrompt,
        schema: ModelBriefComparisonSchema,
        responseJsonSchema: VERSION_COMPARISON_JSON_SCHEMA,
      });

      const counts = {
        newRequirements: modelOutput.newRequirements.length,
        removedRequirements: modelOutput.removedRequirements.length,
        modifiedRequirements: modelOutput.modifiedRequirements.length,
        deadlineChanges: modelOutput.deadlineChanges.length,
        deliverableChanges: modelOutput.deliverableChanges.length,
        constraintChanges: modelOutput.constraintChanges.length,
        contradictions: modelOutput.contradictions.length,
        unchangedRequirements: modelOutput.unchangedRequirements.length,
      };

      const hasChanges =
        counts.newRequirements +
          counts.removedRequirements +
          counts.modifiedRequirements +
          counts.deadlineChanges +
          counts.deliverableChanges +
          counts.constraintChanges +
          counts.contradictions >
        0;

      const assembled: BriefComparison = {
        meta: {
          comparisonId: `cmp_${randomUUID()}`,
          comparedAt: new Date().toISOString(),
          modelUsed: this.client.model,
          previousVersionLabel: previousLabel,
          currentVersionLabel: currentLabel,
          hasChanges,
          shortCircuitedNoDiff: false,
          counts,
          ...(tokenUsage ? { tokenUsage } : {}),
        },
        ...modelOutput,
      };

      return {
        success: true,
        data: BriefComparisonSchema.parse(assembled),
      };
    } catch (error) {
      return {
        success: false,
        error: toSerializedAIError(
          error,
          "Unexpected error during brief version comparison."
        ),
      };
    }
  }
}

export function createBriefVersionComparisonService(
  config?: Partial<AIClientConfig>
): BriefVersionComparisonService {
  const resolvedConfig = resolveGeminiConfig(config);
  const client = new GeminiClient(resolvedConfig);
  return new BriefVersionComparisonService(client);
}

export async function compareBriefVersions(
  input: unknown,
  config?: Partial<AIClientConfig>
): Promise<CompareBriefVersionsResponse> {
  try {
    const service = createBriefVersionComparisonService(config);
    return await service.compareVersions(input);
  } catch (error) {
    return {
      success: false,
      error: toSerializedAIError(
        error,
        "Unexpected error during brief version comparison."
      ),
    };
  }
}

/**
 * Converts a Round 2 BriefAnalysis object into a BriefVersionSnapshot
 * for seamless historical comparison in Feature 1.
 */
export function snapshotFromBriefAnalysis(
  analysis: BriefAnalysis,
  options?: { versionLabel?: string; rawRequest?: string }
): BriefVersionSnapshot {
  return {
    versionLabel: options?.versionLabel,
    analyzedAt: analysis.meta.analyzedAt,
    title: analysis.projectBrief.title,
    summary: analysis.projectBrief.executiveSummary,
    ...(options?.rawRequest ? { rawRequest: options.rawRequest } : {}),
    confirmedRequirements: analysis.requirements.confirmed.map((req) => ({
      id: req.id,
      title: req.title,
      description: req.description,
      status: "confirmed" as const,
      category: req.category,
      priority: req.priority,
    })),
    unclearRequirements: analysis.requirements.unclear.map((req) => ({
      id: req.id,
      title: req.title,
      description: `${req.description} (${req.ambiguityReason})`,
      status: "unclear" as const,
    })),
    deliverables: analysis.deliverablesChecklist.map((del) => ({
      id: del.id,
      title: del.title,
      description: del.description,
      phase: del.phase,
    })),
    deadlines: analysis.projectBrief.constraints.timeline
      ? [
          {
            label: "Target Timeline",
            dateOrTimeframe: analysis.projectBrief.constraints.timeline,
          },
        ]
      : [],
    constraints: {
      timeline: analysis.projectBrief.constraints.timeline,
      budget: analysis.projectBrief.constraints.budget,
      technical: analysis.projectBrief.constraints.technical,
      compliance: [],
      other: [],
    },
    missingInformation: analysis.missingInformation.map(
      (m) => `${m.topic}: ${m.whyItMatters}`
    ),
    openQuestions: analysis.clarificationQuestions.map((q) => q.question),
  };
}

function areSnapshotsIdentical(
  a: ValidatedBriefVersionSnapshot,
  b: ValidatedBriefVersionSnapshot
): boolean {
  return canonicalSnapshotKey(a) === canonicalSnapshotKey(b);
}

function canonicalSnapshotKey(s: ValidatedBriefVersionSnapshot): string {
  return JSON.stringify({
    title: s.title.trim(),
    summary: s.summary?.trim() ?? "",
    rawRequest: s.rawRequest?.trim() ?? "",
    confirmedRequirements: s.confirmedRequirements.map((r) => ({
      title: r.title.trim(),
      description: r.description.trim(),
      status: r.status ?? "confirmed",
      category: r.category ?? "",
      priority: r.priority ?? "",
    })),
    unclearRequirements: s.unclearRequirements.map((r) => ({
      title: r.title.trim(),
      description: r.description.trim(),
      status: r.status ?? "unclear",
    })),
    deliverables: s.deliverables.map((d) => ({
      title: d.title.trim(),
      description: d.description?.trim() ?? "",
      phase: d.phase?.trim() ?? "",
      estimatedEffort: d.estimatedEffort?.trim() ?? "",
      dueDate: d.dueDate?.trim() ?? null,
    })),
    deadlines: s.deadlines.map((dl) => ({
      label: dl.label.trim(),
      dateOrTimeframe: dl.dateOrTimeframe.trim(),
    })),
    constraints: s.constraints ?? null,
    missingInformation: s.missingInformation,
    openQuestions: s.openQuestions,
  });
}
