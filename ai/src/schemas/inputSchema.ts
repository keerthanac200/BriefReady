import { z } from "zod";

/**
 * Optional context provided alongside a raw client request.
 */
export const ProjectContextSchema = z.object({
  domain: z.string().trim().min(1).max(120).optional(),
  clientName: z.string().trim().min(1).max(120).optional(),
  requesterRole: z.string().trim().min(1).max(120).optional(),
  projectTitle: z.string().trim().min(1).max(120).optional(),
});

/**
 * Optional follow-up clarification answer supplied during iterative brief refinement.
 */
export const ClarificationAnswerSchema = z.object({
  questionId: z.string().trim().min(1).max(40),
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().min(1).max(2000),
});

/**
 * Optional voice transcription metadata when rawRequest originates from speech-to-text.
 */
export const VoiceMetadataSchema = z.object({
  wasTranscriptEdited: z.boolean().optional(),
  language: z.string().trim().min(2).max(20).optional(),
  durationSeconds: z.number().nonnegative().max(7200).optional(),
});

export const BriefInputSourceSchema = z.enum([
  "text",
  "voice_transcript",
  "cleaned_chat",
]);

/**
 * Validated input schema accepted by BriefAnalysisService.analyze().
 */
export const AnalyzeBriefInputSchema = z.object({
  rawRequest: z
    .string({ required_error: "rawRequest is required." })
    .trim()
    .min(10, "Client request must be at least 10 characters long.")
    .max(15000, "Client request must not exceed 15,000 characters."),
  projectContext: ProjectContextSchema.optional(),
  clarificationAnswers: z.array(ClarificationAnswerSchema).max(50).optional(),
  inputSource: BriefInputSourceSchema.optional(),
  voiceMetadata: VoiceMetadataSchema.optional(),
});

export type ValidatedAnalyzeBriefInput = z.infer<typeof AnalyzeBriefInputSchema>;
