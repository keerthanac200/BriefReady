import { ResetPasswordPage } from '@/components/auth/ResetPasswordPage';
import { useEffect } from 'react';
import { AnalysisWorkspace } from '@/components/analysis/AnalysisWorkspace';
import { ProjectRequestInput } from '@/components/intake/ProjectRequestInput';
import { Header } from '@/components/layout/Header';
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
        {activeWorkspace === 'request' ? <ProjectRequestInput /> : <AnalysisWorkspace />}
      </main>
    </div>
  );
}

export default App;
