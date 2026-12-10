import {
  AlertCircle,
  CheckCircle2,
  Eraser,
  Loader2,
  MessageSquareText,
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
import { useBriefStore } from '@/store/useBriefStore';
import type { SampleRequest } from '@/types/brief';

const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'saas-portal',
    label: 'SaaS Client Portal',
    text: 'Hi team, we need a B2B client portal where our customers can log in, view project milestones, download invoices, and message their account manager. We want it live in 6 weeks with clean branding (navy and white). Budget is around $12k, though we are unsure whether we need Stripe billing or just PDF invoice uploads first.',
  },
  {
    id: 'ai-support',
    label: 'AI Support Assistant',
    text: 'We want an internal support dashboard that summarizes incoming customer tickets and drafts replies from our help docs. Needs Slack alerts for urgent bugs, role-based access for 15 agents, and exportable weekly metrics. Not sure yet which LLM provider or CRM integration to prioritize.',
  },
  {
    id: 'ecommerce-mvp',
    label: 'Custom Storefront MVP',
    text: 'Looking to rebuild our specialty coffee subscription storefront. Customers should customize roast frequency, pause subscriptions, and redeem gift cards. Need fast mobile checkout and inventory sync with our warehouse, timeline flexible.',
  },
];

export function ProjectRequestInput() {
  const {
    rawRequest,
    status,
    errorMessage,
    lastSubmittedAt,
    setRawRequest,
    clearRequest,
    analyzeRequest,
  } = useBriefStore();

  const isAnalyzing = status === 'analyzing';
  const trimmedLength = rawRequest.trim().length;
  const wordCount = rawRequest.trim() ? rawRequest.trim().split(/\s+/).length : 0;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void analyzeRequest();
  };

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Intro Hero */}
      <div className="mb-8 text-center">
        <Badge variant="teal" className="mb-3 px-3 py-1">
          <Sparkles className="h-3.5 w-3.5" />
          Turn messy messages into clear project scopes
        </Badge>
        <h1 className="text-3xl font-bold tracking-tight text-[#0f1e3d] sm:text-4xl">
          Analyze a Client Project Request
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
          Paste an unstructured email, meeting transcript, or Slack thread below. BriefReady
          will classify requirements, highlight gaps, and prepare an actionable project brief.
        </p>
      </div>

      {/* Main Input Card */}
      <Card className="overflow-hidden border-slate-200/90 shadow-md shadow-slate-900/5">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#0f1e3d] via-teal-600 to-teal-400" />

        <form onSubmit={handleSubmit}>
          <CardHeader className="pb-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                  <MessageSquareText className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-base sm:text-lg">Client Request Input</CardTitle>
                  <CardDescription className="text-xs sm:text-sm">
                    Include goals, constraints, timeline, or open questions if mentioned.
                  </CardDescription>
                </div>
              </div>

              {rawRequest.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearRequest}
                  disabled={isAnalyzing}
                  className="self-start text-slate-500 hover:text-slate-800 sm:self-auto"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </Button>
              )}
            </div>

            {/* Quick Sample Presets */}
            <div className="mt-4 flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-slate-500">Try a sample:</span>
              {SAMPLE_REQUESTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => setRawRequest(sample.text)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50/70 hover:text-teal-800 disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div>
              <label htmlFor="client-request-input" className="sr-only">
                Client project request
              </label>
              <Textarea
                id="client-request-input"
                value={rawRequest}
                onChange={(e) => setRawRequest(e.target.value)}
                disabled={isAnalyzing}
                rows={8}
                placeholder="Example: &ldquo;Hi, we need a web portal for our clinic where patients can book appointments, upload lab results, and receive SMS reminders. Hoping to launch next quarter...&rdquo;"
                aria-invalid={status === 'error'}
                className="min-h-[200px] resize-y text-sm leading-relaxed"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {trimmedLength === 0
                    ? 'Empty state: paste a request or pick a sample above to get started.'
                    : `${wordCount} ${wordCount === 1 ? 'word' : 'words'} • ${trimmedLength} characters`}
                </span>
                <span className="text-slate-400">Frontend state managed cleanly via Zustand</span>
              </div>
            </div>

            {/* Validation / Error State */}
            {status === 'error' && errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Ready / Queued Feedback State for Initial Milestone */}
            {status === 'ready' && (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-3.5 text-sm text-teal-950"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                <div className="space-y-0.5">
                  <p className="font-medium">
                    Request captured{lastSubmittedAt ? ` at ${lastSubmittedAt}` : ''}
                  </p>
                  <p className="text-xs text-teal-800">
                    Your input is validated and stored in BriefReady. Ready to build the AI
                    Requirements Analysis view next once you approve!
                  </p>
                </div>
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4 sm:flex-row sm:items-center">
            <p className="text-xs text-slate-500">
              No sensitive API keys are stored in the frontend.
            </p>
            <Button
              type="submit"
              variant="teal"
              size="lg"
              disabled={isAnalyzing}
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
    </section>
  );
}
