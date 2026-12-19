import { env } from '../config/env';
import type {
  VoiceTranscriber,
  VoiceTranscriptionResult,
} from '../integrations/ai/voice-transcriber.client';
import {
  hasDisallowedNonAudioHeader,
  normalizeAudioMimeType,
  voiceJsonBodySchema,
  voiceMetadataSchema,
} from '../schemas/voice.schema';
import { AppError } from '../utils/app-error';

export interface VoiceUploadInput {
  file?: {
    buffer: Buffer;
    mimetype: string;
    originalname: string;
    size: number;
  };
  body: unknown;
}

const MIN_AUDIO_BYTES = 16;

/**
 * Validates audio payloads (multipart upload or JSON base64) and delegates in-memory transcription.
 */
export class VoiceService {
  constructor(private transcriber?: VoiceTranscriber) {}

  setTranscriber(transcriber: VoiceTranscriber): void {
    this.transcriber = transcriber;
  }

  async transcribeVoiceInput(input: VoiceUploadInput): Promise<VoiceTranscriptionResult> {
    if (!this.transcriber) {
      throw new AppError(
        503,
        'VOICE_TRANSCRIPTION_NOT_CONFIGURED',
        'Speech-to-text service is not configured. Set GEMINI_API_KEY on the server to enable /api/voice/transcribe.'
      );
    }

    let audioBuffer: Buffer;
    let rawMimeType: string | undefined;
    let fileName: string | undefined;
    let mode: 'smart' | 'verbatim' = 'smart';
    let languageCodes: string[] | undefined;
    let durationSeconds: number | undefined;
    let sourceText: string | undefined;

    if (input.file) {
      const metadata = voiceMetadataSchema.parse(input.body ?? {});
      audioBuffer = input.file.buffer;
      rawMimeType = input.file.mimetype;
      fileName = input.file.originalname;
      mode = metadata.mode;
      languageCodes = metadata.languageCodes;
      durationSeconds = metadata.durationSeconds;
      sourceText = metadata.sourceText;
    } else {
      const jsonBody = voiceJsonBodySchema.parse(input.body ?? {});
      const cleanedBase64 = jsonBody.audioBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleanedBase64) || cleanedBase64.length % 4 !== 0) {
        throw new AppError(400, 'INVALID_AUDIO_DATA', 'audioBase64 must be a valid base64 string');
      }

      audioBuffer = Buffer.from(cleanedBase64, 'base64');
      rawMimeType = jsonBody.mimeType;
      fileName = jsonBody.fileName;
      mode = jsonBody.mode;
      languageCodes = jsonBody.languageCodes;
      durationSeconds = jsonBody.durationSeconds;
      sourceText = jsonBody.sourceText;
    }

    if (audioBuffer.length === 0) {
      throw new AppError(400, 'EMPTY_AUDIO_FILE', 'Audio file cannot be empty');
    }

    if (audioBuffer.length < MIN_AUDIO_BYTES) {
      throw new AppError(
        400,
        'INVALID_AUDIO_DATA',
        'Audio payload is too small to contain valid audio data'
      );
    }

    if (audioBuffer.length > env.VOICE_MAX_FILE_SIZE_BYTES) {
      throw new AppError(
        413,
        'AUDIO_FILE_TOO_LARGE',
        `Audio file exceeds the maximum allowed size of ${Math.round(env.VOICE_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB`
      );
    }

    const normalizedMimeType = normalizeAudioMimeType(rawMimeType, fileName);
    if (!normalizedMimeType) {
      throw new AppError(
        415,
        'UNSUPPORTED_AUDIO_FORMAT',
        `Unsupported audio format "${rawMimeType ?? 'unknown'}". Supported formats: wav, mp3, mpeg, webm, ogg, m4a, aac, flac, opus, aiff.`
      );
    }

    if (hasDisallowedNonAudioHeader(audioBuffer)) {
      throw new AppError(
        400,
        'INVALID_AUDIO_DATA',
        'Uploaded file content does not appear to be a valid audio file'
      );
    }

    return this.transcriber.transcribe({
      audioBuffer,
      mimeType: normalizedMimeType,
      mode,
      languageCodes,
      durationSeconds,
      sourceText,
    });
  }
}

export const voiceService = new VoiceService();
