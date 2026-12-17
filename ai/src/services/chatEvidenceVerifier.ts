import type {
  ChatBudgetInfoSchema,
  ChatClientExpectationSchema,
  ChatConstraintSchema,
  ChatContradictionSchema,
  ChatDeliverableSchema,
  ChatDeadlineSchema,
  ChatProjectRequirementSchema,
  ChatTechnicalRequirementSchema,
  ChatUnverifiedClaimWarning,
  ModelMessyChatExtraction,
  VerifiedChatEvidence,
} from "../schemas/messyChatSchema";
import type { z } from "zod";
import { verifyQuoteAgainstSource } from "./evidenceVerifier";

export interface ChatEvidenceVerificationResult {
  projectRequirements: Array<z.infer<typeof ChatProjectRequirementSchema>>;
  deliverables: Array<z.infer<typeof ChatDeliverableSchema>>;
  deadlines: Array<z.infer<typeof ChatDeadlineSchema>>;
  clientExpectations: Array<z.infer<typeof ChatClientExpectationSchema>>;
  technicalRequirements: Array<z.infer<typeof ChatTechnicalRequirementSchema>>;
  budgetInformation: Array<z.infer<typeof ChatBudgetInfoSchema>>;
  constraints: Array<z.infer<typeof ChatConstraintSchema>>;
  contradictoryRequirements: Array<z.infer<typeof ChatContradictionSchema>>;
  unverifiedClaimWarnings: ChatUnverifiedClaimWarning[];
  totalQuotesChecked: number;
  verifiedQuotesCount: number;
  verifiedQuoteRate: number;
}

/**
 * Deterministically verifies all quotes emitted by Messy Chat Cleaner against the
 * normalized conversation text. Demotes any "confirmed" requirement lacking a verified quote.
 */
