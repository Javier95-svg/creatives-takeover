// Test page: plays a fixture without sign-in or network. Not part of the build.
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import WorkingDemoPlayer from '../../src/components/demo-studio/working/WorkingDemoPlayer';
import { readWorkingDemo } from '../../supabase/functions/_shared/working-demo';
import * as fixtures from '../../tests/fixtures/working-demos';

const name = location.hash.slice(1) as keyof typeof fixtures;
const { demo } = readWorkingDemo(fixtures[name] ?? fixtures.bookly);
createRoot(document.getElementById('root')!).render(<div className="p-4">{demo && <WorkingDemoPlayer demo={demo} />}</div>);
