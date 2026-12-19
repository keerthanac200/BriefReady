import type { ChatCleanerAnalyzer } from '../integrations/ai/chat-cleaner.client';
import type { CleanChatInput, CleanedChatResult } from '../schemas/chat-cleaner.schema';
import { AppError } from '../utils/app-error';

/**
 * Orchestrates the Messy Chat Cleaner extraction workflow independently of brief analysis.
 */
export class ChatCleanerService {
  constructor(private cleaner?: ChatCleanerAnalyzer) {}

  setCleaner(cleaner: ChatCleanerAnalyzer): void {
    this.cleaner = cleaner;
  }

  async cleanConversation(input: CleanChatInput): Promise<CleanedChatResult> {
    if (!this.cleaner) {
      throw new AppError(
        503,
        'AI_SERVICE_NOT_CONNECTED',
        'Gemini API is not configured. Set GEMINI_API_KEY on the server to enable Messy Chat Cleaner.'
      );
    }

    return this.cleaner.cleanConversation(input);
  }
}

export const chatCleanerService = new ChatCleanerService();
