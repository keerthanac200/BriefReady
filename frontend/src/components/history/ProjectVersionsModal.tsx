import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Clock,
  GitCompareArrows,
  History,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { VersionComparisonPanel } from '@/components/history/VersionComparisonPanel';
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
    activeBriefId,
    projectVersions,
    versionsLoading,
    versionsError,
    versionComparison,
    comparingVersions,
    versionComparisonError,
    loadProjectVersions,
    openProjectVersion,
    compareSelectedVersions,
    clearVersionComparison,
  } = useBriefStore();

  const [selectedBriefId, setSelectedBriefId] = useState<string>('');
  const [previousVersionId, setPreviousVersionId] = useState<string>('');
  const [currentVersionId, setCurrentVersionId] = useState<string>('');

  useEffect(() => {
    if (open && projectId) {
      void loadProjectVersions(projectId);
    }
  }, [open, projectId, loadProjectVersions]);

  const briefGroups = useMemo(() => {
    const map = new Map<string, { briefId: string; title: string; count: number }>();
    for (const ver of projectVersions) {
      const existing = map.get(ver.briefId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(ver.briefId, {
          briefId: ver.briefId,
          title: ver.title,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [projectVersions]);

  useEffect(() => {
    if (briefGroups.length === 0) {
      setSelectedBriefId('');
      return;
    }
    const preferred =
      activeBriefId && briefGroups.some((b) => b.briefId === activeBriefId)
        ? activeBriefId
        : briefGroups[0].briefId;
    setSelectedBriefId((prev) =>
      prev && briefGroups.some((b) => b.briefId === prev) ? prev : preferred
    );
  }, [briefGroups, activeBriefId]);

  const visibleVersions = useMemo(() => {
    if (!selectedBriefId) return projectVersions;
    return projectVersions.filter((ver) => ver.briefId === selectedBriefId);
  }, [projectVersions, selectedBriefId]);

  useEffect(() => {
    if (visibleVersions.length < 2) {
      setPreviousVersionId(visibleVersions[0]?.id ?? '');
      setCurrentVersionId(visibleVersions[0]?.id ?? '');
      return;
    }
    setCurrentVersionId((prev) =>
      prev && visibleVersions.some((v) => v.id === prev) ? prev : visibleVersions[0].id
    );
    setPreviousVersionId((prev) => {
      if (prev && visibleVersions.some((v) => v.id === prev)) return prev;
      return visibleVersions[1].id;
    });
  }, [visibleVersions]);

  if (!open || !projectId) return null;

  const canCompare =
    visibleVersions.length >= 2 &&
    Boolean(previousVersionId) &&
    Boolean(currentVersionId) &&
    previousVersionId !== currentVersionId;

  const handleClose = () => {
    clearVersionComparison();
    onClose();
  };

  const handleCompare = async () => {
    if (!canCompare || comparingVersions) return;
    await compareSelectedVersions(projectId, {
      previousVersion: previousVersionId,
      currentVersion: currentVersionId,
      briefId: selectedBriefId || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="version-history-title"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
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
                Brief Version History &amp; Comparison
              </h2>
              <p className="text-xs text-slate-500">{projectName}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close version history"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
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
            <>
              {briefGroups.length > 1 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <label
                    htmlFor="version-brief-selector"
                    className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Select Brief ({briefGroups.length} briefs in this project)
                  </label>
                  <select
                    id="version-brief-selector"
                    value={selectedBriefId}
                    onChange={(e) => {
                      setSelectedBriefId(e.target.value);
                      clearVersionComparison();
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#101B35] focus:border-teal-500 focus:outline-none"
                  >
                    {briefGroups.map((group) => (
                      <option key={group.briefId} value={group.briefId}>
                        {group.title} ({group.count} versions &middot;{' '}
                        {group.briefId.slice(0, 8)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Version Comparison Selector */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitCompareArrows className="h-4 w-4 text-teal-700" />
                    <span className="text-xs font-semibold text-[#101B35]">
                      Compare Two Versions
                    </span>
                  </div>
                  {visibleVersions.length < 2 && (
                    <span className="text-[11px] text-slate-500">
                      Save at least two versions of this brief to compare changes.
                    </span>
                  )}
                </div>

                {visibleVersions.length >= 2 && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                    <div className="sm:col-span-4">
                      <label
                        htmlFor="compare-previous-version"
                        className="mb-1 block text-[11px] font-medium text-slate-600"
                      >
                        Previous (Base)
                      </label>
                      <select
                        id="compare-previous-version"
                        value={previousVersionId}
                        disabled={comparingVersions}
                        onChange={(e) => {
                          setPreviousVersionId(e.target.value);
                          if (versionComparisonError) clearVersionComparison();
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#101B35] focus:border-teal-500 focus:outline-none"
                      >
                        {visibleVersions.map((ver) => (
                          <option key={ver.id} value={ver.id}>
                            v{ver.version} &middot; {ver.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label
                        htmlFor="compare-current-version"
                        className="mb-1 block text-[11px] font-medium text-slate-600"
                      >
                        Current (Target)
                      </label>
                      <select
                        id="compare-current-version"
                        value={currentVersionId}
                        disabled={comparingVersions}
                        onChange={(e) => {
                          setCurrentVersionId(e.target.value);
                          if (versionComparisonError) clearVersionComparison();
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#101B35] focus:border-teal-500 focus:outline-none"
                      >
                        {visibleVersions.map((ver) => (
                          <option key={ver.id} value={ver.id}>
                            v{ver.version} &middot; {ver.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <Button
                        type="button"
                        variant="teal"
                        size="sm"
                        disabled={!canCompare || comparingVersions}
                        onClick={() => void handleCompare()}
                        className="w-full"
                      >
                        {comparingVersions ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Comparing...
                          </>
                        ) : (
                          <>
                            <GitCompareArrows className="h-3.5 w-3.5" />
                            Compare Versions
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                )}

                {visibleVersions.length >= 2 &&
                  previousVersionId === currentVersionId && (
                    <p className="text-[11px] text-amber-700">
                      Choose two different versions to run a comparison.
                    </p>
                  )}

                {versionComparisonError && (
                  <div
                    role="alert"
                    className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                      <span>{versionComparisonError}</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={clearVersionComparison}
                      className="h-6 px-2 text-[11px]"
                    >
                      Dismiss
                    </Button>
                  </div>
                )}
              </div>

              {versionComparison && (
                <VersionComparisonPanel
                  result={versionComparison}
                  onClose={clearVersionComparison}
                />
              )}

              <div className="space-y-2.5">
                {visibleVersions.map((ver) => {
                  const isCurrent =
                    currentVersion === ver.version &&
                    (!activeBriefId || activeBriefId === ver.briefId);
                  return (
                    <div
                      key={ver.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={isCurrent ? 'teal' : 'navy'}
                            className="tabular-nums"
                          >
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
                        disabled={versionsLoading || comparingVersions}
                        onClick={async () => {
                          const loaded = await openProjectVersion(
                            projectId,
                            ver.version,
                            ver.briefId
                          );
                          if (loaded) handleClose();
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Load v{ver.version}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
