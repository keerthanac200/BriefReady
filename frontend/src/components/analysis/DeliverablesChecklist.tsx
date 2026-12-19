import { useState } from 'react';
import {
  AlertCircle,
  Check,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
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
  const {
    toggleDeliverable,
    retryDeliverableSync,
    addDeliverable,
    removeDeliverable,
    updatingDeliverableIds,
    partialSyncFailures,
    deliverableSyncError,
    clearDeliverableSyncError,
    isViewingHistoricalVersion,
    activeSavedProject,
    activeBriefId,
  } = useBriefStore();
  const [newTitle, setNewTitle] = useState('');
  const [newPhase, setNewPhase] = useState<DeliverableItem['phase']>('Engineering');

  const isReadOnly =
    isViewingHistoricalVersion ||
    Boolean(
      activeSavedProject?.latestBriefId &&
        activeBriefId &&
        activeSavedProject.latestBriefId !== activeBriefId
    );
  const hasUnresolvedPartialSync = Object.keys(partialSyncFailures).length > 0;

  const completedCount = deliverables.filter((d) => d.completed).length;
  const progressPercent =
    deliverables.length > 0 ? Math.round((completedCount / deliverables.length) * 100) : 0;

  const handleAdd = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isReadOnly || !newTitle.trim()) return;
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
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base font-semibold text-[#101B35]">
                  Deliverables Checklist
                </CardTitle>
                <Badge variant="teal" className="tabular-nums">
                  {completedCount}/{deliverables.length} checked
                </Badge>
                {isReadOnly && (
                  <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10px] text-amber-800">
                    Read-only snapshot
                  </Badge>
                )}
              </div>
              <CardDescription className="text-xs sm:text-sm">
                {isReadOnly
                  ? 'Historical snapshots preserve checklist status in read-only mode.'
                  : 'Toggle items included or completed in this project plan.'}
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
        {deliverableSyncError && (
          <div
            role="alert"
            className={cn(
              'flex items-start justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-xs',
              hasUnresolvedPartialSync
                ? 'border-amber-200 bg-amber-50/90 text-amber-900'
                : 'border-rose-200 bg-rose-50/90 text-rose-800'
            )}
          >
            <div className="flex items-start gap-2">
              <AlertCircle
                className={cn(
                  'mt-0.5 h-3.5 w-3.5 shrink-0',
                  hasUnresolvedPartialSync ? 'text-amber-600' : 'text-rose-600'
                )}
              />
              <span>{deliverableSyncError}</span>
            </div>
            {!hasUnresolvedPartialSync && (
              <button
                type="button"
                onClick={clearDeliverableSyncError}
                aria-label="Dismiss checklist error"
                className="rounded p-0.5 text-rose-500 hover:bg-rose-100 hover:text-rose-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {deliverables.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            No deliverables yet.{!isReadOnly && ' Add one below to build your scope checklist.'}
          </div>
        ) : (
          <ul className="space-y-2">
            {deliverables.map((item) => {
              const isPending = updatingDeliverableIds.includes(item.id);
              const syncIssue = partialSyncFailures[item.id];
              const isCheckboxDisabled = isReadOnly || isPending || Boolean(syncIssue);
              const failedRecordLabel = syncIssue
                ? [
                    syncIssue.failedTask ? 'Task update failed' : null,
                    syncIssue.failedChecklist ? 'Checklist update failed' : null,
                  ]
                    .filter(Boolean)
                    .join(' & ')
                : null;

              return (
                <li
                  key={item.id}
                  className={cn(
                    'group flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors',
                    syncIssue
                      ? 'border-amber-300 bg-amber-50/45'
                      : item.completed
                        ? 'border-teal-200/70 bg-teal-50/35'
                        : 'border-slate-200/80 bg-white hover:border-slate-300',
                    isPending && 'opacity-80'
                  )}
                >
                  <label
                    className={cn(
                      'flex flex-1 items-start gap-3',
                      isCheckboxDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
                    )}
                  >
                    <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        disabled={isCheckboxDisabled}
                        onChange={() => void toggleDeliverable(item.id)}
                        aria-busy={isPending}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex h-5 w-5 items-center justify-center rounded-md border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-teal-500 peer-focus-visible:ring-offset-2',
                          syncIssue
                            ? 'border-amber-500 bg-amber-100 text-amber-800'
                            : item.completed
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : 'border-slate-300 bg-white',
                          !isCheckboxDisabled && !item.completed && 'peer-hover:border-teal-500',
                          isCheckboxDisabled && 'opacity-75'
                        )}
                      >
                        {isPending ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          item.completed && <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        )}
                      </span>
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={cn(
                            'text-sm font-medium break-words transition-colors',
                            item.completed ? 'text-slate-500 line-through' : 'text-[#101B35]'
                          )}
                        >
                          {item.title}
                        </p>
                        {isPending && (
                          <span className="text-[11px] font-medium text-teal-700">
                            {syncIssue ? 'Retrying sync...' : 'Saving...'}
                          </span>
                        )}
                        {syncIssue && !isPending && (
                          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                            Sync incomplete ({failedRecordLabel})
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant="navy" className="text-[10px]">
                          {item.phase}
                        </Badge>
                        <span className="text-[11px] text-slate-500">Est. {item.effort}</span>
                      </div>
                    </div>
                  </label>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {syncIssue && !isReadOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() => void retryDeliverableSync(item.id)}
                        className="h-7 border-amber-300 bg-white px-2 text-[11px] text-amber-900 hover:bg-amber-100"
                      >
                        {isPending ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        Retry Sync
                      </Button>
                    )}

                    {!isReadOnly && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => removeDeliverable(item.id)}
                        aria-label={`Remove ${item.title}`}
                        className="rounded-md p-1.5 text-slate-400 opacity-100 transition-opacity hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:pointer-events-none disabled:opacity-40 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Quick Add Deliverable */}
        {!isReadOnly && (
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
        )}
      </CardContent>
    </Card>
  );
}
