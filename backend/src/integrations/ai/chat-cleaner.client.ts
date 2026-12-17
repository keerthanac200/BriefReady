import {
  buildBriefInputFromChatExtraction,
  createMessyChatCleanerService,
  type ConversationSourceType,
  type IMessyChatCleanerService,
  type MessyChatExtraction,
  type SerializedAIError,
  type VerifiedChatEvidence,
} from '@briefready/ai';
import { env } from '../../config/env';
import {
  type CleanChatInput,
  cleanedChatResultSchema,
  type CleanedChatResult,
} from '../../schemas/chat-cleaner.schema';
import { AppError } from '../../utils/app-error';

export interface ChatCleanerAnalyzer {
  cleanConversation(input: CleanChatInput): Promise<CleanedChatResult>;
}

/**
 * In-process adapter delegating Messy Chat Cleaner extraction to `@briefready/ai`
 * (`createMessyChatCleanerService`) while preserving the backend `CleanedChatResult` contract.
 */
export class GeminiChatCleanerClient implements ChatCleanerAnalyzer {
  private readonly service: IMessyChatCleanerService;

  constructor(options: {
    apiKey: string;
    model?: string;
    timeoutMs?: number;
    maxRetries?: number;
    service?: IMessyChatCleanerService;
  }) {
    this.service =
      options.service ??
      createMessyChatCleanerService({
        apiKey: options.apiKey,
        model: options.model,
        timeoutMs: options.timeoutMs,
        maxRetries: options.maxRetries,
      });
  }

  async cleanConversation(input: CleanChatInput): Promise<CleanedChatResult> {
    const projectContext = buildProjectContext(input);

    const response = await this.service.cleanConversation({
      rawConversation: input.rawConversation,
      sourceType: mapToAiSourceType(input.sourceType),
      ...(projectContext ? { projectContext } : {}),
    });

    if (!response.success) {
      throw mapAiErrorToAppError(response.error);
    }

    const mapped = mapMessyChatExtractionToContract(response.data, input);
    const validated = cleanedChatResultSchema.safeParse(mapped);
    if (!validated.success) {
      throw new AppError(
        502,
        'INVALID_AI_RESPONSE',
        'Chat cleaner AI response did not match the expected structured schema',
        {
          issues: validated.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }
      );
    }

    return validated.data;
  }
}

export function createConfiguredChatCleanerClient(): ChatCleanerAnalyzer | undefined {
  if (!env.GEMINI_API_KEY) {
    return undefined;
  }
  return new GeminiChatCleanerClient({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_CLEANER_MODEL ?? env.GEMINI_MODEL,
    timeoutMs: env.AI_TIMEOUT_MS,
  });
}

function buildProjectContext(input: CleanChatInput) {
  const domain = input.projectType?.trim().slice(0, 120) || undefined;
  const clientName = input.clientName?.trim().slice(0, 120) || undefined;
  const projectTitle = input.projectTitle?.trim().slice(0, 120) || undefined;

  if (!domain && !clientName && !projectTitle) {
    return undefined;
  }
  return { domain, clientName, projectTitle };
}

function mapToAiSourceType(sourceType: CleanChatInput['sourceType']): ConversationSourceType {
  switch (sourceType) {
    case 'whatsapp':
      return 'whatsapp';
    case 'email':
      return 'email';
    case 'slack':
    case 'chat':
      return 'slack_or_chat';
    case 'other':
    default:
      return 'unknown';
  }
}

function mapAiErrorToAppError(error: SerializedAIError): AppError {
  const details = error.details ? { issues: error.details } : undefined;
  switch (error.code) {
    case 'TIMEOUT':
      return new AppError(504, 'AI_SERVICE_TIMEOUT', error.message, details);
    case 'RATE_LIMITED':
      return new AppError(429, 'AI_RATE_LIMITED', error.message, details);
    case 'SCHEMA_VALIDATION_FAILED':
      return new AppError(502, 'INVALID_AI_RESPONSE', error.message, details);
    case 'INVALID_INPUT':
      return new AppError(400, 'VALIDATION_ERROR', error.message, details);
    case 'MISSING_CONFIG':
    case 'UNSAFE_ENVIRONMENT':
      return new AppError(503, 'AI_CONFIGURATION_ERROR', error.message, details);
    case 'PROVIDER_ERROR':
    default:
      return new AppError(error.statusCodeHint || 502, 'AI_SERVICE_ERROR', error.message, details);
  }
}

