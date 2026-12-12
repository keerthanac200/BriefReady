import cors from 'cors';
import express, { type Request, type Response } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { createConfiguredAiClient } from './integrations/ai/ai.client';
import { errorHandler } from './middlewares/error.middleware';
import { apiRouter } from './routes';
import { briefService } from './services/brief.service';

/**
 * Builds and configures the Express application without binding a network port.
 */
export function createApp() {
  const aiClient = createConfiguredAiClient();
  if (aiClient) {
    briefService.setAiService(aiClient);
  }

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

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
