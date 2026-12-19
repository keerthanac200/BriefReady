import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  GitCompareArrows,
  MinusCircle,
  Package,
  Pencil,
  PlusCircle,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { VersionComparisonResult } from '@/types/history';

interface VersionComparisonPanelProps {
  result: VersionComparisonResult;
  onClose: () => void;
}

const CHANGE_TYPE_LABELS: Record<string, string> = {
  scope_expanded: 'Scope expanded',
  scope_narrowed: 'Scope narrowed',
  clarified: 'Clarified',
  became_unclear: 'Became unclear',
  details_changed: 'Details changed',
  added: 'Added',
  removed: 'Removed',
  extended: 'Extended',
  shortened: 'Shortened',
  modified: 'Modified',
};

function formatChangeType(raw: string): string {
  return CHANGE_TYPE_LABELS[raw] ?? raw.replace(/_/g, ' ');
}

export function VersionComparisonPanel({
  result,
  onClose,
}: VersionComparisonPanelProps) {
  const { comparison, previousVersion, currentVersion } = result;
  const { meta } = comparison;
  const isNoDiff = !meta.hasChanges || meta.shortCircuitedNoDiff;

  const countPills: Array<{
    label: string;
    count: number;
    variant: 'confirmed' | 'missing' | 'unclear' | 'teal' | 'navy' | 'secondary';
  }> = [
    { label: 'Added reqs', count: meta.counts.newRequirements, variant: 'confirmed' },
    { label: 'Removed reqs', count: meta.counts.removedRequirements, variant: 'missing' },
    { label: 'Modified reqs', count: meta.counts.modifiedRequirements, variant: 'unclear' },
    { label: 'Deadlines', count: meta.counts.deadlineChanges, variant: 'teal' },
    { label: 'Deliverables', count: meta.counts.deliverableChanges, variant: 'navy' },
    { label: 'Constraints', count: meta.counts.constraintChanges, variant: 'secondary' },
    { label: 'Conflicts', count: meta.counts.contradictions, variant: 'missing' },
    { label: 'Unchanged', count: meta.counts.unchangedRequirements, variant: 'secondary' },
  ];

  return (
    <div className="space-y-4 rounded-2xl border border-teal-200/80 bg-teal-50/25 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-teal-200/60 pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <GitCompareArrows className="h-4 w-4 text-teal-700" />
            <h3 className="font-display text-sm font-bold text-[#101B35]">
              {meta.previousVersionLabel} ({previousVersion.title}) &rarr;{' '}
              {meta.currentVersionLabel} ({currentVersion.title})
            </h3>
            {meta.shortCircuitedNoDiff && (
              <Badge variant="confirmed" className="text-[10px]">
                Identical content
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Compared {new Date(meta.comparedAt).toLocaleString()} &middot; Model:{' '}
            {meta.modelUsed}
          </p>
        </div>

        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          Hide Diff
        </Button>
      </div>

      {isNoDiff && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <p className="font-semibold">
              No functional differences found between {meta.previousVersionLabel} and{' '}
              {meta.currentVersionLabel}.
            </p>
            <p className="mt-0.5 text-emerald-800">{comparison.changeSummary}</p>
          </div>
        </div>
      )}

      {!isNoDiff && (
        <div className="rounded-xl border border-slate-200/90 bg-white p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Change Summary
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#101B35]">
            {comparison.changeSummary}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {countPills.map((pill) => (
          <Badge
            key={pill.label}
            variant={pill.count > 0 ? pill.variant : 'outline'}
            className="text-[11px] tabular-nums"
          >
            {pill.label}: {pill.count}
          </Badge>
        ))}
      </div>

      {comparison.newRequirements.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <PlusCircle className="h-3.5 w-3.5" />
            New Requirements ({comparison.newRequirements.length})
          </h4>
          <div className="space-y-2">
            {comparison.newRequirements.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-emerald-200/80 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#101B35]">{req.title}</span>
                  <div className="flex items-center gap-1.5">
                    {req.category && (
                      <Badge variant="outline" className="text-[10px]">
                        {req.category}
                      </Badge>
                    )}
                    <Badge
                      variant={req.status === 'confirmed' ? 'confirmed' : 'unclear'}
                      className="text-[10px] capitalize"
                    >
                      {req.status}
                    </Badge>
                  </div>
                </div>
                <p className="mt-1 text-slate-600">{req.description}</p>
                <p className="mt-1.5 rounded bg-emerald-50/70 px-2 py-1 text-[11px] italic text-emerald-900">
                  Evidence: &ldquo;{req.currentEvidence}&rdquo;
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.removedRequirements.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
            <MinusCircle className="h-3.5 w-3.5" />
            Removed Requirements ({comparison.removedRequirements.length})
          </h4>
          <div className="space-y-2">
            {comparison.removedRequirements.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-rose-200/80 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#101B35]">{req.title}</span>
                  <Badge variant="missing" className="text-[10px] capitalize">
                    Was {req.previousStatus}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-600">{req.description}</p>
                <p className="mt-1.5 rounded bg-rose-50/70 px-2 py-1 text-[11px] italic text-rose-900">
                  Previous evidence: &ldquo;{req.previousEvidence}&rdquo;
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.modifiedRequirements.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <Pencil className="h-3.5 w-3.5" />
            Modified Requirements ({comparison.modifiedRequirements.length})
          </h4>
          <div className="space-y-2">
            {comparison.modifiedRequirements.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-amber-200/80 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#101B35]">{req.title}</span>
                  <Badge variant="unclear" className="text-[10px]">
                    {formatChangeType(req.changeType)}
                  </Badge>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <span className="text-[10px] font-semibold uppercase text-slate-500">
                      Previous
                    </span>
                    <p className="mt-0.5 text-slate-700">{req.previousState}</p>
                  </div>
                  <div className="rounded-lg bg-teal-50/60 p-2">
                    <span className="text-[10px] font-semibold uppercase text-teal-800">
                      Current
                    </span>
                    <p className="mt-0.5 text-[#101B35]">{req.currentState}</p>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-600">
                  <span className="font-semibold">Impact:</span> {req.impact}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.deliverableChanges.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#101B35]">
            <Package className="h-3.5 w-3.5 text-teal-700" />
            Deliverable Changes ({comparison.deliverableChanges.length})
          </h4>
          <div className="space-y-2">
            {comparison.deliverableChanges.map((item, idx) => (
              <div
                key={`${item.title}-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#101B35]">{item.title}</span>
                  <Badge variant="navy" className="text-[10px]">
                    {formatChangeType(item.changeType)}
                  </Badge>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-slate-600">
                  {item.previousState && <span>Previous: {item.previousState}</span>}
                  {item.currentState && <span>Current: {item.currentState}</span>}
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  <span className="font-semibold">Impact:</span> {item.impact}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.deadlineChanges.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#101B35]">
            <CalendarClock className="h-3.5 w-3.5 text-teal-700" />
            Deadline Changes ({comparison.deadlineChanges.length})
          </h4>
          <div className="space-y-2">
            {comparison.deadlineChanges.map((item, idx) => (
              <div
                key={`${item.label}-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#101B35]">{item.label}</span>
                  <Badge variant="teal" className="text-[10px]">
                    {formatChangeType(item.changeType)}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  {item.previousDeadline ?? 'None'} &rarr; {item.currentDeadline ?? 'Removed'}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  <span className="font-semibold">Impact:</span> {item.impact}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.constraintChanges.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#101B35]">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            Constraint Changes ({comparison.constraintChanges.length})
          </h4>
          <div className="space-y-2">
            {comparison.constraintChanges.map((item, idx) => (
              <div
                key={`${item.category}-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {item.category}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {formatChangeType(item.changeType)}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-700">{item.description}</p>
                {(item.previousValue || item.currentValue) && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {item.previousValue ?? 'None'} &rarr; {item.currentValue ?? 'Removed'}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.contradictions.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            Cross-Version Contradictions ({comparison.contradictions.length})
          </h4>
          <div className="space-y-2">
            {comparison.contradictions.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-rose-200 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#101B35]">{item.summary}</span>
                  <Badge variant="missing" className="text-[10px] capitalize">
                    {item.severity}
                  </Badge>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <p className="rounded bg-slate-50 p-2 text-[11px] text-slate-700">
                    <span className="font-semibold">Previous:</span> {item.previousStatement}
                  </p>
                  <p className="rounded bg-rose-50/70 p-2 text-[11px] text-rose-900">
                    <span className="font-semibold">Current:</span> {item.currentStatement}
                  </p>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-600">
                  <span className="font-semibold">Resolution needed:</span>{' '}
                  {item.resolutionNeeded}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.unchangedRequirements.length > 0 && (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold text-slate-600">
            Unchanged Requirements ({comparison.unchangedRequirements.length})
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {comparison.unchangedRequirements.map((req, idx) => (
              <Badge
                key={`${req.title}-${idx}`}
                variant="outline"
                className="text-[11px] text-slate-600"
              >
                {req.title} ({req.status})
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
