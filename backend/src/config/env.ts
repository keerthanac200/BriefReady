import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  SUPABASE_ANON_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  SUPABASE_SERVICE_ROLE_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  AI_SERVICE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  AI_SERVICE_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  AI_ANALYZE_PATH: z.preprocess(emptyToUndefined, z.string().min(1).default('/analyze')),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(45000),
  GEMINI_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  GEMINI_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default('gemini-3.5-flash-lite')),
  GEMINI_CLEANER_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  GEMINI_TRANSCRIBE_MODEL: z.preprocess(
    emptyToUndefined,
    z.string().min(1).default('gemini-3.5-transcribe')
  ),
  VOICE_MAX_FILE_SIZE_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(50 * 1024 * 1024)
    .default(15 * 1024 * 1024),
  VOICE_MAX_DURATION_SECONDS: z.coerce.number().int().min(10).max(3600).default(600),
  AI_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  AI_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(10000).default(30),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const corsOrigins = parsed.data.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const env = {
  ...parsed.data,
  corsOrigins,
} as const;
