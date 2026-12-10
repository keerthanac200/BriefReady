export type AnalysisStatus = 'idle' | 'analyzing' | 'ready' | 'error';

export interface SampleRequest {
  id: string;
  label: string;
  text: string;
}
