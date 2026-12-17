import type { AnalysisResult, EditableBrief } from '@/types/brief';

export type ProjectStatus = 'draft' | 'active' | 'completed' | 'archived';

export type ProjectSortBy = 'updated_at' | 'created_at' | 'name';
export type ProjectSortOrder = 'asc' | 'desc';

export type ProjectSortOption =
  | 'updated_desc'
  | 'updated_asc'
  | 'title_asc'
  | 'created_desc';

export interface StructuredAnalysisPayload {
  title: string;
  summary: string;
  problemStatement: string;
  targetAudience?: string;
  goals: string[];
  scope: {
    inScope: string[];
    outOfScope: string[];
  };
  requirements: Array<{
    title: string;
    description: string;
    category: 'functional' | 'non_functional' | 'technical' | 'constraint';
    priority: 'low' | 'medium' | 'high' | 'critical';
  }>;
  deliverables: Array<{
    title: string;
    description: string;
    acceptanceCriteria: string[];
    estimatedEffort?: string;
  }>;
  checklist: Array<{
    label: string;
    category?: string;
    isRequired: boolean;
  }>;
  assumptions: string[];
  openQuestions: string[];
  risks: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }>;
}

export interface ProjectListQueryParams {
  page?: number;
  limit?: number;
  offset?: number;
  search?: string;
  projectType?: string;
  status?: ProjectStatus;
  sortBy?: ProjectSortBy;
  sortOrder?: ProjectSortOrder;
}

export interface ProjectListMeta {
  total: number;
  page: number;
  limit: number;
  offset: number;
  totalPages: number;
  hasMore: boolean;
}

export interface SavedProjectSummary {
  id: string;
  name: string;
  clientName: string | null;
  description: string | null;
  projectType: string | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  briefCount?: number;
  versionCount?: number;
  latestBriefId?: string;
  latestBriefTitle?: string;
  latestBriefVersion?: number;
  approvalStatus?: string;
}

export interface SavedProjectDetail extends SavedProjectSummary {
  briefId: string | null;
  currentVersion: number;
  rawRequest: string;
  analysis: AnalysisResult;
  structuredAnalysis: StructuredAnalysisPayload | null;
}

export interface SaveProjectFromAnalysisPayload {
  projectId?: string;
  name: string;
  clientName?: string;
  projectType?: string;
  description?: string;
  status?: ProjectStatus;
  changeSummary?: string;
  allowDuplicate?: boolean;
  analysis: AnalysisResult;
}

export interface UpdateSavedProjectPayload {
  projectId: string;
  name?: string;
  clientName?: string | null;
  description?: string | null;
  projectType?: string | null;
  status?: ProjectStatus;
  expectedVersion?: number;
  changeSummary?: string;
  briefId?: string | null;
  rawRequest?: string;
  analysis?: AnalysisResult;
  briefUpdates?: Partial<EditableBrief>;
}

export interface ProjectVersionSummary {
  id: string;
  briefId: string;
  projectId: string;
  version: number;
  title: string;
  changeSummary: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface ProjectVersionDetail extends ProjectVersionSummary {
  rawRequest: string;
  structuredAnalysis: StructuredAnalysisPayload | null;
  analysis: AnalysisResult;
}

export interface ProjectVersionsMeta {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface DeleteProjectResult {
  deleted: boolean;
  projectId: string;
  name: string;
}

/**
 * Backend API response shapes matching API_CONTRACTS.md
 */
export interface BackendProjectRow {
  id: string;
  owner_id?: string;
  name: string;
  client_name: string | null;
  description: string | null;
  project_type: string | null;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
  briefCount?: number;
  versionCount?: number;
  latestBrief?: {
    id: string;
    title?: string;
    version?: number;
    approvalStatus?: string;
    updatedAt?: string;
    rawRequest?: string;
    raw_request?: string;
    structuredAnalysis?: Partial<StructuredAnalysisPayload>;
    structured_analysis?: Partial<StructuredAnalysisPayload>;
  } | null;
}

export interface BackendBriefRow {
  id: string;
  project_id: string;
  version?: number;
  raw_request: string;
  title: string;
  summary: string;
  problem_statement: string;
  target_audience: string | null;
  goals: string[];
  scope: {
    inScope?: string[];
    outOfScope?: string[];
  } | null;
  assumptions: string[];
  open_questions: string[];
  risks: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }>;
  structured_analysis?: Partial<StructuredAnalysisPayload>;
  created_at: string;
  updated_at: string;
}

export interface BackendRequirementRow {
  id: string;
  brief_id: string | null;
  title: string;
  description: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
}

export interface BackendTaskRow {
  id: string;
  brief_id: string | null;
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'todo' | 'in_progress' | 'done' | 'blocked';
  estimated_effort: string | null;
}

export interface BackendProjectDetailResponse extends BackendProjectRow {
  briefs: BackendBriefRow[];
  requirements: BackendRequirementRow[];
  tasks: BackendTaskRow[];
  checklist: Array<{
    id: string;
    brief_id: string | null;
    label: string;
    category: string | null;
    is_required: boolean;
    is_completed: boolean;
  }>;
}

export interface BackendSaveProjectResponse {
  project: BackendProjectRow;
  brief: BackendBriefRow;
  deduplicated?: boolean;
}

export interface BackendProjectVersionRow {
  id: string;
  brief_id: string;
  project_id: string;
  version: number;
  title: string;
  change_summary: string | null;
  created_by: string | null;
  created_at: string;
  raw_request?: string;
  structured_analysis?: Partial<StructuredAnalysisPayload>;
  snapshot?: Record<string, unknown>;
}
