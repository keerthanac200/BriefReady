import { useEffect } from 'react';
import { AlertCircle, Clock, History, Loader2, RotateCcw, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useBriefStore } from '@/store/useBriefStore';

interface ProjectVersionsModalProps {
  open: boolean;
  projectId: string | null;
  projectName: string;
  currentVersion: number | null;
  onClose: () => void;
}

export function ProjectVersionsModal({
  open,
  projectId,
  projectName,
  currentVersion,
  onClose,
}: ProjectVersionsModalProps) {
  const {
    projectVersions,
    versionsLoading,
    versionsError,
    loadProjectVersions,
    openProjectVersion,
  } = useBriefStore();

  useEffect(() => {
    if (open && projectId) {
      void loadProjectVersions(projectId);
    }
  }, [open, projectId, loadProjectVersions]);

  if (!open || !projectId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="version-history-title"
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700">
              <History className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="version-history-title"
                className="font-display text-base font-bold text-[#101B35]"
              >
                Brief Version History
              </h2>
              <p className="text-xs text-slate-500">{projectName}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
          {versionsLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              Loading saved versions...
            </div>
          ) : versionsError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{versionsError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadProjectVersions(projectId)}
              >
                Retry
              </Button>
            </div>
          ) : projectVersions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              No saved versions recorded for this project yet.
            </p>
          ) : (
            projectVersions.map((ver) => {
              const isCurrent = currentVersion === ver.version;
              return (
                <div
                  key={ver.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={isCurrent ? 'teal' : 'navy'} className="tabular-nums">
                        v{ver.version}
                      </Badge>
                      <span className="font-display text-sm font-semibold text-[#101B35]">
                        {ver.title}
                      </span>
                      {isCurrent && (
                        <Badge variant="confirmed" className="text-[10px]">
                          Viewing
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      {ver.changeSummary || 'Saved brief snapshot'}
                    </p>
                    <p className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      {new Date(ver.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={versionsLoading}
                    onClick={async () => {
                      const loaded = await openProjectVersion(projectId, ver.version);
                      if (loaded) onClose();
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Load v{ver.version}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
