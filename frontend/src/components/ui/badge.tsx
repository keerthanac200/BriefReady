import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        teal: 'border-teal-200/80 bg-teal-50 text-teal-800',
        navy: 'border-slate-200 bg-[#101B35]/5 text-[#101B35]',
        confirmed: 'border-emerald-200/80 bg-emerald-50 text-emerald-800',
        unclear: 'border-amber-200/90 bg-amber-50 text-amber-800',
        missing: 'border-rose-200/90 bg-rose-50 text-rose-800',
        secondary: 'border-transparent bg-slate-100 text-slate-700',
        outline: 'border-slate-200 bg-white text-slate-600',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
