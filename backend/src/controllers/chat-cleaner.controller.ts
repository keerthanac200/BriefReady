import type { Request, Response } from 'express';
import type { CleanChatInput } from '../schemas/chat-cleaner.schema';
import { chatCleanerService } from '../services/chat-cleaner.service';

export async function cleanChatConversation(req: Request, res: Response): Promise<void> {
  const input = req.validated?.body as CleanChatInput;
  const cleaned = await chatCleanerService.cleanConversation(input);

  res.status(200).json({
    success: true,
    data: cleaned,
  });
}
