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
  UpdateBriefInput,
} from '../schemas/brief.schema';
import { AppError } from '../utils/app-error';

export type AiServicePort = AiAnalyzer;

export interface AuthContext {
  supabase?: SupabaseClient;
  userId?: string;
}

/**
 * Orchestrates the Round 2 brief generation and persistence workflows.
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

    if (!this.aiService) {
      throw new AppError(
        503,
        'AI_SERVICE_NOT_CONNECTED',
        'AI requirement analysis module is not connected yet. Complete the AI integration step to enable /api/briefs/analyze.'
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
      });
    }

    if (!input.save || !auth?.supabase || !auth?.userId) {
      return {
        analysis,
        ...(intelligence ? { intelligence } : {}),
        saved: false,
      };
    }

    const targetProjectId =
      input.projectId ??
      (
        await projectRepository.createProject(auth.supabase, auth.userId, {
          name: input.projectTitle ?? analysis.title,
          clientName: input.clientName,
          projectType: input.projectType,
        })
      ).id;

    const savedBrief = await briefRepository.createBriefWithChildren(
      auth.supabase,
      auth.userId,
      {
        projectId: targetProjectId,
        rawRequest: input.rawRequest,
        structuredBrief: {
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
        },
      }
    );

    return {
      analysis,
      ...(intelligence ? { intelligence } : {}),
      saved: true,
      projectId: targetProjectId,
      briefId: savedBrief.id,
      brief: savedBrief,
    };
  }

  listBriefs(supabase: SupabaseClient, query: ListBriefsQuery) {
    return briefRepository.listBriefs(supabase, query);
  }

  getBriefById(supabase: SupabaseClient, briefId: string) {
    return briefRepository.getBriefById(supabase, briefId);
  }

  createBrief(supabase: SupabaseClient, userId: string, input: CreateBriefInput) {
    return briefRepository.createBriefWithChildren(supabase, userId, input);
  }

  updateBrief(supabase: SupabaseClient, briefId: string, input: UpdateBriefInput) {
    return briefRepository.updateBrief(supabase, briefId, input);
  }
}

function isDetailedAiAnalyzer(service: AiAnalyzer): service is DetailedAiAnalyzer {
  return (
    'analyzeWithIntelligence' in service &&
    typeof (service as DetailedAiAnalyzer).analyzeWithIntelligence === 'function'
  );
}

export const briefService = new BriefService();
