import { jsPDF } from 'jspdf';
import type { AnalysisResult, RequirementItem } from '@/types/brief';

type Color = [number, number, number];

const NAVY: Color = [16, 27, 53];
const TEAL: Color = [13, 148, 136];
const BODY: Color = [51, 65, 85];
const MUTED: Color = [100, 116, 139];

// A4 page, measured in millimetres
const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 18;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM = PAGE_HEIGHT - 20;

interface TextOptions {
  size?: number;
  style?: 'normal' | 'bold' | 'italic';
  color?: Color;
  indent?: number;
  gap?: number;
}

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function exportBriefPdf(analysis: AnalysisResult) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = MARGIN;
  let hasUnsupportedCharacters = false;

  // The built-in PDF font cannot draw every character, so replace the ones it can't
  const clean = (value: string) =>
    value
      .normalize('NFC')
      .replace(/\r/g, '')
      .replace(/[\u200B-\u200D\uFE0F\uFEFF]/g, '')
      .replace(/[\u00A0\u2000-\u200A\u202F\t]/g, ' ')
      .replace(/₹\s*/g, 'Rs. ')
      .replace(/€\s*/g, 'EUR ')
      .replace(/[‘’‚‛]/g, "'")
      .replace(/[“”„]/g, '"')
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/…/g, '...')
      .replace(/•/g, '-')
      .replace(/→/g, '->')
      .replace(/≤/g, '<=')
      .replace(/≥/g, '>=')
      .replace(/™/g, '(TM)')
      .replace(/[^\n\x20-\x7E\xA1-\xFF]/gu, () => {
        hasUnsupportedCharacters = true;
        return '?';
      });

  const ensureSpace = (height: number) => {
    if (y + height > BOTTOM) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const write = (text: string, options: TextOptions = {}) => {
    const { size = 10, style = 'normal', color = BODY, indent = 0, gap = 1.5 } = options;
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(...color);

    const lines: string[] = doc.splitTextToSize(clean(text), CONTENT_WIDTH - indent);
    const lineHeight = size * 0.3528 * 1.4;

    // Writing line by line lets long text continue onto the next page
    for (const line of lines) {
      ensureSpace(lineHeight);
      doc.text(line, MARGIN + indent, y, { baseline: 'top' });
      y += lineHeight;
    }
    y += gap;
  };

  const heading = (title: string) => {
    ensureSpace(28); // keeps a heading from being left alone at the page bottom
    y += 4;
    write(title, { size: 13, style: 'bold', color: NAVY, gap: 1 });
    doc.setDrawColor(...TEAL);
    doc.setLineWidth(0.6);
    doc.line(MARGIN, y, MARGIN + CONTENT_WIDTH, y);
    y += 4;
  };

  const itemTitle = (title: string) => {
    ensureSpace(18);
    write(title, { size: 10.5, style: 'bold', color: NAVY, gap: 0.5 });
  };

  const paragraph = (text: string) => {
    if (text.trim()) write(text, { gap: 2 });
    else write('Not provided.', { style: 'italic', color: MUTED });
  };

  const detail = (text: string) => write(text, { size: 9, color: MUTED, indent: 4, gap: 0.5 });

  const requirements = (title: string, items: RequirementItem[], emptyMessage: string) => {
    heading(title);
    if (items.length === 0) paragraph(emptyMessage);
    items.forEach((item, index) => {
      itemTitle(`${index + 1}. ${item.title}`);
      write(item.description, { indent: 4, gap: 0.5 });
      if (item.tag) detail(`Tag: ${item.tag}`);
      if (item.impact) detail(`Impact: ${capitalize(item.impact)}`);
      if (item.reason) detail(`Reason: ${item.reason}`);
      if (item.supportingQuote) detail(`Client quote: "${item.supportingQuote}"`);
      y += 2.5;
    });
  };

  const { brief } = analysis;

  // Title block
  write('BriefReady | Project Brief', { size: 9, style: 'bold', color: TEAL });
  write(brief.projectTitle || 'Untitled Project', { size: 20, style: 'bold', color: NAVY });
  write(`Source: ${analysis.sourceLabel}  |  Generated: ${analysis.analyzedAt}`, {
    size: 9,
    color: MUTED,
  });
  const score =
    analysis.confidenceScore === null ? 'N/A' : `${analysis.confidenceScore}%`;
  write(`Clarity score: ${score}`, { size: 9, color: MUTED });

  if (analysis.isMockPreview) {
    write('SAMPLE / MOCK PREVIEW - not live AI output', {
      size: 10,
      style: 'bold',
      color: [180, 83, 9],
    });
  } else {
    if (analysis.modelUsed) {
      write(`Model: ${analysis.modelUsed}`, { size: 9, color: MUTED });
    }
    if (analysis.verifiedQuoteRate !== undefined) {
      write(`Verified quotes: ${Math.round(analysis.verifiedQuoteRate * 100)}%`, {
        size: 9,
        color: MUTED,
      });
    }
    if (analysis.unverifiedWarningsCount) {
      write(`Unverified quote warnings: ${analysis.unverifiedWarningsCount}`, {
        size: 9,
        color: MUTED,
      });
    }
  }

  heading('Executive Summary');
  paragraph(brief.executiveSummary);

  heading('Scope & Architecture Overview');
  paragraph(brief.scopeOverview);

  heading('Timeline & Budget Notes');
  paragraph(brief.timelineAndBudget);

  heading('Original Client Request');
  paragraph(analysis.originalRequest);

  if (analysis.highlights.length > 0) {
    heading('Highlighted Notes');
    analysis.highlights.forEach((item) => {
      itemTitle(`${item.label} (${capitalize(item.category)})`);
      detail(`Quote: "${item.quote}"`);
      detail(item.note);
      y += 2.5;
    });
  }

  requirements(
    'Confirmed Requirements',
    analysis.confirmedRequirements,
    'No confirmed requirements could be extracted from this request.'
  );
  requirements(
    'Unclear Requirements',
    analysis.unclearRequirements,
    'No unclear requirements flagged.'
  );
  requirements(
    'Missing Information',
    analysis.missingInformation,
    'No critical information gaps detected.'
  );

  heading('Vagueness & Contradictions');
  if (analysis.vaguenessIndicators.length === 0) paragraph('None identified.');
  analysis.vaguenessIndicators.forEach((item) => {
    itemTitle(`"${item.phrase}"`);
    detail(`${capitalize(item.type)} | Severity: ${capitalize(item.severity)}`);
    detail(item.explanation);
    detail(`Recommendation: ${item.recommendation}`);
    y += 2.5;
  });

  heading('Deliverables Checklist');
  if (analysis.deliverables.length === 0) paragraph('No deliverables listed.');
  analysis.deliverables.forEach((item) => {
    write(
      `${item.completed ? '[x]' : '[ ]'} ${item.title} (${item.phase} | Effort: ${item.effort})`
    );
  });

  heading('Client Clarification Questions');
  if (analysis.clarificationQuestions.length === 0) paragraph('No open questions.');
  analysis.clarificationQuestions.forEach((item, index) => {
    itemTitle(`${index + 1}. ${item.question}`);
    detail(
      `Topic: ${item.topic} | Priority: ${capitalize(item.priority)} | ${
        item.resolved ? 'Resolved' : 'Open'
      }`
    );
    detail(item.rationale);
    y += 2.5;
  });

  heading('Recommended Tools & Technologies');
  if (analysis.techRecommendations.length === 0) paragraph('None specified.');
  analysis.techRecommendations.forEach((item) => {
    itemTitle(`${item.layer}: ${item.tool}`);
    detail(item.reason);
    if (item.alternatives.length > 0) {
      detail(`Alternatives: ${item.alternatives.join(', ')}`);
    }
    y += 2.5;
  });

  heading('Recommended Next Steps');
  paragraph(brief.nextSteps);

  // Page numbers are added last, once the total number of pages is known
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text('BriefReady', MARGIN, PAGE_HEIGHT - 10);
    doc.text(`Page ${page} of ${totalPages}`, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 10, {
      align: 'right',
    });
  }

  const fileName =
    brief.projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 60)
      .replace(/^-+|-+$/g, '') || 'briefready';
  doc.save(`${fileName}-brief.pdf`);

  return { hasUnsupportedCharacters };
}