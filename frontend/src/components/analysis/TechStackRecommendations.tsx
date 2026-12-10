import { Cpu, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { formatTechStackMarkdown } from '@/lib/formatBrief';
import type { TechRecommendation } from '@/types/brief';

interface TechStackRecommendationsProps {
  recommendations: TechRecommendation[];
}

export function TechStackRecommendations({ recommendations }: TechStackRecommendationsProps) {
  return (
    <Card className="border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#101B35] text-teal-400">
              <Cpu className="h-4.5 w-4.5" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold text-[#101B35]">
                Recommended Tools &amp; Technologies
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                Stack suggestions tailored to scope constraints, with viable alternatives.
              </CardDescription>
            </div>
          </div>

          <CopyButton
            text={formatTechStackMarkdown(recommendations)}
            label="Copy Stack"
            copiedLabel="Copied"
          />
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {recommendations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            No technology recommendations generated yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {recommendations.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 transition-colors hover:border-slate-300 hover:bg-white"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="teal" className="text-[11px]">
                      <Layers className="h-3 w-3" />
                      {item.layer}
                    </Badge>
                  </div>

                  <h4 className="mt-3 font-display text-sm font-semibold text-[#101B35]">
                    {item.tool}
                  </h4>

                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.reason}</p>
                </div>

                <div className="mt-4 border-t border-slate-200/70 pt-3">
                  <p className="text-[11px] font-medium text-slate-500">Alternatives</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {item.alternatives.map((alt) => (
                      <Badge key={alt} variant="outline" className="text-[11px]">
                        {alt}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
