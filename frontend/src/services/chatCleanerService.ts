import { ApiError, apiRequest, sanitizeOptionalMetadata } from '@/services/apiClient';
import type {
  BackendCleanChatResponse,
  CleanChatRequestPayload,
  CleanedChatResult,
} from '@/types/chatCleaner';

export const MIN_CHAT_CONVERSATION_LENGTH = 15;
export const MAX_CHAT_CONVERSATION_LENGTH = 40000;

function mapBackendChatResponse(data: BackendCleanChatResponse): CleanedChatResult {
  return {
    sourceType: data.sourceType,
    projectRequirements: (data.projectRequirements ?? []).map((item, idx) => ({
      id: `req-${idx + 1}`,
      text: item.description ? `${item.title}: ${item.description}` : item.title,
      badge: [item.priority, item.category, item.status].filter(Boolean).join(' · ') || undefined,
      meta: item.speaker ? `Speaker: ${item.speaker}` : undefined,
      quote: item.sourceQuote,
    })),
    deliverables: (data.deliverables ?? []).map((item, idx) => ({
      id: `del-${idx + 1}`,
      text: item.description ? `${item.title}: ${item.description}` : item.title,
      badge: item.basis,
      quote: item.sourceQuote,
    })),
    deadlines: (data.deadlines ?? []).map((item, idx) => ({
      id: `dl-${idx + 1}`,
      text: `${item.item} — ${item.dateOrTimeframe}`,
      badge: item.isHardDeadline ? 'Hard deadline' : 'Target',
      meta: item.speaker ? `Speaker: ${item.speaker}` : undefined,
      quote: item.sourceQuote,
    })),
    clientExpectations: (data.clientExpectations ?? []).map((item, idx) => ({
      id: `exp-${idx + 1}`,
      text: item.expectation,
      badge: [item.category, item.isExplicit === false ? 'Implicit' : 'Explicit']
        .filter(Boolean)
        .join(' · '),
      quote: item.sourceQuote,
    })),
    constraints: (data.constraints ?? []).map((item, idx) => ({
      id: `con-${idx + 1}`,
      text: item.description,
      badge: item.type,
      quote: item.sourceQuote,
    })),
    irrelevantMessages: (data.irrelevantMessages ?? []).map((item, idx) => ({
      id: `irr-${idx + 1}`,
      text: item.message,
      badge: item.reason,
      meta: item.speaker ? `Speaker: ${item.speaker}` : undefined,
    })),
    missingInformation: (data.missingInformation ?? []).map((item, idx) => ({
      id: `miss-${idx + 1}`,
      text: item.whyItMatters ? `${item.topic}: ${item.whyItMatters}` : item.topic,
      badge: item.impact,
    })),
    clarificationQuestions: (data.clarificationQuestions ?? []).map((item, idx) => ({
      id: `cq-${idx + 1}`,
      text: item.question,
      badge: [item.priority, item.targetAudience].filter(Boolean).join(' · ') || undefined,
      meta: item.whyAsking,
    })),
    contradictions: (data.contradictions ?? []).map((item, idx) => ({
      id: `contra-${idx + 1}`,
      text: item.summary,
      meta:
        item.statementA && item.statementB
          ? `"${item.statementA}" vs "${item.statementB}"${
              item.resolutionNeeded ? ` — Resolution: ${item.resolutionNeeded}` : ''
            }`
          : item.resolutionNeeded,
    })),
    cleanedBriefInput: data.cleanedBriefInput ?? '',
    modelMetadata: data.modelMetadata,
  };
}

/**
 * Calls POST /api/chat/clean using `sourceType` per API_CONTRACTS.md.
 */
export async function cleanClientConversation(
  payload: CleanChatRequestPayload
): Promise<CleanedChatResult> {
  const trimmed = payload.rawConversation.trim();
  if (trimmed.length < MIN_CHAT_CONVERSATION_LENGTH) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `Please paste at least ${MIN_CHAT_CONVERSATION_LENGTH} characters of client conversation before running the cleaner.`
    );
  }

  if (trimmed.length > MAX_CHAT_CONVERSATION_LENGTH) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `Conversation exceeds the ${MAX_CHAT_CONVERSATION_LENGTH.toLocaleString()}-character limit (${trimmed.length.toLocaleString()} characters). Please trim older messages and try again.`
    );
  }

  const requestBody: Record<string, unknown> = {
    rawConversation: trimmed,
    sourceType: payload.sourceType,
  };

  const projectTitle = sanitizeOptionalMetadata(payload.projectTitle, 160);
  const clientName = sanitizeOptionalMetadata(payload.clientName, 120);
  const projectType = sanitizeOptionalMetadata(payload.projectType, 80);

  if (projectTitle) requestBody.projectTitle = projectTitle;
  if (clientName) requestBody.clientName = clientName;
  if (projectType) requestBody.projectType = projectType;

  const { data } = await apiRequest<BackendCleanChatResponse>('/api/chat/clean', {
    method: 'POST',
    auth: 'optional',
    body: JSON.stringify(requestBody),
  });

  return mapBackendChatResponse(data);
}
