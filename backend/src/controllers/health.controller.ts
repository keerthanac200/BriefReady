import type { Request, Response } from 'express';
import { env } from '../config/env';
import { isSupabaseConfigured } from '../config/supabase';
import { isAiServiceConfigured } from '../integrations/ai/ai.client';

/**
 * Returns service liveness status and runtime integration readiness.
 */
export function getHealth(_req: Request, res: Response): void {
  const geminiConfigured = Boolean(env.GEMINI_API_KEY);
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'briefready-backend',
      environment: env.NODE_ENV,
      databaseConfigured: isSupabaseConfigured(),
      aiConfigured: isAiServiceConfigured(),
      geminiConfigured,
      chatCleanerConfigured: geminiConfigured,
      voiceTranscriptionConfigured: geminiConfigured,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      timestamp: new Date().toISOString(),
    },
  });
}
