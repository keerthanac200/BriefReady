import express, { Router } from 'express';
import { env } from '../config/env';
import { transcribeVoice } from '../controllers/voice.controller';
import { optionalAuth } from '../middlewares/auth.middleware';
import { aiEndpointRateLimiter } from '../middlewares/rate-limit.middleware';
import { audioUploadMiddleware } from '../middlewares/upload.middleware';

export const voiceRouter = Router();

// Base64 expands binary payload by ~33%; allow envelope overhead aligned with VOICE_MAX_FILE_SIZE_BYTES
const maxVoiceJsonBytes = Math.ceil(env.VOICE_MAX_FILE_SIZE_BYTES * 1.45) + 64 * 1024;

voiceRouter.post(
  '/transcribe',
  optionalAuth,
  aiEndpointRateLimiter,
  express.json({ limit: maxVoiceJsonBytes }),
  audioUploadMiddleware,
  transcribeVoice
);
