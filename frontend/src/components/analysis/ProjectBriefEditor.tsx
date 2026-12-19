import { useState } from 'react';
import { Eye, FileText, Loader2, Pencil, RotateCcw, Save } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { Textarea } from '@/components/ui/textarea';
import { formatCompleteBrief } from '@/lib/formatBrief';
import { cn } from '@/lib/utils';
import { useBriefStore } from '@/store/useBriefStore';
import type { AnalysisResult, EditableBrief } from '@/types/brief';

interface ProjectBriefEditorProps {
  analysis: AnalysisResult;
}

const BRIEF_SECTIONS: Array<{
  key: keyof EditableBrief;
  label: string;
  helper: string;
  rows: number;
}> = [
  {
    key: 'executiveSummary',
    label: 'Executive Summary',
    helper: 'High-level goal and expected outcome for client sign-off.',
    rows: 3,
  },
  {
    key: 'scopeOverview',
    label: 'Scope & Architecture Overview',
    helper: 'Core deliverables and functional boundaries for v1.',
    rows: 3,
  },
  {
    key: 'timelineAndBudget',
    label: 'Timeline & Budget Notes',
    helper: 'Delivery milestones, budget guardrails, and Phase 2 deferrals.',
    rows: 3,
  },
  {
    key: 'nextSteps',
    label: 'Recommended Next Steps',
    helper: 'Immediate action items to unblock kickoff.',
    rows: 3,
  },
];

export function ProjectBriefEditor({ analysis }: ProjectBriefEditorProps) {
  const {
    initialBriefSnapshot,
    activeSavedProject,
    isViewingHistoricalVersion,
    isSavingProject,
    updateBriefField,
    resetBriefDraft,
    saveChangesToActiveProject,
  } = useBriefStore();
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');

  const { brief } = analysis;
  const completeBriefMarkdown = formatCompleteBrief(analysis);
  const isModified =
    initialBriefSnapshot !== null &&
    (brief.projectTitle !== initialBriefSnapshot.projectTitle ||
      brief.executiveSummary !== initialBriefSnapshot.executiveSummary ||
      brief.scopeOverview !== initialBriefSnapshot.scopeOverview ||
      brief.timelineAndBudget !== initialBriefSnapshot.timelineAndBudget ||
      brief.nextSteps !== initialBriefSnapshot.nextSteps);

  return (
    <Card id="project-brief" className="scroll-mt-24 border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#101B35] text-teal-400">
              <FileText className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base font-semibold text-[#101B35]">
                  Generated Project Brief
                </CardTitle>
                <Badge variant={isViewingHistoricalVersion ? 'unclear' : 'teal'}>
                  {isViewingHistoricalVersion ? 'Historical View' : 'Editable'}
                </Badge>
                {isModified && <Badge variant="unclear">Edited</Badge>}
              </div>
              <CardDescription className="text-xs sm:text-sm">
                Refine any section inline, copy individual blocks, or export the complete brief.
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Edit / Preview Switch */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
              <button
                type="button"
                aria-pressed={mode === 'edit'}
                onClick={() => setMode('edit')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
                  mode === 'edit' ? 'bg-white text-[#101B35] shadow-2xs' : 'text-slate-600'
                )}
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
              <button
                type="button"
                aria-pressed={mode === 'preview'}
                onClick={() => setMode('preview')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
                  mode === 'preview' ? 'bg-white text-[#101B35] shadow-2xs' : 'text-slate-600'
                )}
              >
                <Eye className="h-3 w-3" />
                Preview
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!isModified}
              onClick={resetBriefDraft}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Draft
            </Button>

            {activeSavedProject && !isViewingHistoricalVersion && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!isModified || isSavingProject}
                onClick={() => void saveChangesToActiveProject()}
              >
                {isSavingProject ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5 text-teal-600" />
                )}
                {isSavingProject ? 'Saving...' : 'Save Changes'}
              </Button>
            )}

            <CopyButton
              text={completeBriefMarkdown}
              label="Copy Complete Brief"
              copiedLabel="Complete Brief Copied"
              variant="teal"
              size="sm"
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {mode === 'edit' ? (
          <div className="space-y-5">
            {/* Editable Document Title */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label
                  htmlFor="brief-project-title"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Project Title
                </label>
                <CopyButton
                  text={brief.projectTitle}
                  label="Copy"
                  copiedLabel="Copied"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                />
              </div>
              <input
                id="brief-project-title"
                type="text"
                value={brief.projectTitle}
                onChange={(e) => updateBriefField('projectTitle', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-display text-base font-semibold text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
              />
            </div>

            {/* Editable Sections */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {BRIEF_SECTIONS.map((section) => (
                <div
                  key={section.key}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4"
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div>
                      <label
                        htmlFor={`brief-${section.key}`}
                        className="text-xs font-semibold uppercase tracking-wide text-[#101B35]"
                      >
                        {section.label}
                      </label>
                      <p className="text-[11px] text-slate-500">{section.helper}</p>
                    </div>
                    <CopyButton
                      text={`## ${section.label}\n${brief[section.key]}`}
                      label="Copy"
                      copiedLabel="Copied"
                      variant="ghost"
                      size="sm"
                      className="h-7 shrink-0 px-2 text-xs"
                    />
                  </div>
                  <Textarea
                    id={`brief-${section.key}`}
                    rows={section.rows}
                    value={brief[section.key]}
                    onChange={(e) => updateBriefField(section.key, e.target.value)}
                    className="min-h-[110px] resize-y bg-white text-sm leading-relaxed"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <article className="mx-auto max-w-4xl space-y-6 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-6 sm:p-8">
            <div className="border-b border-slate-200 pb-4">
              <Badge variant="navy" className="mb-2">
                Project Brief Preview
              </Badge>
              <h2 className="font-display text-2xl font-bold text-[#101B35]">
                {brief.projectTitle}
              </h2>
            </div>

            {BRIEF_SECTIONS.map((section) => (
              <div key={section.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide text-teal-700">
                    {section.label}
                  </h3>
                  <CopyButton
                    text={`## ${section.label}\n${brief[section.key]}`}
                    label="Copy"
                    copiedLabel="Copied"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                  />
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {brief[section.key]}
                </p>
              </div>
            ))}
          </article>
        )}
      </CardContent>
    </Card>
  );
}
