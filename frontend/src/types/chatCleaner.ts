export type ChatSourceType = 'whatsapp' | 'email' | 'slack' | 'chat' | 'other';

export type CleanedSectionKey =
  | 'projectRequirements'
  | 'deliverables'
  | 'deadlines'
  | 'clientExpectations'
  | 'constraints'
  | 'irrelevantMessages'
  | 'missingInformation'
  | 'clarificationQuestions'
  | 'contradictions';

export interface CleanedChatItem {
  id: string;
  text: string;
  badge?: string;
  meta?: string;
  quote?: string;
}

export interface CleanedChatResult {
  sourceType: ChatSourceType;
  projectRequirements: CleanedChatItem[];
  deliverables: CleanedChatItem[];
  deadlines: CleanedChatItem[];
  clientExpectations: CleanedChatItem[];
  constraints: CleanedChatItem[];
  irrelevantMessages: CleanedChatItem[];
  missingInformation: CleanedChatItem[];
  clarificationQuestions: CleanedChatItem[];
  contradictions: CleanedChatItem[];
  cleanedBriefInput: string;
  modelMetadata?: {
    provider: string;
    model?: string;
    processedAt: string;
  };
}

export interface CleanChatRequestPayload {
  rawConversation: string;
  sourceType: ChatSourceType;
  projectTitle?: string;
  clientName?: string;
  projectType?: string;
}

export interface SampleConversation {
  id: string;
  label: string;
  sourceType: ChatSourceType;
  description: string;
  text: string;
}

/**
 * Exact backend response shape for POST /api/chat/clean per API_CONTRACTS.md
 */
export interface BackendCleanChatResponse {
  sourceType: ChatSourceType;
  projectRequirements: Array<{
    title: string;
    description: string;
    category?: string;
    priority?: string;
    status?: string;
    speaker?: string;
    sourceQuote?: string;
  }>;
  deliverables: Array<{
    title: string;
    description?: string;
    basis?: string;
    sourceQuote?: string;
  }>;
  deadlines: Array<{
    item: string;
    dateOrTimeframe: string;
    isHardDeadline?: boolean;
    speaker?: string;
    sourceQuote?: string;
  }>;
  clientExpectations: Array<{
    expectation: string;
    category?: string;
    isExplicit?: boolean;
    sourceQuote?: string;
  }>;
  constraints: Array<{
    type: string;
    description: string;
    sourceQuote?: string;
  }>;
  irrelevantMessages: Array<{
    message: string;
    reason?: string;
    speaker?: string;
  }>;
  missingInformation?: Array<{
    topic: string;
    impact?: string;
    whyItMatters?: string;
  }>;
  clarificationQuestions?: Array<{
    question: string;
    targetAudience?: string;
    priority?: string;
    whyAsking?: string;
  }>;
  contradictions?: Array<{
    summary: string;
    statementA?: string;
    statementB?: string;
    resolutionNeeded?: string;
  }>;
  cleanedBriefInput: string;
  modelMetadata?: {
    provider: string;
    model?: string;
    processedAt: string;
  };
}
