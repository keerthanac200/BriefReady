import type {
  AnalysisResult,
  ClarificationQuestion,
  DeliverableItem,
  RequirementItem,
  TechRecommendation,
} from '@/types/brief';

export function formatRequirementsSection(
  title: string,
  items: RequirementItem[]
): string {
  if (items.length === 0) return `## ${title}\n- None identified`;
  const lines = items.map(
    (item) =>
      `- **${item.title}** (${item.tag}): ${item.description}${
        item.supportingQuote ? ` — _"${item.supportingQuote}"_` : ''
      }`
  );
  return `## ${title}\n${lines.join('\n')}`;
}

export function formatDeliverablesMarkdown(deliverables: DeliverableItem[]): string {
  if (deliverables.length === 0) return '## Deliverables Checklist\n- No deliverables listed';
  const lines = deliverables.map(
    (item) => `- [${item.completed ? 'x' : ' '}] ${item.title} (${item.phase} · ${item.effort})`
  );
  return `## Deliverables Checklist\n${lines.join('\n')}`;
}

export function formatQuestionsMarkdown(questions: ClarificationQuestion[]): string {
  if (questions.length === 0) return '## Client Clarification Questions\n- No open questions';
  const lines = questions.map(
    (q, idx) =>
      `${idx + 1}. **[${q.priority.toUpperCase()} · ${q.topic}]** ${q.question}${
        q.resolved ? ' _(Resolved)_' : ''
      }`
  );
  return `## Client Clarification Questions\n${lines.join('\n')}`;
}

export function formatTechStackMarkdown(items: TechRecommendation[]): string {
  if (items.length === 0) return '## Recommended Tools & Technologies\n- None specified';
  const lines = items.map(
    (item) =>
      `- **${item.layer} — ${item.tool}**: ${item.reason} (Alternatives: ${item.alternatives.join(', ')})`
  );
  return `## Recommended Tools & Technologies\n${lines.join('\n')}`;
}

export function formatCompleteBrief(analysis: AnalysisResult): string {
  const { brief } = analysis;
  return [
    `# ${brief.projectTitle}`,
    '',
    '## Executive Summary',
    brief.executiveSummary,
    '',
    '## Scope & Architecture Overview',
    brief.scopeOverview,
    '',
    '## Timeline & Budget Notes',
    brief.timelineAndBudget,
    '',
    formatRequirementsSection('Confirmed Requirements', analysis.confirmedRequirements),
    '',
    formatRequirementsSection('Unclear Requirements', analysis.unclearRequirements),
    '',
    formatRequirementsSection('Missing Information', analysis.missingInformation),
    '',
    formatDeliverablesMarkdown(analysis.deliverables),
    '',
    formatQuestionsMarkdown(analysis.clarificationQuestions),
    '',
    formatTechStackMarkdown(analysis.techRecommendations),
    '',
    '## Recommended Next Steps',
    brief.nextSteps,
  ].join('\n');
}
