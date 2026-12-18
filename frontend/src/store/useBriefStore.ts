import { create } from 'zustand';
import {
  analyzeProjectRequest,
  buildAnalyzeLimitMessage,
  getCombinedAnalyzeLength,
  MAX_ADDITIONAL_CONTEXT_LENGTH,
  MAX_ANALYZE_REQUEST_LENGTH,
  MIN_ANALYZE_REQUEST_LENGTH,
  type AnalyzeRequestOptions,
} from '@/services/analysisService';
import { ApiError, isAuthError } from '@/services/apiClient';
import {
  archiveSavedProject,
  compareProjectVersions,
  deleteSavedProject,
  getProjectVersionDetail,
  getSavedProjectDetail,
  isValidUuid,
  listProjectVersions,
  listSavedProjects,
  saveProjectAnalysis,
  updateBriefById,
  updateProjectChecklistItem,
  updateProjectTask,
  updateSavedProject,
} from '@/services/projectHistoryService';
import type {
  AnalysisResult,
  AnalysisStatus,
  DeliverableItem,
  EditableBrief,
  WorkspaceView,
} from '@/types/brief';
import type { ChatSourceType, CleanedChatResult } from '@/types/chatCleaner';
import type {
  CompareVersionsPayload,
  DeliverableSyncFailure,
  ProjectListMeta,
  ProjectListQueryParams,
  ProjectVersionSummary,
  SavedProjectDetail,
  SavedProjectSummary,
  UpdateSavedProjectPayload,
  VersionComparisonResult,
} from '@/types/history';
import type {
  VoiceAnalysisPayloadTemplate,
  VoiceTranscriptionMode,
} from '@/types/voice';

export interface ChatCleanerDraftState {
  rawConversation: string;
  sourceType: ChatSourceType;
  projectTitle: string;
  clientName: string;
  projectType: string;
  selectedSampleId: string | null;
  cleanedResult: CleanedChatResult;
  hasCleanedData: boolean;
  isBriefInputEdited: boolean;
}

export interface HistoricalVersionViewState {
  projectId: string;
  projectName: string;
  briefId: string;
  briefTitle: string;
  version: number;
  latestBriefId: string | null;
  latestVersion: number | null;
  isDifferentBrief: boolean;
}

export interface VoiceDraftState {
  transcript: string;
  mode: VoiceTranscriptionMode;
  languageCodes: string;
  analysisTemplate: VoiceAnalysisPayloadTemplate | null;
  lastModelUsed: string | null;
  recordedTranscriptBaseline: string | null;
  recordedDurationSeconds: number | null;
  recordedLanguage: string | null;
}

export const EMPTY_CLEANED_RESULT: CleanedChatResult = {
  sourceType: 'whatsapp',
  projectRequirements: [],
  deliverables: [],
  deadlines: [],
  clientExpectations: [],
  constraints: [],
  irrelevantMessages: [],
  missingInformation: [],
  clarificationQuestions: [],
  contradictions: [],
  cleanedBriefInput: '',
};

const INITIAL_CHAT_CLEANER_DRAFT: ChatCleanerDraftState = {
  rawConversation: '',
  sourceType: 'whatsapp',
  projectTitle: '',
  clientName: '',
  projectType: '',
  selectedSampleId: null,
  cleanedResult: EMPTY_CLEANED_RESULT,
  hasCleanedData: false,
  isBriefInputEdited: false,
};

const INITIAL_VOICE_DRAFT: VoiceDraftState = {
  transcript: '',
  mode: 'smart',
  languageCodes: 'en-US',
  analysisTemplate: null,
  lastModelUsed: null,
  recordedTranscriptBaseline: null,
  recordedDurationSeconds: null,
  recordedLanguage: null,
};

interface SaveProjectMetaInput {
  name: string;
  clientName?: string;
  projectType?: string;
  description?: string;
  changeSummary?: string;
  allowDuplicate?: boolean;
}

interface DeliverableSnapshotItem {
  title: string;
  phase: DeliverableItem['phase'];
  effort: string;
}

interface BriefStoreState {
  activeWorkspace: WorkspaceView;
  rawRequest: string;
  selectedSampleId: string | null;
  status: AnalysisStatus;
  errorMessage: string | null;
  analysis: AnalysisResult | null;
  initialBriefSnapshot: EditableBrief | null;
  initialDeliverablesSnapshot: DeliverableSnapshotItem[] | null;
  pendingAnalyzeOptions: AnalyzeRequestOptions;

  // Round 3: Project Saving, History & Versions state
  activeSavedProject: SavedProjectSummary | null;
  activeBriefId: string | null;
  activeProjectVersion: number | null;
  isViewingHistoricalVersion: boolean;
  historicalVersionView: HistoricalVersionViewState | null;
  updatingDeliverableIds: string[];
  partialSyncFailures: Record<string, DeliverableSyncFailure>;
  deliverableSyncError: string | null;
  isSavingProject: boolean;
  saveProjectError: string | null;
  saveProjectConflict: boolean;
  saveProjectDuplicate: boolean;
  saveProjectSuccessMessage: string | null;

  savedProjects: SavedProjectSummary[];
  knownProjectTypes: string[];
  historyMeta: ProjectListMeta | null;
  historyQuery: ProjectListQueryParams;
  historyLoading: boolean;
  historyError: string | null;
  historyNeedsAuth: boolean;
  openingProjectId: string | null;

  projectVersions: ProjectVersionSummary[];
  versionsLoading: boolean;
  versionsError: string | null;
  versionComparison: VersionComparisonResult | null;
  comparingVersions: boolean;
  versionComparisonError: string | null;

  // Round 3: Persisted Chat Cleaner & Voice Input drafts across navigation
  chatCleanerDraft: ChatCleanerDraftState;
  voiceDraft: VoiceDraftState;

  // Existing workspace actions
  setActiveWorkspace: (view: WorkspaceView) => void;
  setRawRequest: (value: string) => void;
  selectSampleRequest: (sampleId: string, text: string) => void;
  clearRequest: () => void;
  analyzeRequest: (options?: AnalyzeRequestOptions) => Promise<void>;

  toggleDeliverable: (id: string) => Promise<void>;
  retryDeliverableSync: (id: string) => Promise<void>;
  addDeliverable: (title: string, phase: DeliverableItem['phase']) => void;
  removeDeliverable: (id: string) => void;
  clearDeliverableSyncError: () => void;
  toggleQuestionResolved: (id: string) => void;
  updateBriefField: (field: keyof EditableBrief, value: string) => void;
  resetBriefDraft: () => void;

  // Round 3: Bridge from Chat Cleaner & Voice Input to Analysis Workspace
  submitTextToAnalysis: (
    text: string,
    options?: { autoAnalyze?: boolean } & AnalyzeRequestOptions
  ) => Promise<void>;

