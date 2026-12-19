import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Eraser,
  Info,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Square,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  buildAnalyzeLimitMessage,
  getCombinedAnalyzeLength,
  getMaxRawRequestLengthForContext,
  MAX_ANALYZE_REQUEST_LENGTH,
  MIN_ANALYZE_REQUEST_LENGTH,
} from '@/services/analysisService';
import { ApiError } from '@/services/apiClient';
import {
  getBrowserSpeechRecognitionConstructor,
  getPreferredRecorderMimeType,
  isMicrophoneCaptureSupported,
  MAX_VOICE_DURATION_SECONDS,
  transcribeRecordedAudio,
} from '@/services/voiceTranscriptionService';
import { useBriefStore } from '@/store/useBriefStore';
import type {
  SpeechRecognitionLike,
  VoiceErrorCode,
  VoiceRecordingStatus,
  VoiceTranscriptionMode,
} from '@/types/voice';
import type { AnalyzeRequestOptions } from '@/services/analysisService';

const WAVEFORM_BAR_COUNT = 28;
const IDLE_WAVEFORM = Array.from({ length: WAVEFORM_BAR_COUNT }, () => 12);
const DEFAULT_VOICE_CONTEXT = 'Transcribed from voice requirement input';

const LANGUAGE_CODE_OPTIONS = [
  { value: 'en-US', label: 'English (US) · en-US' },
  { value: 'en-IN', label: 'English (India) · en-IN' },
  { value: 'en-US,hi-IN', label: 'English + Hindi · en-US,hi-IN' },
  { value: 'en-GB', label: 'English (UK) · en-GB' },
];

