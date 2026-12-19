export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';

export type ApprovalStatus =
  | 'draft'
  | 'in_review'
  | 'changes_requested'
  | 'approved'
  | 'rejected';

export type BriefInputSource = 'text' | 'voice_transcript' | 'cleaned_chat';

export interface VoiceMetadataInput {
  wasTranscriptEdited?: boolean;
  language?: string;
  durationSeconds?: number;
}

/**
 * Input sent from BriefReady backend to Honnushree's AI requirement intelligence module.
 */
export interface AiAnalysisInput {
  rawRequest: string;
  projectTitle?: string;
  clientName?: string;
  projectType?: string;
  additionalContext?: string;
  inputSource?: BriefInputSource;
  voiceMetadata?: VoiceMetadataInput;
}

export interface AiExtractedRequirement {
  title: string;
  description: string;
  category: 'functional' | 'non_functional' | 'technical' | 'constraint';
  priority: PriorityLevel;
}

export interface AiExtractedDeliverable {
  title: string;
  description: string;
  acceptanceCriteria: string[];
  estimatedEffort?: string;
}

export interface AiChecklistItem {
  label: string;
  category?: string;
  isRequired: boolean;
}

/**
 * Structured project brief output expected from Honnushree's AI module.
 */
export interface AiAnalysisResult {
  title: string;
  summary: string;
  problemStatement: string;
  targetAudience?: string;
  goals: string[];
  scope: {
    inScope: string[];
    outOfScope: string[];
  };
  requirements: AiExtractedRequirement[];
  deliverables: AiExtractedDeliverable[];
  checklist: AiChecklistItem[];
  assumptions: string[];
  openQuestions: string[];
  risks: Array<{
    description: string;
    severity: PriorityLevel;
    mitigation?: string;
  }>;
  modelMetadata?: {
    provider: string;
    model?: string;
    processedAt: string;
  };
}
