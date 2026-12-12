import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  HelpCircle,
  Layers,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface IntakePreviewPanelProps {
  hasInput: boolean;
  isAnalyzing: boolean;
}

const EXTRACTION_MODULES = [
  {
    icon: CheckCircle2,
    title: 'Confirmed vs. Unclear vs. Missing',
    detail: 'Separates explicit scope from ambiguous phrases and blind spots.',
    accent: 'text-emerald-600 bg-emerald-50 border-emerald-200/70',
  },
  {
    icon: AlertTriangle,
    title: 'Vagueness & Contradiction Scan',
    detail: 'Flags risky buzzwords and timeline vs. budget mismatches early.',
    accent: 'text-amber-600 bg-amber-50 border-amber-200/70',
  },
  {
    icon: ListChecks,
    title: 'Actionable Deliverables & Questions',
    detail: 'Generates a phased checklist and prioritized client follow-ups.',
    accent: 'text-teal-600 bg-teal-50 border-teal-200/70',
  },
  {
    icon: Layers,
    title: 'Recommended Tech Stack & Brief',
    detail: 'Proposes tools with tradeoffs plus an editable, copy-ready brief.',
    accent: 'text-[#101B35] bg-slate-100 border-slate-200',
  },
];

export function IntakePreviewPanel({ hasInput, isAnalyzing }: IntakePreviewPanelProps) {
  return (
    <Card className="border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#101B35] text-teal-400">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-sm font-semibold text-[#101B35]">
                {isAnalyzing
                  ? 'Analyzing Client Request...'
                  : hasInput
                    ? 'Ready for Requirement Intelligence'
                    : 'How BriefReady Works'}
              </CardTitle>
              <p className="text-xs text-slate-500">
                {isAnalyzing
                  ? 'Structuring scope, flags, and deliverables'
                  : hasInput
                    ? 'Click Analyze Request to generate your structured workspace'
                    : 'Paste any messy email, RFP, or meeting notes'}
              </p>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Clean Empty-State Architectural Schematic */}
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-3.5">
          <div className="mb-2.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-teal-600" />
              Output Blueprint
            </span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                isAnalyzing
                  ? 'bg-teal-100 text-teal-800'
                  : hasInput
                    ? 'bg-[#101B35] text-white'
                    : 'bg-slate-200/80 text-slate-600'
              )}
            >
              {isAnalyzing ? 'Processing' : hasInput ? 'Input Ready' : 'Waiting for Input'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-emerald-200/70 bg-white px-2 py-2">
              <p className="text-[10px] font-medium text-slate-500">Confirmed</p>
              <p className="mt-0.5 font-display text-sm font-bold text-emerald-700">Scope</p>
            </div>
            <div className="rounded-lg border border-amber-200/80 bg-white px-2 py-2">
              <p className="text-[10px] font-medium text-slate-500">Unclear</p>
              <p className="mt-0.5 font-display text-sm font-bold text-amber-700">Risks</p>
            </div>
            <div className="rounded-lg border border-rose-200/80 bg-white px-2 py-2">
              <p className="text-[10px] font-medium text-slate-500">Missing</p>
              <p className="mt-0.5 font-display text-sm font-bold text-rose-700">Gaps</p>
            </div>
          </div>
        </div>

        {/* Extraction Checklist */}
        <div className="space-y-2.5">
          {EXTRACTION_MODULES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-3 transition-colors hover:border-slate-200"
              >
                <div
                  className={cn(
                    'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                    item.accent
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#101B35]">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{item.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Subtle Tip */}
        <div className="flex items-start gap-2 rounded-xl border border-slate-200/70 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
          <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
          <span>
            Tip: Include rough timeline, budget, or open client doubts for richer contradiction
            detection.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
