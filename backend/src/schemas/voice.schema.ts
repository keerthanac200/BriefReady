import { z } from 'zod';
import { env } from '../config/env';

export const GEMINI_AUDIO_MIME_TYPES = [
  'audio/wav',
  'audio/mp3',
  'audio/aiff',
  'audio/aac',
  'audio/ogg',
  'audio/flac',
  'audio/mpeg',
  'audio/m4a',
  'audio/l16',
  'audio/opus',
  'audio/alaw',
  'audio/mulaw',
  'audio/webm',
] as const;

export type GeminiAudioMimeType = (typeof GEMINI_AUDIO_MIME_TYPES)[number];

const MIME_ALIAS_MAP: Record<string, GeminiAudioMimeType> = {
  'audio/wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/mp3': 'audio/mp3',
  'audio/mpeg': 'audio/mpeg',
  'audio/mpeg3': 'audio/mp3',
  'audio/x-mpeg-3': 'audio/mp3',
  'audio/aiff': 'audio/aiff',
  'audio/x-aiff': 'audio/aiff',
  'audio/aac': 'audio/aac',
  'audio/x-aac': 'audio/aac',
  'audio/ogg': 'audio/ogg',
  'application/ogg': 'audio/ogg',
  'audio/flac': 'audio/flac',
  'audio/x-flac': 'audio/flac',
  'audio/m4a': 'audio/m4a',
  'audio/x-m4a': 'audio/m4a',
  'audio/mp4': 'audio/m4a',
  'audio/l16': 'audio/l16',
  'audio/opus': 'audio/opus',
  'audio/alaw': 'audio/alaw',
  'audio/mulaw': 'audio/mulaw',
  'audio/webm': 'audio/webm',
  'video/webm': 'audio/webm',
};

const EXTENSION_MIME_MAP: Record<string, GeminiAudioMimeType> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mp3',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/m4a',
  '.mp4': 'audio/m4a',
  '.opus': 'audio/opus',
  '.webm': 'audio/webm',
};

/**
 * Normalizes a Content-Type / MIME type (stripping codec parameters) to a Gemini-supported audio MIME type.
 */
export function normalizeAudioMimeType(
  rawMimeType: string | undefined,
  fileName?: string
): GeminiAudioMimeType | null {
  if (rawMimeType) {
    const baseMime = rawMimeType.split(';')[0]?.trim().toLowerCase();
    if (baseMime && baseMime in MIME_ALIAS_MAP) {
      return MIME_ALIAS_MAP[baseMime];
    }
    if (baseMime === 'application/octet-stream' && fileName) {
      const dotIdx = fileName.lastIndexOf('.');
      if (dotIdx !== -1) {
        const ext = fileName.slice(dotIdx).toLowerCase();
        return EXTENSION_MIME_MAP[ext] ?? null;
      }
    }
    return null;
  }

  if (fileName) {
    const dotIdx = fileName.lastIndexOf('.');
    if (dotIdx !== -1) {
      const ext = fileName.slice(dotIdx).toLowerCase();
      return EXTENSION_MIME_MAP[ext] ?? null;
    }
  }

  return null;
}

/**
 * Rejects obvious non-audio file signatures (images, PDFs, HTML/JSON text) disguised with audio MIME headers.
 */
export function hasDisallowedNonAudioHeader(buffer: Buffer): boolean {
  if (buffer.length < 4) return true;
  const ascii4 = buffer.subarray(0, 4).toString('ascii');
  if (ascii4 === '%PDF' || ascii4 === 'GIF8') return true;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true; // PNG
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true; // JPEG
  }
  const headText = buffer.subarray(0, 32).toString('utf8').trimStart().toLowerCase();
  if (headText.startsWith('<!doctype') || headText.startsWith('<html') || headText.startsWith('<svg')) {
    return true;
  }
  return false;
}

export const transcriptionModeSchema = z.enum(['smart', 'verbatim']).default('smart');

const languageCodesPreprocessor = (value: unknown): unknown => {
  if (typeof value === 'string') {
    const parts = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts : undefined;
  }
  return value;
};

export const voiceMetadataSchema = z.object({
  mode: transcriptionModeSchema.optional().default('smart'),
  languageCodes: z.preprocess(
    languageCodesPreprocessor,
    z
      .array(
        z
          .string()
          .trim()
          .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/, 'Invalid BCP-47 language code')
      )
      .max(5)
      .optional()
  ),
  durationSeconds: z.coerce
    .number()
    .finite()
    .positive('durationSeconds must be greater than 0')
    .max(
      env.VOICE_MAX_DURATION_SECONDS,
      `Audio duration cannot exceed ${env.VOICE_MAX_DURATION_SECONDS} seconds`
    )
    .optional(),
  sourceText: z.string().trim().max(65536).optional(),
});

export const voiceJsonBodySchema = voiceMetadataSchema.extend({
  audioBase64: z
    .string()
    .trim()
    .min(8, 'audioBase64 is required'),
  mimeType: z.string().trim().min(3, 'mimeType is required').max(120),
  fileName: z.string().trim().max(255).optional(),
});

export type TranscriptionMode = z.infer<typeof transcriptionModeSchema>;
export type VoiceMetadataInput = z.infer<typeof voiceMetadataSchema>;
export type VoiceJsonBodyInput = z.infer<typeof voiceJsonBodySchema>;
