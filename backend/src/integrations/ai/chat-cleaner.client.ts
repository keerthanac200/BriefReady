import {
  buildBriefInputFromChatExtraction,
  createMessyChatCleanerService,
  verifyQuoteAgainstSource,
  type ConversationSourceType,
  type IMessyChatCleanerService,
  type MessyChatExtraction,
  type VerifiedChatEvidence,
} from '@briefready/ai';
import { env } from '../../config/env';
import {
  type CleanChatInput,
  cleanedChatResultSchema,
  type CleanedChatResult,
} from '../../schemas/chat-cleaner.schema';
import { AppError } from '../../utils/app-error';
import { mapSerializedAiErrorToAppError } from './ai-error.mapper';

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
      throw mapSerializedAiErrorToAppError(response.error);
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
      ...(req.demotedFromConfirmed !== undefined
        ? { demotedFromConfirmed: req.demotedFromConfirmed }
        : {}),
      ...selectVerifiedEvidence(req.evidence, true),
    }));

  const technicalRequirements: CleanedChatResult['projectRequirements'] =
    extraction.technicalRequirements.map((tech) => ({
      title: clampText(tech.title, 2, 200, 'Technical requirement'),
      description: clampText(tech.specification, 2, 2000, 'Technical requirement specification'),
      category: 'technical',
      priority: tech.certainty === 'confirmed' ? 'high' : 'medium',
      status: tech.certainty === 'confirmed' ? 'explicit' : 'assumption',
      ...(tech.demotedFromConfirmed !== undefined
        ? { demotedFromConfirmed: tech.demotedFromConfirmed }
        : {}),
      ...selectVerifiedEvidence(tech.evidence, true),
    }));

  const mappedConstraints: CleanedChatResult['constraints'] = extraction.constraints.map((c) => ({
    type: mapConstraintType(c.type),
    description: clampText(c.constraint, 2, 1000, 'Project constraint'),
    ...selectVerifiedEvidence(c.evidence, false),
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
        ...selectVerifiedEvidence(budget.evidence, false),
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
      ...selectVerifiedEvidence(del.evidence, false),
    })),
    deadlines: extraction.deadlines.map((dl) => {
      const supersedesNote = dl.supersedesNote?.trim().slice(0, 500);
      return {
        item: clampText(dl.label, 2, 300, 'Project milestone'),
        dateOrTimeframe: clampText(dl.dateOrTimeframe, 1, 200, 'Mentioned timeframe'),
        isHardDeadline: dl.status === 'active',
        status: dl.status,
        ...(supersedesNote ? { supersedesNote } : {}),
        ...selectVerifiedEvidence(dl.evidence, true, true),
      };
    }),
    clientExpectations: extraction.clientExpectations.map((exp) => ({
      expectation: clampText(exp.expectation, 2, 1000, 'Client expectation'),
      category: mapExpectationCategory(exp.category),
      isExplicit: exp.certainty === 'explicit',
      ...selectVerifiedEvidence(exp.evidence, false),
    })),
    constraints: mappedConstraints,
    irrelevantMessages: extraction.irrelevantMessages.map((msg) => {
      const speaker = extractVerifiedIrrelevantSpeaker(input.rawConversation, msg);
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
        selectContradictionStatementText(c.statementA),
        2,
        500,
        'Initial requirement statement'
      ),
      statementB: clampText(
        selectContradictionStatementText(c.statementB),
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
    verifiedQuoteRate: extraction.meta.verifiedQuoteRate,
    unverifiedClaimWarnings: extraction.unverifiedClaimWarnings,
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

function hasUsableQuote(entry: VerifiedChatEvidence): boolean {
  return entry.quoteVerified === true && entry.quote.trim().length > 0;
}

function hasUsableSpeaker(entry: VerifiedChatEvidence): boolean {
  return (
    entry.quoteVerified === true &&
    typeof entry.speaker === 'string' &&
    entry.speaker.trim().length > 0
  );
}

function pickVerifiedEvidenceEntry(
  evidence: VerifiedChatEvidence[],
  includeSpeaker: boolean
): VerifiedChatEvidence | undefined {
  const verified = evidence.filter((entry) => entry.quoteVerified === true);
  if (verified.length === 0) {
    return undefined;
  }

  if (includeSpeaker) {
    return (
      verified.find((entry) => hasUsableQuote(entry) && hasUsableSpeaker(entry)) ??
      verified.find(hasUsableQuote) ??
      verified.find(hasUsableSpeaker)
    );
  }

  return verified.find(hasUsableQuote);
}

export function selectVerifiedEvidence(
  evidence: VerifiedChatEvidence[],
  includeSpeaker: boolean,
  includeSupportingMeta = false
): { speaker?: string; sourceQuote?: string; messageRef?: string; contextNote?: string } {
  const selected = pickVerifiedEvidenceEntry(evidence, includeSpeaker);
  if (!selected) {
    return {};
  }

  const scoped = [selected];
  const messageRef = includeSupportingMeta ? selected.messageRef?.trim().slice(0, 120) : undefined;
  const contextNote = includeSupportingMeta ? selected.contextNote?.trim().slice(0, 500) : undefined;

  return {
    ...(includeSpeaker ? optionalSpeaker(scoped) : {}),
    ...optionalQuote(scoped),
    ...(messageRef ? { messageRef } : {}),
    ...(contextNote ? { contextNote } : {}),
  };
}

/**
 * Verifies an irrelevant message's snippet and confirms its attributed speaker is tied
 * directly to the header/sender prefix of that exact verified message (not merely elsewhere in the transcript).
 */
export function extractVerifiedIrrelevantSpeaker(
  rawConversation: string,
  msg: MessyChatExtraction['irrelevantMessages'][number]
): string | undefined {
  const candidateSpeaker = msg.speaker?.trim().slice(0, 120);
  if (!candidateSpeaker || !rawConversation) {
    return undefined;
  }

  const snippetMatch = verifyQuoteAgainstSource(rawConversation, msg.snippet);
  if (
    !snippetMatch.quoteVerified ||
    snippetMatch.startIndex === null ||
    snippetMatch.endIndex === null
  ) {
    return undefined;
  }

  const lineStart = rawConversation.lastIndexOf('\n', Math.max(0, snippetMatch.startIndex - 1)) + 1;
  const sameLinePrefix = rawConversation.slice(lineStart, snippetMatch.startIndex);

  if (sameLinePrefix.trim().length > 0) {
    // Strip only trailing attribution delimiter (preserve timestamps like 09:23 in the prefix)
    const attributionRegion = sameLinePrefix.replace(/[:\-–—]\s*$/, '');
    return verifyQuoteAgainstSource(attributionRegion, candidateSpeaker).quoteVerified
      ? candidateSpeaker
      : undefined;
  }

  // If the matched snippet itself includes the leading speaker prefix on that line (e.g. "Priya: Good morning"),
  // inspect only the prefix up to its delimiter.
  const matchedSegment = rawConversation.slice(snippetMatch.startIndex, snippetMatch.endIndex);
  const inlineLineEnd = matchedSegment.indexOf('\n');
  const firstMatchedLine = inlineLineEnd === -1 ? matchedSegment : matchedSegment.slice(0, inlineLineEnd);
  const inlineColon = firstMatchedLine.indexOf(':');
  if (inlineColon !== -1) {
    const inlinePrefix = firstMatchedLine.slice(0, inlineColon);
    if (verifyQuoteAgainstSource(inlinePrefix, candidateSpeaker).quoteVerified) {
      return candidateSpeaker;
    }
  }

  // Allow a header-only immediately preceding line (e.g. "[12/10] Priya:\nGood morning" or "From: Marcus\n...")
  if (lineStart > 1) {
    const prevLineEnd = lineStart - 1;
    const prevLineStart = rawConversation.lastIndexOf('\n', Math.max(0, prevLineEnd - 1)) + 1;
    const prevLine = rawConversation.slice(prevLineStart, prevLineEnd).trim();
    const isHeaderOnlyLine =
      prevLine.endsWith(':') || /^(from|sender|author)\s*:/i.test(prevLine);
    if (isHeaderOnlyLine && verifyQuoteAgainstSource(prevLine, candidateSpeaker).quoteVerified) {
      return candidateSpeaker;
    }
  }

  return undefined;
}

function optionalQuote(evidence: VerifiedChatEvidence[]): { sourceQuote?: string } {
  const quote = evidence
    .find(hasUsableQuote)
    ?.quote.trim()
    .slice(0, 500);
  return quote ? { sourceQuote: quote } : {};
}

export function optionalSpeaker(evidence: VerifiedChatEvidence[]): { speaker?: string } {
  const speaker = evidence
    .find(hasUsableSpeaker)
    ?.speaker?.trim()
    .slice(0, 120);
  return speaker ? { speaker } : {};
}

function selectContradictionStatementText(
  statement: MessyChatExtraction['contradictoryRequirements'][number]['statementA']
): string {
  if (statement.quoteVerified === true && statement.quote.trim().length > 0) {
    return statement.quote;
  }
  return statement.interpretation;
}

function clampText(value: string, minLen: number, maxLen: number, fallback: string): string {
  const trimmed = value.trim();
  if (trimmed.length < minLen) {
    return fallback.slice(0, maxLen);
  }
  return trimmed.slice(0, maxLen);
}
