import { create } from 'zustand';
import { analyzeProjectRequest } from '@/services/analysisService';
import type {
  AnalysisResult,
  AnalysisStatus,
  DeliverableItem,
  EditableBrief,
  WorkspaceView,
} from '@/types/brief';

const MIN_REQUEST_LENGTH = 20;

interface BriefStoreState {
  activeWorkspace: WorkspaceView;
  rawRequest: string;
  selectedSampleId: string | null;
  status: AnalysisStatus;
  errorMessage: string | null;
  analysis: AnalysisResult | null;
  initialBriefSnapshot: EditableBrief | null;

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
}

export const useBriefStore = create<BriefStoreState>((set, get) => ({
  activeWorkspace: 'request',
  rawRequest: '',
  selectedSampleId: null,
  status: 'idle',
  errorMessage: null,
  analysis: null,
  initialBriefSnapshot: null,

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
    }),

  clearRequest: () =>
    set({
      rawRequest: '',
      selectedSampleId: null,
      status: 'idle',
      errorMessage: null,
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

    set({ status: 'analyzing', errorMessage: null });

    try {
      const result = await analyzeProjectRequest(trimmed, get().selectedSampleId);
      set({
        status: 'ready',
        analysis: result,
        initialBriefSnapshot: { ...result.brief },
        activeWorkspace: 'analysis',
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
        analysis: {
          ...state.analysis,
          brief: { ...state.initialBriefSnapshot },
        },
      };
    }),
}));
