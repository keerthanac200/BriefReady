
import { useEffect, useRef, useState } from 'react';
import {
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  MessagesSquare,
  Mic,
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
  const {
    activeWorkspace,
    setActiveWorkspace,
    analysis,
    loadSavedProjects,
    clearSessionHistory,
  } = useBriefStore();

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [showAuthDialog, setShowAuthDialog] = useState(() =>
    new URLSearchParams(window.location.search).has('signin')
  );
  const [authError, setAuthError] = useState('');
  const lastAuthUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let mounted = true;

    const subscription = listenToAuthChanges((session, event) => {
      if (!mounted) return;

      const nextUserId = session?.user.id ?? null;
      const previousUserId = lastAuthUserIdRef.current;
      lastAuthUserIdRef.current = nextUserId;

      setUserEmail(session?.user.email ?? null);
      setAuthError('');

      if (event === 'SIGNED_OUT') {
        clearSessionHistory();
        if (useBriefStore.getState().activeWorkspace === 'history') {
          void loadSavedProjects();
        }
        return;
      }

      if (
        event === 'SIGNED_IN' &&
        previousUserId !== undefined &&
        previousUserId !== nextUserId &&
        useBriefStore.getState().activeWorkspace === 'history'
      ) {
        void loadSavedProjects();
      }
    });

    getCurrentSession()
      .then((session) => {
        if (mounted) {
          lastAuthUserIdRef.current = session?.user.id ?? null;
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
  }, [loadSavedProjects, clearSessionHistory]);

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

  const navItems = [
    {
      id: 'request' as const,
      label: 'Request',
      mobileLabel: 'Request',
      icon: PenLine,
    },
    {
      id: 'cleaner' as const,
      label: 'Chat Cleaner',
      mobileLabel: 'Cleaner',
      icon: MessagesSquare,
    },
    {
      id: 'voice' as const,
      label: 'Voice Input',
      mobileLabel: 'Voice',
      icon: Mic,
    },
    {
      id: 'analysis' as const,
      label: 'Analysis',
      mobileLabel: 'Analysis',
      icon: LayoutDashboard,
      showDot: Boolean(analysis),
    },
    {
      id: 'history' as const,
      label: 'History',
      mobileLabel: 'History',
      icon: FolderKanban,
    },
  ];

  const workspaceTabs = (fullWidthMobile: boolean) => (
    <nav
      aria-label="Workspace navigation"
      className={cn(
        'items-center rounded-xl border border-slate-200/90 bg-slate-100/80 p-1',
        fullWidthMobile
          ? 'grid w-full grid-cols-5 gap-0.5 md:hidden'
          : 'hidden md:flex md:shrink-0 md:gap-0.5'
      )}
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = activeWorkspace === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => setActiveWorkspace(item.id)}
            className={cn(
              'inline-flex items-center justify-center whitespace-nowrap rounded-lg font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
              fullWidthMobile
                ? 'flex-col gap-0.5 px-1 py-1.5 text-[11px]'
                : 'gap-1.5 px-2.5 py-1.5 text-xs lg:px-3 lg:text-sm',
              isActive
                ? 'bg-white text-[#101B35] shadow-2xs'
                : 'text-slate-600 hover:text-[#101B35]'
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 text-teal-600" />
            <span>{fullWidthMobile ? item.mobileLabel : item.label}</span>
            {item.showDot && (
              <span
                className={cn(
                  'inline-flex h-2 w-2 shrink-0 rounded-full bg-teal-500',
                  fullWidthMobile && 'hidden'
                )}
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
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
                  className="hidden text-[11px] font-medium text-slate-500 xl:inline-flex"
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
                  <span className="sm:hidden">
                    {import.meta.env.VITE_USE_MOCK_ANALYSIS === 'true' ? 'Mock' : 'Live API'}
                  </span>
                  <span className="hidden sm:inline">
                    {import.meta.env.VITE_USE_MOCK_ANALYSIS === 'true'
                      ? 'Mock Preview Mode'
                      : 'Live API Mode'}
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
          <div className="pb-2.5 md:hidden">{workspaceTabs(true)}</div>
        </div>
      </header>

      {/* Authentication Dialog */}
      {showAuthDialog && (
        <AuthDialog onClose={() => setShowAuthDialog(false)} />
      )}
    </>
  );
}
