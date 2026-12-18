import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  CircleHelp,
  FileSearch,
  FolderKanban,
  History,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import { CopyBriefPdfButton } from '@/components/analysis/CopyBriefPdfButton';
import { ClarificationQuestions } from '@/components/analysis/ClarificationQuestions';
import { DeliverablesChecklist } from '@/components/analysis/DeliverablesChecklist';
import { OriginalRequestViewer } from '@/components/analysis/OriginalRequestViewer';
import { ProjectBriefEditor } from '@/components/analysis/ProjectBriefEditor';
import { RequirementSectionCard } from '@/components/analysis/RequirementSectionCard';
import { SummaryStatsCards } from '@/components/analysis/SummaryStatsCards';
import { TechStackRecommendations } from '@/components/analysis/TechStackRecommendations';
import { VaguenessIndicators } from '@/components/analysis/VaguenessIndicators';
import { ProjectVersionsModal } from '@/components/history/ProjectVersionsModal';
import { SaveProjectDialog } from '@/components/history/SaveProjectDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { formatCompleteBrief } from '@/lib/formatBrief';
import { useBriefStore } from '@/store/useBriefStore';

export function AnalysisWorkspace() {
  const {
    analysis,
    status,
    errorMessage,
    activeSavedProject,
    activeProjectVersion,
    isViewingHistoricalVersion,
    historicalVersionView,
    openingProjectId,
    isSavingProject,
    saveProjectError,
    saveProjectConflict,
    saveProjectSuccessMessage,
    setActiveWorkspace,
    analyzeRequest,
    openSavedProject,
    saveChangesToActiveProject,
    clearSaveStatus,
  } = useBriefStore();
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [showVersionsModal, setShowVersionsModal] = useState(false);

  if (status === 'analyzing') {
    return (
      <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <Sparkles className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#101B35]">
              Analyzing Project Requirements...
            </h1>
            <p className="text-xs text-slate-500">
              Extracting confirmed scope, contradictions, deliverables, and draft brief.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
          <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
        </div>
      </section>
    );
  }

  if (status === 'error' && !analysis) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <Card className="border-rose-200 bg-white p-8">
          <CardContent className="space-y-4 p-0">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#101B35]">Analysis Failed</h1>
            <p className="text-sm text-slate-600">
              {errorMessage ?? 'Something went wrong while analyzing this request.'}
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Button variant="outline" onClick={() => setActiveWorkspace('request')}>
                Back to Request
              </Button>
              <Button variant="teal" onClick={() => void analyzeRequest()}>
                Retry Analysis
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>
    );
  }

  if (!analysis) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <Card className="border-slate-200/90 bg-white p-8 shadow-xs sm:p-10">
          <CardContent className="space-y-4 p-0">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#101B35] text-teal-400">
              <FileSearch className="h-6 w-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#101B35]">
              No Requirement Analysis Yet
            </h1>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600">
              Paste a client message or choose one of our sample project requests in the Request
              Workspace to generate a complete requirement breakdown and project brief.
            </p>
            <div className="pt-2">
              <Button variant="teal" size="lg" onClick={() => setActiveWorkspace('request')}>
                <ArrowLeft className="h-4 w-4" />
                Go to Request Workspace
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Workspace Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs lg:flex-row lg:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy">{analysis.sourceLabel}</Badge>
            <Badge variant="teal" className="tabular-nums">
              {analysis.confidenceScore ?? "N/A"}{analysis.confidenceScore !== null && "%"} Clarity Score
            </Badge>
            {activeSavedProject &&
              (isViewingHistoricalVersion ? (
                <Badge variant="unclear" className="text-[11px]">
                  <History className="h-3 w-3" />
                  Historical Snapshot &middot; v
                  {historicalVersionView?.version ?? activeProjectVersion}
                </Badge>
              ) : (
                <Badge variant="confirmed" className="text-[11px]">
                  <BookmarkCheck className="h-3 w-3" />
                  Saved{activeProjectVersion ? ` · v${activeProjectVersion}` : ''}
                </Badge>
              ))}
            {analysis.isMockPreview ? (
              <Badge variant="outline" className="text-[11px]">
                Sample / Mock Preview · Backend AI Pending
              </Badge>
            ) : (
              analysis.verifiedQuoteRate !== undefined && (
                <Badge variant="confirmed" className="text-[11px] tabular-nums">
                  {Math.round(analysis.verifiedQuoteRate * 100)}% Verified Quotes
                </Badge>
              )
            )}
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#101B35] sm:text-2xl">
            {analysis.brief.projectTitle}
          </h1>
          <p className="text-xs text-slate-500">
            {analysis.isMockPreview ? (
              <>
                Generated at {analysis.analyzedAt} using structured mock preview data. Connect{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] text-[#101B35]">
                  analysisService.ts
                </code>{' '}
                to switch to live AI output.
              </>
            ) : (
              <>
                Generated at {analysis.analyzedAt}
                {analysis.modelUsed ? ` · Model: ${analysis.modelUsed}` : ''}
                {analysis.unverifiedWarningsCount
                  ? ` · ${analysis.unverifiedWarningsCount} unverified quote warning(s) flagged`
                  : ''}
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setActiveWorkspace('request')}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Edit Request
          </Button>
          {activeSavedProject ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowVersionsModal(true)}
              >
                <History className="h-3.5 w-3.5 text-teal-600" />
                Versions
              </Button>
              {!isViewingHistoricalVersion && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSavingProject}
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
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                clearSaveStatus();
                setShowSaveDialog(true);
              }}
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-teal-600" />
              Save to History
            </Button>
          )}
          <CopyButton
            text={formatCompleteBrief(analysis)}
            label="Copy Complete Brief"
            copiedLabel="Complete Brief Copied"
            variant="teal"
            size="default"
          />
          <CopyBriefPdfButton analysis={analysis} />
        </div>
      </div>

      {isViewingHistoricalVersion && historicalVersionView && (
        <div
          role="status"
          className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <History className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Viewing historical snapshot: {historicalVersionView.projectName} &middot;{' '}
                {historicalVersionView.briefTitle} (v{historicalVersionView.version})
              </p>
              <p className="text-xs text-amber-800">
                {historicalVersionView.isDifferentBrief
                  ? 'This snapshot belongs to another brief in this project. Saving is disabled while viewing a historical snapshot to avoid overwriting the active brief.'
                  : `Read-only historical view${
                      historicalVersionView.latestVersion
                        ? ` (latest saved version is v${historicalVersionView.latestVersion})`
                        : ''
                    }. Saving is disabled until you return to the latest version.`}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={openingProjectId === historicalVersionView.projectId}
            onClick={() =>
              void openSavedProject(historicalVersionView.projectId, 'analysis')
            }
            className="shrink-0 border-amber-300 bg-white text-amber-950 hover:bg-amber-100"
          >
            {openingProjectId === historicalVersionView.projectId ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading Latest...
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Return to Latest Version
              </>
            )}
          </Button>
        </div>
      )}

      {saveProjectSuccessMessage && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {saveProjectSuccessMessage}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setActiveWorkspace('history')}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            View History
          </Button>
        </div>
      )}

      {!showSaveDialog && !showVersionsModal && saveProjectError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{saveProjectError}</span>
          <div className="flex items-center gap-2">
            {saveProjectConflict && activeSavedProject && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void openSavedProject(activeSavedProject.id, 'analysis')}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload Latest
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={clearSaveStatus}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {status === 'error' && errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{errorMessage}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void analyzeRequest()}>
            Retry Analysis
          </Button>
        </div>
      )}

      {/* 1. Summary KPI Cards */}
      <SummaryStatsCards analysis={analysis} />

      {/* 2–6. Requirements Breakdown + Original Request & Vagueness Signals */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <RequirementSectionCard
            id="confirmed-requirements"
            title="Confirmed Requirements"
            description="Explicitly requested features and constraints stated by the client."
            category="confirmed"
            icon={CheckCircle2}
            items={analysis.confirmedRequirements}
            emptyMessage="No confirmed requirements could be extracted from this request."
          />

          <RequirementSectionCard
            id="unclear-requirements"
            title="Unclear Requirements"
            description="Statements that carry ambiguity or unresolved implementation choices."
            category="unclear"
            icon={AlertTriangle}
            items={analysis.unclearRequirements}
            emptyMessage="No unclear requirements flagged."
          />

          <RequirementSectionCard
            id="missing-information"
            title="Missing Information"
            description="Essential project details absent from the client's original message."
            category="missing"
            icon={CircleHelp}
            items={analysis.missingInformation}
            emptyMessage="No critical information gaps detected."
          />
        </div>

        <div className="space-y-6 lg:col-span-5">
          <OriginalRequestViewer
            originalRequest={analysis.originalRequest}
            highlights={analysis.highlights}
          />
          <VaguenessIndicators indicators={analysis.vaguenessIndicators} />
        </div>
      </div>

      {/* 7–8. Deliverables Checklist & Clarification Questions */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <DeliverablesChecklist deliverables={analysis.deliverables} />
        </div>
        <div className="lg:col-span-6">
          <ClarificationQuestions questions={analysis.clarificationQuestions} />
        </div>
      </div>

      {/* 9. Recommended Technologies & Tools */}
      <TechStackRecommendations recommendations={analysis.techRecommendations} />

      {/* 10–11. Editable Project Brief & Complete Copy Controls */}
      <ProjectBriefEditor analysis={analysis} />

      <SaveProjectDialog
        open={showSaveDialog}
        onClose={() => setShowSaveDialog(false)}
      />

      <ProjectVersionsModal
        open={showVersionsModal}
        projectId={activeSavedProject?.id ?? null}
        projectName={activeSavedProject?.name ?? analysis.brief.projectTitle}
        currentVersion={activeProjectVersion}
        onClose={() => setShowVersionsModal(false)}
      />
    </section>
  );
}
