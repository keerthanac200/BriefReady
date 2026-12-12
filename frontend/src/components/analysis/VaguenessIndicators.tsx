import { AlertOctagon, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import type { VaguenessIndicator } from '@/types/brief';

interface VaguenessIndicatorsProps {
  indicators: VaguenessIndicator[];
}

export function VaguenessIndicators({ indicators }: VaguenessIndicatorsProps) {
  const copyPayload = indicators
    .map(
      (item) =>
        `- [${item.type.toUpperCase()} · ${item.severity.toUpperCase()}] "${item.phrase}": ${item.explanation} Recommendation: ${item.recommendation}`
    )
    .join('\n');

  return (
    <Card className="border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-200/80 bg-amber-50 text-amber-600">
              <ShieldAlert className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base font-semibold text-[#101B35]">
                  Vagueness &amp; Contradictions
                </CardTitle>
                <Badge variant="unclear" className="tabular-nums">
                  {indicators.length}
                </Badge>
              </div>
              <CardDescription className="text-xs sm:text-sm">
                Ambiguous phrasing and scope/budget tension signals.
              </CardDescription>
            </div>
          </div>

          <CopyButton text={copyPayload} label="Copy Flags" copiedLabel="Copied" />
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        {indicators.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            No major contradictions or vague buzzwords detected.
          </div>
        ) : (
          <div className="space-y-3">
            {indicators.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <AlertOctagon
                      className={`h-3.5 w-3.5 ${
                        item.type === 'contradiction' ? 'text-rose-600' : 'text-amber-600'
                      }`}
                    />
                    <Badge
                      variant={item.type === 'contradiction' ? 'missing' : 'unclear'}
                      className="capitalize"
                    >
                      {item.type}
                    </Badge>
                  </div>

                  <Badge variant="outline" className="text-[11px] capitalize">
                    {item.severity} risk
                  </Badge>
                </div>

                <p className="mt-2.5 rounded-lg border border-slate-200/70 bg-white px-3 py-1.5 text-xs font-medium italic text-[#101B35]">
                  &ldquo;{item.phrase}&rdquo;
                </p>

                <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.explanation}</p>

                <div className="mt-2.5 rounded-lg bg-teal-50/70 px-3 py-2 text-xs text-teal-900">
                  <span className="font-semibold">Suggestion:</span> {item.recommendation}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
