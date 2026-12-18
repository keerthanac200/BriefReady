import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, RefreshCw, Save, X } from 'lucide-react';
import { ConfirmActionDialog } from '@/components/history/ConfirmActionDialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { getSavedProjectDetail } from '@/services/projectHistoryService';
import { useBriefStore } from '@/store/useBriefStore';
import type { AnalysisResult, EditableBrief } from '@/types/brief';
import type { ProjectStatus, SavedProjectSummary } from '@/types/history';

interface EditSavedProjectModalProps {
  project: SavedProjectSummary | null;
  onClose: () => void;
}

const STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string }> = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

export function EditSavedProjectModal({
  project,
  onClose,
}: EditSavedProjectModalProps) {
  const {
    isSavingProject,
    saveProjectError,
    saveProjectConflict,
    updateProjectInHistory,
    clearSaveStatus,
  } = useBriefStore();

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loadedAnalysis, setLoadedAnalysis] = useState<AnalysisResult | null>(null);
  const [briefId, setBriefId] = useState<string | null>(null);
  const [expectedVersion, setExpectedVersion] = useState<number | undefined>(undefined);
  const [changeSummary, setChangeSummary] = useState('Updated project brief from History');
  const [validationError, setValidationError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [projectType, setProjectType] = useState('');
  const [clientName, setClientName] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('draft');
  const [description, setDescription] = useState('');
  const [brief, setBrief] = useState<EditableBrief>({
    projectTitle: '',
    executiveSummary: '',
    scopeOverview: '',
    timelineAndBudget: '',
    nextSteps: '',
  });
  const [isMetadataDirty, setIsMetadataDirty] = useState(false);
  const [isBriefDirty, setIsBriefDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const isDirty = isMetadataDirty || isBriefDirty;

  useEffect(() => {
    if (!project) return;
    let active = true;

    clearSaveStatus();
    setValidationError(null);
    setLoadingDetail(true);
    setLoadError(null);
    setIsMetadataDirty(false);
    setIsBriefDirty(false);
    setLoadedAnalysis(null);
    setBriefId(null);
    setExpectedVersion(undefined);
    setChangeSummary('Updated project brief from History');
    setName(project.name);
    setProjectType(project.projectType ?? '');
    setClientName(project.clientName ?? '');
    setStatus(project.status);
    setDescription(project.description ?? '');

    getSavedProjectDetail(project.id)
      .then((detail) => {
        if (!active) return;
        setLoadedAnalysis(detail.analysis);
        setBriefId(detail.briefId);
        setExpectedVersion(detail.currentVersion);
        setName(detail.name);
        setProjectType(detail.projectType ?? '');
        setClientName(detail.clientName ?? '');
        setStatus(detail.status);
        setDescription(detail.description ?? '');
        setBrief(detail.analysis.brief);
        setLoadingDetail(false);
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Unable to load project brief details.'
        );
        setLoadingDetail(false);
      });

    return () => {
      active = false;
    };
  }, [project, reloadNonce, clearSaveStatus]);

  if (!project) return null;

  function requestClose() {
    if (isSavingProject) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    clearSaveStatus();
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project || isSavingProject) return;

    const trimmedName = name.trim();
    const trimmedType = projectType.trim();
    const trimmedClient = clientName.trim();

    if (trimmedName.length < 2) {
      setValidationError('Project title must be at least 2 characters.');
      return;
    }
    if (trimmedType.length === 1) {
      setValidationError('Project type must be at least 2 characters or left blank.');
      return;
    }
    if (trimmedClient.length === 1) {
      setValidationError('Client name must be at least 2 characters or left blank.');
      return;
    }
    if (briefId && isBriefDirty) {
      if (brief.projectTitle.trim().length < 2) {
        setValidationError('Brief document title must be at least 2 characters.');
        return;
      }
      if (brief.executiveSummary.trim().length < 10) {
        setValidationError('Executive summary must be at least 10 characters.');
        return;
      }
      if (brief.timelineAndBudget.trim().length < 5) {
        setValidationError(
          'Timeline & Budget / Problem Notes must be at least 5 characters.'
        );
        return;
      }
    }

    setValidationError(null);

    const hasBriefChanges = Boolean(briefId && isBriefDirty && loadedAnalysis);
    if (!isMetadataDirty && !hasBriefChanges) {
      onClose();
      return;
    }

    const updatedAnalysis: AnalysisResult | undefined = hasBriefChanges && loadedAnalysis
      ? {
          ...loadedAnalysis,
          brief: {
            ...brief,
            projectTitle: brief.projectTitle.trim(),
            executiveSummary: brief.executiveSummary.trim(),
            scopeOverview: brief.scopeOverview.trim(),
            timelineAndBudget: brief.timelineAndBudget.trim(),
            nextSteps: brief.nextSteps.trim(),
          },
        }
      : undefined;

    const updated = await updateProjectInHistory({
      projectId: project.id,
      ...(isMetadataDirty
        ? {
            name: trimmedName,
            projectType: trimmedType || null,
            clientName: trimmedClient || null,
            description: description.trim() || null,
            status,
          }
        : {}),
      ...(hasBriefChanges
        ? {
            briefId,
            projectSummary: project,
            expectedVersion,
            changeSummary: changeSummary.trim() || undefined,
            rawRequest: updatedAnalysis?.originalRequest,
            analysis: updatedAnalysis,
            replaceCollections: {
              requirements: false,
              deliverables: false,
              checklist: false,
            },
          }
        : {}),
    });

    if (updated) {
      setIsMetadataDirty(false);
      setIsBriefDirty(false);
      onClose();
    }
  }

  function updateBrief(field: keyof EditableBrief, value: string) {
    setIsBriefDirty(true);
    setValidationError(null);
    setBrief((prev) => ({ ...prev, [field]: value }));
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) requestClose();
        }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-saved-project-title"
          className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
            <div>
              <h2
                id="edit-saved-project-title"
                className="font-display text-lg font-bold text-[#101B35]"
              >
                Edit Saved Project &amp; Brief
              </h2>
              <p className="text-xs text-slate-500">
                Update project metadata and brief sections, then save to refresh your history.
              </p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              disabled={isSavingProject}
              aria-label="Close edit dialog"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {loadingDetail ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
                  Loading project brief details...
                </div>
              ) : loadError ? (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>{loadError}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReloadNonce((n) => n + 1)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="edit-project-name"
                        className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                      >
                        Project Title
                      </label>
                      <input
                        id="edit-project-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={160}
                        value={name}
                        disabled={isSavingProject}
                        onChange={(e) => {
                          setIsMetadataDirty(true);
                          setValidationError(null);
                          setName(e.target.value);
                        }}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="edit-project-type"
                        className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                      >
                        Project Type
                      </label>
                      <input
                        id="edit-project-type"
                        type="text"
                        maxLength={80}
                        value={projectType}
                        disabled={isSavingProject}
                        onChange={(e) => {
                          setIsMetadataDirty(true);
                          setValidationError(null);
                          setProjectType(e.target.value);
                        }}
                        placeholder="e.g., B2B SaaS, Web App"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="edit-client-name"
                        className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                      >
                        Client Name
                      </label>
                      <input
                        id="edit-client-name"
                        type="text"
                        maxLength={120}
                        value={clientName}
                        disabled={isSavingProject}
                        onChange={(e) => {
                          setIsMetadataDirty(true);
                          setValidationError(null);
                          setClientName(e.target.value);
                        }}
                        placeholder="Optional client name"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="edit-project-status"
                        className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                      >
                        Status
                      </label>
                      <select
                        id="edit-project-status"
                        value={status}
                        disabled={isSavingProject}
                        onChange={(e) => {
                          setIsMetadataDirty(true);
                          setStatus(e.target.value as ProjectStatus);
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-project-description"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                    >
                      Project Description
                    </label>
                    <Textarea
                      id="edit-project-description"
                      rows={2}
                      maxLength={2000}
                      value={description}
                      disabled={isSavingProject}
                      onChange={(e) => {
                        setIsMetadataDirty(true);
                        setDescription(e.target.value);
                      }}
                      className="min-h-[72px] resize-y text-sm"
                    />
                  </div>

                  {briefId ? (
                    <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
                        Project Brief Sections
                      </p>

                      <div>
                        <label
                          htmlFor="edit-change-summary"
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Version Change Summary
                        </label>
                        <input
                          id="edit-change-summary"
                          type="text"
                          maxLength={300}
                          value={changeSummary}
                          disabled={isSavingProject}
                          onChange={(e) => {
                            setIsBriefDirty(true);
                            setChangeSummary(e.target.value);
                          }}
                          placeholder="Describe what changed in this version"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-brief-title"
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Brief Document Title
                        </label>
                        <input
                          id="edit-brief-title"
                          type="text"
                          maxLength={200}
                          value={brief.projectTitle}
                          disabled={isSavingProject}
                          onChange={(e) => updateBrief('projectTitle', e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-brief-summary"
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Executive Summary
                        </label>
                        <Textarea
                          id="edit-brief-summary"
                          rows={3}
                          maxLength={5000}
                          value={brief.executiveSummary}
                          disabled={isSavingProject}
                          onChange={(e) => updateBrief('executiveSummary', e.target.value)}
                          className="min-h-[90px] resize-y bg-white text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-brief-scope"
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Scope &amp; Deliverables Overview
                        </label>
                        <Textarea
                          id="edit-brief-scope"
                          rows={3}
                          value={brief.scopeOverview}
                          disabled={isSavingProject}
                          onChange={(e) => updateBrief('scopeOverview', e.target.value)}
                          className="min-h-[90px] resize-y bg-white text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="edit-brief-timeline"
                            className="mb-1 block text-xs font-medium text-slate-700"
                          >
                            Timeline &amp; Budget / Problem Notes
                          </label>
                          <Textarea
                            id="edit-brief-timeline"
                            rows={3}
                            maxLength={5000}
                            value={brief.timelineAndBudget}
                            disabled={isSavingProject}
                            onChange={(e) =>
                              updateBrief('timelineAndBudget', e.target.value)
                            }
                            className="min-h-[84px] resize-y bg-white text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="edit-brief-next-steps"
                            className="mb-1 block text-xs font-medium text-slate-700"
                          >
                            Assumptions &amp; Next Steps
                          </label>
                          <Textarea
                            id="edit-brief-next-steps"
                            rows={3}
                            value={brief.nextSteps}
                            disabled={isSavingProject}
                            onChange={(e) => updateBrief('nextSteps', e.target.value)}
                            className="min-h-[84px] resize-y bg-white text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                      No structured brief attached to this project yet. Project metadata changes will still be saved.
                    </p>
                  )}

                  {validationError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
                    >
                      {validationError}
                    </div>
                  )}

                  {saveProjectError && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
                    >
                      <span>{saveProjectError}</span>
                      {saveProjectConflict && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isSavingProject}
                          onClick={() => setReloadNonce((n) => n + 1)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Reload Latest
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={requestClose}
                disabled={isSavingProject}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="teal"
                disabled={
                  loadingDetail ||
                  Boolean(loadError) ||
                  isSavingProject ||
                  name.trim().length < 2
                }
              >
                {isSavingProject ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving Changes...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Save Changes
                  </>
                )}
              </Button>
            </div>
          </form>
        </section>
      </div>

      <ConfirmActionDialog
        open={confirmDiscardOpen}
        title="Discard unsaved changes?"
        description="You have edited this project brief without saving. Closing now will discard your unsaved edits."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          clearSaveStatus();
          onClose();
        }}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </>
  );
}
