import { create } from 'zustand';
import {
  analyzeProjectRequest,
  MAX_ANALYZE_REQUEST_LENGTH,
  MIN_ANALYZE_REQUEST_LENGTH,
  type AnalyzeRequestOptions,
} from '@/services/analysisService';
import { ApiError, isAuthError } from '@/services/apiClient';
import {
  archiveSavedProject,
  deleteSavedProject,
  getProjectVersionDetail,
  getSavedProjectDetail,
  listProjectVersions,
  listSavedProjects,
  saveProjectAnalysis,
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
  ProjectListMeta,
  ProjectListQueryParams,
  ProjectVersionSummary,
  SavedProjectDetail,
  SavedProjectSummary,
  UpdateSavedProjectPayload,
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

export interface VoiceDraftState {
  transcript: string;
  mode: VoiceTranscriptionMode;
  languageCodes: string;
  analysisTemplate: VoiceAnalysisPayloadTemplate | null;
  lastModelUsed: string | null;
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
};

interface SaveProjectMetaInput {
  name: string;
  clientName?: string;
  projectType?: string;
  description?: string;
  changeSummary?: string;
  allowDuplicate?: boolean;
}

interface BriefStoreState {
  activeWorkspace: WorkspaceView;
  rawRequest: string;
  selectedSampleId: string | null;
  status: AnalysisStatus;
  errorMessage: string | null;
  analysis: AnalysisResult | null;
  initialBriefSnapshot: EditableBrief | null;
  pendingAnalyzeOptions: AnalyzeRequestOptions;

  // Round 3: Project Saving, History & Versions state
  activeSavedProject: SavedProjectSummary | null;
  activeBriefId: string | null;
  activeProjectVersion: number | null;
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

  // Round 3: Persisted Chat Cleaner & Voice Input drafts across navigation
  chatCleanerDraft: ChatCleanerDraftState;
  voiceDraft: VoiceDraftState;

  // Existing workspace actions
  setActiveWorkspace: (view: WorkspaceView) => void;
  setRawRequest: (value: string) => void;
  selectSampleRequest: (sampleId: string, text: string) => void;
  clearRequest: () => void;
  analyzeRequest: (options?: AnalyzeRequestOptions) => Promise<void>;

  toggleDeliverable: (id: string) => void;
  addDeliverable: (title: string, phase: DeliverableItem['phase']) => void;
  removeDeliverable: (id: string) => void;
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
    version: number | string
  ) => Promise<boolean>;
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
let inFlightHistoryQueryKey: string | null = null;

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
    latestBriefVersion: detail.currentVersion,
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
  pendingAnalyzeOptions: {},

  activeSavedProject: null,
  activeBriefId: null,
  activeProjectVersion: null,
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

  selectSampleRequest: (sampleId, text) =>
    set({
      rawRequest: text,
      selectedSampleId: sampleId,
      errorMessage: null,
      status: 'idle',
      pendingAnalyzeOptions: {},
      activeSavedProject: null,
      activeBriefId: null,
      activeProjectVersion: null,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    }),

  clearRequest: () =>
    set({
      rawRequest: '',
      selectedSampleId: null,
      status: 'idle',
      errorMessage: null,
      pendingAnalyzeOptions: {},
      activeSavedProject: null,
      activeBriefId: null,
      activeProjectVersion: null,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    }),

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

    if (trimmed.length > MAX_ANALYZE_REQUEST_LENGTH) {
      set({
        status: 'error',
        errorMessage: `Project request exceeds the ${MAX_ANALYZE_REQUEST_LENGTH.toLocaleString()}-character limit (${trimmed.length.toLocaleString()} characters). Please shorten it before analyzing.`,
      });
      return;
    }

    set({
      status: 'analyzing',
      errorMessage: null,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });

    try {
      const result = await analyzeProjectRequest(
        trimmed,
        get().selectedSampleId,
        mergedOptions
      );
      set({
        status: 'ready',
        analysis: result,
        initialBriefSnapshot: { ...result.brief },
        activeWorkspace: 'analysis',
        pendingAnalyzeOptions: {},
        activeSavedProject: null,
        activeBriefId: null,
        activeProjectVersion: null,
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
    set({
      rawRequest: text,
      selectedSampleId: null,
      errorMessage: null,
      pendingAnalyzeOptions: analyzeOpts,
      activeSavedProject: null,
      activeBriefId: null,
      activeProjectVersion: null,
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

  toggleDeliverable: (id) =>
    set((state) => {
      if (!state.analysis) return state;
      return {
        analysis: {
          ...state.analysis,
          deliverables: state.analysis.deliverables.map((item) =>
            item.id === id ? { ...item, completed: !item.completed } : item
          ),
        },
      };
    }),

  addDeliverable: (title, phase) =>
    set((state) => {
      const cleanTitle = title.trim();
      if (!state.analysis || !cleanTitle) return state;
      const newItem: DeliverableItem = {
        id: `del-custom-${Date.now()}`,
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
      if (!state.analysis) return state;
      return {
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
    set({
      openingProjectId: projectId,
      historyError: null,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = await getSavedProjectDetail(projectId);
      if (sessionEpoch !== activeSessionEpoch) return null;
      const summary = toSummary(detail);
      set((state) => ({
        openingProjectId: null,
        rawRequest: detail.rawRequest,
        selectedSampleId: null,
        status: 'ready',
        errorMessage: null,
        analysis: detail.analysis,
        initialBriefSnapshot: { ...detail.analysis.brief },
        activeSavedProject: summary,
        activeBriefId: detail.briefId,
        activeProjectVersion: detail.currentVersion,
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

        return {
          isSavingProject: false,
          saveProjectDuplicate: false,
          saveProjectConflict: false,
          activeSavedProject: summary,
          activeBriefId: detail.briefId,
          activeProjectVersion: detail.currentVersion,
          analysis: {
            ...state.analysis,
            brief: { ...detail.analysis.brief },
            analyzedAt: detail.analysis.analyzedAt,
          },
          initialBriefSnapshot: { ...detail.analysis.brief },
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
    const { activeSavedProject, activeBriefId, activeProjectVersion, analysis } = get();
    if (!activeSavedProject || !analysis) return null;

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
      const detail = await updateSavedProject({
        projectId: activeSavedProject.id,
        name: activeSavedProject.name,
        expectedVersion: activeProjectVersion ?? undefined,
        changeSummary,
        briefId: activeBriefId,
        rawRequest: analysis.originalRequest,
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
            savedProjects: nextSavedProjects,
            knownProjectTypes: nextTypes,
          };
        }

        return {
          isSavingProject: false,
          activeSavedProject: summary,
          activeBriefId: detail.briefId,
          activeProjectVersion: detail.currentVersion,
          analysis: {
            ...state.analysis,
            brief: { ...detail.analysis.brief },
            analyzedAt: detail.analysis.analyzedAt,
          },
          initialBriefSnapshot: { ...detail.analysis.brief },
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
        return {
          isSavingProject: false,
          savedProjects: upsertProjectSummary(state.savedProjects, summary),
          knownProjectTypes: mergeKnownProjectTypes(state.knownProjectTypes, [summary]),
          activeSavedProject: isCurrent ? summary : state.activeSavedProject,
          activeBriefId: isCurrent ? detail.briefId : state.activeBriefId,
          activeProjectVersion: isCurrent
            ? detail.currentVersion
            : state.activeProjectVersion,
          analysis: shouldReplaceAnalysis ? detail.analysis : state.analysis,
          initialBriefSnapshot: shouldReplaceAnalysis
            ? { ...detail.analysis.brief }
            : state.initialBriefSnapshot,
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
          analysis: isCurrent ? null : state.analysis,
          initialBriefSnapshot: isCurrent ? null : state.initialBriefSnapshot,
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
    set({
      versionsLoading: true,
      versionsError: null,
    });

    try {
      const { versions } = await listProjectVersions(projectId, {
        briefId: get().activeBriefId ?? undefined,
        limit: 30,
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

  openProjectVersion: async (projectId, version) => {
    const sessionEpoch = activeSessionEpoch;
    set({
      versionsLoading: true,
      versionsError: null,
      saveProjectError: null,
      saveProjectConflict: false,
      saveProjectDuplicate: false,
    });

    try {
      const detail = await getProjectVersionDetail(
        projectId,
        version,
        get().activeBriefId ?? undefined
      );
      if (sessionEpoch !== activeSessionEpoch) return false;
      set({
        versionsLoading: false,
        status: 'ready',
        rawRequest: detail.rawRequest,
        analysis: detail.analysis,
        initialBriefSnapshot: { ...detail.analysis.brief },
        activeBriefId: detail.briefId,
        activeProjectVersion: detail.version,
        saveProjectSuccessMessage: `Loaded version v${detail.version} snapshot.`,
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
    inFlightHistoryQueryKey = null;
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
      projectVersions: [],
      versionsLoading: false,
      versionsError: null,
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
      },
    })),
}));
