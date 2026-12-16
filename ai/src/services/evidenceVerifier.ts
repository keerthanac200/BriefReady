import type {
  EvidenceHighlight,
  ModelBriefAnalysis,
  UnverifiedClaimWarning,
  VerifiedEvidence,
} from "../schemas/analysisSchema";
import type { z } from "zod";
import type {
  ConfirmedRequirementSchema,
  ContradictionSchema,
  ToolkitRecommendationSchema,
  UnclearRequirementSchema,
  VaguenessFlagSchema,
} from "../schemas/analysisSchema";

export interface QuoteMatchResult {
  quote: string;
  exactMatch: boolean;
  normalizedMatch: boolean;
  quoteVerified: boolean;
  startIndex: number | null;
  endIndex: number | null;
}

export interface EvidenceVerificationResult {
  confirmedRequirements: Array<z.infer<typeof ConfirmedRequirementSchema>>;
  unclearRequirements: Array<z.infer<typeof UnclearRequirementSchema>>;
  vaguenessFlags: Array<z.infer<typeof VaguenessFlagSchema>>;
  contradictions: Array<z.infer<typeof ContradictionSchema>>;
  toolkitRecommendations: Array<z.infer<typeof ToolkitRecommendationSchema>>;
  evidenceHighlights: EvidenceHighlight[];
  unverifiedClaimWarnings: UnverifiedClaimWarning[];
  totalQuotesChecked: number;
  verifiedQuotesCount: number;
  verifiedQuoteRate: number;
}

/**
 * Verifies a single quotation against the original client request text.
 * Checks exact substring match first, then whitespace/punctuation-normalized match with source indices.
 */
export function verifyQuoteAgainstSource(
  rawRequest: string,
  quote: string
): QuoteMatchResult {
  const trimmed = quote.trim();
  if (!trimmed || !rawRequest) {
    return {
      quote,
      exactMatch: false,
      normalizedMatch: false,
      quoteVerified: false,
      startIndex: null,
      endIndex: null,
    };
  }

  // 1. Exact character-for-character match (prefer raw quote, then trimmed edge spaces)
  const exactIdx = rawRequest.indexOf(quote);
  if (exactIdx !== -1) {
    return {
      quote,
      exactMatch: true,
      normalizedMatch: true,
      quoteVerified: true,
      startIndex: exactIdx,
      endIndex: exactIdx + quote.length,
    };
  }

  const trimmedIdx = rawRequest.indexOf(trimmed);
  if (trimmedIdx !== -1) {
    return {
      quote: trimmed,
      exactMatch: true,
      normalizedMatch: true,
      quoteVerified: true,
      startIndex: trimmedIdx,
      endIndex: trimmedIdx + trimmed.length,
    };
  }

  // 2. Normalized match (handles smart quotes/dashes, collapsed whitespace, and casing)
  const sourceNormalized = normalizeWithIndexMap(rawRequest);
  const quoteNormalized = normalizeString(trimmed);

  if (quoteNormalized.length > 0) {
    const normIdx = sourceNormalized.text.indexOf(quoteNormalized);
    if (normIdx !== -1) {
      const startIndex = sourceNormalized.indexMap[normIdx] ?? null;
      const lastCharIdx =
        sourceNormalized.indexMap[normIdx + quoteNormalized.length - 1];
      const endIndex = lastCharIdx !== undefined ? lastCharIdx + 1 : null;

      return {
        quote: trimmed,
        exactMatch: false,
        normalizedMatch: true,
        quoteVerified: startIndex !== null && endIndex !== null,
        startIndex,
        endIndex,
      };
    }
  }

  return {
    quote,
    exactMatch: false,
    normalizedMatch: false,
    quoteVerified: false,
    startIndex: null,
    endIndex: null,
  };
}

/**
 * Verifies all quotations across the model output against rawRequest.
 * Guarantees that unverified quotations cannot be treated as verified evidence:
 * - Unverified quotes are excluded from evidenceHighlights.
 * - Confirmed requirements with zero verified quotes are demoted to unclear.
 * - Every unverified quote is recorded in unverifiedClaimWarnings.
 */
