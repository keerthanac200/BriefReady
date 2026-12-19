import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { createConfiguredAiClient } from './integrations/ai/ai.client';
import { createConfiguredChatCleanerClient } from './integrations/ai/chat-cleaner.client';
import { createConfiguredVersionComparisonClient } from './integrations/ai/version-comparison.client';
import { createConfiguredVoiceTranscriber } from './integrations/ai/voice-transcriber.client';
import { errorHandler } from './middlewares/error.middleware';
import { apiRouter } from './routes';
import { briefService } from './services/brief.service';
import { chatCleanerService } from './services/chat-cleaner.service';
import { versionComparisonService } from './services/version-comparison.service';
import { voiceService } from './services/voice.service';

/**
 * Builds and configures the Express application without binding a network port.
 */
export function createApp() {
  const aiClient = createConfiguredAiClient();
  if (aiClient) {
    briefService.setAiService(aiClient);
  }

  const chatCleaner = createConfiguredChatCleanerClient();
  if (chatCleaner) {
    chatCleanerService.setCleaner(chatCleaner);
  }

  const voiceTranscriber = createConfiguredVoiceTranscriber();
  if (voiceTranscriber) {
    voiceService.setTranscriber(voiceTranscriber);
  }

  const versionComparer = createConfiguredVersionComparisonClient();
  if (versionComparer) {
    versionComparisonService.setComparer(versionComparer);
  }

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
    })
  );

  const standardJsonParser = express.json({ limit: '1mb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/voice')) {
      next();
      return;
    }
    standardJsonParser(req, res, next);
  });

  app.use('/api', apiRouter);

  app.use((req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.originalUrl} not found`,
      },
    });
  });

  app.use(errorHandler);

  return app;
}
