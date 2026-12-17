import type {
  CleanChatRequestPayload,
  CleanedChatResult,
} from '@/types/chatCleaner';

export class ChatCleanerPendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChatCleanerPendingError';
  }
}

/**
 * Isolated frontend integration boundary for the Messy Chat Cleaner feature.
 *
 * PENDING BACKEND & AI INTEGRATION:
 * - No backend endpoint is currently implemented for chat conversation cleaning.
 * - When ready, set VITE_CHAT_CLEANER_ENDPOINT (or wire the agreed backend route)
 *   to accept POST JSON: { rawConversation: string, sourceFormat: string }
 *   and return { success: true, data: CleanedChatResult }.
 */
export async function cleanClientConversation(
  payload: CleanChatRequestPayload
): Promise<CleanedChatResult> {
  const trimmed = payload.rawConversation.trim();
  if (!trimmed) {
    throw new Error('Please paste a client conversation before running the cleaner.');
  }

  const configuredEndpoint = (import.meta.env.VITE_CHAT_CLEANER_ENDPOINT ?? '').trim();

  if (!configuredEndpoint) {
    throw new ChatCleanerPendingError(
      'AI chat extraction is pending backend integration. Connect the chat-cleaner AI endpoint via chatCleanerService.ts (or VITE_CHAT_CLEANER_ENDPOINT) to automatically extract requirements, deliverables, deadlines, expectations, constraints, and irrelevant messages.'
    );
  }

  const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
  const endpoint = configuredEndpoint.startsWith('http')
    ? configuredEndpoint
    : `${baseUrl}${configuredEndpoint}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rawConversation: trimmed,
      sourceFormat: payload.sourceFormat,
    }),
  });

  let body: {
    success?: boolean;
    data?: CleanedChatResult;
    error?: { message?: string };
  };

  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new Error(`Unexpected response from chat cleaner API (HTTP ${response.status}).`);
  }

  if (!response.ok || !body.success || !body.data) {
    throw new Error(
      body.error?.message ?? `Unable to clean conversation (HTTP ${response.status}).`
    );
  }

  return {
    ...body.data,
    meta: {
      ...body.data.meta,
      isBackendConnected: true,
    },
  };
}