  // Round 3: Project History & Versions actions
  loadSavedProjects: (params?: ProjectListQueryParams) => Promise<void>;
  openSavedProject: (
    projectId: string,
    targetWorkspace?: 'analysis' | 'history'
  ) => Promise<SavedProjectDetail | null>;
  saveCurrentAnalysisAsProject: (
    meta: SaveProjectMetaInput
  ) => Promise<SavedProjectDetail | null>;
  saveChangesToActiveProject: (
    changeSummary?: string
  ) => Promise<SavedProjectDetail | null>;
  updateProjectInHistory: (
    payload: UpdateSavedProjectPayload
  ) => Promise<SavedProjectDetail | null>;
  archiveProjectInHistory: (projectId: string) => Promise<boolean>;
  deleteProjectInHistory: (projectId: string) => Promise<boolean>;
  loadProjectVersions: (projectId: string) => Promise<void>;
  openProjectVersion: (
    projectId: string,
    version: number | string,
    briefId?: string
  ) => Promise<boolean>;
  compareSelectedVersions: (
    projectId: string,
    payload: CompareVersionsPayload
  ) => Promise<VersionComparisonResult | null>;
  clearVersionComparison: () => void;
  clearSaveStatus: () => void;
  clearSessionHistory: () => void;

  // Round 3: Draft persistence actions
  updateChatCleanerDraft: (
    patch:
      | Partial<ChatCleanerDraftState>
      | ((prev: ChatCleanerDraftState) => ChatCleanerDraftState)
  ) => void;
  resetChatCleanerInput: () => void;
  updateVoiceDraft: (
    patch: Partial<VoiceDraftState> | ((prev: VoiceDraftState) => VoiceDraftState)
  ) => void;
  clearVoiceDraftTranscript: () => void;
}

function upsertProjectSummary(
  list: SavedProjectSummary[],
  item: SavedProjectSummary
): SavedProjectSummary[] {
  const exists = list.some((p) => p.id === item.id);
  if (!exists) return [item, ...list];
  return list.map((p) => (p.id === item.id ? item : p));
}

