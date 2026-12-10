import { buildMockAnalysis } from '@/data/mockAnalysis';
import type { AnalysisResult, AnalyzeRequestPayload } from '@/types/brief';

/**
 * Frontend analysis service boundary.
 *
 * Currently returns structured mock preview data so the UI can be tested
 * end-to-end without backend dependencies or API keys.
 *
 * When the backend endpoint is ready, replace the mock return with:
 *   const payload: AnalyzeRequestPayload = { requestText: rawRequest, sampleId };
 *   const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/api/analyze`, {
 *     method: 'POST',
 *     headers: { 'Content-Type': 'application/json' },
 *     body: JSON.stringify(payload),
 *   });
 *   if (!response.ok) throw new Error('Failed to analyze project request');
 *   const json = (await response.json()) as AnalyzeApiResponse;
 *   return json.data;
 */
export async function analyzeProjectRequest(
  rawRequest: string,
  sampleId: string | null
): Promise<AnalysisResult> {
  const payload: AnalyzeRequestPayload = {
    requestText: rawRequest.trim(),
    sampleId,
  };

  // Simulate async response latency so loading states remain testable
  await new Promise((resolve) => setTimeout(resolve, 900));

  return buildMockAnalysis(payload.requestText, payload.sampleId ?? null);
}
