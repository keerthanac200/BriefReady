import { ApiError, apiRequest } from '@/services/apiClient';
import type {
  SpeechRecognitionConstructor,
  VoiceTranscriptionPayload,
  VoiceTranscriptionResponse,
} from '@/types/voice';

export const MAX_VOICE_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MiB default backend limit
export const MAX_VOICE_DURATION_SECONDS = 600; // 10 minutes default backend limit

/**
 * Detects whether the current browser exposes the Web Speech API
 * (used as live preview / fallback if server transcription is unavailable).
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
  return Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export function getPreferredRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }

  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];

  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function getExtensionForMimeType(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('flac')) return 'flac';
  return 'webm';
}

/**
 * Uploads recorded audio to POST /api/voice/transcribe as multipart/form-data
 * using `audio`, `mode`, `languageCodes`, `durationSeconds`, and optional `sourceText`.
 * Never sets Content-Type manually so the browser provides the multipart boundary.
 */
export async function transcribeRecordedAudio(
  payload: VoiceTranscriptionPayload
): Promise<VoiceTranscriptionResponse> {
  if (payload.audioBlob.size === 0) {
    throw new ApiError(
      400,
      'EMPTY_AUDIO_FILE',
      'Recorded audio is empty. Please speak into your microphone and try again.'
    );
  }

  if (payload.audioBlob.size > MAX_VOICE_FILE_SIZE_BYTES) {
    throw new ApiError(
      413,
      'AUDIO_FILE_TOO_LARGE',
      'Recorded audio exceeds the 15 MB upload limit. Please record a shorter clip.'
    );
  }

  const ext = getExtensionForMimeType(payload.mimeType);
  const formData = new FormData();
  formData.append('audio', payload.audioBlob, `brief-voice-note.${ext}`);
  formData.append('mode', payload.mode);

  const normalizedCodes = payload.languageCodes
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 5)
    .join(',');

  if (normalizedCodes) {
    formData.append('languageCodes', normalizedCodes);
  }

  if (
    payload.durationSeconds !== undefined &&
    payload.durationSeconds > 0 &&
    payload.durationSeconds <= MAX_VOICE_DURATION_SECONDS
  ) {
    formData.append('durationSeconds', String(payload.durationSeconds));
  }

  if (payload.sourceText?.trim()) {
    formData.append('sourceText', payload.sourceText.trim().slice(0, 65536));
  }

  const { data } = await apiRequest<VoiceTranscriptionResponse>(
    '/api/voice/transcribe',
    {
      method: 'POST',
      auth: 'optional',
      body: formData,
    }
  );

  return data;
}
