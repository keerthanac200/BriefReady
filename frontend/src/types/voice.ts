export type VoiceRecordingStatus =
  | 'idle'
  | 'requesting_permission'
  | 'recording'
  | 'processing'
  | 'error';

export type VoiceErrorCode =
  | 'permission_denied'
  | 'unsupported_browser'
  | 'no_microphone'
  | 'recording_error'
  | 'transcription_pending';

export type VoiceCaptureMode = 'browser_speech' | 'audio_recording' | 'unsupported';

export interface VoiceTranscriptionPayload {
  audioBlob: Blob;
  mimeType: string;
  durationSeconds: number;
  language?: string;
}

export interface VoiceTranscriptionResponse {
  transcript: string;
  confidence?: number;
  provider: string;
  processedAt: string;
}

/**
 * Minimal browser Web Speech API type declarations for strict TypeScript builds
 * without relying on non-standard lib.dom extensions.
 */
export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  item(index: number): SpeechRecognitionAlternativeLike;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  item(index: number): SpeechRecognitionResultLike;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
