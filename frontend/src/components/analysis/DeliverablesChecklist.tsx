import { useState } from 'react';
import { Check, ListChecks, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { formatDeliverablesMarkdown } from '@/lib/formatBrief';
import { cn } from '@/lib/utils';
import { useBriefStore } from '@/store/useBriefStore';
import type { DeliverableItem } from '@/types/brief';

interface DeliverablesChecklistProps {
  deliverables: DeliverableItem[];
}

const PHASES: DeliverableItem['phase'][] = ['Discovery', 'Design', 'Engineering', 'QA & Launch'];

export function DeliverablesChecklist({ deliverables }: DeliverablesChecklistProps) {
  const { toggleDeliverable, addDeliverable, removeDeliverable } = useBriefStore();
  const [newTitle, setNewTitle] = useState('');
  const [newPhase, setNewPhase] = useState<DeliverableItem['phase']>('Engineering');

  const completedCount = deliverables.filter((d) => d.completed).length;
  const progressPercent =
    deliverables.length > 0 ? Math.round((completedCount / deliverables.length) * 100) : 0;

  const handleAdd = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newTitle.trim()) return;
    addDeliverable(newTitle, newPhase);
    setNewTitle('');
  };

  return (
    <Card id="deliverables-checklist" className="scroll-mt-24 border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-200/80 bg-teal-50 text-teal-600">
              <ListChecks className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base font-semibold text-[#101B35]">
                  Deliverables Checklist
                </CardTitle>
                <Badge variant="teal" className="tabular-nums">
                  {completedCount}/{deliverables.length} checked
                </Badge>
              </div>
              <CardDescription className="text-xs sm:text-sm">
                Toggle items included or completed in this project plan.
              </CardDescription>
            </div>
          </div>

          <CopyButton
            text={formatDeliverablesMarkdown(deliverables)}
            label="Copy Checklist"
            copiedLabel="Copied"
          />
        </div>

        {/* Progress Bar */}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
            <span>Checklist progress</span>
            <span className="font-semibold text-[#101B35]">{progressPercent}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-teal-600 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {deliverables.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            No deliverables yet. Add one below to build your scope checklist.
          </div>
        ) : (
          <ul className="space-y-2">
            {deliverables.map((item) => (
              <li
                key={item.id}
                className={cn(
                  'group flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors',
                  item.completed
                    ? 'border-teal-200/70 bg-teal-50/35'
                    : 'border-slate-200/80 bg-white hover:border-slate-300'
                )}
              >
                <label className="flex flex-1 cursor-pointer items-start gap-3">
                  <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                    <input
                      type="checkbox"
                      checked={item.completed}
                      onChange={() => toggleDeliverable(item.id)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-md border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-teal-500 peer-focus-visible:ring-offset-2',
                        item.completed
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-300 bg-white peer-hover:border-teal-500'
                      )}
                    >
                      {item.completed && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    </span>
                  </span>

                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        'text-sm font-medium break-words transition-colors',
                        item.completed ? 'text-slate-500 line-through' : 'text-[#101B35]'
                      )}
                    >
                      {item.title}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge variant="navy" className="text-[10px]">
                        {item.phase}
                      </Badge>
                      <span className="text-[11px] text-slate-500">Est. {item.effort}</span>
                    </div>
                  </div>
                </label>

                <button
                  type="button"
                  onClick={() => removeDeliverable(item.id)}
                  aria-label={`Remove ${item.title}`}
                  className="rounded-md p-1.5 text-slate-400 opacity-100 transition-opacity hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* Quick Add Deliverable */}
        <form
          onSubmit={handleAdd}
          className="flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            aria-label="New deliverable title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add a custom deliverable..."
            className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#101B35] placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
          />
          <div className="flex items-center gap-2">
            <select
              value={newPhase}
              onChange={(e) => setNewPhase(e.target.value as DeliverableItem['phase'])}
              aria-label="Deliverable phase"
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
            >
              {PHASES.map((phase) => (
                <option key={phase} value={phase}>
                  {phase}
                </option>
              ))}
            </select>
            <Button type="submit" variant="default" size="sm" className="h-9">
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
