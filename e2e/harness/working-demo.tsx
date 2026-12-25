// Test page: a fixture, or the real try page, without sign-in. Not part of the build.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import WorkingDemoPlayer, { type DemoView } from '../../src/components/demo-studio/working/WorkingDemoPlayer';
import { readWorkingDemo } from '../../supabase/functions/_shared/working-demo';
import * as fixtures from '../../tests/fixtures/working-demos';
import { exampleDemos } from '../../src/data/exampleDemos';

const params = new URLSearchParams(location.search);
const view = (params.get('view') ?? 'stage') as DemoView;
const root = createRoot(document.getElementById('root')!);

/** Runs the video and GIF export on a fixture. */
function Export() {
  const [state, setState] = useState('');
  const run = async (format: 'gif' | 'mp4') => {
    setState('busy');
    const { downloadWorkingDemo } = await import('../../src/lib/demoStudio/workingDemoExport');
    await downloadWorkingDemo(readWorkingDemo(fixtures[location.hash.slice(1) as keyof typeof fixtures] ?? fixtures.bookly).demo!, format, { showWatermark: true });
    setState('done');
  };
  return <><button onClick={() => void run('gif')}>gif</button><button onClick={() => void run('mp4')}>mp4</button><output>{state}</output></>;
}

async function tryPage() {
  const [{ QueryClient, QueryClientProvider }, { HelmetProvider }, { MemoryRouter }, { AuthProvider }, { ThemeProvider }, { Toaster }, { default: Page }] = await Promise.all([
    import('@tanstack/react-query'), import('react-helmet-async'), import('react-router-dom'), import('../../src/contexts/AuthContext'),
    import('../../src/contexts/ThemeContext'), import('sonner'), import('../../src/pages/demo-studio/WorkingDemoTryPage'),
  ]);
  root.render(
    <ThemeProvider><HelmetProvider><QueryClientProvider client={new QueryClient()}><AuthProvider>
      <MemoryRouter initialEntries={[`/demo-studio/try${params.get('to') ?? ''}`]}><Page view={view} /></MemoryRouter><Toaster />
    </AuthProvider></QueryClientProvider></HelmetProvider></ThemeProvider>,
  );
}

if (params.has('try')) void tryPage();
else if (params.has('export')) root.render(<Export />);
else {
  const example = params.get('example');
  const { demo } = readWorkingDemo(example ? exampleDemos[Number(example)].demo : fixtures[location.hash.slice(1) as keyof typeof fixtures] ?? fixtures.bookly);
  root.render(<div className="p-4 sm:p-8">{demo && <WorkingDemoPlayer demo={demo} view={view} />}</div>);
}