const MODE_OPTIONS: Array<{ value: VoiceTranscriptionMode; label: string }> = [
  { value: 'smart', label: 'Smart Clean (remove filler words)' },
  { value: 'verbatim', label: 'Verbatim (exact words)' },
];

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoiceInputWorkspace() {
  const {
    submitTextToAnalysis,
    status: analysisStatus,
    voiceDraft,
    updateVoiceDraft,
    clearVoiceDraftTranscript,
  } = useBriefStore();

  const {
    transcript,
    mode,
    languageCodes,
    analysisTemplate,
    lastModelUsed,
    recordedTranscriptBaseline,
    recordedDurationSeconds,
    recordedLanguage,
  } = voiceDraft;

  const speechCtor = useMemo(() => getBrowserSpeechRecognitionConstructor(), []);
  const micSupported = useMemo(() => isMicrophoneCaptureSupported(), []);
  const isBrowserSupported = micSupported;

  const [recordingStatus, setRecordingStatus] = useState<VoiceRecordingStatus>(() =>
    isBrowserSupported ? 'idle' : 'error'
  );
  const [errorCode, setErrorCode] = useState<VoiceErrorCode | null>(() =>
    isBrowserSupported ? null : 'unsupported_browser'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    isBrowserSupported
      ? null
      : 'This browser or insecure context does not support microphone capture (navigator.mediaDevices.getUserMedia). You can still type or paste your requirements below.'
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const [durationSeconds, setDurationSeconds] = useState(0);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(IDLE_WAVEFORM);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const manualStopRef = useRef(false);
  const durationRef = useRef(0);
  const baseTranscriptRef = useRef('');
  const speechFallbackRef = useRef('');
  const transcriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const recordingStatusRef = useRef<VoiceRecordingStatus>(recordingStatus);
  const modeRef = useRef<VoiceTranscriptionMode>(mode);
  const languageCodesRef = useRef(languageCodes);
  const stopRecordingRef = useRef<() => void>(() => {});

  recordingStatusRef.current = recordingStatus;
  modeRef.current = mode;
  languageCodesRef.current = languageCodes;
  transcriptRef.current = transcript;
  interimTranscriptRef.current = interimTranscript;

  const isRecording = recordingStatus === 'recording';
  const isRequesting = recordingStatus === 'requesting_permission';
  const isProcessing = recordingStatus === 'processing';
  const isAnalyzing = analysisStatus === 'analyzing';

  const cleanupAudioResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors during cleanup
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors during cleanup
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }
    setWaveformLevels(IDLE_WAVEFORM);
  }, []);

  useEffect(() => {
    return () => {
      manualStopRef.current = true;
      cleanupAudioResources();
    };
  }, [cleanupAudioResources]);

  const startWaveformMeter = useCallback((stream: MediaStream) => {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const bars = Array.from({ length: WAVEFORM_BAR_COUNT }, (_, idx) => {
          const binIndex = Math.min(
            dataArray.length - 1,
            Math.floor((idx / WAVEFORM_BAR_COUNT) * dataArray.length)
          );
          const value = dataArray[binIndex] ?? 0;
          return Math.max(14, Math.min(100, Math.round((value / 255) * 100)));
        });
        setWaveformLevels(bars);
        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Fallback gracefully if Web Audio analyser cannot initialize
    }
  }, []);

  const handleStopRecording = useCallback(() => {
    const currentStatus = recordingStatusRef.current;
    if (currentStatus !== 'recording' && currentStatus !== 'requesting_permission') return;

    manualStopRef.current = true;
    const finalDuration = durationRef.current;

    const fallbackCaptured = [
      speechFallbackRef.current.trim(),
      interimTranscriptRef.current.trim(),
    ]
      .filter(Boolean)
      .join(' ');

    const preservedFallbackText = [baseTranscriptRef.current, fallbackCaptured]
      .filter(Boolean)
      .join(' ');

    if (fallbackCaptured) {
      transcriptRef.current = preservedFallbackText;
      updateVoiceDraft({ transcript: preservedFallbackText });
    }
    interimTranscriptRef.current = '';
    setInterimTranscript('');

    const activeRecorder = recorderRef.current;
    if (activeRecorder && activeRecorder.state !== 'inactive') {
      recordingStatusRef.current = 'processing';
      setRecordingStatus('processing');

      activeRecorder.onstop = async () => {
        const mimeType = activeRecorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        cleanupAudioResources();

        try {
          const response = await transcribeRecordedAudio({
            audioBlob,
            mimeType,
            mode: modeRef.current,
            languageCodes: languageCodesRef.current,
            durationSeconds: finalDuration,
            sourceText: baseTranscriptRef.current || undefined,
          });

          const nextText = baseTranscriptRef.current
            ? `${baseTranscriptRef.current}\n${response.transcript}`.trim()
            : response.transcript;
          const primaryLang =
            response.analysisPayloadTemplate?.voiceMetadata?.language ??
            (languageCodesRef.current.split(',')[0]?.trim() || null);
          const resolvedDuration =
            response.analysisPayloadTemplate?.voiceMetadata?.durationSeconds ??
            response.durationSeconds ??
            finalDuration;

          transcriptRef.current = nextText;
          updateVoiceDraft({
            transcript: nextText,
            analysisTemplate: response.analysisPayloadTemplate,
            lastModelUsed: response.modelMetadata?.model ?? null,
            recordedTranscriptBaseline: nextText,
            recordedDurationSeconds: resolvedDuration,
            recordedLanguage: primaryLang,
          });
          recordingStatusRef.current = 'idle';
          setRecordingStatus('idle');
          setErrorCode(null);
          setErrorMessage(null);
          setFallbackNotice(null);
        } catch (err) {
          if (fallbackCaptured) {
            const primaryLang = languageCodesRef.current.split(',')[0]?.trim() || null;
            transcriptRef.current = preservedFallbackText;
            updateVoiceDraft({
              transcript: preservedFallbackText,
              analysisTemplate: null,
              recordedTranscriptBaseline: preservedFallbackText,
              recordedDurationSeconds: finalDuration,
              recordedLanguage: primaryLang,
            });
            recordingStatusRef.current = 'idle';
            setRecordingStatus('idle');
            setErrorCode(null);
            setErrorMessage(null);
            setFallbackNotice(
              err instanceof Error
                ? `Backend transcription unavailable (${err.message}). Preserved browser Speech Recognition fallback transcript.`
                : 'Preserved browser Speech Recognition fallback transcript.'
            );
            return;
          }

          recordingStatusRef.current = 'error';
          setRecordingStatus('error');
          if (err instanceof ApiError) {
            if (err.status === 413 || err.code === 'AUDIO_FILE_TOO_LARGE') {
              setErrorCode('file_too_large');
            } else if (
              err.status === 415 ||
              err.code === 'UNSUPPORTED_AUDIO_FORMAT'
            ) {
              setErrorCode('unsupported_format');
            } else if (
              err.status === 422 ||
              err.code === 'TRANSCRIPTION_EMPTY' ||
              err.code === 'TRANSCRIPTION_FAILED'
            ) {
              setErrorCode('transcription_empty');
            } else {
              setErrorCode('recording_error');
            }
            setErrorMessage(err.message);
          } else {
            setErrorCode('recording_error');
            setErrorMessage(
              err instanceof Error
                ? err.message
                : 'Unable to transcribe recorded audio.'
            );
          }
        }
      };

      activeRecorder.stop();
      return;
    }

    if (fallbackCaptured) {
      const primaryLang = languageCodesRef.current.split(',')[0]?.trim() || null;
      updateVoiceDraft({
        analysisTemplate: null,
        recordedTranscriptBaseline: preservedFallbackText,
        recordedDurationSeconds: finalDuration,
        recordedLanguage: primaryLang,
      });
    }
    cleanupAudioResources();
    recordingStatusRef.current = 'idle';
    setRecordingStatus('idle');
  }, [cleanupAudioResources, updateVoiceDraft]);

  stopRecordingRef.current = handleStopRecording;

  const handleStartRecording = async () => {
    if (!micSupported) {
      setRecordingStatus('error');
      setErrorCode('unsupported_browser');
      setErrorMessage(
        'Microphone capture is not supported in this browser or requires HTTPS.'
      );
      return;
    }

    manualStopRef.current = false;
    setErrorCode(null);
    setErrorMessage(null);
    setFallbackNotice(null);
    setValidationError(null);
    setInterimTranscript('');
    setDurationSeconds(0);
    durationRef.current = 0;
    baseTranscriptRef.current = transcriptRef.current.trim();
    speechFallbackRef.current = '';
    interimTranscriptRef.current = '';
    audioChunksRef.current = [];
    recordingStatusRef.current = 'requesting_permission';
    setRecordingStatus('requesting_permission');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setRecordingStatus('error');
        setErrorCode('permission_denied');
        setErrorMessage(
          'Microphone access was denied. Enable microphone permission in your browser site settings and try again.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setRecordingStatus('error');
        setErrorCode('no_microphone');
        setErrorMessage(
          'No microphone device was detected. Connect a microphone and try again.'
        );
      } else {
        setRecordingStatus('error');
        setErrorCode('recording_error');
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to access your microphone. Please check device permissions.'
        );
      }
      return;
    }

    streamRef.current = stream;
    startWaveformMeter(stream);

    if (typeof MediaRecorder !== 'undefined') {
      try {
        const preferredMime = getPreferredRecorderMimeType();
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
        recorderRef.current = recorder;
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };
        recorder.start(250);
      } catch {
        recorderRef.current = null;
      }
    }

    if (speechCtor) {
      try {
        const recognition = new speechCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = languageCodes.split(',')[0]?.trim() || 'en-US';

        recognition.onresult = (event) => {
          let nextFinal = '';
          let nextInterim = '';

          for (let i = 0; i < event.results.length; i += 1) {
            const result = event.results[i];
            const piece = result[0]?.transcript ?? '';
            if (result.isFinal) {
              nextFinal += `${piece} `;
            } else {
              nextInterim += piece;
            }
          }

          speechFallbackRef.current = nextFinal.trim();
          const cleanInterim = nextInterim.trim();
          const combined = [baseTranscriptRef.current, speechFallbackRef.current]
            .filter(Boolean)
            .join(' ');
          transcriptRef.current = combined;
          interimTranscriptRef.current = cleanInterim;
          updateVoiceDraft({ transcript: combined });
          setInterimTranscript(cleanInterim);
        };

        recognition.onerror = () => {
          // Non-fatal: MediaRecorder still captures audio for /api/voice/transcribe
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        recognitionRef.current = null;
      }
    }

    recordingStatusRef.current = 'recording';
    setRecordingStatus('recording');
    timerRef.current = window.setInterval(() => {
      durationRef.current += 1;
      setDurationSeconds(durationRef.current);
      if (durationRef.current >= MAX_VOICE_DURATION_SECONDS) {
        stopRecordingRef.current();
      }
    }, 1000);
  };

  const activeAdditionalContext =
    analysisTemplate?.additionalContext?.trim() || DEFAULT_VOICE_CONTEXT;
  const maxTranscriptLength = getMaxRawRequestLengthForContext(activeAdditionalContext);

  const buildVoiceAnalyzeOptions = (trimmedText: string): AnalyzeRequestOptions => {
    const resolvedLanguage =
      recordedLanguage ?? analysisTemplate?.voiceMetadata?.language;
    const resolvedDuration =
      recordedDurationSeconds ?? analysisTemplate?.voiceMetadata?.durationSeconds;
    const wasTranscriptEdited =
      recordedTranscriptBaseline !== null
        ? trimmedText !== recordedTranscriptBaseline.trim()
        : true;

    return {
      additionalContext: activeAdditionalContext,
      inputSource: 'voice_transcript',
      voiceTranscriptBaseline: recordedTranscriptBaseline,
      voiceMetadata: {
        wasTranscriptEdited,
        ...(resolvedLanguage ? { language: resolvedLanguage } : {}),
        ...(typeof resolvedDuration === 'number' ? { durationSeconds: resolvedDuration } : {}),
      },
    };
  };

  const handleSubmitForAnalysis = async () => {
    const trimmed = transcript.trim();
    if (!trimmed) {
      setValidationError(
        'Record a voice note or enter transcript text before submitting for analysis.'
      );
      return;
    }

    if (trimmed.length < MIN_ANALYZE_REQUEST_LENGTH) {
      setValidationError(
        `Please include at least ${MIN_ANALYZE_REQUEST_LENGTH} characters of project details before analyzing.`
      );
      return;
    }

    if (
      getCombinedAnalyzeLength(trimmed, activeAdditionalContext) >
      MAX_ANALYZE_REQUEST_LENGTH
    ) {
      setValidationError(
        buildAnalyzeLimitMessage(trimmed, activeAdditionalContext, 'Transcript')
      );
      return;
    }

    setValidationError(null);
    await submitTextToAnalysis(trimmed, {
      autoAnalyze: true,
      ...buildVoiceAnalyzeOptions(trimmed),
    });
  };

  const trimmedTranscriptLength = transcript.trim().length;
  const combinedAnalyzeLength = getCombinedAnalyzeLength(
    transcript,
    activeAdditionalContext
  );
  const isTranscriptOverLimit =
    trimmedTranscriptLength > 0 &&
    combinedAnalyzeLength > MAX_ANALYZE_REQUEST_LENGTH;

  const combinedDisplayPreview = interimTranscript
    ? `${transcript}${transcript ? ' ' : ''}${interimTranscript}`
    : transcript;

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Page Header */}
      <div className="mx-auto max-w-3xl text-center">
        <Badge variant="teal" className="mb-3 px-3 py-1 text-xs font-medium">
          <Mic className="h-3.5 w-3.5" />
          Voice Requirement Capture
        </Badge>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#101B35] sm:text-3xl lg:text-4xl">
          Speak your client discovery notes directly into BriefReady.
        </h1>
        <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          Record project requirements hands-free after a client call, review and correct the
          generated transcript, and submit it straight to the Analysis Workspace.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Recorder Controls & Live Waveform */}
        <div className="space-y-5 lg:col-span-5">
          <Card className="overflow-hidden border-slate-200/90 bg-white shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-semibold text-[#101B35]">
                    Voice Recorder
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {micSupported
                      ? 'Uploads audio to /api/voice/transcribe (with browser speech fallback)'
                      : 'Microphone capture unavailable in this environment'}
                  </CardDescription>
                </div>

                <Badge
                  variant={
                    isRecording
                      ? 'missing'
                      : isProcessing
                        ? 'unclear'
                        : isBrowserSupported
                          ? 'teal'
                          : 'outline'
                  }
                  className="shrink-0 tabular-nums"
                >
                  {isRecording && (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-rose-600" />
                  )}
                  {isRecording
                    ? 'Recording'
                    : isRequesting
                      ? 'Requesting Mic...'
                      : isProcessing
                        ? 'Transcribing...'
                        : 'Ready'}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-5 pt-5">
              {/* Central Microphone Control & Duration */}
              <div className="flex flex-col items-center rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-6 text-center">
                <button
                  type="button"
                  disabled={!isBrowserSupported || isRequesting || isProcessing || isAnalyzing}
                  onClick={() =>
                    isRecording ? handleStopRecording() : void handleStartRecording()
                  }
                  aria-label={isRecording ? 'Stop recording' : 'Start microphone recording'}
                  className={cn(
                    'relative flex h-20 w-20 items-center justify-center rounded-full border-4 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/30 disabled:cursor-not-allowed disabled:opacity-50',
                    isRecording
                      ? 'border-rose-200 bg-rose-600 text-white shadow-lg shadow-rose-600/25 hover:bg-rose-700'
                      : 'border-teal-100 bg-[#101B35] text-teal-400 shadow-md hover:bg-[#19294e]'
                  )}
                >
                  {isRecording && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 animate-ping rounded-full bg-rose-500/30"
                    />
                  )}
                  {isRequesting || isProcessing ? (
                    <Loader2 className="h-8 w-8 animate-spin" />
                  ) : !isBrowserSupported ? (
                    <MicOff className="h-8 w-8" />
                  ) : isRecording ? (
                    <Square className="h-7 w-7 fill-current" />
                  ) : (
                    <Mic className="h-8 w-8" />
                  )}
                </button>

                <div className="mt-4 flex items-center gap-2">
                  <Radio
                    className={cn(
                      'h-4 w-4',
                      isRecording ? 'animate-pulse text-rose-600' : 'text-slate-400'
                    )}
                  />
                  <span className="font-display text-2xl font-bold tracking-tight text-[#101B35] tabular-nums">
                    {formatDuration(durationSeconds)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {isRecording
                    ? 'Listening to your microphone — speak clearly'
                    : isRequesting
                      ? 'Waiting for browser microphone permission...'
                      : isProcessing
                        ? 'Transcribing recorded audio via /api/voice/transcribe...'
                        : 'Press the microphone or Start Recording below'}
                </p>

                {/* Visual Recording Waveform */}
                <div
                  aria-label="Audio input level indicator"
                  className="mt-5 flex h-14 w-full items-center justify-center gap-1 rounded-xl border border-slate-200/80 bg-white px-3 py-2"
                >
                  {waveformLevels.map((level, index) => (
                    <span
                      key={index}
                      style={{ height: `${isRecording ? level : 16}%` }}
                      className={cn(
                        'w-1.5 rounded-full transition-all duration-100',
                        isRecording ? 'bg-teal-500' : 'bg-slate-200'
                      )}
                    />
                  ))}
                </div>
              </div>

              {/* Transcription Mode & Language Codes */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="voice-mode"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Mode
                  </label>
                  <select
                    id="voice-mode"
                    value={mode}
                    onChange={(e) =>
                      updateVoiceDraft({
                        mode: e.target.value as VoiceTranscriptionMode,
                      })
                    }
                    disabled={isRecording || isRequesting || isProcessing}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                  >
                    {MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="voice-language-codes"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Language Codes
                  </label>
                  <select
                    id="voice-language-codes"
                    value={languageCodes}
                    onChange={(e) =>
                      updateVoiceDraft({ languageCodes: e.target.value })
                    }
                    disabled={isRecording || isRequesting || isProcessing}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                  >
                    {LANGUAGE_CODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Button
                  type="button"
                  variant="teal"
                  disabled={!isBrowserSupported || isRecording || isRequesting || isProcessing}
                  onClick={() => void handleStartRecording()}
                >
                  <Mic className="h-4 w-4" />
                  Start Recording
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!isRecording && !isRequesting}
                  onClick={handleStopRecording}
                >
                  <Square className="h-4 w-4 fill-current" />
                  Stop Recording
                </Button>
              </div>

              {fallbackNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>{fallbackNotice}</span>
                </div>
              )}

              {/* Error & Compatibility States */}
              {recordingStatus === 'error' && errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800"
                >
                  {errorCode === 'unsupported_browser' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <div className="space-y-1">
                    <p className="font-semibold">
                      {errorCode === 'permission_denied'
                        ? 'Microphone Permission Denied'
                        : errorCode === 'unsupported_browser'
                          ? 'Browser Microphone Unavailable'
                          : errorCode === 'no_microphone'
                            ? 'No Microphone Detected'
                            : errorCode === 'file_too_large'
                              ? 'Audio File Too Large'
                              : errorCode === 'unsupported_format'
                                ? 'Unsupported Audio Format'
                                : errorCode === 'transcription_empty'
                                  ? 'No Speech Detected'
                                  : 'Recording / Transcription Error'}
                    </p>
                    <p className="leading-relaxed">{errorMessage}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Editable Transcript & Submit for Analysis */}
        <div className="lg:col-span-7">
          <Card className="overflow-hidden border-slate-200/90 bg-white shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base font-semibold text-[#101B35]">
                      Editable Requirement Transcript
                    </CardTitle>
                    {lastModelUsed && (
                      <Badge variant="outline" className="text-[10px]">
                        {lastModelUsed}
                      </Badge>
                    )}
                  </div>
                  <CardDescription className="text-xs sm:text-sm">
                    Review the captured transcript, fix any terms or numbers, and submit to Analysis
                    Workspace.
                  </CardDescription>
                </div>

                {transcript.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isRecording || isProcessing || isAnalyzing}
                    onClick={() => {
                      transcriptRef.current = '';
                      interimTranscriptRef.current = '';
                      baseTranscriptRef.current = '';
                      speechFallbackRef.current = '';
                      clearVoiceDraftTranscript();
                      setInterimTranscript('');
                      setValidationError(null);
                      setFallbackNotice(null);
                    }}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Clear Transcript
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-5">
              <div>
                <label
                  htmlFor="voice-transcript-editor"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Captured & Editable Text
                </label>
                <Textarea
                  id="voice-transcript-editor"
                  rows={12}
                  value={combinedDisplayPreview}
                  aria-invalid={Boolean(validationError) || isTranscriptOverLimit}
                  onChange={(e) => {
                    interimTranscriptRef.current = '';
                    transcriptRef.current = e.target.value;
                    setInterimTranscript('');
                    updateVoiceDraft({ transcript: e.target.value });
                    setValidationError(null);
                  }}
                  disabled={isRecording || isProcessing || isAnalyzing}
                  placeholder="Your spoken requirements will appear here after recording. You can also type or edit corrections directly at any time..."
                  className={cn(
                    'min-h-[280px] resize-y border-slate-200 bg-slate-50/40 text-sm leading-relaxed focus-visible:bg-white',
                    isTranscriptOverLimit && 'border-rose-300 focus-visible:border-rose-500'
                  )}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                  <span
                    className={cn(
                      isTranscriptOverLimit ? 'font-medium text-rose-700' : 'text-slate-600'
                    )}
                  >
                    {combinedAnalyzeLength.toLocaleString()} / {MAX_ANALYZE_REQUEST_LENGTH.toLocaleString()} total chars (max {maxTranscriptLength.toLocaleString()} transcript)
                  </span>
                  <span className={cn(isTranscriptOverLimit && 'font-medium text-rose-700')}>
                    {isTranscriptOverLimit
                      ? `Exceeds limit by ${(combinedAnalyzeLength - MAX_ANALYZE_REQUEST_LENGTH).toLocaleString()} characters`
                      : trimmedTranscriptLength < MIN_ANALYZE_REQUEST_LENGTH
                        ? `Add at least ${MIN_ANALYZE_REQUEST_LENGTH - trimmedTranscriptLength} more characters to analyze`
                        : 'Ready for requirement analysis'}
                  </span>
                </div>
              </div>

              {interimTranscript && (
                <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 px-3.5 py-2 text-xs text-teal-800">
                  <span className="font-semibold">Live speech preview: </span>
                  {interimTranscript}
                </div>
              )}

              {(validationError || isTranscriptOverLimit) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    {validationError ??
                      `${buildAnalyzeLimitMessage(transcript, activeAdditionalContext, 'Transcript')} Or click Review in Request Editor to trim it there.`}
                  </span>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="outline"
                disabled={!transcript.trim() || isRecording || isProcessing || isAnalyzing}
                onClick={() =>
                  void submitTextToAnalysis(transcript.trim(), {
                    autoAnalyze: false,
                    ...buildVoiceAnalyzeOptions(transcript.trim()),
                  })
                }
              >
                Review in Request Editor
              </Button>
              <Button
                type="button"
                variant="teal"
                size="lg"
                disabled={isRecording || isProcessing || isAnalyzing || isTranscriptOverLimit}
                onClick={() => void handleSubmitForAnalysis()}
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Analyzing Transcript...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Submit for Analysis
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    </section>
  );
}
