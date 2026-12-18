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
  | 'file_too_large'
  | 'unsupported_format'
  | 'transcription_empty'
  | 'recording_error';

export type VoiceTranscriptionMode = 'smart' | 'verbatim';

export interface VoiceTranscriptionPayload {
  audioBlob: Blob;
  mimeType: string;
  mode: VoiceTranscriptionMode;
  languageCodes: string;
  durationSeconds?: number;
  sourceText?: string;
}

export type BriefInputSource = 'text' | 'voice_transcript' | 'cleaned_chat';

export interface VoiceAnalysisMetadata {
  wasTranscriptEdited?: boolean;
  language?: string;
  durationSeconds?: number;
}

export interface VoiceAnalysisPayloadTemplate {
  rawRequest: string;
  additionalContext?: string;
  inputSource?: 'voice_transcript';
  voiceMetadata?: VoiceAnalysisMetadata;
}

export interface VoiceTranscriptionResponse {
  transcript: string;
  mode: VoiceTranscriptionMode;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  analysisPayloadTemplate: VoiceAnalysisPayloadTemplate;
  modelMetadata?: {
    provider: string;
    model?: string;
    processedAt: string;
  };
}

/**
 * Minimal browser Web Speech API type declarations for strict TypeScript builds.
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