export function verifyChatExtractionEvidence(
  normalizedConversation: string,
  modelOutput: ModelMessyChatExtraction
): ChatEvidenceVerificationResult {
  const warnings: ChatUnverifiedClaimWarning[] = [];
  let totalQuotesChecked = 0;
  let verifiedQuotesCount = 0;

  const verifyEvidenceList = (
    sourceId: string,
    sourceType: ChatUnverifiedClaimWarning["sourceType"],
    evidenceList: Array<{
      quote: string;
      messageRef?: string | null;
      speaker?: string | null;
      contextNote: string;
    }>
  ): { items: VerifiedChatEvidence[]; verifiedCount: number } => {
    let verifiedCount = 0;
    const items: VerifiedChatEvidence[] = evidenceList.map((ev) => {
      totalQuotesChecked += 1;
      const match = verifyQuoteAgainstSource(normalizedConversation, ev.quote);
      if (match.quoteVerified) {
        verifiedQuotesCount += 1;
        verifiedCount += 1;
      } else {
        warnings.push({
          sourceId,
          sourceType,
          quote: ev.quote,
          reason:
            "Quotation could not be verified verbatim against the source conversation.",
        });
      }

      return {
        quote: match.quote,
        contextNote: ev.contextNote,
        ...(ev.messageRef !== undefined ? { messageRef: ev.messageRef } : {}),
        ...(ev.speaker !== undefined ? { speaker: ev.speaker } : {}),
        exactMatch: match.exactMatch,
        normalizedMatch: match.normalizedMatch,
        quoteVerified: match.quoteVerified,
        startIndex: match.startIndex,
        endIndex: match.endIndex,
      };
    });

    return { items, verifiedCount };
  };

  const projectRequirements = modelOutput.projectRequirements.map((req) => {
    const { items, verifiedCount } = verifyEvidenceList(
      req.id,
      "project_requirement",
      req.evidence
    );

    const shouldDemote =
      req.certainty === "confirmed" &&
      (!req.isExplicitlyStated || verifiedCount === 0);

    if (shouldDemote) {
      return {
        ...req,
        certainty: "unclear" as const,
        isExplicitlyStated: false,
        ambiguityReason:
          req.ambiguityReason ??
          (!req.isExplicitlyStated
            ? "Requirement was not flagged as explicitly stated in the conversation."
            : "Demoted from confirmed because no supporting quote matched the conversation verbatim."),
        evidence: items,
        demotedFromConfirmed: true,
      };
    }

    return {
      ...req,
      evidence: items,
    };
  });

  const deliverables = modelOutput.deliverables.map((del) => ({
    ...del,
    evidence: verifyEvidenceList(del.id, "deliverable", del.evidence).items,
  }));

  const deadlines = modelOutput.deadlines.map((dl) => ({
    ...dl,
    evidence: verifyEvidenceList(dl.id, "deadline", dl.evidence).items,
  }));

  const clientExpectations = modelOutput.clientExpectations.map((exp) => ({
    ...exp,
    evidence: verifyEvidenceList(exp.id, "client_expectation", exp.evidence)
      .items,
  }));

  const technicalRequirements = modelOutput.technicalRequirements.map((tech) => {
    const { items, verifiedCount } = verifyEvidenceList(
      tech.id,
      "technical_requirement",
      tech.evidence
    );
    if (tech.certainty === "confirmed" && verifiedCount === 0) {
      return {
        ...tech,
        certainty: "unclear" as const,
        evidence: items,
        demotedFromConfirmed: true,
      };
    }
    return {
      ...tech,
      evidence: items,
    };
  });

  const budgetInformation = modelOutput.budgetInformation.map((budget) => ({
    ...budget,
    evidence: verifyEvidenceList(budget.id, "budget_information", budget.evidence)
      .items,
  }));

  const constraints = modelOutput.constraints.map((c) => ({
    ...c,
    evidence: verifyEvidenceList(c.id, "constraint", c.evidence).items,
  }));

  const contradictoryRequirements = modelOutput.contradictoryRequirements.map(
    (conflict) => {
      totalQuotesChecked += 2;
      const matchA = verifyQuoteAgainstSource(
        normalizedConversation,
        conflict.statementA.quote
      );
      const matchB = verifyQuoteAgainstSource(
        normalizedConversation,
        conflict.statementB.quote
      );

      if (matchA.quoteVerified) {
        verifiedQuotesCount += 1;
      } else {
        warnings.push({
          sourceId: conflict.id,
          sourceType: "contradiction",
          quote: conflict.statementA.quote,
          reason:
            "Conflict statementA quote could not be verified verbatim against the source conversation.",
        });
      }

      if (matchB.quoteVerified) {
        verifiedQuotesCount += 1;
      } else {
        warnings.push({
          sourceId: conflict.id,
          sourceType: "contradiction",
          quote: conflict.statementB.quote,
          reason:
            "Conflict statementB quote could not be verified verbatim against the source conversation.",
        });
      }

      return {
        ...conflict,
        statementA: {
          ...conflict.statementA,
          quote: matchA.quote,
          exactMatch: matchA.exactMatch,
          normalizedMatch: matchA.normalizedMatch,
          quoteVerified: matchA.quoteVerified,
          startIndex: matchA.startIndex,
          endIndex: matchA.endIndex,
        },
        statementB: {
          ...conflict.statementB,
          quote: matchB.quote,
          exactMatch: matchB.exactMatch,
          normalizedMatch: matchB.normalizedMatch,
          quoteVerified: matchB.quoteVerified,
          startIndex: matchB.startIndex,
          endIndex: matchB.endIndex,
        },
      };
    }
  );

  const verifiedQuoteRate =
    totalQuotesChecked === 0
      ? 1
      : Number((verifiedQuotesCount / totalQuotesChecked).toFixed(2));

  return {
    projectRequirements,
    deliverables,
    deadlines,
    clientExpectations,
    technicalRequirements,
    budgetInformation,
    constraints,
    contradictoryRequirements,
    unverifiedClaimWarnings: warnings,
    totalQuotesChecked,
    verifiedQuotesCount,
    verifiedQuoteRate,
  };
}
