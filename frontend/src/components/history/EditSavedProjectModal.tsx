import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Save, X } from 'lucide-react';
import { ConfirmActionDialog } from '@/components/history/ConfirmActionDialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { getSavedProjectDetail } from '@/services/projectHistoryService';
import { useBriefStore } from '@/store/useBriefStore';
import type { EditableBrief } from '@/types/brief';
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
  const { isSavingProject, saveProjectError, updateProjectInHistory, clearSaveStatus } =
    useBriefStore();

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [briefId, setBriefId] = useState<string | null>(null);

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
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  useEffect(() => {
    if (!project) return;
    let active = true;

    clearSaveStatus();
    setLoadingDetail(true);
    setLoadError(null);
    setIsDirty(false);
    setName(project.name);
    setProjectType(project.projectType ?? '');
    setClientName(project.clientName ?? '');
    setStatus(project.status);
    setDescription(project.description ?? '');

    getSavedProjectDetail(project.id)
      .then((detail) => {
        if (!active) return;
        setBriefId(detail.briefId);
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
  }, [project, clearSaveStatus]);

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

    const updated = await updateProjectInHistory({
      projectId: project.id,
      name: name.trim(),
      projectType: projectType.trim() || null,
      clientName: clientName.trim() || null,
      description: description.trim() || null,
      status,
      briefId,
      briefUpdates: briefId ? brief : undefined,
    });

    if (updated) {
      setIsDirty(false);
      onClose();
    }
  }

  function updateBrief(field: keyof EditableBrief, value: string) {
    setIsDirty(true);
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
                Edit Saved Project & Brief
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
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{loadError}</span>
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
                        onChange={(e) => {
                          setIsDirty(true);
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
                        onChange={(e) => {
                          setIsDirty(true);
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
                        onChange={(e) => {
                          setIsDirty(true);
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
                        onChange={(e) => {
                          setIsDirty(true);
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
                      value={description}
                      onChange={(e) => {
                        setIsDirty(true);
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
                          htmlFor="edit-brief-title"
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Brief Document Title
                        </label>
                        <input
                          id="edit-brief-title"
                          type="text"
                          value={brief.projectTitle}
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
                          value={brief.executiveSummary}
                          onChange={(e) => updateBrief('executiveSummary', e.target.value)}
                          className="min-h-[90px] resize-y bg-white text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-brief-scope"
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Scope & Deliverables Overview
                        </label>
                        <Textarea
                          id="edit-brief-scope"
                          rows={3}
                          value={brief.scopeOverview}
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
                            Timeline & Budget / Problem Notes
                          </label>
                          <Textarea
                            id="edit-brief-timeline"
                            rows={3}
                            value={brief.timelineAndBudget}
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
                            Assumptions & Next Steps
                          </label>
                          <Textarea
                            id="edit-brief-next-steps"
                            rows={3}
                            value={brief.nextSteps}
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

                  {saveProjectError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
                    >
                      {saveProjectError}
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
