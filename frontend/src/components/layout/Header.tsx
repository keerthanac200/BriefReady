
import { useEffect, useState } from 'react';
import {
  FileCheck2,
  LayoutDashboard,
  PenLine,
  Plus,
  LogIn,
  LogOut,
} from 'lucide-react';

import { AuthDialog } from '@/components/auth/AuthDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { formatCompleteBrief } from '@/lib/formatBrief';
import {
  getCurrentSession,
  listenToAuthChanges,
  signOutUser,
} from '@/services/authService';
import { cn } from '@/lib/utils';
import { useBriefStore } from '@/store/useBriefStore';

export function Header() {
  const { activeWorkspace, setActiveWorkspace, analysis } = useBriefStore();

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [showAuthDialog, setShowAuthDialog] = useState(() =>
    new URLSearchParams(window.location.search).has('signin')
  );
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    let mounted = true;

    const subscription = listenToAuthChanges((session) => {
      if (mounted) {
        setUserEmail(session?.user.email ?? null);
        setAuthError('');
      }
    });

    getCurrentSession()
      .then((session) => {
        if (mounted) {
          setUserEmail(session?.user.email ?? null);
        }
      })
      .catch((error) => {
        console.error('Unable to retrieve authentication session:', error);
      });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSignOut() {
    setAuthError('');

    try {
      await signOutUser();
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'Unable to sign out.'
      );
    }
  }

  const workspaceTabs = (fullWidthMobile: boolean) => (
    <nav
      aria-label="Workspace navigation"
      className={cn(
        'items-center rounded-xl border border-slate-200/90 bg-slate-100/80 p-1',
        fullWidthMobile
          ? 'grid w-full grid-cols-2 sm:hidden'
          : 'hidden sm:flex sm:shrink-0'
      )}
    >
      <button
        type="button"
        aria-current={activeWorkspace === 'request' ? 'page' : undefined}
        onClick={() => setActiveWorkspace('request')}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:text-sm',
          activeWorkspace === 'request'
            ? 'bg-white text-[#101B35] shadow-2xs'
            : 'text-slate-600 hover:text-[#101B35]'
        )}
      >
        <PenLine className="h-3.5 w-3.5 shrink-0 text-teal-600" />
        <span>Request</span>
      </button>

      <button
        type="button"
        aria-current={activeWorkspace === 'analysis' ? 'page' : undefined}
        onClick={() => setActiveWorkspace('analysis')}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:text-sm',
          activeWorkspace === 'analysis'
            ? 'bg-white text-[#101B35] shadow-2xs'
            : 'text-slate-600 hover:text-[#101B35]'
        )}
      >
        <LayoutDashboard className="h-3.5 w-3.5 shrink-0 text-teal-600" />
        <span>Analysis</span>
        {analysis && (
          <span
            className="ml-0.5 inline-flex h-2 w-2 shrink-0 rounded-full bg-teal-500"
            aria-hidden="true"
          />
        )}
      </button>
    </nav>
  );

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-14 items-center justify-between gap-3 sm:h-16">
            {/* Brand Identity */}
            <button
              type="button"
              onClick={() => setActiveWorkspace('request')}
              className="flex shrink-0 items-center gap-2.5 rounded-lg text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
            >
              <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#101B35] text-white shadow-xs sm:h-9 sm:w-9">
                <FileCheck2 className="h-4 w-4 text-teal-400 sm:h-4.5 sm:w-4.5" />
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-teal-400" />
              </div>

              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold tracking-tight text-[#101B35] sm:text-lg">
                  Brief<span className="text-teal-600">Ready</span>
                </span>
                <Badge
                  variant="outline"
                  className="hidden text-[11px] font-medium text-slate-500 lg:inline-flex"
                >
                  Requirement Intelligence
                </Badge>
              </div>
            </button>

            {/* Workspace Navigation */}
            {workspaceTabs(false)}

            {/* Contextual Actions and Authentication */}
            <div className="flex shrink-0 items-center gap-2">
              {analysis && activeWorkspace === 'analysis' ? (
                <>
                  <CopyButton
                    text={formatCompleteBrief(analysis)}
                    label="Copy Brief"
                    copiedLabel="Brief Copied"
                    variant="outline"
                    size="sm"
                    className="hidden md:inline-flex"
                  />

                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={() => setActiveWorkspace('request')}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">New Request</span>
                    <span className="sm:hidden">New</span>
                  </Button>
                </>
              ) : (
                <Badge variant="teal" className="text-[11px] sm:text-xs">
                  <span className="sm:hidden">Preview</span>
                  <span className="hidden sm:inline">
                    Frontend Preview Mode
                  </span>
                </Badge>
              )}

              {userEmail ? (
                <>
                  <span
                    className="hidden max-w-32 truncate text-xs text-slate-600 lg:inline"
                    title={userEmail}
                  >
                    {userEmail}
                  </span>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSignOut}
                    title="Sign out"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAuthDialog(true)}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign In</span>
                </Button>
              )}
            </div>
          </div>

          {/* Authentication Error */}
          {authError && (
            <p role="alert" className="pb-2 text-right text-xs text-red-600">
              {authError}
            </p>
          )}

          {/* Mobile Workspace Navigation */}
          <div className="pb-2.5 sm:hidden">{workspaceTabs(true)}</div>
        </div>
      </header>

      {/* Authentication Dialog */}
      {showAuthDialog && (
        <AuthDialog onClose={() => setShowAuthDialog(false)} />
      )}
    </>
  );
}