export function mapMessyChatExtractionToContract(
  extraction: MessyChatExtraction,
  input: CleanChatInput
): CleanedChatResult {
  const functionalRequirements: CleanedChatResult['projectRequirements'] =
    extraction.projectRequirements.map((req) => ({
      title: clampText(req.title, 2, 200, 'Project requirement'),
      description: clampText(req.description, 2, 2000, 'Extracted project requirement'),
      category: 'functional',
      priority: req.priority,
      status: req.certainty === 'confirmed' ? 'explicit' : 'assumption',
      ...optionalSpeaker(req.evidence),
      ...optionalQuote(req.evidence),
    }));

  const technicalRequirements: CleanedChatResult['projectRequirements'] =
    extraction.technicalRequirements.map((tech) => ({
      title: clampText(tech.title, 2, 200, 'Technical requirement'),
      description: clampText(tech.specification, 2, 2000, 'Technical requirement specification'),
      category: 'technical',
      priority: tech.certainty === 'confirmed' ? 'high' : 'medium',
      status: tech.certainty === 'confirmed' ? 'explicit' : 'assumption',
      ...optionalSpeaker(tech.evidence),
      ...optionalQuote(tech.evidence),
    }));

  const mappedConstraints: CleanedChatResult['constraints'] = extraction.constraints.map((c) => ({
    type: mapConstraintType(c.type),
    description: clampText(c.constraint, 2, 1000, 'Project constraint'),
    ...optionalQuote(c.evidence),
  }));

  const existingBudgetTexts = new Set(
    mappedConstraints
      .filter((c) => c.type === 'budget')
      .map((c) => c.description.toLowerCase())
  );

  for (const budget of extraction.budgetInformation) {
    const desc = clampText(budget.statement, 2, 1000, 'Budget constraint');
    if (!existingBudgetTexts.has(desc.toLowerCase())) {
      mappedConstraints.push({
        type: 'budget',
        description: desc,
        ...optionalQuote(budget.evidence),
      });
      existingBudgetTexts.add(desc.toLowerCase());
    }
  }

  const projectContext = buildProjectContext(input);
  const generatedBrief = buildBriefInputFromChatExtraction(extraction, {
    ...(projectContext ? { projectContext } : {}),
  });

  return {
    sourceType: input.sourceType,
    projectRequirements: [...functionalRequirements, ...technicalRequirements],
    deliverables: extraction.deliverables.map((del) => ({
      title: clampText(del.title, 2, 200, 'Project deliverable'),
      description: clampText(del.description, 2, 2000, 'Extracted project deliverable'),
      basis: del.basis === 'confirmed' ? 'explicit' : 'inferred_needs_confirmation',
      ...optionalQuote(del.evidence),
    })),
    deadlines: extraction.deadlines.map((dl) => ({
      item: clampText(dl.label, 2, 300, 'Project milestone'),
      dateOrTimeframe: clampText(dl.dateOrTimeframe, 1, 200, 'Mentioned timeframe'),
      isHardDeadline: dl.status === 'active',
      ...optionalSpeaker(dl.evidence),
      ...optionalQuote(dl.evidence),
    })),
    clientExpectations: extraction.clientExpectations.map((exp) => ({
      expectation: clampText(exp.expectation, 2, 1000, 'Client expectation'),
      category: mapExpectationCategory(exp.category),
      isExplicit: exp.certainty === 'explicit',
      ...optionalQuote(exp.evidence),
    })),
    constraints: mappedConstraints,
    irrelevantMessages: extraction.irrelevantMessages.map((msg) => {
      const speaker = msg.speaker?.trim().slice(0, 120);
      return {
        message: clampText(msg.snippet, 1, 1000, 'Irrelevant message'),
        reason: clampText(msg.reason, 2, 300, 'Off-topic message'),
        ...(speaker ? { speaker } : {}),
      };
    }),
    missingInformation: extraction.missingInformation.map((info) => ({
      topic: clampText(info.topic, 2, 200, 'Missing requirement details'),
      impact: info.impact,
      whyItMatters: clampText(info.whyItMatters, 2, 1000, 'Needed to finalize project scope'),
    })),
    clarificationQuestions: extraction.clarificationQuestions.map((q) => ({
      question: clampText(q.question, 5, 500, 'Please clarify this project requirement?'),
      targetAudience: 'client',
      priority: q.priority,
      whyAsking: clampText(q.whyAsking, 2, 500, 'Needed to resolve conversation ambiguity'),
    })),
    contradictions: extraction.contradictoryRequirements.map((c) => ({
      summary: clampText(c.summary, 2, 500, 'Conflicting requirement statements'),
      statementA: clampText(
        c.statementA.quote || c.statementA.interpretation,
        2,
        500,
        'Initial requirement statement'
      ),
      statementB: clampText(
        c.statementB.quote || c.statementB.interpretation,
        2,
        500,
        'Conflicting requirement statement'
      ),
      resolutionNeeded: clampText(
        c.resolutionNeeded,
        2,
        500,
        'Confirm final preference with client'
      ),
    })),
    cleanedBriefInput: clampText(
      generatedBrief.rawRequest,
      10,
      25000,
      'Cleaned conversation summary pending client clarification.'
    ),
    modelMetadata: {
      provider: 'google-gemini',
      model: extraction.meta.modelUsed,
      processedAt: extraction.meta.extractedAt,
    },
  };
}

function mapConstraintType(
  type: MessyChatExtraction['constraints'][number]['type']
): CleanedChatResult['constraints'][number]['type'] {
  switch (type) {
    case 'budget':
      return 'budget';
    case 'timeline':
      return 'timeline';
    case 'technical':
      return 'technical';
    case 'legal_compliance':
      return 'legal';
    case 'operational':
      return 'resource';
    case 'scope_exclusion':
    default:
      return 'other';
  }
}

function mapExpectationCategory(
  category: MessyChatExtraction['clientExpectations'][number]['category']
): CleanedChatResult['clientExpectations'][number]['category'] {
  switch (category) {
    case 'quality':
      return 'quality';
    case 'ux':
      return 'ux';
    case 'communication':
      return 'communication';
    case 'business_outcome':
    case 'other':
    default:
      return 'other';
  }
}

function optionalQuote(evidence: VerifiedChatEvidence[]): { sourceQuote?: string } {
  const quote = evidence.find((e) => e.quote.trim().length > 0)?.quote.trim().slice(0, 500);
  return quote ? { sourceQuote: quote } : {};
}

function optionalSpeaker(evidence: VerifiedChatEvidence[]): { speaker?: string } {
  const speaker = evidence
    .find((e) => typeof e.speaker === 'string' && e.speaker.trim().length > 0)
    ?.speaker?.trim()
    .slice(0, 120);
  return speaker ? { speaker } : {};
}

function clampText(value: string, minLen: number, maxLen: number, fallback: string): string {
  const trimmed = value.trim();
  if (trimmed.length < minLen) {
    return fallback.slice(0, maxLen);
  }
  return trimmed.slice(0, maxLen);
}
