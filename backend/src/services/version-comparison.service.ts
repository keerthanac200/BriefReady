import type { SupabaseClient } from '@supabase/supabase-js';
import type { BriefComparison } from '@briefready/ai';
import type {
  StoredBriefVersionRow,
  VersionComparer,
} from '../integrations/ai/version-comparison.client';
import { briefRepository } from '../repositories/brief.repo';
import { projectRepository } from '../repositories/project.repo';
import { mapSupabaseError, unwrapSingle } from '../repositories/supabase-error';
import type { CompareBriefVersionsInput } from '../schemas/brief.schema';
import type { CompareProjectVersionsInput } from '../schemas/project.schema';
import { AppError } from '../utils/app-error';

export interface ComparedVersionMetadata {
  id: string;
  version: number;
  title: string;
  changeSummary: string | null;
  createdAt: string;
}

export interface VersionComparisonResult {
  briefId: string;
  projectId: string;
  previousVersion: ComparedVersionMetadata;
  currentVersion: ComparedVersionMetadata;
  comparison: BriefComparison;
}

/**
 * Shared application service orchestrating owner-verified brief version comparisons
 * for both `/api/briefs/:briefId/versions/compare` and `/api/projects/:projectId/versions/compare`.
 */
export class VersionComparisonService {
  constructor(private comparer?: VersionComparer) {}

  setComparer(comparer?: VersionComparer): void {
    this.comparer = comparer;
  }

  async compareBriefVersions(
    supabase: SupabaseClient,
    userId: string,
    briefId: string,
    input: CompareBriefVersionsInput
  ): Promise<VersionComparisonResult> {
    const [previousRow, currentRow] = await Promise.all([
      briefRepository.getBriefVersion(supabase, userId, briefId, String(input.previousVersion)),
      briefRepository.getBriefVersion(supabase, userId, briefId, String(input.currentVersion)),
    ]);

    const { data: project } = await supabase
      .from('projects')
      .select('name')
      .eq('id', (previousRow as StoredBriefVersionRow).project_id)
      .eq('owner_id', userId)
      .maybeSingle();

    return this.compareResolvedVersions(
      previousRow as StoredBriefVersionRow,
      currentRow as StoredBriefVersionRow,
      typeof project?.name === 'string' ? project.name : undefined
    );
  }

  async compareProjectVersions(
    supabase: SupabaseClient,
    userId: string,
    projectId: string,
    input: CompareProjectVersionsInput
  ): Promise<VersionComparisonResult> {
    const { data: project, error: projectErr } = await supabase
      .from('projects')
      .select('id, name')
      .eq('id', projectId)
      .eq('owner_id', userId)
      .single();
    const verifiedProject = unwrapSingle<{ id: string; name: string }>(
      project,
      projectErr,
      'Project'
    );

    if (input.briefId) {
      const { data: brief, error: briefErr } = await supabase
        .from('briefs')
        .select('id')
        .eq('id', input.briefId)
        .eq('project_id', projectId)
        .eq('owner_id', userId)
        .single();
      if (briefErr && briefErr.code !== 'PGRST116') {
        throw mapSupabaseError(briefErr, 'Brief');
      }
      unwrapSingle(brief, briefErr, 'Brief');
    }

    const queryFilter = input.briefId ? { briefId: input.briefId } : undefined;
    const [previousRow, currentRow] = await Promise.all([
      projectRepository.getProjectVersion(
        supabase,
        userId,
        projectId,
        String(input.previousVersion),
        queryFilter
      ),
      projectRepository.getProjectVersion(
        supabase,
        userId,
        projectId,
        String(input.currentVersion),
        queryFilter
      ),
    ]);

    return this.compareResolvedVersions(
      previousRow as StoredBriefVersionRow,
      currentRow as StoredBriefVersionRow,
      verifiedProject.name
    );
  }

  private async compareResolvedVersions(
    previousRow: StoredBriefVersionRow,
    currentRow: StoredBriefVersionRow,
    projectTitle?: string
  ): Promise<VersionComparisonResult> {
    if (previousRow.project_id !== currentRow.project_id) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Cannot compare versions belonging to different projects'
      );
    }

    if (previousRow.brief_id !== currentRow.brief_id) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Cannot compare versions belonging to different briefs. Provide briefId to compare within one brief.'
      );
    }

    if (previousRow.id === currentRow.id || previousRow.version === currentRow.version) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'previousVersion and currentVersion must refer to different versions'
      );
    }

    if (!this.comparer) {
      throw new AppError(
        503,
        'AI_SERVICE_NOT_CONNECTED',
        'Gemini API is not configured. Set GEMINI_API_KEY on the server to enable version comparison.'
      );
    }

    const comparison = await this.comparer.compareVersions({
      previousVersion: previousRow,
      currentVersion: currentRow,
      projectTitle,
    });

    return {
      briefId: currentRow.brief_id,
      projectId: currentRow.project_id,
      previousVersion: formatVersionMetadata(previousRow),
      currentVersion: formatVersionMetadata(currentRow),
      comparison,
    };
  }
}

function formatVersionMetadata(row: StoredBriefVersionRow): ComparedVersionMetadata {
  return {
    id: row.id,
    version: row.version,
    title: row.title,
    changeSummary: row.change_summary ?? null,
    createdAt: row.created_at,
  };
}

export const versionComparisonService = new VersionComparisonService();
