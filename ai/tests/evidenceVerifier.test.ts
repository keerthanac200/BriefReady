import { describe, expect, it } from "vitest";
import {
  verifyAnalysisEvidence,
  verifyQuoteAgainstSource,
} from "../src/services/evidenceVerifier";
import {
  CLEAR_MODEL_RESPONSE,
  CLEAR_REQUEST_INPUT,
} from "./fixtures/sampleRequests";

describe("verifyQuoteAgainstSource", () => {
  const source =
    "Patients must log in via email magic link, book 30-minute appointments, and receive automated email reminders.";

  it("verifies an exact substring quote and returns accurate character indices", () => {
    const quote = "book 30-minute appointments";
    const result = verifyQuoteAgainstSource(source, quote);

    expect(result.exactMatch).toBe(true);
    expect(result.normalizedMatch).toBe(true);
    expect(result.quoteVerified).toBe(true);
    expect(result.startIndex).not.toBeNull();
    expect(result.endIndex).not.toBeNull();
    expect(source.slice(result.startIndex!, result.endIndex!)).toBe(quote);
  });

  it("verifies a quote differing only in casing or extra whitespace via normalizedMatch", () => {
    const quote = "EMAIL   MAGIC LINK";
    const result = verifyQuoteAgainstSource(source, quote);

    expect(result.exactMatch).toBe(false);
    expect(result.normalizedMatch).toBe(true);
    expect(result.quoteVerified).toBe(true);
    expect(result.startIndex).not.toBeNull();
    expect(result.endIndex).not.toBeNull();
    expect(
      source.slice(result.startIndex!, result.endIndex!).toLowerCase()
    ).toBe("email magic link");
  });

  it("rejects fabricated or paraphrased quotes as unverified", () => {
    const result = verifyQuoteAgainstSource(
      source,
      "patients can chat with doctors on video"
    );

    expect(result.exactMatch).toBe(false);
    expect(result.normalizedMatch).toBe(false);
    expect(result.quoteVerified).toBe(false);
    expect(result.startIndex).toBeNull();
    expect(result.endIndex).toBeNull();
  });

  it("rejects empty or whitespace-only quotes", () => {
    const result = verifyQuoteAgainstSource(source, "   ");
    expect(result.quoteVerified).toBe(false);
    expect(result.startIndex).toBeNull();
  });
});

describe("verifyAnalysisEvidence", () => {
  it("never treats unverified quotations as verified evidence and demotes unsupported confirmed items", () => {
    const modifiedModelOutput = structuredClone(CLEAR_MODEL_RESPONSE);

    // Inject a hallucinated confirmed requirement with a fake quote
    modifiedModelOutput.requirements.confirmed.push({
      id: "REQ-HALLUCINATED",
      title: "Telehealth Video Calls",
      description: "Patients can join live HD video consultations.",
      category: "functional",
      priority: "high",
      isExplicitlyStated: true,
      evidence: [
        {
          quote: "live HD video consultations with doctors",
          contextNote: "Hallucinated quote not in original text.",
        },
      ],
    });

    const verified = verifyAnalysisEvidence(
      CLEAR_REQUEST_INPUT.rawRequest,
      modifiedModelOutput
    );

    // The hallucinated requirement must NOT remain in confirmedRequirements
    expect(
      verified.confirmedRequirements.some((r) => r.id === "REQ-HALLUCINATED")
    ).toBe(false);

    // Instead, it is demoted to unclearRequirements with quoteVerified: false
    const demoted = verified.unclearRequirements.find(
      (r) => r.id === "REQ-HALLUCINATED"
    );
    expect(demoted).toBeDefined();
    expect(demoted?.demotedFromConfirmed).toBe(true);
    expect(demoted?.evidence[0]?.quoteVerified).toBe(false);

    // Unverified quotes must NEVER appear in evidenceHighlights
    expect(
      verified.evidenceHighlights.some((h) => h.targetId === "REQ-HALLUCINATED")
    ).toBe(false);
    expect(
      verified.evidenceHighlights.every((h) => h.quoteVerified === true)
    ).toBe(true);

    // An explicit warning must be recorded
    expect(
      verified.unverifiedClaimWarnings.some(
        (w) => w.sourceId === "REQ-HALLUCINATED"
      )
    ).toBe(true);
    expect(verified.verifiedQuoteRate).toBeLessThan(1);
  });
});
