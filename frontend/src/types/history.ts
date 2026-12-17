import type { AnalysisResult, EditableBrief } from '@/types/brief';

export type ProjectStatus = 'draft' | 'active' | 'completed' | 'archived';

export type ProjectSortOption =
  | 'updated_desc'
  | 'updated_asc'
  | 'title_asc'
  | 'created_desc';

export interface SavedProjectSummary {
  id: string;
  name: string;
  clientName: string | null;
  description: string | null;
  projectType: string | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  latestBriefId?: string;
}

export interface SavedProjectDetail extends SavedProjectSummary {
  briefId: string | null;
  rawRequest: string;
  analysis: AnalysisResult;
}

export interface SaveProjectFromAnalysisPayload {
  projectId?: string;
  name: string;
  clientName?: string;
  projectType?: string;
  description?: string;
  analysis: AnalysisResult;
}

export interface UpdateSavedProjectPayload {
  projectId: string;
  name?: string;
  clientName?: string | null;
  description?: string | null;
  projectType?: string | null;
  status?: ProjectStatus;
  briefId?: string | null;
  briefUpdates?: Partial<EditableBrief>;
}

/**
 * Backend API response shapes matching existing /api/projects and /api/briefs routes.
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
}

export interface BackendBriefRow {
  id: string;
  project_id: string;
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
