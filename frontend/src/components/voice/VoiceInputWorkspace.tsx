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
  getBrowserSpeechRecognitionConstructor,
  isMicrophoneCaptureSupported,
  transcribeRecordedAudio,
  VoiceTranscriptionPendingError,
} from '@/services/voiceTranscriptionService';
import { useBriefStore } from '@/store/useBriefStore';
import type {
  SpeechRecognitionLike,
  VoiceErrorCode,
  VoiceRecordingStatus,
} from '@/types/voice';

const WAVEFORM_BAR_COUNT = 28;
const IDLE_WAVEFORM = Array.from({ length: WAVEFORM_BAR_COUNT }, () => 12);
const MIN_REQUEST_LENGTH = 20;

const LANGUAGE_OPTIONS = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-IN', label: 'English (India)' },
  { value: 'en-GB', label: 'English (UK)' },
];

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoiceInputWorkspace() {
  const { submitTextToAnalysis, status: analysisStatus } = useBriefStore();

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

  const [language, setLanguage] = useState('en-US');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(IDLE_WAVEFORM);
  const [transcript, setTranscript] = useState('');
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
    if (!isRecording && !isRequesting) return;

    manualStopRef.current = true;
    const finalDuration = durationRef.current;

    if (interimTranscript.trim()) {
      const combined = [transcript.trim(), interimTranscript.trim()]
        .filter(Boolean)
        .join(' ');
      setTranscript(combined);
      setInterimTranscript('');
    }

    const activeRecorder = recorderRef.current;
    const shouldRunBackendFallback =
      !speechCtor && activeRecorder && activeRecorder.state !== 'inactive';

    if (shouldRunBackendFallback) {
      setRecordingStatus('processing');
      activeRecorder.onstop = async () => {
        const mimeType = activeRecorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        cleanupAudioResources();

        try {
          const result = await transcribeRecordedAudio({
            audioBlob,
            mimeType,
            durationSeconds: finalDuration,
            language,
          });
          setTranscript((prev) =>
            [prev.trim(), result.transcript.trim()].filter(Boolean).join('\n')
          );
          setRecordingStatus('idle');
          setErrorCode(null);
          setErrorMessage(null);
        } catch (err) {
          if (err instanceof VoiceTranscriptionPendingError) {
            setRecordingStatus('error');
            setErrorCode('transcription_pending');
            setErrorMessage(err.message);
          } else {
            setRecordingStatus('error');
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

    cleanupAudioResources();
    setRecordingStatus('idle');
  }, [
    cleanupAudioResources,
    interimTranscript,
    isRecording,
    isRequesting,
    language,
    speechCtor,
    transcript,
  ]);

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
    setValidationError(null);
    setInterimTranscript('');
    setDurationSeconds(0);
    durationRef.current = 0;
    baseTranscriptRef.current = transcript.trim();
    audioChunksRef.current = [];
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
        const recorder = new MediaRecorder(stream);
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
        recognition.lang = language;

        let finalizedSegment = '';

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

          finalizedSegment = nextFinal.trim();
          const combined = [baseTranscriptRef.current, finalizedSegment]
            .filter(Boolean)
            .join(' ');
          setTranscript(combined);
          setInterimTranscript(nextInterim.trim());
        };

        recognition.onerror = (event) => {
          if (manualStopRef.current && event.error === 'aborted') return;

          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            cleanupAudioResources();
            setRecordingStatus('error');
            setErrorCode('permission_denied');
            setErrorMessage(
              'Speech recognition permission was blocked. Allow microphone access and retry.'
            );
            return;
          }

          if (event.error === 'audio-capture') {
            cleanupAudioResources();
            setRecordingStatus('error');
            setErrorCode('no_microphone');
            setErrorMessage('No microphone input was detected during recording.');
            return;
          }

          if (event.error !== 'no-speech') {
            cleanupAudioResources();
            setRecordingStatus('error');
            setErrorCode('recording_error');
            setErrorMessage(
              `Speech recognition encountered an error (${event.error}). You can edit the transcript manually or try recording again.`
            );
          }
        };

        recognition.onend = () => {
          if (!manualStopRef.current) {
            cleanupAudioResources();
            setRecordingStatus('idle');
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err) {
        cleanupAudioResources();
        setRecordingStatus('error');
        setErrorCode('recording_error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Failed to start browser speech recognition.'
        );
        return;
      }
    }

    setRecordingStatus('recording');
    timerRef.current = window.setInterval(() => {
      durationRef.current += 1;
      setDurationSeconds(durationRef.current);
    }, 1000);
  };

  const handleSubmitForAnalysis = async () => {
    const trimmed = transcript.trim();
    if (!trimmed) {
      setValidationError(
        'Record a voice note or enter transcript text before submitting for analysis.'
      );
      return;
    }

    if (trimmed.length < MIN_REQUEST_LENGTH) {
      setValidationError(
        `Please include at least ${MIN_REQUEST_LENGTH} characters of project details before analyzing.`
      );
      return;
    }

    setValidationError(null);
    await submitTextToAnalysis(trimmed, { autoAnalyze: true });
  };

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
                    {speechCtor
                      ? 'Browser Speech Recognition + live microphone meter'
                      : micSupported
                        ? 'Microphone audio capture (backend transcription endpoint pending)'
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
                        ? 'Processing...'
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
                        ? 'Finalizing recorded audio...'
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

              {/* Language & Start/Stop Controls */}
              <div>
                <label
                  htmlFor="voice-language"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Recognition Language
                </label>
                <select
                  id="voice-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  disabled={isRecording || isRequesting || isProcessing}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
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

              {/* Error & Compatibility States */}
              {recordingStatus === 'error' && errorMessage && (
                <div
                  role="alert"
                  className={cn(
                    'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs',
                    errorCode === 'transcription_pending'
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  )}
                >
                  {errorCode === 'transcription_pending' ? (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  ) : errorCode === 'unsupported_browser' ? (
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
                            : errorCode === 'transcription_pending'
                              ? 'Backend Transcription Integration Pending'
                              : 'Recording Error'}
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
                  <CardTitle className="text-base font-semibold text-[#101B35]">
                    Editable Requirement Transcript
                  </CardTitle>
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
                    disabled={isRecording || isAnalyzing}
                    onClick={() => {
                      setTranscript('');
                      setInterimTranscript('');
                      setValidationError(null);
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
                  onChange={(e) => {
                    setInterimTranscript('');
                    setTranscript(e.target.value);
                    setValidationError(null);
                  }}
                  disabled={isRecording || isAnalyzing}
                  placeholder="Your spoken requirements will appear here during recording. You can also type or edit corrections directly at any time..."
                  className="min-h-[280px] resize-y border-slate-200 bg-slate-50/40 text-sm leading-relaxed focus-visible:bg-white"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                  <span>{transcript.length} characters</span>
                  <span>
                    {transcript.trim().length < MIN_REQUEST_LENGTH
                      ? `Add at least ${MIN_REQUEST_LENGTH - transcript.trim().length} more characters to analyze`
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

              {validationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{validationError}</span>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="outline"
                disabled={!transcript.trim() || isRecording || isAnalyzing}
                onClick={() => void submitTextToAnalysis(transcript.trim(), { autoAnalyze: false })}
              >
                Review in Request Editor
              </Button>
              <Button
                type="button"
                variant="teal"
                size="lg"
                disabled={isRecording || isProcessing || isAnalyzing}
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
