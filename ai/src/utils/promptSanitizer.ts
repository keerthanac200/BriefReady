/**
 * Neutralizes XML-like delimiter tags inside untrusted user/client text
 * so pasted conversations, transcripts, or briefs cannot break out of prompt sections.
 */
const PROMPT_XML_TAGS = [
  "client_request",
  "project_context",
  "clarification_answers",
  "validation_errors",
  "input_source",
  "conversation_input",
  "conversation_context",
  "previous_version",
  "current_version",
  "comparison_context",
].join("|");

const TAG_REGEX = new RegExp(`</?(?:${PROMPT_XML_TAGS})(?:\\s[^>]*)?>`, "gi");

export function escapeXmlTags(text: string): string {
  return text.replace(TAG_REGEX, (match) =>
    match.replace(/</g, "&lt;").replace(/>/g, "&gt;")
  );
}
