import { z } from "zod";
import { TokenUsageSchema } from "./analysisSchema";

export const BriefVersionRequirementSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(3000).default(""),
  status: z.enum(["confirmed", "unclear"]).optional(),
  category: z.string().trim().max(80).optional(),
  priority: z.string().trim().max(40).optional(),
});

export const BriefVersionDeliverableSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(3000).optional(),
  phase: z.string().trim().max(120).optional(),
  estimatedEffort: z.string().trim().max(120).optional(),
  dueDate: z.string().trim().max(120).nullable().optional(),
});

export const BriefVersionDeadlineSchema = z.object({
  label: z.string().trim().min(1).max(200),
  dateOrTimeframe: z.string().trim().min(1).max(200),
});

export const BriefVersionConstraintsSchema = z.object({
  timeline: z.string().trim().max(300).nullable().optional(),
  budget: z.string().trim().max(300).nullable().optional(),
  technical: z.array(z.string().trim().min(1)).default([]),
  compliance: z.array(z.string().trim().min(1)).default([]),
  other: z.array(z.string().trim().min(1)).default([]),
});

export const BriefVersionSnapshotSchema = z.object({
  versionLabel: z.string().trim().min(1).max(60).optional(),
  analyzedAt: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(240),
  summary: z.string().trim().max(5000).optional(),
  rawRequest: z.string().trim().max(25000).optional(),
  confirmedRequirements: z.array(BriefVersionRequirementSchema).default([]),
  unclearRequirements: z.array(BriefVersionRequirementSchema).default([]),
  deliverables: z.array(BriefVersionDeliverableSchema).default([]),
  deadlines: z.array(BriefVersionDeadlineSchema).default([]),
  constraints: BriefVersionConstraintsSchema.optional(),
  missingInformation: z.array(z.string().trim().min(1)).default([]),
  openQuestions: z.array(z.string().trim().min(1)).default([]),
});

export const CompareBriefVersionsInputSchema = z.object({
  previousVersion: BriefVersionSnapshotSchema,
  currentVersion: BriefVersionSnapshotSchema,
  projectTitle: z.string().trim().min(1).max(240).optional(),
});

export const VersionNewRequirementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  status: z.enum(["confirmed", "unclear"]),
  category: z.string().optional(),
  currentEvidence: z.string().min(1),
});

export const VersionRemovedRequirementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  previousStatus: z.enum(["confirmed", "unclear"]),
  previousEvidence: z.string().min(1),
});

export const VersionModifiedRequirementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  previousState: z.string().min(1),
  currentState: z.string().min(1),
  changeType: z.enum([
    "scope_expanded",
    "scope_narrowed",
    "clarified",
    "became_unclear",
    "details_changed",
  ]),
  impact: z.string().min(1),
});

export const VersionDeadlineChangeSchema = z.object({
  label: z.string().min(1),
  previousDeadline: z.string().nullable(),
  currentDeadline: z.string().nullable(),
  changeType: z.enum([
    "added",
    "removed",
    "extended",
    "shortened",
    "modified",
  ]),
  impact: z.string().min(1),
});

export const VersionDeliverableChangeSchema = z.object({
  title: z.string().min(1),
  changeType: z.enum(["added", "removed", "modified"]),
  previousState: z.string().nullable(),
  currentState: z.string().nullable(),
  impact: z.string().min(1),
});

export const VersionConstraintChangeSchema = z.object({
  category: z.enum([
    "budget",
    "technical",
    "timeline",
    "compliance",
    "resource",
    "other",
  ]),
  changeType: z.enum(["added", "removed", "modified"]),
  previousValue: z.string().nullable(),
  currentValue: z.string().nullable(),
  description: z.string().min(1),
});

export const VersionContradictionSchema = z.object({
  id: z.string().min(1),
  summary: z.string().min(1),
  severity: z.enum(["critical", "moderate", "minor"]),
  previousStatement: z.string().min(1),
  currentStatement: z.string().min(1),
  resolutionNeeded: z.string().min(1),
});

export const UnchangedRequirementRefSchema = z.object({
  title: z.string().min(1),
  status: z.enum(["confirmed", "unclear"]),
});

/**
 * Schema sent to Gemini for project version comparison.
 */
export const ModelBriefComparisonSchema = z.object({
  newRequirements: z.array(VersionNewRequirementSchema),
  removedRequirements: z.array(VersionRemovedRequirementSchema),
  modifiedRequirements: z.array(VersionModifiedRequirementSchema),
  deadlineChanges: z.array(VersionDeadlineChangeSchema),
  deliverableChanges: z.array(VersionDeliverableChangeSchema),
  constraintChanges: z.array(VersionConstraintChangeSchema),
  contradictions: z.array(VersionContradictionSchema),
  unchangedRequirements: z.array(UnchangedRequirementRefSchema),
  changeSummary: z.string().min(1),
});

export const BriefComparisonMetaSchema = z.object({
  comparisonId: z.string().min(1),
  comparedAt: z.string().min(1),
  modelUsed: z.string().min(1),
  previousVersionLabel: z.string().min(1),
  currentVersionLabel: z.string().min(1),
  hasChanges: z.boolean(),
  shortCircuitedNoDiff: z.boolean(),
  counts: z.object({
    newRequirements: z.number().int().nonnegative(),
    removedRequirements: z.number().int().nonnegative(),
    modifiedRequirements: z.number().int().nonnegative(),
    deadlineChanges: z.number().int().nonnegative(),
    deliverableChanges: z.number().int().nonnegative(),
    constraintChanges: z.number().int().nonnegative(),
    contradictions: z.number().int().nonnegative(),
    unchangedRequirements: z.number().int().nonnegative(),
  }),
  tokenUsage: TokenUsageSchema.optional(),
});

/**
 * Full validated response schema returned by BriefVersionComparisonService.compareVersions().
 */
export const BriefComparisonSchema = ModelBriefComparisonSchema.extend({
  meta: BriefComparisonMetaSchema,
});

export type BriefVersionSnapshot = z.input<typeof BriefVersionSnapshotSchema>;
export type ValidatedBriefVersionSnapshot = z.infer<
  typeof BriefVersionSnapshotSchema
>;
export type CompareBriefVersionsInput = z.input<
  typeof CompareBriefVersionsInputSchema
>;
export type ValidatedCompareBriefVersionsInput = z.infer<
  typeof CompareBriefVersionsInputSchema
>;
export type ModelBriefComparison = z.infer<typeof ModelBriefComparisonSchema>;
export type BriefComparison = z.infer<typeof BriefComparisonSchema>;