function mergeKnownProjectTypes(
  existing: string[],
  projects: Array<{ projectType?: string | null }>
): string[] {
  const map = new Map<string, string>();
  for (const raw of existing) {
    const trimmed = raw.trim();
    if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
  }
  for (const project of projects) {
    const trimmed = project.projectType?.trim();
    if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

let activeSessionEpoch = 0;
let activeHistoryRequestId = 0;
let activeComparisonRequestId = 0;
let activeDeliverableTargetGeneration = 0;
let inFlightHistoryQueryKey: string | null = null;
const deliverableMutationVersions = new Map<string, number>();

const CLEAN_DELIVERABLE_SYNC_STATE = {
  updatingDeliverableIds: [] as string[],
  partialSyncFailures: {} as Record<string, DeliverableSyncFailure>,
  deliverableSyncError: null as string | null,
};

function resetDeliverableTargetTracking(): void {
  activeDeliverableTargetGeneration += 1;
  deliverableMutationVersions.clear();
}

function nextDeliverableMutationVersion(deliverableId: string): number {
  const next = (deliverableMutationVersions.get(deliverableId) ?? 0) + 1;
  deliverableMutationVersions.set(deliverableId, next);
  return next;
}

function toDeliverableSnapshot(
  deliverables: DeliverableItem[]
): DeliverableSnapshotItem[] {
  return deliverables.map((item) => ({
    title: item.title,
    phase: item.phase,
    effort: item.effort,
  }));
}

function isHistoricalBriefReadOnly(
  state: Pick<
    BriefStoreState,
    'isViewingHistoricalVersion' | 'activeSavedProject' | 'activeBriefId'
  >
): boolean {
  const isDifferentBrief = Boolean(
    state.activeSavedProject?.latestBriefId &&
      state.activeBriefId &&
      state.activeSavedProject.latestBriefId !== state.activeBriefId
  );
  return state.isViewingHistoricalVersion || isDifferentBrief;
}

function reconcileSingleDeliverableFromDetail(
  currentDeliverables: DeliverableItem[],
  refreshedDeliverables: DeliverableItem[],
  affectedItemId: string,
  fallbackCompleted: boolean
): DeliverableItem[] {
  const refreshedByTaskId = new Map(
    refreshedDeliverables
      .filter((item) => isValidUuid(item.taskId))
      .map((item) => [item.taskId as string, item])
  );
  const refreshedByChecklistId = new Map(
    refreshedDeliverables
      .filter((item) => isValidUuid(item.checklistItemId))
      .map((item) => [item.checklistItemId as string, item])
  );
  const refreshedById = new Map(refreshedDeliverables.map((item) => [item.id, item]));

  return currentDeliverables.map((item) => {
    if (item.id !== affectedItemId) {
      return item;
    }

    const matched =
      (item.taskId ? refreshedByTaskId.get(item.taskId) : undefined) ??
      (item.checklistItemId
        ? refreshedByChecklistId.get(item.checklistItemId)
        : undefined) ??
      refreshedById.get(item.id);

    if (matched) {
      return {
        ...item,
        completed: matched.completed,
        taskId: matched.taskId,
        checklistItemId: matched.checklistItemId,
      };
    }

    return {
      ...item,
      completed: fallbackCompleted,
    };
  });
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

function formatPartialSyncBanner(
  failures: Record<string, DeliverableSyncFailure>
): string | null {
  const entries = Object.values(failures);
  if (entries.length === 0) return null;

  if (entries.length === 1) {
    const entry = entries[0];
    const failedParts = [
      entry.failedTask ? 'task status' : null,
      entry.failedChecklist ? 'checklist item' : null,
    ]
      .filter(Boolean)
      .join(' and ');
    return `Partial sync failure for "${entry.deliverableTitle}": ${failedParts || 'record'} update failed (${entry.errorMessage}). Retry sync so both records agree.`;
  }

  return `${entries.length} deliverables have incomplete backend synchronization. Use Retry Sync on each flagged item.`;
}

function withoutDeliverableFailure(
  failures: Record<string, DeliverableSyncFailure>,
  deliverableId: string
): Record<string, DeliverableSyncFailure> {
  if (!failures[deliverableId]) return failures;
  const next = { ...failures };
  delete next[deliverableId];
  return next;
}

async function executeDeliverableSync(
  set: (
    partial:
      | Partial<BriefStoreState>
      | ((state: BriefStoreState) => Partial<BriefStoreState> | BriefStoreState)
  ) => void,
  get: () => BriefStoreState,
  params: {
    id: string;
    deliverableTitle: string;
    targetCompleted: boolean;
    fallbackCompleted: boolean;
    taskId: string | null;
    checklistItemId: string | null;
    runTask: boolean;
    runChecklist: boolean;
    isRetry: boolean;
  }
): Promise<void> {
  const {
    id,
    deliverableTitle,
    targetCompleted,
    fallbackCompleted,
    taskId,
    checklistItemId,
    runTask,
    runChecklist,
    isRetry,
  } = params;

  const snapshotState = get();
  const projectId = snapshotState.activeSavedProject?.id;
  const targetAnalysisId = snapshotState.analysis?.id;
  if (!projectId || !targetAnalysisId) return;

  const sessionEpoch = activeSessionEpoch;
  const targetGeneration = activeDeliverableTargetGeneration;
  const targetBriefId = snapshotState.activeBriefId;
  const targetVersion = snapshotState.activeProjectVersion;
  const mutationSeq = nextDeliverableMutationVersion(id);

  set((current) => {
    if (!current.analysis || current.analysis.id !== targetAnalysisId) return current;
    const existingBanner = formatPartialSyncBanner(current.partialSyncFailures);
    return {
      deliverableSyncError: existingBanner,
      updatingDeliverableIds: current.updatingDeliverableIds.includes(id)
        ? current.updatingDeliverableIds
        : [...current.updatingDeliverableIds, id],
      analysis: {
        ...current.analysis,
        deliverables: current.analysis.deliverables.map((item) =>
          item.id === id ? { ...item, completed: targetCompleted } : item
        ),
      },
    };
  });

  const isStillCurrentTarget = () => {
    const current = get();
    return (
      sessionEpoch === activeSessionEpoch &&
      targetGeneration === activeDeliverableTargetGeneration &&
      current.activeSavedProject?.id === projectId &&
      current.activeBriefId === targetBriefId &&
      current.activeProjectVersion === targetVersion &&
      current.analysis?.id === targetAnalysisId &&
      !isHistoricalBriefReadOnly(current) &&
      deliverableMutationVersions.get(id) === mutationSeq
    );
  };

  const taskPromise =
    runTask && isValidUuid(taskId)
      ? updateProjectTask(taskId, {
          status: targetCompleted ? 'done' : 'todo',
        })
      : null;
  const checklistPromise =
    runChecklist && isValidUuid(checklistItemId)
      ? updateProjectChecklistItem(checklistItemId, {
          isCompleted: targetCompleted,
        })
      : null;

  const [taskSettlement, checklistSettlement] = await Promise.allSettled([
    taskPromise ?? Promise.resolve(null),
    checklistPromise ?? Promise.resolve(null),
  ]);

  if (!isStillCurrentTarget()) {
    return;
  }

  const taskFailed = taskPromise !== null && taskSettlement.status === 'rejected';
  const checklistFailed =
    checklistPromise !== null && checklistSettlement.status === 'rejected';

  if (!taskFailed && !checklistFailed) {
    const serverTask =
      taskPromise !== null && taskSettlement.status === 'fulfilled'
        ? taskSettlement.value
        : null;
    const serverChecklist =
      checklistPromise !== null && checklistSettlement.status === 'fulfilled'
        ? checklistSettlement.value
        : null;

    const reconciledCompleted = serverTask
      ? serverTask.status === 'done'
      : serverChecklist
        ? serverChecklist.isCompleted
        : targetCompleted;

    set((current) => {
      const remainingPending = current.updatingDeliverableIds.filter(
        (pendingId) => pendingId !== id
      );
      const nextFailures = withoutDeliverableFailure(current.partialSyncFailures, id);
      const nextBanner = formatPartialSyncBanner(nextFailures);

      if (!current.analysis || current.analysis.id !== targetAnalysisId) {
        return {
          updatingDeliverableIds: remainingPending,
          partialSyncFailures: nextFailures,
          deliverableSyncError: nextBanner,
        };
      }

      return {
        updatingDeliverableIds: remainingPending,
        partialSyncFailures: nextFailures,
        deliverableSyncError: nextBanner,
        analysis: {
          ...current.analysis,
          deliverables: current.analysis.deliverables.map((item) =>
            item.id === id ? { ...item, completed: reconciledCompleted } : item
          ),
        },
      };
    });
    return;
  }

  const failedReasons: string[] = [];
  if (taskSettlement.status === 'rejected') {
    failedReasons.push(
      getErrorMessage(taskSettlement.reason, 'Failed to update task status.')
    );
  }
  if (checklistSettlement.status === 'rejected') {
    failedReasons.push(
      getErrorMessage(
        checklistSettlement.reason,
        'Failed to update checklist item status.'
      )
    );
  }
  const combinedFailureReason =
    failedReasons.join('; ') || 'Failed to update deliverable completion status.';

  const isSplitPartialSync =
    isRetry ||
    (taskPromise !== null &&
      checklistPromise !== null &&
      taskFailed !== checklistFailed);

  if (isSplitPartialSync) {
    const serverTask =
      taskPromise !== null && taskSettlement.status === 'fulfilled'
        ? taskSettlement.value
        : null;
    const serverChecklist =
      checklistPromise !== null && checklistSettlement.status === 'fulfilled'
        ? checklistSettlement.value
        : null;

    const authoritativeCompleted = serverTask
      ? serverTask.status === 'done'
      : serverChecklist
        ? serverChecklist.isCompleted
        : targetCompleted;

    const failureRecord: DeliverableSyncFailure = {
      deliverableId: id,
      deliverableTitle,
      taskId,
      checklistItemId,
      targetCompleted: authoritativeCompleted,
      failedTask: taskFailed,
      failedChecklist: checklistFailed,
      errorMessage: combinedFailureReason,
    };

    set((current) => {
      const remainingPending = current.updatingDeliverableIds.filter(
        (pendingId) => pendingId !== id
      );
      const nextFailures: Record<string, DeliverableSyncFailure> = {
        ...current.partialSyncFailures,
        [id]: failureRecord,
      };
      const banner = formatPartialSyncBanner(nextFailures);

      if (!current.analysis || current.analysis.id !== targetAnalysisId) {
        return {
          updatingDeliverableIds: remainingPending,
          partialSyncFailures: nextFailures,
          deliverableSyncError: banner,
        };
      }

      return {
        updatingDeliverableIds: remainingPending,
        partialSyncFailures: nextFailures,
        deliverableSyncError: banner,
        analysis: {
          ...current.analysis,
          deliverables: current.analysis.deliverables.map((item) =>
            item.id === id ? { ...item, completed: authoritativeCompleted } : item
          ),
        },
      };
    });
    return;
  }

  try {
    const refreshedDetail = await getSavedProjectDetail(projectId);
    if (!isStillCurrentTarget()) {
      return;
    }

    const summary = toSummary(refreshedDetail);
    set((current) => {
      const remainingPending = current.updatingDeliverableIds.filter(
        (pendingId) => pendingId !== id
      );
      const partialBanner = formatPartialSyncBanner(current.partialSyncFailures);
      const errorMessage = `Unable to save completion change (${combinedFailureReason}). Restored the latest saved state.`;

      if (!current.analysis || current.analysis.id !== targetAnalysisId) {
        return { updatingDeliverableIds: remainingPending };
      }

      return {
        updatingDeliverableIds: remainingPending,
        activeSavedProject: summary,
        savedProjects: upsertProjectSummary(current.savedProjects, summary),
        deliverableSyncError: partialBanner
          ? `${partialBanner} ${errorMessage}`
          : errorMessage,
        analysis: {
          ...current.analysis,
          deliverables: reconcileSingleDeliverableFromDetail(
            current.analysis.deliverables,
            refreshedDetail.analysis.deliverables,
            id,
            fallbackCompleted
          ),
        },
      };
    });
  } catch (refreshError) {
    if (!isStillCurrentTarget()) {
      return;
    }
    const refreshReason = getErrorMessage(
      refreshError,
      'Unable to refresh saved project state.'
    );
    set((current) => {
      const remainingPending = current.updatingDeliverableIds.filter(
        (pendingId) => pendingId !== id
      );
      const partialBanner = formatPartialSyncBanner(current.partialSyncFailures);
      const errorMessage = `Unable to save completion change (${combinedFailureReason}), and refreshing saved state failed (${refreshReason}).`;

      if (!current.analysis || current.analysis.id !== targetAnalysisId) {
        return { updatingDeliverableIds: remainingPending };
      }

      return {
        updatingDeliverableIds: remainingPending,
        deliverableSyncError: partialBanner
          ? `${partialBanner} ${errorMessage}`
          : errorMessage,
        analysis: {
          ...current.analysis,
          deliverables: current.analysis.deliverables.map((item) =>
            item.id === id ? { ...item, completed: fallbackCompleted } : item
          ),
        },
      };
    });
  }
}

function haveDeliverablesStructureChanged(
  current: DeliverableItem[],
  initial: DeliverableSnapshotItem[] | null
): boolean {
  if (!initial) return false;
  if (current.length !== initial.length) return true;
  return current.some(
    (item, idx) =>
      item.title !== initial[idx].title ||
      item.phase !== initial[idx].phase ||
      item.effort !== initial[idx].effort
  );
}

function toSummary(detail: SavedProjectDetail): SavedProjectSummary {
  return {
    id: detail.id,
    name: detail.name,
    clientName: detail.clientName,
    description: detail.description,
    projectType: detail.projectType,
    status: detail.status,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    briefCount: detail.briefCount,
    versionCount: detail.versionCount,
    latestBriefId: detail.latestBriefId,
    latestBriefTitle: detail.latestBriefTitle,
    latestBriefVersion: detail.latestBriefVersion ?? detail.currentVersion,
    approvalStatus: detail.approvalStatus,
  };
}

export const useBriefStore = create<BriefStoreState>((set, get) => ({
  activeWorkspace: 'request',
  rawRequest: '',
  selectedSampleId: null,
  status: 'idle',
  errorMessage: null,
  analysis: null,
  initialBriefSnapshot: null,
  initialDeliverablesSnapshot: null,
  pendingAnalyzeOptions: {},

  activeSavedProject: null,
  activeBriefId: null,
  activeProjectVersion: null,
  isViewingHistoricalVersion: false,
  historicalVersionView: null,
  ...CLEAN_DELIVERABLE_SYNC_STATE,
  isSavingProject: false,
  saveProjectError: null,
  saveProjectConflict: false,
  saveProjectDuplicate: false,
  saveProjectSuccessMessage: null,

  savedProjects: [],
  knownProjectTypes: [],
  historyMeta: null,
  historyQuery: {
    page: 1,
    limit: 12,
    sortBy: 'updated_at',
    sortOrder: 'desc',
  },
  historyLoading: false,
  historyError: null,
  historyNeedsAuth: false,
  openingProjectId: null,

  projectVersions: [],
  versionsLoading: false,
  versionsError: null,
  versionComparison: null,
  comparingVersions: false,
  versionComparisonError: null,

  chatCleanerDraft: INITIAL_CHAT_CLEANER_DRAFT,
  voiceDraft: INITIAL_VOICE_DRAFT,

  setActiveWorkspace: (view) => set({ activeWorkspace: view }),

  setRawRequest: (value) =>
    set((state) => ({
      rawRequest: value,
      selectedSampleId: null,
      errorMessage: null,
      status: state.status === 'error' ? 'idle' : state.status,
    })),

  selectSampleRequest: (sampleId, text) => {
    resetDeliverableTargetTracking();
    set({
      rawRequest: text,
      selectedSampleId: sampleId,
      errorMessage: null,
      status: 'idle',
      pendingAnalyzeOptions: {},
      activeSavedProject: null,
      activeBriefId: null,
      activeProjectVersion: null,
      isViewingHistoricalVersion: false,
      historicalVersionView: null,
      ...CLEAN_DELIVERABLE_SYNC_STATE,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });
  },

  clearRequest: () => {
    resetDeliverableTargetTracking();
    set({
      rawRequest: '',
      selectedSampleId: null,
      status: 'idle',
      errorMessage: null,
      pendingAnalyzeOptions: {},
      activeSavedProject: null,
      activeBriefId: null,
      activeProjectVersion: null,
      isViewingHistoricalVersion: false,
      historicalVersionView: null,
      ...CLEAN_DELIVERABLE_SYNC_STATE,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });
  },

  analyzeRequest: async (options) => {
    const trimmed = get().rawRequest.trim();
    const mergedOptions = options ?? get().pendingAnalyzeOptions;

    if (!trimmed) {
      set({
        status: 'error',
        errorMessage: 'Please paste or enter a client project request before analyzing.',
      });
      return;
    }

    if (trimmed.length < MIN_ANALYZE_REQUEST_LENGTH) {
      set({
        status: 'error',
        errorMessage: `Please provide at least ${MIN_ANALYZE_REQUEST_LENGTH} characters of project context so BriefReady can extract meaningful requirements.`,
      });
      return;
    }

    const trimmedContext = mergedOptions.additionalContext?.trim();
    if (
      (trimmedContext && trimmedContext.length > MAX_ADDITIONAL_CONTEXT_LENGTH) ||
      getCombinedAnalyzeLength(trimmed, trimmedContext) > MAX_ANALYZE_REQUEST_LENGTH
    ) {
      set({
        status: 'error',
        errorMessage: buildAnalyzeLimitMessage(trimmed, trimmedContext),
      });
      return;
    }

    resetDeliverableTargetTracking();
    set({
      status: 'analyzing',
      errorMessage: null,
      ...CLEAN_DELIVERABLE_SYNC_STATE,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });

    try {
      const effectiveOptions: AnalyzeRequestOptions =
        mergedOptions.inputSource === 'voice_transcript'
          ? {
              ...mergedOptions,
              voiceMetadata: {
                ...mergedOptions.voiceMetadata,
                wasTranscriptEdited:
                  typeof mergedOptions.voiceTranscriptBaseline === 'string'
                    ? trimmed !== mergedOptions.voiceTranscriptBaseline.trim()
                    : (mergedOptions.voiceMetadata?.wasTranscriptEdited ?? true),
              },
            }
          : mergedOptions;

      const result = await analyzeProjectRequest(
        trimmed,
        get().selectedSampleId,
        effectiveOptions
      );
      resetDeliverableTargetTracking();
      set({
        status: 'ready',
        analysis: result,
        initialBriefSnapshot: { ...result.brief },
        initialDeliverablesSnapshot: toDeliverableSnapshot(result.deliverables),
        activeWorkspace: 'analysis',
        pendingAnalyzeOptions: {},
        activeSavedProject: null,
        activeBriefId: null,
        activeProjectVersion: null,
        isViewingHistoricalVersion: false,
        historicalVersionView: null,
        ...CLEAN_DELIVERABLE_SYNC_STATE,
      });
    } catch (error) {
      set({
        status: 'error',
        errorMessage:
          error instanceof Error
            ? error.message
            : 'Unable to analyze the request right now. Please try again.',
      });
    }
  },

  submitTextToAnalysis: async (text, options) => {
    const { autoAnalyze = true, ...analyzeOpts } = options ?? {};
    resetDeliverableTargetTracking();
    set({
      rawRequest: text,
      selectedSampleId: null,
      errorMessage: null,
      pendingAnalyzeOptions: analyzeOpts,
      activeSavedProject: null,
      activeBriefId: null,
      activeProjectVersion: null,
      isViewingHistoricalVersion: false,
      historicalVersionView: null,
      ...CLEAN_DELIVERABLE_SYNC_STATE,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
      analysis: autoAnalyze ? null : get().analysis,
      activeWorkspace: autoAnalyze ? 'analysis' : 'request',
    });

    if (autoAnalyze) {
      await get().analyzeRequest(analyzeOpts);
    }
  },

  clearDeliverableSyncError: () =>
    set((state) => ({
      deliverableSyncError: formatPartialSyncBanner(state.partialSyncFailures),
    })),

  toggleDeliverable: async (id) => {
    const state = get();
    if (!state.analysis) return;
    if (isHistoricalBriefReadOnly(state)) return;
    if (state.updatingDeliverableIds.includes(id)) return;
    if (state.partialSyncFailures[id]) return;

    const targetItem = state.analysis.deliverables.find((item) => item.id === id);
    if (!targetItem) return;

    const previousCompleted = targetItem.completed;
    const nextCompleted = !previousCompleted;

    const validTaskId = isValidUuid(targetItem.taskId) ? targetItem.taskId : null;
    const validChecklistItemId = isValidUuid(targetItem.checklistItemId)
      ? targetItem.checklistItemId
      : null;

    if (!state.activeSavedProject || (!validTaskId && !validChecklistItemId)) {
      set((current) => {
        if (!current.analysis || isHistoricalBriefReadOnly(current)) return current;
        return {
          deliverableSyncError: formatPartialSyncBanner(current.partialSyncFailures),
          analysis: {
            ...current.analysis,
            deliverables: current.analysis.deliverables.map((item) =>
              item.id === id ? { ...item, completed: nextCompleted } : item
            ),
          },
        };
      });
      return;
    }

    await executeDeliverableSync(set, get, {
      id,
      deliverableTitle: targetItem.title,
      targetCompleted: nextCompleted,
      fallbackCompleted: previousCompleted,
      taskId: validTaskId,
      checklistItemId: validChecklistItemId,
      runTask: validTaskId !== null,
      runChecklist: validChecklistItemId !== null,
      isRetry: false,
    });
  },

  retryDeliverableSync: async (id) => {
    const state = get();
    if (!state.analysis || !state.activeSavedProject) return;
    if (isHistoricalBriefReadOnly(state)) return;
    if (state.updatingDeliverableIds.includes(id)) return;

    const failure = state.partialSyncFailures[id];
    if (!failure) return;

    const runTask = failure.failedTask && isValidUuid(failure.taskId);
    const runChecklist =
      failure.failedChecklist && isValidUuid(failure.checklistItemId);
    if (!runTask && !runChecklist) return;

    await executeDeliverableSync(set, get, {
      id,
      deliverableTitle: failure.deliverableTitle,
      targetCompleted: failure.targetCompleted,
      fallbackCompleted: failure.targetCompleted,
      taskId: failure.taskId,
      checklistItemId: failure.checklistItemId,
      runTask,
      runChecklist,
      isRetry: true,
    });
  },

  addDeliverable: (title, phase) =>
    set((state) => {
      const cleanTitle = title.trim();
      if (!state.analysis || !cleanTitle || isHistoricalBriefReadOnly(state)) {
        return state;
      }
      const newItem: DeliverableItem = {
        id: `del-custom-${Date.now()}`,
        taskId: null,
        checklistItemId: null,
        title: cleanTitle,
        phase,
        completed: false,
        effort: 'TBD',
      };
      return {
        analysis: {
          ...state.analysis,
          deliverables: [...state.analysis.deliverables, newItem],
        },
      };
    }),

  removeDeliverable: (id) =>
    set((state) => {
      if (!state.analysis || isHistoricalBriefReadOnly(state)) return state;
      const nextFailures = withoutDeliverableFailure(state.partialSyncFailures, id);
      return {
        partialSyncFailures: nextFailures,
        deliverableSyncError: formatPartialSyncBanner(nextFailures),
        analysis: {
          ...state.analysis,
          deliverables: state.analysis.deliverables.filter((item) => item.id !== id),
        },
      };
    }),

  toggleQuestionResolved: (id) =>
    set((state) => {
      if (!state.analysis) return state;
      return {
        analysis: {
          ...state.analysis,
          clarificationQuestions: state.analysis.clarificationQuestions.map((q) =>
            q.id === id ? { ...q, resolved: !q.resolved } : q
          ),
        },
      };
    }),

  updateBriefField: (field, value) =>
    set((state) => {
      if (!state.analysis) return state;
      return {
        saveProjectSuccessMessage: null,
        analysis: {
          ...state.analysis,
          brief: {
            ...state.analysis.brief,
            [field]: value,
          },
        },
      };
    }),

  resetBriefDraft: () =>
    set((state) => {
      if (!state.analysis || !state.initialBriefSnapshot) return state;
      return {
        saveProjectSuccessMessage: null,
        analysis: {
          ...state.analysis,
          brief: { ...state.initialBriefSnapshot },
        },
      };
    }),

  loadSavedProjects: async (params) => {
    const mergedQuery: ProjectListQueryParams = {
      ...get().historyQuery,
      ...params,
    };
    const queryKey = JSON.stringify({
      page: mergedQuery.page ?? 1,
      limit: mergedQuery.limit ?? 12,
      offset: mergedQuery.offset,
      search: mergedQuery.search ?? '',
      projectType: mergedQuery.projectType ?? '',
      status: mergedQuery.status ?? '',
      sortBy: mergedQuery.sortBy ?? 'updated_at',
      sortOrder: mergedQuery.sortOrder ?? 'desc',
    });

    if (get().historyLoading && inFlightHistoryQueryKey === queryKey) {
      return;
    }

    const requestId = ++activeHistoryRequestId;
    inFlightHistoryQueryKey = queryKey;

    set({
      historyQuery: mergedQuery,
      historyLoading: true,
      historyError: null,
      historyNeedsAuth: false,
    });

    try {
      const { projects, meta } = await listSavedProjects(mergedQuery);
      if (requestId !== activeHistoryRequestId) return;
      inFlightHistoryQueryKey = null;
      set((state) => ({
        savedProjects: projects,
        knownProjectTypes: mergeKnownProjectTypes(state.knownProjectTypes, projects),
        historyMeta: meta ?? null,
        historyLoading: false,
        historyError: null,
        historyNeedsAuth: false,
      }));
    } catch (error) {
      if (requestId !== activeHistoryRequestId) return;
      inFlightHistoryQueryKey = null;
      if (isAuthError(error)) {
        set({
          savedProjects: [],
          knownProjectTypes: [],
          historyMeta: null,
          historyLoading: false,
          historyNeedsAuth: true,
          historyError: null,
        });
        return;
      }

      set({
        historyLoading: false,
        historyNeedsAuth: false,
        historyError:
          error instanceof Error
            ? error.message
            : 'Unable to load saved project history.',
      });
    }
  },

  openSavedProject: async (projectId, targetWorkspace = 'analysis') => {
    const sessionEpoch = activeSessionEpoch;
    resetDeliverableTargetTracking();
    set({
      openingProjectId: projectId,
      historyError: null,
      ...CLEAN_DELIVERABLE_SYNC_STATE,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
      versionComparison: null,
      versionComparisonError: null,
    });

    try {
      const detail = await getSavedProjectDetail(projectId);
      if (sessionEpoch !== activeSessionEpoch) return null;
      const summary = toSummary(detail);
      resetDeliverableTargetTracking();
      set((state) => ({
        openingProjectId: null,
        rawRequest: detail.rawRequest,
        selectedSampleId: null,
        status: 'ready',
        errorMessage: null,
        analysis: detail.analysis,
        initialBriefSnapshot: { ...detail.analysis.brief },
        initialDeliverablesSnapshot: toDeliverableSnapshot(detail.analysis.deliverables),
        activeSavedProject: summary,
        activeBriefId: detail.briefId,
        activeProjectVersion: detail.currentVersion,
        isViewingHistoricalVersion: false,
        historicalVersionView: null,
        ...CLEAN_DELIVERABLE_SYNC_STATE,
        savedProjects: upsertProjectSummary(state.savedProjects, summary),
        knownProjectTypes: mergeKnownProjectTypes(state.knownProjectTypes, [summary]),
        activeWorkspace: targetWorkspace,
      }));
      return detail;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return null;
      set({
        openingProjectId: null,
        historyError:
          error instanceof Error
            ? error.message
            : 'Unable to open the selected project.',
      });
      return null;
    }
  },

  saveCurrentAnalysisAsProject: async (meta) => {
    const { analysis } = get();
    if (!analysis) return null;

    const targetAnalysisId = analysis.id;
    const sessionEpoch = activeSessionEpoch;

    set({
      isSavingProject: true,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = await saveProjectAnalysis({
        name: meta.name,
        clientName: meta.clientName,
        projectType: meta.projectType,
        description: meta.description,
        changeSummary: meta.changeSummary,
        allowDuplicate: meta.allowDuplicate ?? false,
        analysis,
      });
      if (sessionEpoch !== activeSessionEpoch) return null;
      const summary = toSummary(detail);
      set((state) => {
        const nextSavedProjects = upsertProjectSummary(state.savedProjects, summary);
        const nextTypes = mergeKnownProjectTypes(state.knownProjectTypes, [summary]);

        if (!state.analysis || state.analysis.id !== targetAnalysisId) {
          return {
            isSavingProject: false,
            saveProjectDuplicate: false,
            saveProjectConflict: false,
            savedProjects: nextSavedProjects,
            knownProjectTypes: nextTypes,
          };
        }

        const savedDeliverables =
          detail.analysis.deliverables.length > 0
            ? detail.analysis.deliverables
            : state.analysis.deliverables;

        resetDeliverableTargetTracking();

        return {
          isSavingProject: false,
          saveProjectDuplicate: false,
          saveProjectConflict: false,
          activeSavedProject: summary,
          activeBriefId: detail.briefId,
          activeProjectVersion: detail.currentVersion,
          isViewingHistoricalVersion: false,
          historicalVersionView: null,
          ...CLEAN_DELIVERABLE_SYNC_STATE,
          analysis: {
            ...state.analysis,
            brief: { ...detail.analysis.brief },
            deliverables: savedDeliverables,
            analyzedAt: detail.analysis.analyzedAt,
          },
          initialBriefSnapshot: { ...detail.analysis.brief },
          initialDeliverablesSnapshot: toDeliverableSnapshot(savedDeliverables),
          savedProjects: nextSavedProjects,
          knownProjectTypes: nextTypes,
          saveProjectSuccessMessage: `Saved "${summary.name}" (v${detail.currentVersion}) to Project History.`,
        };
      });
      return detail;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return null;
      if (get().analysis?.id !== targetAnalysisId) {
        set({ isSavingProject: false });
        return null;
      }
      const isDuplicate =
        error instanceof ApiError && error.code === 'DUPLICATE_RESOURCE';
      const isVersionConflict =
        error instanceof ApiError && error.code === 'VERSION_CONFLICT';
      set({
        isSavingProject: false,
        saveProjectDuplicate: isDuplicate,
        saveProjectConflict: isVersionConflict,
        saveProjectError:
          error instanceof Error
            ? error.message
            : 'Unable to save project right now.',
      });
      return null;
    }
  },

  saveChangesToActiveProject: async (changeSummary = 'Updated brief from Analysis Workspace') => {
    const {
      activeSavedProject,
      activeBriefId,
      activeProjectVersion,
      analysis,
      initialDeliverablesSnapshot,
      isViewingHistoricalVersion,
    } = get();
    if (!activeSavedProject || !analysis) return null;

    if (isHistoricalBriefReadOnly({ isViewingHistoricalVersion, activeSavedProject, activeBriefId })) {
      set({
        saveProjectError:
          'Cannot save changes while viewing a historical snapshot. Return to the latest version first.',
      });
      return null;
    }

    const targetAnalysisId = analysis.id;
    const sessionEpoch = activeSessionEpoch;
    const deliverablesEdited = haveDeliverablesStructureChanged(
      analysis.deliverables,
      initialDeliverablesSnapshot
    );
    const expectedVersion =
      activeProjectVersion ?? activeSavedProject.latestBriefVersion ?? 1;

    set({
      isSavingProject: true,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = activeBriefId
        ? await updateBriefById(activeBriefId, {
            expectedVersion,
            changeSummary,
            rawRequest: analysis.originalRequest,
            analysis,
            fallbackTitle: activeSavedProject.name,
            projectSummary: activeSavedProject,
            replaceCollections: {
              requirements: false,
              deliverables: deliverablesEdited,
              checklist: deliverablesEdited,
            },
          })
        : await updateSavedProject({
            projectId: activeSavedProject.id,
            expectedVersion,
            changeSummary,
            rawRequest: analysis.originalRequest,
            analysis,
            projectSummary: activeSavedProject,
            replaceCollections: {
              requirements: false,
              deliverables: deliverablesEdited,
              checklist: deliverablesEdited,
            },
          });
      if (sessionEpoch !== activeSessionEpoch) return null;
      const summary = toSummary(detail);
      set((state) => {
        const nextSavedProjects = upsertProjectSummary(state.savedProjects, summary);
        const nextTypes = mergeKnownProjectTypes(state.knownProjectTypes, [summary]);

        if (!state.analysis || state.analysis.id !== targetAnalysisId) {
          return {
            isSavingProject: false,
            savedProjects: nextSavedProjects,
            knownProjectTypes: nextTypes,
          };
        }

        const nextDeliverables =
          detail.analysis.deliverables.length > 0 || deliverablesEdited
            ? detail.analysis.deliverables
            : state.analysis.deliverables;

        resetDeliverableTargetTracking();

        return {
          isSavingProject: false,
          activeSavedProject: summary,
          activeBriefId: detail.briefId,
          activeProjectVersion: detail.currentVersion,
          isViewingHistoricalVersion: false,
          historicalVersionView: null,
          ...CLEAN_DELIVERABLE_SYNC_STATE,
          analysis: {
            ...state.analysis,
            brief: { ...detail.analysis.brief },
            deliverables: nextDeliverables,
            analyzedAt: detail.analysis.analyzedAt,
          },
          initialBriefSnapshot: { ...detail.analysis.brief },
          initialDeliverablesSnapshot: toDeliverableSnapshot(nextDeliverables),
          savedProjects: nextSavedProjects,
          knownProjectTypes: nextTypes,
          saveProjectSuccessMessage: `Saved changes (v${detail.currentVersion}).`,
        };
      });
      return detail;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return null;
      if (get().analysis?.id !== targetAnalysisId) {
        set({ isSavingProject: false });
        return null;
      }
      const isConflict =
        error instanceof ApiError &&
        (error.status === 409 || error.code === 'VERSION_CONFLICT');
      set({
        isSavingProject: false,
        saveProjectConflict: isConflict,
        saveProjectDuplicate: false,
        saveProjectError:
          error instanceof Error
            ? error.message
            : 'Unable to save changes to this project.',
      });
      return null;
    }
  },

  updateProjectInHistory: async (payload) => {
    const sessionEpoch = activeSessionEpoch;
    set({
      isSavingProject: true,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = await updateSavedProject(payload);
      if (sessionEpoch !== activeSessionEpoch) return null;
      const summary = toSummary(detail);
      set((state) => {
        const isCurrent = state.activeSavedProject?.id === detail.id;
        const shouldReplaceAnalysis = isCurrent && payload.analysis !== undefined;
        const keepHistorical =
          isCurrent && !shouldReplaceAnalysis && state.isViewingHistoricalVersion;
        if (shouldReplaceAnalysis) {
          resetDeliverableTargetTracking();
        }
        return {
          isSavingProject: false,
          savedProjects: upsertProjectSummary(state.savedProjects, summary),
          knownProjectTypes: mergeKnownProjectTypes(state.knownProjectTypes, [summary]),
          activeSavedProject: isCurrent ? summary : state.activeSavedProject,
          activeBriefId: isCurrent
            ? keepHistorical
              ? state.activeBriefId
              : detail.briefId
            : state.activeBriefId,
          activeProjectVersion: isCurrent
            ? keepHistorical
              ? state.activeProjectVersion
              : detail.currentVersion
            : state.activeProjectVersion,
          isViewingHistoricalVersion: shouldReplaceAnalysis
            ? false
            : state.isViewingHistoricalVersion,
          historicalVersionView: shouldReplaceAnalysis
            ? null
            : keepHistorical && state.historicalVersionView
              ? {
                  ...state.historicalVersionView,
                  projectName: summary.name,
                  latestBriefId: detail.briefId ?? state.historicalVersionView.latestBriefId,
                  latestVersion:
                    detail.currentVersion ?? state.historicalVersionView.latestVersion,
                }
              : state.historicalVersionView,
          ...(shouldReplaceAnalysis ? CLEAN_DELIVERABLE_SYNC_STATE : {}),
          analysis: shouldReplaceAnalysis ? detail.analysis : state.analysis,
          initialBriefSnapshot: shouldReplaceAnalysis
            ? { ...detail.analysis.brief }
            : state.initialBriefSnapshot,
          initialDeliverablesSnapshot: shouldReplaceAnalysis
            ? toDeliverableSnapshot(detail.analysis.deliverables)
            : state.initialDeliverablesSnapshot,
          saveProjectSuccessMessage: `Updated "${summary.name}" (v${detail.currentVersion}).`,
        };
      });
      return detail;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return null;
      set({
        isSavingProject: false,
        saveProjectConflict:
          error instanceof ApiError &&
          (error.status === 409 || error.code === 'VERSION_CONFLICT'),
        saveProjectDuplicate: false,
        saveProjectError:
          error instanceof Error
            ? error.message
            : 'Unable to update saved project.',
      });
      return null;
    }
  },

  archiveProjectInHistory: async (projectId) => {
    const sessionEpoch = activeSessionEpoch;
    set({ historyError: null });
    try {
      const updated = await archiveSavedProject(projectId);
      if (sessionEpoch !== activeSessionEpoch) return false;
      set((state) => ({
        savedProjects: upsertProjectSummary(state.savedProjects, updated),
        activeSavedProject:
          state.activeSavedProject?.id === projectId
            ? updated
            : state.activeSavedProject,
      }));
      return true;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return false;
      set({
        historyError:
          error instanceof Error
            ? error.message
            : 'Unable to archive this project.',
      });
      return false;
    }
  },

  deleteProjectInHistory: async (projectId) => {
    const sessionEpoch = activeSessionEpoch;
    set({ historyError: null });
    try {
      await deleteSavedProject(projectId);
      if (sessionEpoch !== activeSessionEpoch) return false;
      set((state) => {
        const isCurrent = state.activeSavedProject?.id === projectId;
        const isCurrentHistorical = state.historicalVersionView?.projectId === projectId;
        if (isCurrent) {
          resetDeliverableTargetTracking();
        }
        return {
          savedProjects: state.savedProjects.filter((p) => p.id !== projectId),
          historyMeta: state.historyMeta
            ? {
                ...state.historyMeta,
                total: Math.max(0, state.historyMeta.total - 1),
              }
            : null,
          activeSavedProject: isCurrent ? null : state.activeSavedProject,
          activeBriefId: isCurrent ? null : state.activeBriefId,
          activeProjectVersion: isCurrent ? null : state.activeProjectVersion,
          isViewingHistoricalVersion:
            isCurrent || isCurrentHistorical ? false : state.isViewingHistoricalVersion,
          historicalVersionView:
            isCurrent || isCurrentHistorical ? null : state.historicalVersionView,
          ...(isCurrent ? CLEAN_DELIVERABLE_SYNC_STATE : {}),
          analysis: isCurrent ? null : state.analysis,
          initialBriefSnapshot: isCurrent ? null : state.initialBriefSnapshot,
          initialDeliverablesSnapshot: isCurrent ? null : state.initialDeliverablesSnapshot,
          rawRequest: isCurrent ? '' : state.rawRequest,
        };
      });
      return true;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return false;
      set({
        historyError:
          error instanceof Error
            ? error.message
            : 'Unable to delete this project.',
      });
      return false;
    }
  },

  loadProjectVersions: async (projectId) => {
    const sessionEpoch = activeSessionEpoch;
    activeComparisonRequestId += 1;
    set({
      versionsLoading: true,
      versionsError: null,
      versionComparison: null,
      comparingVersions: false,
      versionComparisonError: null,
    });

    try {
      const { versions } = await listProjectVersions(projectId, {
        limit: 50,
      });
      if (sessionEpoch !== activeSessionEpoch) return;
      set({
        projectVersions: versions,
        versionsLoading: false,
        versionsError: null,
      });
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return;
      set({
        versionsLoading: false,
        versionsError:
          error instanceof Error
            ? error.message
            : 'Unable to load version history.',
      });
    }
  },

  openProjectVersion: async (projectId, version, briefId) => {
    const sessionEpoch = activeSessionEpoch;
    resetDeliverableTargetTracking();
    set({
      versionsLoading: true,
      versionsError: null,
      ...CLEAN_DELIVERABLE_SYNC_STATE,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
    });

    try {
      const detail = await getProjectVersionDetail(
        projectId,
        version,
        briefId ?? get().activeBriefId ?? undefined
      );
      if (sessionEpoch !== activeSessionEpoch) return false;

      const preLiveCheckState = get();
      const preActiveProject =
        preLiveCheckState.activeSavedProject?.id === projectId
          ? preLiveCheckState.activeSavedProject
          : null;
      const preLatestBriefId = preActiveProject?.latestBriefId ?? null;
      const preLatestVersion = preActiveProject?.latestBriefVersion ?? null;
      const preBriefVersions = preLiveCheckState.projectVersions.filter(
        (v) => v.briefId === detail.briefId
      );
      const preMaxKnownVersion = preBriefVersions.reduce(
        (max, v) => Math.max(max, v.version),
        detail.version
      );
      const preDifferentBrief = Boolean(
        preLatestBriefId && detail.briefId !== preLatestBriefId
      );
      const isSnapshotHistorical =
        preDifferentBrief ||
        detail.version < preMaxKnownVersion ||
        (preLatestVersion !== null && detail.version !== preLatestVersion);

      let liveDetail: SavedProjectDetail | null = null;
      if (!isSnapshotHistorical) {
        liveDetail = await getSavedProjectDetail(projectId);
        if (sessionEpoch !== activeSessionEpoch) return false;
      }

      if (
        liveDetail &&
        liveDetail.briefId === detail.briefId &&
        liveDetail.currentVersion === detail.version
      ) {
        const summary = toSummary(liveDetail);
        resetDeliverableTargetTracking();
        set((state) => ({
          versionsLoading: false,
          status: 'ready',
          rawRequest: liveDetail.rawRequest,
          analysis: liveDetail.analysis,
          initialBriefSnapshot: { ...liveDetail.analysis.brief },
          initialDeliverablesSnapshot: toDeliverableSnapshot(
            liveDetail.analysis.deliverables
          ),
          activeSavedProject: summary,
          activeBriefId: liveDetail.briefId,
          activeProjectVersion: liveDetail.currentVersion,
          isViewingHistoricalVersion: false,
          historicalVersionView: null,
          ...CLEAN_DELIVERABLE_SYNC_STATE,
          savedProjects: upsertProjectSummary(state.savedProjects, summary),
          knownProjectTypes: mergeKnownProjectTypes(state.knownProjectTypes, [summary]),
          saveProjectSuccessMessage: `Loaded latest version (v${liveDetail.currentVersion}).`,
        }));
        return true;
      }

      resetDeliverableTargetTracking();
      set((state) => {
        const currentActiveProject =
          state.activeSavedProject?.id === projectId ? state.activeSavedProject : null;
        const projectLatestBriefId =
          liveDetail?.briefId ?? currentActiveProject?.latestBriefId ?? null;
        const projectLatestVersion =
          liveDetail?.currentVersion ??
          currentActiveProject?.latestBriefVersion ??
          null;
        const briefVersions = state.projectVersions.filter(
          (v) => v.briefId === detail.briefId
        );
        const maxKnownBriefVersion = briefVersions.reduce(
          (max, v) => Math.max(max, v.version),
          detail.version
        );
        const isDifferentBrief = Boolean(
          projectLatestBriefId && detail.briefId !== projectLatestBriefId
        );
        const isHistorical =
          isDifferentBrief ||
          detail.version < maxKnownBriefVersion ||
          (projectLatestVersion !== null && detail.version !== projectLatestVersion);

        return {
          versionsLoading: false,
          status: 'ready',
          rawRequest: detail.rawRequest,
          analysis: detail.analysis,
          initialBriefSnapshot: { ...detail.analysis.brief },
          initialDeliverablesSnapshot: toDeliverableSnapshot(detail.analysis.deliverables),
          activeBriefId: detail.briefId,
          activeProjectVersion: detail.version,
          isViewingHistoricalVersion: isHistorical,
          historicalVersionView: isHistorical
            ? {
                projectId,
                projectName:
                  liveDetail?.name ?? currentActiveProject?.name ?? detail.title,
                briefId: detail.briefId,
                briefTitle: detail.title,
                version: detail.version,
                latestBriefId: projectLatestBriefId,
                latestVersion: projectLatestVersion ?? maxKnownBriefVersion,
                isDifferentBrief,
              }
            : null,
          ...CLEAN_DELIVERABLE_SYNC_STATE,
          saveProjectSuccessMessage: isHistorical
            ? null
            : `Loaded latest version (v${detail.version}).`,
        };
      });
      return true;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch) return false;
      set({
        versionsLoading: false,
        versionsError:
          error instanceof Error
            ? error.message
            : 'Unable to load the selected version.',
      });
      return false;
    }
  },

  compareSelectedVersions: async (projectId, payload) => {
    const sessionEpoch = activeSessionEpoch;
    const requestId = ++activeComparisonRequestId;
    set({
      comparingVersions: true,
      versionComparisonError: null,
    });

    try {
      const result = await compareProjectVersions(projectId, payload);
      if (sessionEpoch !== activeSessionEpoch || requestId !== activeComparisonRequestId) {
        return null;
      }
      set({
        comparingVersions: false,
        versionComparison: result,
        versionComparisonError: null,
      });
      return result;
    } catch (error) {
      if (sessionEpoch !== activeSessionEpoch || requestId !== activeComparisonRequestId) {
        return null;
      }
      set({
        comparingVersions: false,
        versionComparisonError:
          error instanceof Error
            ? error.message
            : 'Unable to compare the selected brief versions.',
      });
      return null;
    }
  },

  clearVersionComparison: () => {
    activeComparisonRequestId += 1;
    set({
      versionComparison: null,
      comparingVersions: false,
      versionComparisonError: null,
    });
  },

  clearSaveStatus: () =>
    set({
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    }),

  clearSessionHistory: () => {
    activeSessionEpoch += 1;
    activeHistoryRequestId += 1;
    activeComparisonRequestId += 1;
    inFlightHistoryQueryKey = null;
    resetDeliverableTargetTracking();
    set({
      savedProjects: [],
      knownProjectTypes: [],
      historyMeta: null,
      historyLoading: false,
      historyError: null,
      historyNeedsAuth: false,
      openingProjectId: null,
      activeSavedProject: null,
      activeBriefId: null,
      activeProjectVersion: null,
      isViewingHistoricalVersion: false,
      historicalVersionView: null,
      ...CLEAN_DELIVERABLE_SYNC_STATE,
      initialDeliverablesSnapshot: null,
      projectVersions: [],
      versionsLoading: false,
      versionsError: null,
      versionComparison: null,
      comparingVersions: false,
      versionComparisonError: null,
      isSavingProject: false,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });
  },

  updateChatCleanerDraft: (patch) =>
    set((state) => ({
      chatCleanerDraft:
        typeof patch === 'function'
          ? patch(state.chatCleanerDraft)
          : { ...state.chatCleanerDraft, ...patch },
    })),

  resetChatCleanerInput: () =>
    set((state) => ({
      chatCleanerDraft: {
        ...state.chatCleanerDraft,
        rawConversation: '',
        selectedSampleId: null,
      },
    })),

  updateVoiceDraft: (patch) =>
    set((state) => ({
      voiceDraft:
        typeof patch === 'function'
          ? patch(state.voiceDraft)
          : { ...state.voiceDraft, ...patch },
    })),

  clearVoiceDraftTranscript: () =>
    set((state) => ({
      voiceDraft: {
        ...state.voiceDraft,
        transcript: '',
        analysisTemplate: null,
        lastModelUsed: null,
        recordedTranscriptBaseline: null,
        recordedDurationSeconds: null,
        recordedLanguage: null,
      },
    })),
}));