export function verifyAnalysisEvidence(
  rawRequest: string,
  modelOutput: ModelBriefAnalysis
): EvidenceVerificationResult {
  const warnings: UnverifiedClaimWarning[] = [];
  const highlights: EvidenceHighlight[] = [];
  const seenHighlightKeys = new Set<string>();

  let totalQuotesChecked = 0;
  let verifiedQuotesCount = 0;

  const checkQuote = (quote: string): QuoteMatchResult => {
    totalQuotesChecked += 1;
    const match = verifyQuoteAgainstSource(rawRequest, quote);
    if (match.quoteVerified) {
      verifiedQuotesCount += 1;
    }
    return match;
  };

  const addHighlightIfVerified = (
    match: QuoteMatchResult,
    tagType: EvidenceHighlight["tagType"],
    targetId: string,
    label: string
  ) => {
    if (
      !match.quoteVerified ||
      match.startIndex === null ||
      match.endIndex === null
    ) {
      return;
    }
    const key = `${tagType}:${targetId}:${match.startIndex}:${match.endIndex}`;
    if (seenHighlightKeys.has(key)) {
      return;
    }
    seenHighlightKeys.add(key);
    highlights.push({
      quote: match.quote,
      exactMatch: match.exactMatch,
      normalizedMatch: match.normalizedMatch,
      quoteVerified: true,
      startIndex: match.startIndex,
      endIndex: match.endIndex,
      tagType,
      targetId,
      label,
    });
  };

  const confirmedRequirements: Array<z.infer<typeof ConfirmedRequirementSchema>> =
    [];
  const unclearRequirements: Array<z.infer<typeof UnclearRequirementSchema>> =
    [];

  // 1. Verify confirmed requirements (demote to unclear if no quote verifies or not explicitly stated)
  for (const req of modelOutput.requirements.confirmed) {
    const verifiedItems: VerifiedEvidence[] = [];
    const allCheckedItems: VerifiedEvidence[] = [];

    for (const ev of req.evidence) {
      const match = checkQuote(ev.quote);
      const item: VerifiedEvidence = {
        quote: match.quote,
        contextNote: ev.contextNote,
        exactMatch: match.exactMatch,
        normalizedMatch: match.normalizedMatch,
        quoteVerified: match.quoteVerified,
        startIndex: match.startIndex,
        endIndex: match.endIndex,
      };
      allCheckedItems.push(item);

      if (match.quoteVerified) {
        verifiedItems.push(item);
        addHighlightIfVerified(match, "confirmed", req.id, `Confirmed: ${req.title}`);
      } else {
        warnings.push({
          sourceId: req.id,
          sourceType: "confirmed_requirement",
          quote: ev.quote,
          reason:
            "Quotation could not be verified against the original client request and was excluded from verified evidence.",
        });
      }
    }

    if (req.isExplicitlyStated && verifiedItems.length > 0) {
      confirmedRequirements.push({
        id: req.id,
        title: req.title,
        description: req.description,
        category: req.category,
        priority: req.priority,
        isExplicitlyStated: true,
        evidence: verifiedItems,
      });
    } else {
      unclearRequirements.push({
        id: req.id,
        title: req.title,
        description: req.description,
        ambiguityReason: !req.isExplicitlyStated
          ? "Requirement was not flagged as explicitly stated by the client."
          : "Demoted from confirmed because no supporting quote matched the original client request verbatim.",
        assumptionRisk:
          "Cannot treat as a confirmed client requirement until explicitly verified with the client.",
        evidence: allCheckedItems,
        relatedQuestionIds: [],
        demotedFromConfirmed: true,
      });
    }
  }

  // 2. Verify unclear requirements
  for (const req of modelOutput.requirements.unclear) {
    const checkedItems: VerifiedEvidence[] = req.evidence.map((ev) => {
      const match = checkQuote(ev.quote);
      if (match.quoteVerified) {
        addHighlightIfVerified(match, "unclear", req.id, `Unclear: ${req.title}`);
      } else {
        warnings.push({
          sourceId: req.id,
          sourceType: "unclear_requirement",
          quote: ev.quote,
          reason:
            "Quotation on unclear requirement could not be verified verbatim against the original client request.",
        });
      }
      return {
        quote: match.quote,
        contextNote: ev.contextNote,
        exactMatch: match.exactMatch,
        normalizedMatch: match.normalizedMatch,
        quoteVerified: match.quoteVerified,
        startIndex: match.startIndex,
        endIndex: match.endIndex,
      };
    });

    unclearRequirements.push({
      ...req,
      evidence: checkedItems,
    });
  }

  // 3. Verify vagueness flags
  const vaguenessFlags: Array<z.infer<typeof VaguenessFlagSchema>> =
    modelOutput.vaguenessFlags.map((flag) => {
      const match = checkQuote(flag.evidence.quote);
      if (match.quoteVerified) {
        addHighlightIfVerified(
          match,
          "vagueness",
          flag.id,
          `Vague: ${flag.phrase}`
        );
      } else {
        warnings.push({
          sourceId: flag.id,
          sourceType: "vagueness_flag",
          quote: flag.evidence.quote,
          reason:
            "Vagueness flag quote could not be verified verbatim against the original client request.",
        });
      }

      return {
        ...flag,
        evidence: {
          quote: match.quote,
          contextNote: flag.evidence.contextNote,
          exactMatch: match.exactMatch,
          normalizedMatch: match.normalizedMatch,
          quoteVerified: match.quoteVerified,
          startIndex: match.startIndex,
          endIndex: match.endIndex,
        },
      };
    });

  // 4. Verify contradictions / potential conflicts
  const contradictions: Array<z.infer<typeof ContradictionSchema>> =
    modelOutput.contradictions.map((conflict) => {
      const matchA = checkQuote(conflict.statementA.quote);
      const matchB = checkQuote(conflict.statementB.quote);

      if (matchA.quoteVerified) {
        addHighlightIfVerified(
          matchA,
          "contradiction",
          conflict.id,
          `${conflict.conflictType === "logical_contradiction" ? "Contradiction" : "Potential conflict"}: ${conflict.summary}`
        );
      } else {
        warnings.push({
          sourceId: conflict.id,
          sourceType: "contradiction",
          quote: conflict.statementA.quote,
          reason:
            "Conflict statementA quote could not be verified verbatim against the original client request.",
        });
      }

      if (matchB.quoteVerified) {
        addHighlightIfVerified(
          matchB,
          "contradiction",
          conflict.id,
          `${conflict.conflictType === "logical_contradiction" ? "Contradiction" : "Potential conflict"}: ${conflict.summary}`
        );
      } else {
        warnings.push({
          sourceId: conflict.id,
          sourceType: "contradiction",
          quote: conflict.statementB.quote,
          reason:
            "Conflict statementB quote could not be verified verbatim against the original client request.",
        });
      }

      return {
        ...conflict,
        statementA: {
          quote: matchA.quote,
          interpretation: conflict.statementA.interpretation,
          exactMatch: matchA.exactMatch,
          normalizedMatch: matchA.normalizedMatch,
          quoteVerified: matchA.quoteVerified,
          startIndex: matchA.startIndex,
          endIndex: matchA.endIndex,
        },
        statementB: {
          quote: matchB.quote,
          interpretation: conflict.statementB.interpretation,
          exactMatch: matchB.exactMatch,
          normalizedMatch: matchB.normalizedMatch,
          quoteVerified: matchB.quoteVerified,
          startIndex: matchB.startIndex,
          endIndex: matchB.endIndex,
        },
      };
    });

  // 5. Verify toolkit fit quotes
  const toolkitRecommendations: Array<
    z.infer<typeof ToolkitRecommendationSchema>
  > = modelOutput.toolkitRecommendations.map((tool, index) => {
    const verifiedFitQuotes: VerifiedEvidence[] = tool.fitBasedOnQuotes.map(
      (quote) => {
        const match = checkQuote(quote);
        if (!match.quoteVerified) {
          warnings.push({
            sourceId: `TOOL-${index + 1}`,
            sourceType: "toolkit_recommendation",
            quote,
            reason:
              "Toolkit fit quote could not be verified verbatim against the original client request.",
          });
        }
        return {
          quote: match.quote,
          contextNote: `Supports ${tool.recommendedTool} recommendation`,
          exactMatch: match.exactMatch,
          normalizedMatch: match.normalizedMatch,
          quoteVerified: match.quoteVerified,
          startIndex: match.startIndex,
          endIndex: match.endIndex,
        };
      }
    );

    return {
      ...tool,
      suggestionNotice: "AI recommendation — confirm with client/team",
      verifiedFitQuotes,
    };
  });

  const verifiedQuoteRate =
    totalQuotesChecked === 0
      ? 1
      : Number((verifiedQuotesCount / totalQuotesChecked).toFixed(2));

  return {
    confirmedRequirements,
    unclearRequirements,
    vaguenessFlags,
    contradictions,
    toolkitRecommendations,
    evidenceHighlights: highlights,
    unverifiedClaimWarnings: warnings,
    totalQuotesChecked,
    verifiedQuotesCount,
    verifiedQuoteRate,
  };
}

function normalizeChar(ch: string): string {
  switch (ch) {
    case "\u2018":
    case "\u2019":
    case "\u201A":
      return "'";
    case "\u201C":
    case "\u201D":
    case "\u201E":
      return '"';
    case "\u2013":
    case "\u2014":
      return "-";
    default:
      return ch.toLowerCase();
  }
}

function normalizeString(input: string): string {
  return Array.from(input)
    .map((ch) => (/\s/.test(ch) ? " " : normalizeChar(ch)))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeWithIndexMap(input: string): {
  text: string;
  indexMap: number[];
} {
  let out = "";
  const indexMap: number[] = [];
  let inWhitespace = true; // trims leading whitespace

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      if (!inWhitespace) {
        out += " ";
        indexMap.push(i);
        inWhitespace = true;
      }
    } else {
      out += normalizeChar(ch);
      indexMap.push(i);
      inWhitespace = false;
    }
  }

  // Trim trailing space if present
  if (out.endsWith(" ")) {
    out = out.slice(0, -1);
    indexMap.pop();
  }

  return { text: out, indexMap };
}
