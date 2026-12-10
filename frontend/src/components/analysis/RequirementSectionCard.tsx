import type { LucideIcon } from 'lucide-react';
import { Quote } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { formatRequirementsSection } from '@/lib/formatBrief';
import { cn } from '@/lib/utils';
import type { RequirementCategory, RequirementItem } from '@/types/brief';

interface RequirementSectionCardProps {
  id: string;
  title: string;
  description: string;
  category: RequirementCategory;
  icon: LucideIcon;
  items: RequirementItem[];
  emptyMessage: string;
}

const CATEGORY_STYLES: Record<
  RequirementCategory,
  {
    iconWrap: string;
    badgeVariant: 'confirmed' | 'unclear' | 'missing';
    borderAccent: string;
  }
> = {
  confirmed: {
    iconWrap: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
    badgeVariant: 'confirmed',
    borderAccent: 'border-l-emerald-500',
  },
  unclear: {
    iconWrap: 'bg-amber-50 text-amber-600 border-amber-200/80',
    badgeVariant: 'unclear',
    borderAccent: 'border-l-amber-500',
  },
  missing: {
    iconWrap: 'bg-rose-50 text-rose-600 border-rose-200/80',
    badgeVariant: 'missing',
    borderAccent: 'border-l-rose-500',
  },
};

export function RequirementSectionCard({
  id,
  title,
  description,
  category,
  icon: Icon,
  items,
  emptyMessage,
}: RequirementSectionCardProps) {
  const styles = CATEGORY_STYLES[category];

  return (
    <Card id={id} className="scroll-mt-24 border-slate-200/90 bg-white shadow-xs">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
                styles.iconWrap
              )}
            >
              <Icon className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base font-semibold text-[#101B35]">{title}</CardTitle>
                <Badge variant={styles.badgeVariant} className="tabular-nums">
                  {items.length}
                </Badge>
              </div>
              <CardDescription className="mt-0.5 text-xs sm:text-sm">{description}</CardDescription>
            </div>
          </div>

          <CopyButton
            text={formatRequirementsSection(title, items)}
            label="Copy Section"
            copiedLabel="Copied"
          />
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            {emptyMessage}
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className={cn(
                  'rounded-xl border border-slate-200/80 border-l-4 bg-slate-50/40 p-4 transition-colors hover:bg-white',
                  styles.borderAccent
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-semibold text-[#101B35]">
                    {item.title}
                  </h4>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline" className="text-[11px]">
                      {item.tag}
                    </Badge>
                    {item.impact && (
                      <Badge
                        variant={
                          item.impact === 'high'
                            ? 'missing'
                            : item.impact === 'medium'
                              ? 'unclear'
                              : 'secondary'
                        }
                        className="text-[11px] capitalize"
                      >
                        {item.impact} impact
                      </Badge>
                    )}
                  </div>
                </div>

                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  {item.description}
                </p>

                {item.supportingQuote && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-slate-200/70 bg-white px-3 py-2 text-xs text-slate-600">
                    <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                    <span className="italic">&ldquo;{item.supportingQuote}&rdquo;</span>
                  </div>
                )}

                {item.reason && (
                  <p className="mt-2 text-xs font-medium text-amber-800/90">
                    Why it matters: <span className="font-normal text-slate-600">{item.reason}</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
