import type { SupabaseClient } from '@supabase/supabase-js';
import type { BriefAnalysis } from '@briefready/ai';
import type {
  AiAnalyzer,
  DetailedAiAnalyzer,
} from '../integrations/ai/ai.interface';
import { briefRepository } from '../repositories/brief.repo';
import { projectRepository } from '../repositories/project.repo';
import type {
  AnalyzeBriefInput,
  CreateBriefInput,
  ListBriefsQuery,
  ListBriefVersionsQuery,
  UpdateBriefInput,
} from '../schemas/brief.schema';
import { AppError } from '../utils/app-error';
import { normalizeStructuredAnalysis } from '../utils/brief-normalizer';

export type AiServicePort = AiAnalyzer;

export interface AuthContext {
  supabase?: SupabaseClient;
  userId?: string;
}

/**
 * Orchestrates brief generation, persistence, and version history workflows.
 */
export class BriefService {
  constructor(private aiService?: AiAnalyzer) {}

  setAiService(aiService: AiAnalyzer): void {
    this.aiService = aiService;
  }

  async analyzeClientRequest(input: AnalyzeBriefInput, auth?: AuthContext) {
    if (input.save && (!auth?.supabase || !auth?.userId)) {
      throw new AppError(
        401,
        'UNAUTHORIZED',
        'Authentication is required when save is true'
      );
    }

    if (input.save && auth?.supabase && auth?.userId && input.idempotencyKey) {
      const existing = await briefRepository.findBriefByIdempotencyKey(
        auth.supabase,
        auth.userId,
        input.idempotencyKey
      );
      if (existing) {
        await briefRepository.assertBriefIdempotencyMatch(auth.supabase, auth.userId, {
          existingBrief: existing,
          incomingRawRequest: input.rawRequest,
          incomingProjectId: input.projectId,
        });
        const existingBrief = await briefRepository.getBriefById(
          auth.supabase,
          existing.id,
          auth.userId
        );
        const storedIntelligence = existingBrief.structured_analysis?.intelligence;
        return {
          analysis: normalizeStructuredAnalysis(
            existingBrief,
            existingBrief.requirements,
            existingBrief.deliverables,
            existingBrief.checklist
          ),
          ...(storedIntelligence ? { intelligence: storedIntelligence } : {}),
          saved: true,
          deduplicated: true,
          projectId: existingBrief.project_id,
          briefId: existingBrief.id,
          brief: existingBrief,
        };
      }
    }

    if (input.save && input.projectId && auth?.supabase && auth?.userId) {
      await projectRepository.getProjectById(auth.supabase, auth.userId, input.projectId);
    }

    if (!this.aiService) {
      throw new AppError(
        503,
        'AI_SERVICE_NOT_CONNECTED',
        'AI requirement analysis module is not connected yet. Configure GEMINI_API_KEY or AI_SERVICE_URL to enable /api/briefs/analyze.'
      );
    }

    let analysis;
    let intelligence: BriefAnalysis | undefined;

    if (isDetailedAiAnalyzer(this.aiService)) {
      const detailed = await this.aiService.analyzeWithIntelligence({
        rawRequest: input.rawRequest,
        projectTitle: input.projectTitle,
        clientName: input.clientName,
        projectType: input.projectType,
        additionalContext: input.additionalContext,
        inputSource: input.inputSource,
        voiceMetadata: input.voiceMetadata,
      });
      analysis = detailed.analysis;
      intelligence = detailed.intelligence;
    } else {
      analysis = await this.aiService.analyzeRequest({
        rawRequest: input.rawRequest,
        projectTitle: input.projectTitle,
        clientName: input.clientName,
        projectType: input.projectType,
        additionalContext: input.additionalContext,
        inputSource: input.inputSource,
        voiceMetadata: input.voiceMetadata,
      });
    }

    if (!input.save || !auth?.supabase || !auth?.userId) {
      return {
        analysis,
        ...(intelligence ? { intelligence } : {}),
        saved: false,
      };
    }

    const savedResult = await projectRepository.saveProjectWithBrief(
      auth.supabase,
      auth.userId,
      {
        projectId: input.projectId,
        projectTitle: input.projectTitle ?? analysis.title,
        clientName: input.clientName,
        projectType: input.projectType,
        rawRequest: input.rawRequest,
        structuredAnalysis: {
          title: analysis.title,
          summary: analysis.summary,
          problemStatement: analysis.problemStatement,
          targetAudience: analysis.targetAudience,
          goals: analysis.goals,
          scope: analysis.scope,
          requirements: analysis.requirements,
          deliverables: analysis.deliverables,
          checklist: analysis.checklist,
          assumptions: analysis.assumptions,
          openQuestions: analysis.openQuestions,
          risks: analysis.risks,
          ...(intelligence ? { intelligence } : {}),
        },
        changeSummary: 'Initial AI brief analysis',
        idempotencyKey: input.idempotencyKey,
        allowDuplicate: input.allowDuplicate ?? true,
      }
    );

    return {
      analysis,
      ...(intelligence ? { intelligence } : {}),
      saved: true,
      projectId: savedResult.project.id,
      briefId: savedResult.brief?.id,
      brief: savedResult.brief,
      ...(savedResult.deduplicated ? { deduplicated: true } : {}),
    };
  }

  listBriefs(supabase: SupabaseClient, query: ListBriefsQuery, userId?: string) {
    return briefRepository.listBriefs(supabase, query, userId);
  }

  getBriefById(supabase: SupabaseClient, briefId: string, userId?: string) {
    return briefRepository.getBriefById(supabase, briefId, userId);
  }

  createBrief(supabase: SupabaseClient, userId: string, input: CreateBriefInput) {
    return briefRepository.createBriefWithChildren(supabase, userId, input);
  }

  updateBrief(supabase: SupabaseClient, briefId: string, input: UpdateBriefInput, userId?: string) {
    return briefRepository.updateBrief(supabase, briefId, input, userId);
  }

  listBriefVersions(
    supabase: SupabaseClient,
    userId: string,
    briefId: string,
    query: ListBriefVersionsQuery
  ) {
    return briefRepository.listBriefVersions(supabase, userId, briefId, query);
  }

  getBriefVersion(
    supabase: SupabaseClient,
    userId: string,
    briefId: string,
    versionIdentifier: string
  ) {
    return briefRepository.getBriefVersion(supabase, userId, briefId, versionIdentifier);
  }
}

function isDetailedAiAnalyzer(service: AiAnalyzer): service is DetailedAiAnalyzer {
  return (
    'analyzeWithIntelligence' in service &&
    typeof (service as DetailedAiAnalyzer).analyzeWithIntelligence === 'function'
  );
}

export const briefService = new BriefService();
