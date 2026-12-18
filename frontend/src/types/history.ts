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

export interface UpdateBriefCollectionsFlags {
  requirements?: boolean;
  deliverables?: boolean;
  checklist?: boolean;
}

export interface UpdateBriefByIdParams {
  fallbackTitle?: string;
  expectedVersion: number;
  changeSummary?: string;
  rawRequest?: string;
  analysis?: AnalysisResult;
  briefUpdates?: Partial<EditableBrief>;
  projectSummary?: SavedProjectSummary | null;
  replaceCollections?: UpdateBriefCollectionsFlags;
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
  projectSummary?: SavedProjectSummary | null;
  rawRequest?: string;
  analysis?: AnalysisResult;
  briefUpdates?: Partial<EditableBrief>;
  replaceCollections?: UpdateBriefCollectionsFlags;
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

export interface UpdateProjectTaskPayload {
  status: 'todo' | 'in_progress' | 'done' | 'blocked';
}

export interface UpdateChecklistItemPayload {
  isCompleted: boolean;
}

export interface UpdatedProjectTask {
  id: string;
  projectId?: string;
  briefId: string | null;
  title: string;
  status: 'todo' | 'in_progress' | 'done' | 'blocked';
  estimatedEffort: string | null;
  updatedAt?: string;
}

export interface UpdatedChecklistItem {
  id: string;
  projectId?: string;
  briefId: string | null;
  label: string;
  category: string | null;
  isRequired: boolean;
  isCompleted: boolean;
  updatedAt?: string;
}

export interface DeliverableSyncFailure {
  deliverableId: string;
  deliverableTitle: string;
  taskId: string | null;
  checklistItemId: string | null;
  targetCompleted: boolean;
  failedTask: boolean;
  failedChecklist: boolean;
  errorMessage: string;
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
  project_id?: string;
  brief_id: string | null;
  owner_id?: string;
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'todo' | 'in_progress' | 'done' | 'blocked';
  estimated_effort: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface BackendChecklistItemRow {
  id: string;
  project_id?: string;
  brief_id: string | null;
  owner_id?: string;
  label: string;
  category: string | null;
  is_required: boolean;
  is_completed: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface BackendBriefWithChildrenResponse extends BackendBriefRow {
  requirements: BackendRequirementRow[];
  deliverables: BackendTaskRow[];
  checklist: BackendChecklistItemRow[];
}

export interface BackendProjectDetailResponse extends BackendProjectRow {
  briefs: BackendBriefRow[];
  requirements: BackendRequirementRow[];
  tasks: BackendTaskRow[];
  checklist: BackendChecklistItemRow[];
}

export interface BackendSaveProjectResponse {
  project: BackendProjectRow;
  brief: BackendBriefRow;
  deduplicated?: boolean;
}

export interface CompareVersionsPayload {
  previousVersion: number | string;
  currentVersion: number | string;
  briefId?: string;
}

export interface ComparedVersionMetadata {
  id: string;
  version: number;
  title: string;
  changeSummary: string | null;
  createdAt: string;
}

export interface VersionComparisonNewRequirement {
  id: string;
  title: string;
  description: string;
  status: 'confirmed' | 'unclear';
  category?: string;
  currentEvidence: string;
}

export interface VersionComparisonRemovedRequirement {
  id: string;
  title: string;
  description: string;
  previousStatus: 'confirmed' | 'unclear';
  previousEvidence: string;
}

export interface VersionComparisonModifiedRequirement {
  id: string;
  title: string;
  previousState: string;
  currentState: string;
  changeType:
    | 'scope_expanded'
    | 'scope_narrowed'
    | 'clarified'
    | 'became_unclear'
    | 'details_changed';
  impact: string;
}

export interface VersionComparisonDeadlineChange {
  label: string;
  previousDeadline: string | null;
  currentDeadline: string | null;
  changeType: 'added' | 'removed' | 'extended' | 'shortened' | 'modified';
  impact: string;
}

export interface VersionComparisonDeliverableChange {
  title: string;
  changeType: 'added' | 'removed' | 'modified';
  previousState: string | null;
  currentState: string | null;
  impact: string;
}

export interface VersionComparisonConstraintChange {
  category: 'budget' | 'technical' | 'timeline' | 'compliance' | 'resource' | 'other';
  changeType: 'added' | 'removed' | 'modified';
  previousValue: string | null;
  currentValue: string | null;
  description: string;
}

export interface VersionComparisonContradiction {
  id: string;
  summary: string;
  severity: 'critical' | 'moderate' | 'minor';
  previousStatement: string;
  currentStatement: string;
  resolutionNeeded: string;
}

export interface VersionComparisonUnchangedRequirement {
  title: string;
  status: 'confirmed' | 'unclear';
}

export interface BriefComparisonData {
  meta: {
    comparisonId: string;
    comparedAt: string;
    modelUsed: string;
    previousVersionLabel: string;
    currentVersionLabel: string;
    hasChanges: boolean;
    shortCircuitedNoDiff: boolean;
    counts: {
      newRequirements: number;
      removedRequirements: number;
      modifiedRequirements: number;
      deadlineChanges: number;
      deliverableChanges: number;
      constraintChanges: number;
      contradictions: number;
      unchangedRequirements: number;
    };
    tokenUsage?: {
      promptTokens: number;
      outputTokens: number;
      thoughtsTokens?: number;
      totalTokens: number;
    };
  };
  newRequirements: VersionComparisonNewRequirement[];
  removedRequirements: VersionComparisonRemovedRequirement[];
  modifiedRequirements: VersionComparisonModifiedRequirement[];
  deadlineChanges: VersionComparisonDeadlineChange[];
  deliverableChanges: VersionComparisonDeliverableChange[];
  constraintChanges: VersionComparisonConstraintChange[];
  contradictions: VersionComparisonContradiction[];
  unchangedRequirements: VersionComparisonUnchangedRequirement[];
  changeSummary: string;
}

export interface VersionComparisonResult {
  briefId: string;
  projectId: string;
  previousVersion: ComparedVersionMetadata;
  currentVersion: ComparedVersionMetadata;
  comparison: BriefComparisonData;
}

export interface BackendVersionSnapshotPayload {
  version?: number;
  approvalStatus?: string;
  rawRequest?: string;
  raw_request?: string;
  title?: string;
  summary?: string;
  problemStatement?: string;
  targetAudience?: string | null;
  goals?: string[];
  scope?: { inScope?: string[]; outOfScope?: string[] } | null;
  assumptions?: string[];
  openQuestions?: string[];
  risks?: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }>;
  structured_analysis?: Partial<StructuredAnalysisPayload> | null;
  requirements?: Array<Record<string, unknown>>;
  deliverables?: Array<Record<string, unknown>>;
  tasks?: Array<Record<string, unknown>>;
  checklist?: Array<Record<string, unknown>>;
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
  summary?: string;
  problem_statement?: string;
  target_audience?: string | null;
  goals?: string[] | null;
  scope?: {
    inScope?: string[];
    outOfScope?: string[];
  } | null;
  assumptions?: string[] | null;
  open_questions?: string[] | null;
  risks?: Array<{
    description: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    mitigation?: string;
  }> | null;
  structured_analysis?: Partial<StructuredAnalysisPayload> | null;
  snapshot?: BackendVersionSnapshotPayload | Record<string, unknown>;
}
