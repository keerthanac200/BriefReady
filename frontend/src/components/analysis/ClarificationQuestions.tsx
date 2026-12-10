import { CheckCircle2, HelpCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { formatQuestionsMarkdown } from '@/lib/formatBrief';
import { cn } from '@/lib/utils';
import { useBriefStore } from '@/store/useBriefStore';
import type { ClarificationQuestion, PriorityLevel } from '@/types/brief';

interface ClarificationQuestionsProps {
  questions: ClarificationQuestion[];
}

const PRIORITY_BADGE: Record<PriorityLevel, { label: string; variant: 'missing' | 'unclear' | 'secondary' }> = {
  high: { label: 'High Priority', variant: 'missing' },
  medium: { label: 'Medium Priority', variant: 'unclear' },
  low: { label: 'Low Priority', variant: 'secondary' },
};

export function ClarificationQuestions({ questions }: ClarificationQuestionsProps) {
  const { toggleQuestionResolved } = useBriefStore();
  const resolvedCount = questions.filter((q) => q.resolved).length;

  return (
    <Card className="border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#101B35]/5 text-[#101B35]">
              <HelpCircle className="h-4.5 w-4.5 text-teal-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base font-semibold text-[#101B35]">
                  Client Clarification Questions
                </CardTitle>
                <Badge variant="navy" className="tabular-nums">
                  {resolvedCount}/{questions.length} resolved
                </Badge>
              </div>
              <CardDescription className="text-xs sm:text-sm">
                Prioritized follow-up questions ready to copy into an email or Slack thread.
              </CardDescription>
            </div>
          </div>

          <CopyButton
            text={formatQuestionsMarkdown(questions)}
            label="Copy Questions"
            copiedLabel="Copied"
          />
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        {questions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            No client clarification questions needed.
          </div>
        ) : (
          <div className="space-y-3">
            {questions.map((item, index) => {
              const priorityMeta = PRIORITY_BADGE[item.priority];
              return (
                <div
                  key={item.id}
                  className={cn(
                    'rounded-xl border p-4 transition-colors',
                    item.resolved
                      ? 'border-emerald-200/70 bg-emerald-50/30'
                      : 'border-slate-200/80 bg-slate-50/40 hover:bg-white'
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-400 tabular-nums">
                        Q{index + 1}
                      </span>
                      <Badge variant={priorityMeta.variant}>{priorityMeta.label}</Badge>
                      <Badge variant="outline" className="text-[11px]">
                        {item.topic}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <CopyButton
                        text={item.question}
                        label="Copy"
                        copiedLabel="Copied"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                      />
                      <button
                        type="button"
                        aria-pressed={item.resolved}
                        onClick={() => toggleQuestionResolved(item.id)}
                        className={cn(
                          'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
                          item.resolved
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        )}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {item.resolved ? 'Resolved' : 'Mark resolved'}
                      </button>
                    </div>
                  </div>

                  <p
                    className={cn(
                      'mt-2.5 text-sm font-medium leading-relaxed',
                      item.resolved ? 'text-slate-500 line-through' : 'text-[#101B35]'
                    )}
                  >
                    {item.question}
                  </p>

                  <p className="mt-1.5 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">Why ask:</span> {item.rationale}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
