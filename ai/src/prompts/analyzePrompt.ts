import type { ValidatedAnalyzeBriefInput } from "../schemas/inputSchema";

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

/**
 * Builds a single-retry repair prompt if Gemini's initial structured response failed Zod validation.
 */
export function buildSchemaRepairPrompt(
  originalUserPrompt: string,
  validationErrors: string
): string {
  return `${originalUserPrompt}

PREVIOUS OUTPUT FAILED VALIDATION. Fix all schema issues listed below and return valid JSON matching the schema:
<validation_errors>
${validationErrors}
</validation_errors>`;
}

/**
 * Neutralizes closing XML delimiter tags inside untrusted user text to prevent tag breakout.
 */
function escapeXmlTags(text: string): string {
  return text.replace(
    /<\/?(client_request|project_context|clarification_answers|validation_errors)>/gi,
    (match) => match.replace("<", "&lt;").replace(">", "&gt;")
  );
}
