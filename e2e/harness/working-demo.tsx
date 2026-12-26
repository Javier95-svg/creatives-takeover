// Test page: a fixture, or the real try page, without sign-in. Not part of the build.
import { useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import WorkingDemoApp from '../../src/components/demo-studio/working/WorkingDemoApp';
import { initialDemoState, reduceDemo, type DemoEvent, type DemoState } from '../../src/lib/demoStudio/workingDemoRuntime';
import WorkingDemoPlayer from '../../src/components/demo-studio/working/WorkingDemoPlayer';
import { readWorkingDemo, type WorkingDemoV1 } from '../../supabase/functions/_shared/working-demo';
import * as fixtures from '../../tests/fixtures/working-demos';
import { exampleDemos } from '../../src/data/exampleDemos';

const params = new URLSearchParams(location.search);
const root = createRoot(document.getElementById('root')!);

/** Runs the video and GIF export on a fixture. */
function Export() {
  const [state, setState] = useState('');
  const run = async (format: 'gif' | 'mp4') => {
    setState('busy');
    const { downloadWorkingDemo } = await import('../../src/lib/demoStudio/workingDemoExport');
    const demo = readWorkingDemo({ ...(fixtures[location.hash.slice(1) as keyof typeof fixtures] ?? fixtures.bookly), design: params.get('design') }).demo!;
    await downloadWorkingDemo(demo, format, { showWatermark: true });
    setState('done');
  };
  return <><button onClick={() => void run('gif')}>gif</button><button onClick={() => void run('mp4')}>mp4</button><output>{state}</output></>;
}

/** The product alone, filling the window: used to look at the designs. */
function Bare({ demo }: { demo: WorkingDemoV1 }) {
  const [state, send] = useReducer((now: DemoState, event: DemoEvent) => reduceDemo(demo, now, event), { ...initialDemoState(demo), tour: null });
  return <div style={{ height: '100vh' }}><WorkingDemoApp demo={demo} state={state} send={send} spotlight={null} /></div>;
}

async function tryPage() {
  const [{ QueryClient, QueryClientProvider }, { HelmetProvider }, { MemoryRouter }, { AuthProvider }, { ThemeProvider }, { Toaster }, { default: Page }] = await Promise.all([
    import('@tanstack/react-query'), import('react-helmet-async'), import('react-router-dom'), import('../../src/contexts/AuthContext'),
    import('../../src/contexts/ThemeContext'), import('sonner'), import('../../src/pages/demo-studio/WorkingDemoTryPage'),
  ]);
  root.render(
    <ThemeProvider><HelmetProvider><QueryClientProvider client={new QueryClient()}><AuthProvider>
      <MemoryRouter initialEntries={[`/demo-studio/try${params.get('to') ?? ''}`]}><Page /></MemoryRouter><Toaster />
    </AuthProvider></QueryClientProvider></HelmetProvider></ThemeProvider>,
  );
}

if (params.has('try')) void tryPage();
else if (params.has('export')) root.render(<Export />);
else {
  const example = params.get('example');
  const source = example ? exampleDemos[Number(example)].demo : fixtures[location.hash.slice(1) as keyof typeof fixtures] ?? fixtures.bookly;
  const { demo } = readWorkingDemo(params.has('design') ? { ...source, design: params.get('design') } : source);
  if (params.has('bare') && demo) root.render(<Bare demo={demo} />);
  else root.render(<div className="p-4 sm:p-8">{demo && <WorkingDemoPlayer demo={demo} />}</div>);
}
