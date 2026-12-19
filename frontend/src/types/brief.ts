export type AnalysisStatus = 'idle' | 'analyzing' | 'ready' | 'error';

export type WorkspaceView = 'request' | 'cleaner' | 'voice' | 'analysis' | 'history';

export type PriorityLevel = 'high' | 'medium' | 'low';

export type RequirementCategory = 'confirmed' | 'unclear' | 'missing';

export interface SampleRequest {
  id: string;
  label: string;
  industry: string;
  summary: string;
  estimatedScope: string;
  text: string;
}

export interface RequirementItem {
  id: string;
  title: string;
  description: string;
  tag: string;
  supportingQuote?: string;
  reason?: string;
  impact?: PriorityLevel;
}

export interface VaguenessIndicator {
  id: string;
  type: 'vagueness' | 'contradiction';
  phrase: string;
  explanation: string;
  severity: PriorityLevel;
  recommendation: string;
}

export interface HighlightSpan {
  id: string;
  quote: string;
  category: 'confirmed' | 'unclear' | 'vagueness' | 'contradiction';
  label: string;
  note: string;
}

export interface DeliverableItem {
  id: string;
  taskId?: string | null;
  checklistItemId?: string | null;
  title: string;
  phase: 'Discovery' | 'Design' | 'Engineering' | 'QA & Launch';
  completed: boolean;
  effort: string;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  priority: PriorityLevel;
  topic: string;
  rationale: string;
  resolved: boolean;
}

export interface TechRecommendation {
  id: string;
  layer: string;
  tool: string;
  reason: string;
  alternatives: string[];
}

export interface EditableBrief {
  projectTitle: string;
  executiveSummary: string;
  scopeOverview: string;
  timelineAndBudget: string;
  nextSteps: string;
}

export interface AnalyzeRequestPayload {
  requestText: string;
  sampleId?: string | null;
}

export interface AnalyzeApiResponse {
  data: AnalysisResult;
}

export interface AnalysisResult {
  id: string;
  sourceLabel: string;
  analyzedAt: string;
  confidenceScore: number | null;
  originalRequest: string;
  confirmedRequirements: RequirementItem[];
  unclearRequirements: RequirementItem[];
  missingInformation: RequirementItem[];
  highlights: HighlightSpan[];
  vaguenessIndicators: VaguenessIndicator[];
  deliverables: DeliverableItem[];
  clarificationQuestions: ClarificationQuestion[];
  techRecommendations: TechRecommendation[];
  brief: EditableBrief;
  isMockPreview: boolean;
  modelUsed?: string;
  verifiedQuoteRate?: number;
  unverifiedWarningsCount?: number;
}
