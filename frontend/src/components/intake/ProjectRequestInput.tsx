import {
  AlertCircle,
  ArrowRight,
  Eraser,
  Loader2,
  MessageSquareText,
  MessagesSquare,
  Mic,
  Sparkles,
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
import { IntakePreviewPanel } from '@/components/intake/IntakePreviewPanel';
import { SampleRequestCards } from '@/components/intake/SampleRequestCards';
import { cn } from '@/lib/utils';
import {
  buildAnalyzeLimitMessage,
  getCombinedAnalyzeLength,
  getMaxRawRequestLengthForContext,
  MAX_ADDITIONAL_CONTEXT_LENGTH,
  MAX_ANALYZE_REQUEST_LENGTH,
  MIN_ANALYZE_REQUEST_LENGTH,
} from '@/services/analysisService';
import { useBriefStore } from '@/store/useBriefStore';

export function ProjectRequestInput() {
  const {
    rawRequest,
    selectedSampleId,
    status,
    errorMessage,
    analysis,
    pendingAnalyzeOptions,
    setRawRequest,
    selectSampleRequest,
    clearRequest,
    analyzeRequest,
    setActiveWorkspace,
  } = useBriefStore();

  const isAnalyzing = status === 'analyzing';
  const charCount = rawRequest.length;
  const trimmedLength = rawRequest.trim().length;
  const trimmedContext = pendingAnalyzeOptions.additionalContext?.trim();
  const combinedLength = getCombinedAnalyzeLength(rawRequest, trimmedContext);
  const maxRequestLength = getMaxRawRequestLengthForContext(trimmedContext);
  const wordCount = trimmedLength > 0 ? rawRequest.trim().split(/\s+/).length : 0;
  const isOverLimit =
    (Boolean(trimmedContext) &&
      (trimmedContext?.length ?? 0) > MAX_ADDITIONAL_CONTEXT_LENGTH) ||
    combinedLength > MAX_ANALYZE_REQUEST_LENGTH;
  const isLivePreview = import.meta.env.VITE_USE_MOCK_ANALYSIS !== 'true';

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void analyzeRequest();
  };

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Hero Header */}
      <div className="mx-auto mb-8 max-w-3xl text-center sm:mb-10">
        <Badge variant="teal" className="mb-3 px-3 py-1 text-xs font-medium">
          <Sparkles className="h-3.5 w-3.5" />
          AI Requirement Intelligence Workspace
        </Badge>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#101B35] sm:text-4xl lg:text-[42px] lg:leading-[1.15]">
          Turn vague ideas into crystal-clear project plans.
        </h1>
        <p className="mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
          Paste any unstructured client email, RFP, or discovery note. BriefReady surfaces
          confirmed scope, hidden ambiguities, deliverables, and a client-ready brief in seconds.
        </p>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Input Card */}
        <div className="space-y-6 lg:col-span-8">
          <Card className="overflow-hidden border-slate-200/90 bg-white shadow-sm">
            <form onSubmit={handleSubmit}>
              <CardHeader className="border-b border-slate-100 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700 border border-teal-200/70">
                      <MessageSquareText className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <CardTitle className="text-base font-semibold text-[#101B35]">
                        Client Project Request
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm">
                        Paste raw requirements, constraints, timelines, or open questions.
                      </CardDescription>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {analysis && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isAnalyzing}
                        onClick={() => setActiveWorkspace('analysis')}
                      >
                        View Last Analysis
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    )}

                    {rawRequest.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearRequest}
                        disabled={isAnalyzing}
                        className="text-slate-500 hover:text-slate-800"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 pt-5">
                <div>
                  <label htmlFor="client-request-input" className="sr-only">
                    Client project request
                  </label>
                  <Textarea
                    id="client-request-input"
                    value={rawRequest}
                    onChange={(e) => setRawRequest(e.target.value)}
                    disabled={isAnalyzing}
                    rows={9}
                    placeholder="Paste your client's message here...&#10;&#10;Example: &ldquo;We need a B2B customer portal where clients can track milestones, download invoices, and message their account manager. Target launch is 6 weeks on a $12k budget, though we're unsure about Stripe billing vs. PDF uploads.&rdquo;"
                    aria-invalid={status === 'error' || isOverLimit}
                    className={cn(
                      'min-h-[230px] resize-y border-slate-200 bg-slate-50/40 text-sm leading-relaxed focus-visible:bg-white',
                      isOverLimit && 'border-rose-300 focus-visible:border-rose-500'
                    )}
                  />

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3 text-slate-500 tabular-nums">
                      <span
                        className={cn(
                          'font-medium',
                          isOverLimit ? 'text-rose-700' : 'text-slate-700'
                        )}
                      >
                        {trimmedContext
                          ? `${combinedLength.toLocaleString()} / ${MAX_ANALYZE_REQUEST_LENGTH.toLocaleString()} characters (incl. context; max ${maxRequestLength.toLocaleString()} request)`
                          : `${charCount.toLocaleString()} / ${MAX_ANALYZE_REQUEST_LENGTH.toLocaleString()} characters`}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        •
                      </span>
                      <span>
                        {wordCount} {wordCount === 1 ? 'word' : 'words'}
                      </span>
                    </div>

                    <span
                      className={cn(
                        isOverLimit ? 'font-medium text-rose-700' : 'text-slate-400'
                      )}
                    >
                      {isOverLimit
                        ? combinedLength > MAX_ANALYZE_REQUEST_LENGTH
                          ? `Exceeds limit by ${(combinedLength - MAX_ANALYZE_REQUEST_LENGTH).toLocaleString()} characters`
                          : `Additional context exceeds ${MAX_ADDITIONAL_CONTEXT_LENGTH.toLocaleString()}-character limit`
                        : trimmedLength < MIN_ANALYZE_REQUEST_LENGTH
                          ? `Add at least ${MIN_ANALYZE_REQUEST_LENGTH - trimmedLength} more ${MIN_ANALYZE_REQUEST_LENGTH - trimmedLength === 1 ? 'character' : 'characters'} to analyze`
                          : 'Ready to analyze'}
                    </span>
                  </div>

                  {/* Quick Switchers to Round 3 Input Tools */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600">
                    <span>Prefer to clean a long chat or dictate notes?</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isAnalyzing}
                        onClick={() => setActiveWorkspace('cleaner')}
                        className="h-7 px-2.5 text-xs"
                      >
                        <MessagesSquare className="h-3.5 w-3.5 text-teal-600" />
                        Messy Chat Cleaner
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isAnalyzing}
                        onClick={() => setActiveWorkspace('voice')}
                        className="h-7 px-2.5 text-xs"
                      >
                        <Mic className="h-3.5 w-3.5 text-teal-600" />
                        Voice Input
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Error / Limit State */}
                {isOverLimit ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <div className="flex-1">
                      <p className="font-medium">Input exceeds maximum length</p>
                      <p className="mt-0.5 text-xs text-rose-700">
                        {trimmedContext
                          ? buildAnalyzeLimitMessage(rawRequest, trimmedContext)
                          : `Requirement analysis accepts up to ${MAX_ANALYZE_REQUEST_LENGTH.toLocaleString()} characters. Please trim ${(trimmedLength - MAX_ANALYZE_REQUEST_LENGTH).toLocaleString()} characters or run the Messy Chat Cleaner first.`}
                      </p>
                    </div>
                  </div>
                ) : (
                  status === 'error' &&
                  errorMessage && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div className="flex-1">
                        <p className="font-medium">Unable to analyze request</p>
                        <p className="mt-0.5 text-xs text-rose-700">{errorMessage}</p>
                      </div>
                    </div>
                  )
                )}
              </CardContent>

              <CardFooter className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:items-center">
                <p className="text-xs text-slate-500">
                  {isLivePreview
                    ? 'Connected to /api/briefs/analyze · Max 15,000 characters.'
                    : 'Structured mock preview active (VITE_USE_MOCK_ANALYSIS=true).'}
                </p>
                <Button
                  type="submit"
                  variant="teal"
                  size="lg"
                  disabled={isAnalyzing || isOverLimit}
                  className="w-full sm:w-auto"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analyzing Request...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Analyze Request
                    </>
                  )}
                </Button>
              </CardFooter>
            </form>
          </Card>

          {/* 3 Sample Request Cards */}
          <SampleRequestCards
            selectedSampleId={selectedSampleId}
            disabled={isAnalyzing}
            onSelect={selectSampleRequest}
          />
        </div>

        {/* Right: Empty State / Visual Guide */}
        <aside className="lg:col-span-4">
          <IntakePreviewPanel hasInput={trimmedLength > 0} isAnalyzing={isAnalyzing} />
        </aside>
      </div>
    </section>
  );
}
