import { Router } from 'express';
import { cleanChatConversation } from '../controllers/chat-cleaner.controller';
import { optionalAuth } from '../middlewares/auth.middleware';
import { aiEndpointRateLimiter } from '../middlewares/rate-limit.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import { cleanChatBodySchema } from '../schemas/chat-cleaner.schema';

export const chatRouter = Router();

chatRouter.post(
  '/clean',
  optionalAuth,
  aiEndpointRateLimiter,
  validateRequest({ body: cleanChatBodySchema }),
  cleanChatConversation
);
