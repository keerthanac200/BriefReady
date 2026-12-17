export type ChatSourceFormat = 'whatsapp' | 'email' | 'chat_thread' | 'notes';

export type CleanedSectionKey =
  | 'requirements'
  | 'deliverables'
  | 'deadlines'
  | 'clientExpectations'
  | 'constraints'
  | 'irrelevantMessages';

export interface CleanedChatItem {
  id: string;
  text: string;
  note?: string;
}

export interface CleanedChatResult {
  requirements: CleanedChatItem[];
  deliverables: CleanedChatItem[];
  deadlines: CleanedChatItem[];
  clientExpectations: CleanedChatItem[];
  constraints: CleanedChatItem[];
  irrelevantMessages: CleanedChatItem[];
  meta: {
    processedAt: string;
    sourceFormat: ChatSourceFormat;
    modelUsed?: string;
    isBackendConnected: boolean;
  };
}

export interface CleanChatRequestPayload {
  rawConversation: string;
  sourceFormat: ChatSourceFormat;
}

export interface SampleConversation {
  id: string;
  label: string;
  sourceFormat: ChatSourceFormat;
  description: string;
  text: string;
}
