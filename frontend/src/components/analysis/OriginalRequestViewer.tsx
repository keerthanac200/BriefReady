import { useMemo, useState } from 'react';
import { MessageSquareQuote } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { cn } from '@/lib/utils';
import type { HighlightSpan } from '@/types/brief';

interface OriginalRequestViewerProps {
  originalRequest: string;
  highlights: HighlightSpan[];
}

type FilterMode = 'all' | HighlightSpan['category'];

interface TextSegment {
  text: string;
  highlight?: HighlightSpan;
}

function buildHighlightedSegments(
  sourceText: string,
  highlights: HighlightSpan[],
  filter: FilterMode
): TextSegment[] {
  const activeHighlights =
    filter === 'all' ? highlights : highlights.filter((h) => h.category === filter);

  if (activeHighlights.length === 0) {
    return [{ text: sourceText }];
  }

  const lowerSource = sourceText.toLowerCase();
  const matches: Array<{ start: number; end: number; highlight: HighlightSpan }> = [];

  for (const hl of activeHighlights) {
    const query = hl.quote.trim().toLowerCase();
    if (!query) continue;
    const idx = lowerSource.indexOf(query);
    if (idx === -1) continue;

    const end = idx + query.length;
    const overlaps = matches.some((m) => idx < m.end && end > m.start);
    if (!overlaps) {
      matches.push({ start: idx, end, highlight: hl });
    }
  }

  matches.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const match of matches) {
    if (match.start > cursor) {
      segments.push({ text: sourceText.slice(cursor, match.start) });
    }
    segments.push({
      text: sourceText.slice(match.start, match.end),
      highlight: match.highlight,
    });
    cursor = match.end;
  }

  if (cursor < sourceText.length) {
    segments.push({ text: sourceText.slice(cursor) });
  }

  return segments;
}

const HIGHLIGHT_STYLES: Record<HighlightSpan['category'], string> = {
  confirmed: 'bg-emerald-100/80 text-emerald-950 border-b-2 border-emerald-500',
  unclear: 'bg-amber-100/80 text-amber-950 border-b-2 border-amber-500',
  vagueness: 'bg-orange-100/80 text-orange-950 border-b-2 border-dashed border-orange-500',
  contradiction: 'bg-rose-100/80 text-rose-950 border-b-2 border-rose-500',
};

const HIGHLIGHT_BADGE_PROPS: Record<
  HighlightSpan['category'],
  { variant: BadgeProps['variant']; className?: string }
> = {
  confirmed: { variant: 'confirmed' },
  unclear: { variant: 'unclear' },
  vagueness: {
    variant: 'outline',
    className: 'border-orange-200/90 bg-orange-50 text-orange-800',
  },
  contradiction: { variant: 'missing' },
};

export function OriginalRequestViewer({
  originalRequest,
  highlights,
}: OriginalRequestViewerProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(
    highlights[0]?.id ?? null
  );

  const visibleHighlights = useMemo(
    () => (filter === 'all' ? highlights : highlights.filter((h) => h.category === filter)),
    [highlights, filter]
  );

  const segments = useMemo(
    () => buildHighlightedSegments(originalRequest, highlights, filter),
    [originalRequest, highlights, filter]
  );

  const activeHighlight =
    visibleHighlights.find((h) => h.id === activeHighlightId) ?? visibleHighlights[0] ?? null;

  return (
    <Card className="border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#101B35]">
              <MessageSquareQuote className="h-4.5 w-4.5 text-teal-600" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold text-[#101B35]">
                Original Client Request
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                Supporting evidence and risk phrases highlighted inline.
              </CardDescription>
            </div>
          </div>

          <CopyButton text={originalRequest} label="Copy Text" copiedLabel="Copied" />
        </div>

        {/* Highlight Legend / Filter Pills */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All Highlights' },
              { id: 'confirmed', label: 'Confirmed' },
              { id: 'unclear', label: 'Unclear' },
              { id: 'vagueness', label: 'Vagueness' },
              { id: 'contradiction', label: 'Tension / Risk' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={cn(
                'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
                filter === tab.id
                  ? 'border-[#101B35] bg-[#101B35] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-sm leading-7 text-slate-800 whitespace-pre-wrap break-words">
          {segments.map((segment, index) => {
            if (!segment.highlight) {
              return <span key={index}>{segment.text}</span>;
            }
            const hl = segment.highlight;
            const isSelected = activeHighlight?.id === hl.id;
            return (
              <button
                key={`${hl.id}-${index}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActiveHighlightId(hl.id)}
                title={`${hl.label}: ${hl.note}`}
                className={cn(
                  'inline cursor-pointer rounded-sm px-1 py-0.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#101B35]',
                  HIGHLIGHT_STYLES[hl.category],
                  isSelected && 'ring-2 ring-[#101B35]/25'
                )}
              >
                {segment.text}
              </button>
            );
          })}
        </div>

        {/* Selected Quotation Context */}
        {activeHighlight ? (
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge
                variant={HIGHLIGHT_BADGE_PROPS[activeHighlight.category].variant}
                className={HIGHLIGHT_BADGE_PROPS[activeHighlight.category].className}
              >
                {activeHighlight.label}
              </Badge>
              <span className="text-[11px] text-slate-400">Select any highlight above to inspect</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">{activeHighlight.note}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3.5 py-3 text-xs text-slate-500">
            No highlights match this filter category. Switch to &ldquo;All Highlights&rdquo; to view all annotations.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
