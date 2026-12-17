import { ResetPasswordPage } from '@/components/auth/ResetPasswordPage';
import { useEffect } from 'react';
import { AnalysisWorkspace } from '@/components/analysis/AnalysisWorkspace';
import { ChatCleanerWorkspace } from '@/components/cleaner/ChatCleanerWorkspace';
import { ProjectHistoryWorkspace } from '@/components/history/ProjectHistoryWorkspace';
import { ProjectRequestInput } from '@/components/intake/ProjectRequestInput';
import { Header } from '@/components/layout/Header';
import { VoiceInputWorkspace } from '@/components/voice/VoiceInputWorkspace';
import { useBriefStore } from '@/store/useBriefStore';

export function App() {
  const activeWorkspace = useBriefStore((state) => state.activeWorkspace);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeWorkspace]);
  if (window.location.pathname === '/reset-password') {
    return <ResetPasswordPage />;
  }
  return (
    <div className="flex min-h-screen flex-col bg-[#f7f9fc] text-[#101B35]">
      <Header />
      <main className="flex-1 pb-12">
        {activeWorkspace === 'request' && <ProjectRequestInput />}
        {activeWorkspace === 'cleaner' && <ChatCleanerWorkspace />}
        {activeWorkspace === 'voice' && <VoiceInputWorkspace />}
        {activeWorkspace === 'analysis' && <AnalysisWorkspace />}
        {activeWorkspace === 'history' && <ProjectHistoryWorkspace />}
      </main>
    </div>
  );
}

export default App;
