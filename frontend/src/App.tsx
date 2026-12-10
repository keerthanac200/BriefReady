import { Header } from '@/components/layout/Header';
import { ProjectRequestInput } from '@/components/intake/ProjectRequestInput';

export function App() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Header />
      <main className="flex-1">
        <ProjectRequestInput />
      </main>
    </div>
  );
}

export default App;
