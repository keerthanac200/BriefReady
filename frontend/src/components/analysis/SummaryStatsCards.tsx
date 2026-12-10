import { AlertTriangle, CheckCircle2, CircleHelp, ListChecks } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import type { AnalysisResult } from '@/types/brief';

interface SummaryStatsCardsProps {
  analysis: AnalysisResult;
}

export function SummaryStatsCards({ analysis }: SummaryStatsCardsProps) {
  const confirmedCount = analysis.confirmedRequirements.length;
  const unclearCount = analysis.unclearRequirements.length;
  const missingCount = analysis.missingInformation.length;
  const totalDeliverables = analysis.deliverables.length;
  const completedDeliverables = analysis.deliverables.filter((d) => d.completed).length;

  const cards = [
    {
      label: 'Confirmed Requirements',
      value: confirmedCount,
      sublabel: 'Clear, actionable scope items',
      icon: CheckCircle2,
      iconClass: 'bg-emerald-50 text-emerald-600 border-emerald-200/70',
      valueClass: 'text-emerald-700',
      href: '#confirmed-requirements',
    },
    {
      label: 'Unclear Requirements',
      value: unclearCount,
      sublabel: 'Needs scope or tech alignment',
      icon: AlertTriangle,
      iconClass: 'bg-amber-50 text-amber-600 border-amber-200/80',
      valueClass: 'text-amber-700',
      href: '#unclear-requirements',
    },
    {
      label: 'Missing Information',
      value: missingCount,
      sublabel: 'Critical gaps to confirm',
      icon: CircleHelp,
      iconClass: 'bg-rose-50 text-rose-600 border-rose-200/80',
      valueClass: 'text-rose-700',
      href: '#missing-information',
    },
    {
      label: 'Deliverables Ready',
      value: `${completedDeliverables}/${totalDeliverables}`,
      sublabel: 'Checked in scope checklist',
      icon: ListChecks,
      iconClass: 'bg-teal-50 text-teal-600 border-teal-200/80',
      valueClass: 'text-[#101B35]',
      href: '#deliverables-checklist',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <a
            key={card.label}
            href={card.href}
            className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
          >
            <Card className="border-slate-200/90 bg-white shadow-2xs transition-all duration-150 group-hover:-translate-y-0.5 group-hover:border-slate-300 group-hover:shadow-sm">
              <CardContent className="flex items-start justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <p
                    className={`mt-2 font-display text-3xl font-bold tracking-tight tabular-nums ${card.valueClass}`}
                  >
                    {card.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{card.sublabel}</p>
                </div>
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${card.iconClass}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </a>
        );
      })}
    </div>
  );
}
