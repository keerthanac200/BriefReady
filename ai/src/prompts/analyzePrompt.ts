import type { ValidatedAnalyzeBriefInput } from "../schemas/inputSchema";
import { escapeXmlTags } from "../utils/promptSanitizer";

/**
 * Builds the XML-delimited user prompt passed to Gemini for requirement analysis.
 */
export function buildAnalyzePrompt(input: ValidatedAnalyzeBriefInput): string {
  const sections: string[] = [];

  sections.push(
    "Analyze the following client project request and return the complete structured JSON matching the response schema."
  );

  if (input.projectContext) {
    const contextLines: string[] = [];
    if (input.projectContext.domain) {
      contextLines.push(`Domain: ${escapeXmlTags(input.projectContext.domain)}`);
    }
    if (input.projectContext.clientName) {
      contextLines.push(
        `Client Name: ${escapeXmlTags(input.projectContext.clientName)}`
      );
    }
    if (input.projectContext.projectTitle) {
  contextLines.push(
    `Project Title: ${escapeXmlTags(input.projectContext.projectTitle)}`
  );
}
    if (input.projectContext.requesterRole) {
      contextLines.push(
        `Requester Role: ${escapeXmlTags(input.projectContext.requesterRole)}`
      );
    }
    if (contextLines.length > 0) {
      sections.push(
        `<project_context>\n${contextLines.join("\n")}\n</project_context>`
      );
    }
  }

  if (input.inputSource === "voice_transcript") {
    const voiceDetails: string[] = [
      "Input Source: Spoken voice transcript (converted via speech-to-text).",
      "Handling Guidance: Spoken English may include informal phrasing, filler words, run-on sentences, or self-corrections. Extract concrete requirements accurately, mark ambiguous spoken ideas as unclear, detect missing project details, and never invent unstated specs.",
    ];
    if (input.voiceMetadata?.wasTranscriptEdited !== undefined) {
      voiceDetails.push(
        `User Reviewed & Edited Transcript: ${input.voiceMetadata.wasTranscriptEdited ? "Yes" : "No"}`
      );
    }
    if (input.voiceMetadata?.language) {
      voiceDetails.push(
        `Transcript Language: ${escapeXmlTags(input.voiceMetadata.language)}`
      );
    }
    sections.push(
      `<input_source>\n${voiceDetails.join("\n")}\n</input_source>`
    );
  } else if (input.inputSource === "cleaned_chat") {
    sections.push(
      `<input_source>\nInput Source: Pre-cleaned conversation summary extracted from client chat.\n</input_source>`
    );
  }

  sections.push(
    `<client_request>\n${escapeXmlTags(input.rawRequest)}\n</client_request>`
  );

  if (input.clarificationAnswers && input.clarificationAnswers.length > 0) {
    const answerLines = input.clarificationAnswers.map(
      (item) =>
        `- [${escapeXmlTags(item.questionId)}] Q: ${escapeXmlTags(item.question)} | Client Answer: ${escapeXmlTags(item.answer)}`
    );
    sections.push(
      `<clarification_answers>\n${answerLines.join("\n")}\n</clarification_answers>`
    );
  }

  sections.push(
    "Reminder: Copy every quote verbatim from <client_request>. Never promote AI assumptions or suggestions to confirmed requirements. Output valid JSON only."
  );

  return sections.join("\n\n");
}

export { buildSchemaRepairPrompt } from "../utils/serviceHelpers";
