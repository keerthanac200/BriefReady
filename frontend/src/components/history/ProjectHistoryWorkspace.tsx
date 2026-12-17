import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CalendarClock,
  FolderKanban,
  FolderOpen,
  Loader2,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import { AuthDialog } from '@/components/auth/AuthDialog';
import { ConfirmActionDialog } from '@/components/history/ConfirmActionDialog';
import { EditSavedProjectModal } from '@/components/history/EditSavedProjectModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useBriefStore } from '@/store/useBriefStore';
import type {
  ProjectSortOption,
  ProjectStatus,
  SavedProjectSummary,
} from '@/types/history';

type StatusFilter = 'all' | ProjectStatus;

interface PendingDestructiveAction {
  type: 'archive' | 'delete';
  project: SavedProjectSummary;
}

const STATUS_BADGE_MAP: Record<
  ProjectStatus,
  { label: string; variant: 'secondary' | 'confirmed' | 'teal' | 'outline' }
> = {
  draft: { label: 'Draft', variant: 'secondary' },
  active: { label: 'Active', variant: 'teal' },
  completed: { label: 'Completed', variant: 'confirmed' },
  archived: { label: 'Archived', variant: 'outline' },
};

function formatLastUpdated(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function ProjectHistoryWorkspace() {
  const {
    savedProjects,
    historyLoading,
    historyError,
    historyNeedsAuth,
    openingProjectId,
    loadSavedProjects,
    openSavedProject,
    archiveProjectInHistory,
    deleteProjectInHistory,
    setActiveWorkspace,
  } = useBriefStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<ProjectSortOption>('updated_desc');

  const [editingProject, setEditingProject] = useState<SavedProjectSummary | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingDestructiveAction | null>(
    null
  );
  const [actionBusy, setActionBusy] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  useEffect(() => {
    void loadSavedProjects();
  }, [loadSavedProjects]);

  const availableTypes = useMemo(() => {
    const types = new Set<string>();
    savedProjects.forEach((project) => {
      if (project.projectType?.trim()) {
        types.add(project.projectType.trim());
      }
    });
    return Array.from(types).sort((a, b) => a.localeCompare(b));
  }, [savedProjects]);

  const filteredProjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = savedProjects.filter((project) => {
      if (statusFilter !== 'all' && project.status !== statusFilter) return false;
      if (typeFilter !== 'all' && (project.projectType ?? '') !== typeFilter) {
        return false;
      }

      if (!query) return true;

      return (
        project.name.toLowerCase().includes(query) ||
        (project.projectType ?? '').toLowerCase().includes(query) ||
        (project.clientName ?? '').toLowerCase().includes(query) ||
        (project.description ?? '').toLowerCase().includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'title_asc') {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'created_desc') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'updated_asc') {
        return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [savedProjects, searchQuery, statusFilter, typeFilter, sortBy]);

  async function handleConfirmDestructive() {
    if (!pendingAction) return;
    setActionBusy(true);

    if (pendingAction.type === 'archive') {
      await archiveProjectInHistory(pendingAction.project.id);
    } else {
      await deleteProjectInHistory(pendingAction.project.id);
    }

    setActionBusy(false);
    setPendingAction(null);
  }

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== 'all' || typeFilter !== 'all';

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#101B35] text-teal-400">
            <FolderKanban className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold tracking-tight text-[#101B35] sm:text-2xl">
                Project Analysis History
              </h1>
              <Badge variant="teal" className="tabular-nums">
                {savedProjects.length} {savedProjects.length === 1 ? 'Project' : 'Projects'}
              </Badge>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
              Reopen previously analyzed client projects, review structured briefs, or edit and save updates.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadSavedProjects()}
            disabled={historyLoading}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', historyLoading && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            type="button"
            variant="teal"
            size="sm"
            onClick={() => setActiveWorkspace('request')}
          >
            <Plus className="h-3.5 w-3.5" />
            New Request
          </Button>
        </div>
      </div>

      {/* Search, Filter & Sort Toolbar */}
      <Card className="border-slate-200/90 bg-white shadow-2xs">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            {/* Search */}
            <div className="relative md:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <label htmlFor="history-search" className="sr-only">
                Search saved projects
              </label>
              <input
                id="history-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by project title, client, or project type..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-sm text-[#101B35] placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/15"
              />
            </div>

            {/* Project Type Filter */}
            <div className="md:col-span-3">
              <label htmlFor="history-type-filter" className="sr-only">
                Filter by project type
              </label>
              <select
                id="history-type-filter"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
              >
                <option value="all">All Project Types</option>
                {availableTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort */}
            <div className="md:col-span-3">
              <label htmlFor="history-sort" className="sr-only">
                Sort project history
              </label>
              <select
                id="history-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ProjectSortOption)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
              >
                <option value="updated_desc">Last Updated (Newest)</option>
                <option value="updated_asc">Last Updated (Oldest)</option>
                <option value="created_desc">Date Created (Newest)</option>
                <option value="title_asc">Project Title (A–Z)</option>
              </select>
            </div>
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
              {(['all', 'draft', 'active', 'completed', 'archived'] as StatusFilter[]).map(
                (statusOption) => (
                  <button
                    key={statusOption}
                    type="button"
                    aria-pressed={statusFilter === statusOption}
                    onClick={() => setStatusFilter(statusOption)}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer',
                      statusFilter === statusOption
                        ? 'bg-[#101B35] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-[#101B35]'
                    )}
                  >
                    {statusOption}
                  </button>
                )
              )}
            </div>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setTypeFilter('all');
                }}
                className="text-xs text-slate-500"
              >
                Clear filters
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Error Banner */}
      {historyError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Unable to complete history request</p>
              <p className="mt-0.5 text-xs text-rose-700">{historyError}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadSavedProjects()}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Loading State */}
      {historyLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : historyNeedsAuth ? (
        <Card className="mx-auto max-w-2xl border-slate-200/90 bg-white p-8 text-center shadow-xs">
          <CardContent className="space-y-4 p-0">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#101B35] text-teal-400">
              <LogIn className="h-6 w-6" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#101B35]">
              Sign In to View Saved Projects
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600">
              Saved projects and brief revisions are linked to your BriefReady account. Sign in to
              browse, reopen, and edit your project history.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button variant="teal" onClick={() => setShowAuthDialog(true)}>
                <LogIn className="h-4 w-4" />
                Sign In
              </Button>
              <Button variant="outline" onClick={() => setActiveWorkspace('request')}>
                Go to Request Workspace
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : savedProjects.length === 0 ? (
        <Card className="mx-auto max-w-2xl border-slate-200/90 bg-white p-8 text-center shadow-xs">
          <CardContent className="space-y-4 p-0">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-200 bg-teal-50 text-teal-700">
              <FolderKanban className="h-6 w-6" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#101B35]">
              No Saved Projects Yet
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600">
              Analyze a client request in the Request Workspace and click{' '}
              <span className="font-medium text-[#101B35]">Save to History</span> to store your
              structured brief and deliverables here.
            </p>
            <div className="pt-2">
              <Button variant="teal" onClick={() => setActiveWorkspace('request')}>
                <Plus className="h-4 w-4" />
                Analyze a New Project
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : filteredProjects.length === 0 ? (
        <Card className="border-slate-200/90 bg-white p-8 text-center shadow-xs">
          <CardContent className="space-y-3 p-0">
            <p className="font-display text-base font-semibold text-[#101B35]">
              No saved projects match your search or filters
            </p>
            <p className="text-xs text-slate-500">
              Try clearing your search term or selecting a different status or project type.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setTypeFilter('all');
              }}
            >
              Reset Filters
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredProjects.map((project) => {
            const statusMeta = STATUS_BADGE_MAP[project.status] ?? STATUS_BADGE_MAP.draft;
            const isOpening = openingProjectId === project.id;

            return (
              <Card
                key={project.id}
                className="flex flex-col justify-between border-slate-200/90 bg-white shadow-2xs transition-shadow hover:shadow-sm"
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="navy" className="text-[11px]">
                      {project.projectType || 'General Project'}
                    </Badge>
                    <Badge variant={statusMeta.variant} className="text-[11px]">
                      {statusMeta.label}
                    </Badge>
                  </div>

                  <CardTitle className="mt-2 line-clamp-2 font-display text-base font-bold leading-snug text-[#101B35]">
                    {project.name}
                  </CardTitle>

                  {project.clientName && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <User className="h-3.5 w-3.5 text-teal-600" />
                      {project.clientName}
                    </p>
                  )}
                </CardHeader>

                <CardContent className="flex-1 space-y-3 pb-4">
                  <CardDescription className="line-clamp-3 text-xs leading-relaxed text-slate-600">
                    {project.description?.trim() ||
                      'No summary description saved. Open project to inspect full analysis details.'}
                  </CardDescription>

                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>Updated {formatLastUpdated(project.updatedAt)}</span>
                  </div>
                </CardContent>

                <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="teal"
                      size="sm"
                      disabled={Boolean(openingProjectId)}
                      onClick={() => void openSavedProject(project.id, 'analysis')}
                    >
                      {isOpening ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Opening...
                        </>
                      ) : (
                        <>
                          <FolderOpen className="h-3.5 w-3.5" />
                          Open
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingProject(project)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    {project.status !== 'archived' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Archive project"
                        aria-label={`Archive ${project.name}`}
                        onClick={() =>
                          setPendingAction({ type: 'archive', project })
                        }
                        className="text-slate-500 hover:text-amber-700"
                      >
                        <Archive className="h-4 w-4" />
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Delete project"
                      aria-label={`Delete ${project.name}`}
                      onClick={() =>
                        setPendingAction({ type: 'delete', project })
                      }
                      className="text-slate-500 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      <EditSavedProjectModal
        project={editingProject}
        onClose={() => setEditingProject(null)}
      />

      <ConfirmActionDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'archive'
            ? 'Archive saved project?'
            : 'Delete saved project?'
        }
        description={
          pendingAction?.type === 'archive'
            ? `Are you sure you want to archive "${pendingAction.project.name}"? You can still find it under the Archived filter later.`
            : `Are you sure you want to permanently delete "${pendingAction?.project.name}"? This action cannot be undone once backend deletion is connected.`
        }
        confirmLabel={
          pendingAction?.type === 'archive' ? 'Archive Project' : 'Delete Project'
        }
        loading={actionBusy}
        onConfirm={() => void handleConfirmDestructive()}
        onCancel={() => setPendingAction(null)}
      />

      {showAuthDialog && (
        <AuthDialog
          onClose={() => {
            setShowAuthDialog(false);
            void loadSavedProjects();
          }}
        />
      )}
    </section>
  );
}
