import { FileCheck2, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f1e3d] text-white shadow-xs">
            <FileCheck2 className="h-5 w-5 text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-[#0f1e3d]">
                Brief<span className="text-teal-600">Ready</span>
              </span>
              <Badge variant="teal" className="hidden sm:inline-flex">
                <Sparkles className="h-3 w-3" />
                Requirement Intelligence
              </Badge>
            </div>
            <p className="hidden text-xs text-slate-500 sm:block">
              AI-powered client discovery &amp; project brief workspace
            </p>
          </div>
        </div>

        <Badge variant="navy" className="font-medium">
          Step 1 of 2: Request Intake
        </Badge>
      </div>
    </header>
  );
}
