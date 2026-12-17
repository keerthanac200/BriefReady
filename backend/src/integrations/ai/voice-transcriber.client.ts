import type { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import type { GeminiAudioMimeType, TranscriptionMode } from '../../schemas/voice.schema';
import type { VoiceMetadataInput } from '../../types/ai-contract.types';
import { AppError } from '../../utils/app-error';
import { createGeminiClient, mapGeminiError, withGeminiRetries } from './gemini.shared';

export interface VoiceTranscriptionInput {
  audioBuffer: Buffer;
  mimeType: GeminiAudioMimeType;
  mode: TranscriptionMode;
  languageCodes?: string[];
  durationSeconds?: number;
  sourceText?: string;
}

export interface VoiceTranscriptionResult {
  transcript: string;
  mode: TranscriptionMode;
  mimeType: GeminiAudioMimeType;
  sizeBytes: number;
  durationSeconds?: number;
  analysisPayloadTemplate: {
    rawRequest: string;
    additionalContext: string;
    inputSource: 'voice_transcript';
    voiceMetadata?: VoiceMetadataInput;
  };
  modelMetadata: {
    provider: string;
    model: string;
    processedAt: string;
  };
}

export interface VoiceTranscriber {
  transcribe(input: VoiceTranscriptionInput): Promise<VoiceTranscriptionResult>;
}

function extractTranscriptFromInteraction(interaction: {
  output_text?: string | null;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (interaction.output_text && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }

  for (const step of interaction.steps ?? []) {
    if (step.type !== 'model_output') continue;
    const textParts = (step.content ?? [])
      .filter((part) => part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text!.trim())
      .filter(Boolean);
    if (textParts.length > 0) {
      return textParts.join(' ').trim();
    }
  }

  return '';
}

/**
 * Server-side speech-to-text adapter backed by Gemini 3.5 Transcribe (`v1beta` Interactions API).
 * Audio is transmitted inline from memory with `store: false` and never persisted on disk.
 */
export class GeminiVoiceTranscriberClient implements VoiceTranscriber {
  private readonly client: GoogleGenAI;

  constructor(
    private readonly options: {
      apiKey: string;
      model: string;
      timeoutMs: number;
      maxRetries?: number;
      sleepFn?: (ms: number) => Promise<void>;
      client?: GoogleGenAI;
    }
  ) {
    this.client =
      options.client ??
      createGeminiClient({
        apiKey: options.apiKey,
        timeoutMs: options.timeoutMs,
        apiVersion: 'v1beta',
      });
  }

  async transcribe(input: VoiceTranscriptionInput): Promise<VoiceTranscriptionResult> {
    const base64Audio = input.audioBuffer.toString('base64');

    const transcriptionConfig: {
      mode: 'smart' | 'verbatim' | { type: 'smart'; source_text?: string };
      language_codes?: string[];
    } = {
      mode:
        input.mode === 'smart' && input.sourceText
          ? { type: 'smart', source_text: input.sourceText }
          : input.mode,
      ...(input.languageCodes && input.languageCodes.length > 0
        ? { language_codes: input.languageCodes }
        : {}),
    };

    let interaction: {
      output_text?: string | null;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
    };

    try {
      interaction = await withGeminiRetries(
        () =>
          this.client.interactions.create({
            model: this.options.model,
            store: false,
            input: [
              {
                type: 'audio',
                data: base64Audio,
                mime_type: input.mimeType,
              },
            ],
            generation_config: {
              transcription_config: transcriptionConfig,
            },
          }),
        {
          context: 'Audio transcription',
          maxRetries: this.options.maxRetries ?? 2,
          sleepFn: this.options.sleepFn,
        }
      );
    } catch (error) {
      const mapped = mapGeminiError(error, 'Audio transcription');
      if (mapped.statusCode === 400) {
        throw new AppError(
          422,
          'TRANSCRIPTION_FAILED',
          'Audio file could not be decoded or transcribed. Ensure the recording is a valid audio stream.'
        );
      }
      throw mapped;
    }

    const transcript = extractTranscriptFromInteraction(interaction);
    if (!transcript) {
      throw new AppError(
        422,
        'TRANSCRIPTION_EMPTY',
        'No speech could be detected in the audio recording'
      );
    }

    const voiceMetadata: VoiceMetadataInput = {
      ...(input.languageCodes?.[0] ? { language: input.languageCodes[0] } : {}),
      ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
    };

    return {
      transcript,
      mode: input.mode,
      mimeType: input.mimeType,
      sizeBytes: input.audioBuffer.length,
      ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
      analysisPayloadTemplate: {
        rawRequest: transcript,
        additionalContext: 'Transcribed from voice requirement input',
        inputSource: 'voice_transcript',
        ...(Object.keys(voiceMetadata).length > 0 ? { voiceMetadata } : {}),
      },
      modelMetadata: {
        provider: 'google-gemini',
        model: this.options.model,
        processedAt: new Date().toISOString(),
      },
    };
  }
}

export function createConfiguredVoiceTranscriber(): VoiceTranscriber | undefined {
  if (!env.GEMINI_API_KEY) {
    return undefined;
  }
  return new GeminiVoiceTranscriberClient({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_TRANSCRIBE_MODEL,
    timeoutMs: env.AI_TIMEOUT_MS,
  });
}
