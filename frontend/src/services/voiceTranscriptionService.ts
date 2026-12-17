import type {
  SpeechRecognitionConstructor,
  VoiceTranscriptionPayload,
  VoiceTranscriptionResponse,
} from '@/types/voice';

export class VoiceTranscriptionPendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceTranscriptionPendingError';
  }
}

/**
 * Detects whether the current browser exposes the Web Speech API
 * (SpeechRecognition or webkitSpeechRecognition).
 */
export function getBrowserSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;

  const speechWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };

  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

/**
 * Checks whether standard MediaDevices microphone capture is supported in the current context.
 */
export function isMicrophoneCaptureSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
}

/**
 * Isolated backend transcription integration boundary.
 *
 * PENDING BACKEND & AI INTEGRATION:
 * - Used when browser Web Speech API is unavailable or when server-side transcription
 *   (e.g., Gemini multimodal audio / Whisper) is configured.
 * - Connect VITE_VOICE_TRANSCRIPTION_ENDPOINT to accept multipart/form-data containing
 *   `audio` (Blob), `durationSeconds`, and `language`, returning { success: true, data: VoiceTranscriptionResponse }.
 */
export async function transcribeRecordedAudio(
  payload: VoiceTranscriptionPayload
): Promise<VoiceTranscriptionResponse> {
  const configuredEndpoint = (import.meta.env.VITE_VOICE_TRANSCRIPTION_ENDPOINT ?? '').trim();

  if (!configuredEndpoint) {
    throw new VoiceTranscriptionPendingError(
      'Audio was captured, but server-side transcription is pending backend integration. Use a Chromium-based browser for Web Speech API support or connect VITE_VOICE_TRANSCRIPTION_ENDPOINT, or type/edit your transcript below.'
    );
  }

  const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
  const endpoint = configuredEndpoint.startsWith('http')
    ? configuredEndpoint
    : `${baseUrl}${configuredEndpoint}`;

  const formData = new FormData();
  formData.append('audio', payload.audioBlob, 'brief-voice-note.webm');
  formData.append('durationSeconds', String(payload.durationSeconds));
  if (payload.language) {
    formData.append('language', payload.language);
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  let body: {
    success?: boolean;
    data?: VoiceTranscriptionResponse;
    error?: { message?: string };
  };

  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new Error(`Unexpected response from transcription API (HTTP ${response.status}).`);
  }

  if (!response.ok || !body.success || !body.data) {
    throw new Error(
      body.error?.message ?? `Unable to transcribe audio (HTTP ${response.status}).`
    );
  }

  return body.data;
}
