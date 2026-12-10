import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { SAMPLE_REQUESTS } from '@/data/mockAnalysis';
import { cn } from '@/lib/utils';

interface SampleRequestCardsProps {
  selectedSampleId: string | null;
  disabled: boolean;
  onSelect: (id: string, text: string) => void;
}

export function SampleRequestCards({
  selectedSampleId,
  disabled,
  onSelect,
}: SampleRequestCardsProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#101B35]">
            Or start with a sample client request
          </h2>
          <p className="text-xs text-slate-500">
            Click any scenario below to populate the workspace and test the full analysis flow.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {SAMPLE_REQUESTS.map((sample) => {
          const isSelected = selectedSampleId === sample.id;
          return (
            <button
              key={sample.id}
              type="button"
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => onSelect(sample.id, sample.text)}
              className={cn(
                'group flex flex-col justify-between rounded-2xl border bg-white p-4 text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
                isSelected
                  ? 'border-teal-500 ring-2 ring-teal-500/15 shadow-sm'
                  : 'border-slate-200/90 shadow-2xs hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm'
              )}
            >
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <Badge variant={isSelected ? 'teal' : 'navy'} className="text-[11px]">
                    {sample.industry}
                  </Badge>
                  {isSelected ? (
                    <CheckCircle2 className="h-4 w-4 text-teal-600" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-teal-600" />
                  )}
                </div>

                <h3 className="font-display text-sm font-semibold text-[#101B35]">
                  {sample.label}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 line-clamp-3">
                  {sample.summary}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] font-medium text-slate-500">
                <span>{sample.estimatedScope}</span>
                <span className="text-teal-700 group-hover:underline">
                  {isSelected ? 'Loaded' : 'Use sample'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
