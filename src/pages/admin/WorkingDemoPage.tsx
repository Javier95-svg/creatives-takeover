import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import WorkingDemoPlayer from '@/components/demo-studio/working/WorkingDemoPlayer';
import { generateWorkingDemo, type WorkingDemoGeneration } from '@/lib/demoStudio/workingDemo';

/** Admin-only bench for the working demo while it goes through its quality gate. */
export default function WorkingDemoPage() {
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WorkingDemoGeneration | null>(null);

  const build = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(await generateWorkingDemo({ description }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The demo did not finish.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <h1 className="text-2xl font-semibold">Working demo bench</h1>
      <div className="space-y-3">
        <Textarea aria-label="Describe the product" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A booking app for hairdressers who rent a chair" />
        <Button onClick={() => void build()} disabled={busy || description.trim().length < 3}>{busy ? 'Building...' : 'Build a working demo'}</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {result && <p className="text-sm text-muted-foreground">{(result.meta.ms / 1000).toFixed(1)} s, {result.meta.inputTokens} tokens in, {result.meta.outputTokens} out{result.meta.repaired ? ', repaired once' : ''}</p>}
      </div>
      {result && <WorkingDemoPlayer key={JSON.stringify(result.demo).length + result.meta.ms} demo={result.demo} />}
    </main>
  );
}
