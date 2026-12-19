import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, BookmarkPlus, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useBriefStore } from '@/store/useBriefStore';

interface SaveProjectDialogProps {
  open: boolean;
  onClose: () => void;
}

const PROJECT_TYPE_OPTIONS = [
  'Web Application',
  'B2B SaaS',
  'Mobile App',
  'E-Commerce',
  'AI / Automation',
  'API & Backend',
  'Design & Brand',
  'Other',
];

export function SaveProjectDialog({ open, onClose }: SaveProjectDialogProps) {
  const {
    analysis,
    isSavingProject,
    saveProjectError,
    saveProjectDuplicate,
    saveCurrentAnalysisAsProject,
    clearSaveStatus,
  } = useBriefStore();

  const [name, setName] = useState('');
  const [projectType, setProjectType] = useState('Web Application');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !analysis) return;

    setName(analysis.brief.projectTitle || 'Untitled BriefReady Project');
    setProjectType('Web Application');
    setClientName('');
    setDescription(analysis.brief.executiveSummary || '');
    setValidationError(null);
  }, [
    open,
    analysis?.id,
    analysis?.brief.projectTitle,
    analysis?.brief.executiveSummary,
  ]);

  if (!open || !analysis) return null;

  async function submitSave(allowDuplicate: boolean) {
    if (isSavingProject) return;

    const trimmedName = name.trim();
    const trimmedClientName = clientName.trim();

    if (trimmedName.length < 2) {
      setValidationError('Project title must be at least 2 characters.');
      return;
    }

    if (trimmedClientName.length === 1) {
      setValidationError('Client name must be at least 2 characters or left blank.');
      return;
    }

    setValidationError(null);

    const saved = await saveCurrentAnalysisAsProject({
      name: trimmedName,
      projectType: projectType.trim() || undefined,
      clientName: trimmedClientName || undefined,
      description: description.trim() || undefined,
      allowDuplicate,
    });

    if (saved) {
      onClose();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitSave(false);
  }

  function handleClose() {
    if (isSavingProject) return;
    setValidationError(null);
    clearSaveStatus();
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSavingProject) handleClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-project-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700">
              <BookmarkPlus className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="save-project-title"
                className="font-display text-lg font-bold text-[#101B35]"
              >
                Save Project to History
              </h2>
              <p className="text-xs text-slate-500">
                Store this project brief so you can reopen, edit, and export it later.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSavingProject}
            aria-label="Close save dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="save-project-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Project Title
            </label>
            <input
              id="save-project-name"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setValidationError(null);
                if (saveProjectError || saveProjectDuplicate) clearSaveStatus();
              }}
              disabled={isSavingProject}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="save-project-type"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Project Type
              </label>
              <select
                id="save-project-type"
                value={projectType}
                onChange={(e) => {
                  setProjectType(e.target.value);
                  if (saveProjectError || saveProjectDuplicate) clearSaveStatus();
                }}
                disabled={isSavingProject}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
              >
                {PROJECT_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="save-client-name"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Client Name (Optional)
              </label>
              <input
                id="save-client-name"
                type="text"
                maxLength={120}
                value={clientName}
                onChange={(e) => {
                  setClientName(e.target.value);
                  setValidationError(null);
                  if (saveProjectError || saveProjectDuplicate) clearSaveStatus();
                }}
                disabled={isSavingProject}
                placeholder="e.g., Acme Corp"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="save-project-description"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Summary Note
            </label>
            <Textarea
              id="save-project-description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (saveProjectError || saveProjectDuplicate) clearSaveStatus();
              }}
              disabled={isSavingProject}
              className="min-h-[88px] resize-y text-sm"
            />
          </div>

          {validationError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {validationError}
            </div>
          )}

          {saveProjectDuplicate && saveProjectError && (
            <div
              role="alert"
              className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">Duplicate Project Detected (409)</p>
                  <p className="mt-0.5 leading-relaxed">{saveProjectError}</p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={isSavingProject}
                  onClick={() => void submitSave(true)}
                >
                  {isSavingProject ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving Anyway...
                    </>
                  ) : (
                    'Save Anyway'
                  )}
                </Button>
              </div>
            </div>
          )}

          {!saveProjectDuplicate && saveProjectError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {saveProjectError}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isSavingProject}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="teal"
              disabled={isSavingProject || name.trim().length < 2}
            >
              {isSavingProject ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-4 w-4" />
                  Save Project
                </>
              )}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
