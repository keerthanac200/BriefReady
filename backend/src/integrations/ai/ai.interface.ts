import type { BriefAnalysis } from '@briefready/ai';
import { z } from 'zod';
import { structuredBriefPayloadSchema } from '../../schemas/brief.schema';
import type { AiAnalysisInput, AiAnalysisResult } from '../../types/ai-contract.types';

/**
 * Runtime Zod guard verifying Honnushree's AI module returns the agreed BriefReady contract.
 */
export const aiAnalysisResultSchema = structuredBriefPayloadSchema.extend({
  modelMetadata: z
    .object({
      provider: z.string().min(1),
      model: z.string().min(1).optional(),
      processedAt: z.string().min(1),
    })
    .optional(),
});

/**
 * Backend boundary contract implemented by any AI integration adapter (HTTP or in-process).
 */
export interface AiAnalyzer {
  analyzeRequest(input: AiAnalysisInput): Promise<AiAnalysisResult>;
}

/**
 * Extended adapter interface that also exposes the full BriefAnalysis intelligence payload
 * (verified quotes, contradictions, vagueness flags, clarity score, and toolkit suggestions).
 */
export interface DetailedAiAnalyzer extends AiAnalyzer {
  analyzeWithIntelligence(input: AiAnalysisInput): Promise<{
    analysis: AiAnalysisResult;
    intelligence: BriefAnalysis;
  }>;
}
