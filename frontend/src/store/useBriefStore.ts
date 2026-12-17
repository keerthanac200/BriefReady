import { create } from 'zustand';
import { analyzeProjectRequest } from '@/services/analysisService';
import {
  archiveSavedProject,
  AuthRequiredForHistoryError,
  deleteSavedProject,
  getSavedProjectDetail,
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
import type {
  SavedProjectDetail,
  SavedProjectSummary,
  UpdateSavedProjectPayload,
} from '@/types/history';

const MIN_REQUEST_LENGTH = 20;

interface SaveProjectMetaInput {
  name: string;
  clientName?: string;
  projectType?: string;
  description?: string;
}

interface BriefStoreState {
  activeWorkspace: WorkspaceView;
  rawRequest: string;
  selectedSampleId: string | null;
  status: AnalysisStatus;
  errorMessage: string | null;
  analysis: AnalysisResult | null;
  initialBriefSnapshot: EditableBrief | null;

  // Round 3: Project Saving & History state
  activeSavedProject: SavedProjectSummary | null;
  activeBriefId: string | null;
  isSavingProject: boolean;
  saveProjectError: string | null;
  saveProjectSuccessMessage: string | null;
  savedProjects: SavedProjectSummary[];
  historyLoading: boolean;
  historyError: string | null;
  historyNeedsAuth: boolean;
  openingProjectId: string | null;

  // Existing workspace actions
  setActiveWorkspace: (view: WorkspaceView) => void;
  setRawRequest: (value: string) => void;
  selectSampleRequest: (sampleId: string, text: string) => void;
  clearRequest: () => void;
  analyzeRequest: () => Promise<void>;

  toggleDeliverable: (id: string) => void;
  addDeliverable: (title: string, phase: DeliverableItem['phase']) => void;
  removeDeliverable: (id: string) => void;
  toggleQuestionResolved: (id: string) => void;
  updateBriefField: (field: keyof EditableBrief, value: string) => void;
  resetBriefDraft: () => void;

  // Round 3: Bridge from Chat Cleaner & Voice Input to Analysis Workspace
  submitTextToAnalysis: (
    text: string,
    options?: { autoAnalyze?: boolean }
  ) => Promise<void>;

  // Round 3: Project History actions
  loadSavedProjects: () => Promise<void>;
  openSavedProject: (
    projectId: string,
    targetWorkspace?: 'analysis' | 'history'
  ) => Promise<SavedProjectDetail | null>;
  saveCurrentAnalysisAsProject: (
    meta: SaveProjectMetaInput
  ) => Promise<SavedProjectDetail | null>;
  saveChangesToActiveProject: () => Promise<SavedProjectDetail | null>;
  updateProjectInHistory: (
    payload: UpdateSavedProjectPayload
  ) => Promise<SavedProjectDetail | null>;
  archiveProjectInHistory: (projectId: string) => Promise<boolean>;
  deleteProjectInHistory: (projectId: string) => Promise<boolean>;
  clearSaveStatus: () => void;
}

function upsertProjectSummary(
  list: SavedProjectSummary[],
  item: SavedProjectSummary
): SavedProjectSummary[] {
  const exists = list.some((p) => p.id === item.id);
  if (!exists) return [item, ...list];
  return list.map((p) => (p.id === item.id ? item : p));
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
    latestBriefId: detail.latestBriefId,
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

  activeSavedProject: null,
  activeBriefId: null,
  isSavingProject: false,
  saveProjectError: null,
  saveProjectSuccessMessage: null,
  savedProjects: [],
  historyLoading: false,
  historyError: null,
  historyNeedsAuth: false,
  openingProjectId: null,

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
      activeSavedProject: null,
      activeBriefId: null,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    }),

  clearRequest: () =>
    set({
      rawRequest: '',
      selectedSampleId: null,
      status: 'idle',
      errorMessage: null,
      activeSavedProject: null,
      activeBriefId: null,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    }),

  analyzeRequest: async () => {
    const trimmed = get().rawRequest.trim();

    if (!trimmed) {
      set({
        status: 'error',
        errorMessage: 'Please paste or enter a client project request before analyzing.',
      });
      return;
    }

    if (trimmed.length < MIN_REQUEST_LENGTH) {
      set({
        status: 'error',
        errorMessage: `Please provide at least ${MIN_REQUEST_LENGTH} characters of project context so BriefReady can extract meaningful requirements.`,
      });
      return;
    }

    set({
      status: 'analyzing',
      errorMessage: null,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    });

    try {
      const result = await analyzeProjectRequest(trimmed, get().selectedSampleId);
      set({
        status: 'ready',
        analysis: result,
        initialBriefSnapshot: { ...result.brief },
        activeWorkspace: 'analysis',
        activeSavedProject: null,
        activeBriefId: null,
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
    const autoAnalyze = options?.autoAnalyze ?? true;
    set({
      rawRequest: text,
      selectedSampleId: null,
      errorMessage: null,
      activeSavedProject: null,
      activeBriefId: null,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
      analysis: autoAnalyze ? null : get().analysis,
      activeWorkspace: autoAnalyze ? 'analysis' : 'request',
    });

    if (autoAnalyze) {
      await get().analyzeRequest();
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

  loadSavedProjects: async () => {
    set({
      historyLoading: true,
      historyError: null,
      historyNeedsAuth: false,
    });

    try {
      const projects = await listSavedProjects();
      set({
        savedProjects: projects,
        historyLoading: false,
        historyError: null,
        historyNeedsAuth: false,
      });
    } catch (error) {
      if (error instanceof AuthRequiredForHistoryError) {
        set({
          savedProjects: [],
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
    set({
      openingProjectId: projectId,
      historyError: null,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = await getSavedProjectDetail(projectId);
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
        savedProjects: upsertProjectSummary(state.savedProjects, summary),
        activeWorkspace: targetWorkspace,
      }));
      return detail;
    } catch (error) {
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

    set({
      isSavingProject: true,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = await saveProjectAnalysis({
        name: meta.name,
        clientName: meta.clientName,
        projectType: meta.projectType,
        description: meta.description,
        analysis,
      });
      const summary = toSummary(detail);
      set((state) => ({
        isSavingProject: false,
        activeSavedProject: summary,
        activeBriefId: detail.briefId,
        analysis: detail.analysis,
        initialBriefSnapshot: { ...detail.analysis.brief },
        savedProjects: upsertProjectSummary(state.savedProjects, summary),
        saveProjectSuccessMessage: `Saved "${summary.name}" to Project History.`,
      }));
      return detail;
    } catch (error) {
      set({
        isSavingProject: false,
        saveProjectError:
          error instanceof Error
            ? error.message
            : 'Unable to save project right now.',
      });
      return null;
    }
  },

  saveChangesToActiveProject: async () => {
    const { activeSavedProject, activeBriefId, analysis } = get();
    if (!activeSavedProject || !analysis) return null;

    set({
      isSavingProject: true,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = await updateSavedProject({
        projectId: activeSavedProject.id,
        name: analysis.brief.projectTitle || activeSavedProject.name,
        briefId: activeBriefId,
        briefUpdates: analysis.brief,
      });
      const summary = toSummary(detail);
      set((state) => ({
        isSavingProject: false,
        activeSavedProject: summary,
        activeBriefId: detail.briefId,
        analysis: {
          ...state.analysis!,
          brief: { ...detail.analysis.brief },
          analyzedAt: detail.analysis.analyzedAt,
        },
        initialBriefSnapshot: { ...detail.analysis.brief },
        savedProjects: upsertProjectSummary(state.savedProjects, summary),
        saveProjectSuccessMessage: 'Project brief changes saved.',
      }));
      return detail;
    } catch (error) {
      set({
        isSavingProject: false,
        saveProjectError:
          error instanceof Error
            ? error.message
            : 'Unable to save changes to this project.',
      });
      return null;
    }
  },

  updateProjectInHistory: async (payload) => {
    set({
      isSavingProject: true,
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    });

    try {
      const detail = await updateSavedProject(payload);
      const summary = toSummary(detail);
      set((state) => {
        const isCurrent = state.activeSavedProject?.id === detail.id;
        return {
          isSavingProject: false,
          savedProjects: upsertProjectSummary(state.savedProjects, summary),
          activeSavedProject: isCurrent ? summary : state.activeSavedProject,
          activeBriefId: isCurrent ? detail.briefId : state.activeBriefId,
          analysis: isCurrent ? detail.analysis : state.analysis,
          initialBriefSnapshot: isCurrent
            ? { ...detail.analysis.brief }
            : state.initialBriefSnapshot,
          saveProjectSuccessMessage: `Updated "${summary.name}".`,
        };
      });
      return detail;
    } catch (error) {
      set({
        isSavingProject: false,
        saveProjectError:
          error instanceof Error
            ? error.message
            : 'Unable to update saved project.',
      });
      return null;
    }
  },

  archiveProjectInHistory: async (projectId) => {
    set({ historyError: null });
    try {
      const updated = await archiveSavedProject(projectId);
      set((state) => ({
        savedProjects: upsertProjectSummary(state.savedProjects, updated),
        activeSavedProject:
          state.activeSavedProject?.id === projectId
            ? updated
            : state.activeSavedProject,
      }));
      return true;
    } catch (error) {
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
    set({ historyError: null });
    try {
      await deleteSavedProject(projectId);
      set((state) => ({
        savedProjects: state.savedProjects.filter((p) => p.id !== projectId),
        activeSavedProject:
          state.activeSavedProject?.id === projectId
            ? null
            : state.activeSavedProject,
      }));
      return true;
    } catch (error) {
      set({
        historyError:
          error instanceof Error
            ? error.message
            : 'Unable to delete this project.',
      });
      return false;
    }
  },

  clearSaveStatus: () =>
    set({
      saveProjectError: null,
      saveProjectSuccessMessage: null,
    }),
}));
