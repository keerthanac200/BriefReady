import { create } from 'zustand';
import type { AnalysisStatus } from '@/types/brief';

const MIN_REQUEST_LENGTH = 20;

interface BriefStoreState {
  rawRequest: string;
  status: AnalysisStatus;
  errorMessage: string | null;
  lastSubmittedAt: string | null;
  setRawRequest: (value: string) => void;
  clearRequest: () => void;
  analyzeRequest: () => Promise<void>;
}

export const useBriefStore = create<BriefStoreState>((set, get) => ({
  rawRequest: '',
  status: 'idle',
  errorMessage: null,
  lastSubmittedAt: null,

  setRawRequest: (value) =>
    set((state) => ({
      rawRequest: value,
      errorMessage: null,
      status: state.status === 'error' ? 'idle' : state.status,
    })),

  clearRequest: () =>
    set({
      rawRequest: '',
      status: 'idle',
      errorMessage: null,
      lastSubmittedAt: null,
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
        errorMessage: `Please provide a bit more detail (at least ${MIN_REQUEST_LENGTH} characters) so BriefReady can extract requirements accurately.`,
      });
      return;
    }

    set({ status: 'analyzing', errorMessage: null });

    // Brief UI transition while backend AI endpoint integration is pending
    await new Promise((resolve) => setTimeout(resolve, 650));

    set({
      status: 'ready',
      lastSubmittedAt: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    });
  },
}));
