import { useRef, useState } from 'react';
import { Loader2, Mic } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { captureEvent } from '@/lib/analytics';
import { openRecording, partCount, transcribePart } from '@/lib/pmfRecording';

/** A recording becomes text the founder can check. What was read before a problem is kept. */
export function RecordingUpload({ onText, onBusy }: { onText: (text: string, done: boolean, named: boolean) => void; onBusy: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const work = useRef<{ track: Float32Array; next: number; text: string; named: boolean } | null>(null);

  const start = async () => {
    if (!file || progress) return;
    setProblem(null); onBusy(true); setProgress('Opening the recording…');
    try {
      const job = work.current ?? { track: await openRecording(file), next: 0, text: '', named: true };
      work.current = job;
      const total = partCount(job.track);
      while (job.next < total) {
        setProgress(total === 1 ? 'Writing down what was said…' : `Writing down what was said, part ${job.next + 1} of ${total}…`);
        const read = await transcribePart(job.track, job.next, job.text);
        job.text = [job.text, read.text].filter(Boolean).join('\n'); job.named = job.named && read.named; job.next += 1;
        onText(job.text, job.next === total, job.named);
      }
      captureEvent('pmf_recording_transcribed', { minutes: Math.round(job.track.length / 16_000 / 60), speakers_named: job.named });
      if (!job.text) setProblem('We could not hear anyone speaking in this recording.');
      work.current = null; setFile(null); setAgreed(false);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'This recording could not be read.');
    } finally { setProgress(null); onBusy(false); if (input.current) input.current.value = ''; }
  };

  return (
    <div className="space-y-3">
      <input ref={input} type="file" accept="audio/*,video/mp4,video/webm,.m4a,.mp3,.wav" className="sr-only" tabIndex={-1} aria-label="Choose a recording"
        onChange={(event) => { const next = event.target.files?.[0]; if (next) { work.current = null; setFile(next); setProblem(null); } }} />
      {!file && <Button type="button" variant="outline" className="border-[#a98fd4] bg-transparent text-white hover:bg-[#38216a] hover:text-white" onClick={() => input.current?.click()}><Mic className="mr-2 h-4 w-4" aria-hidden="true" />Use a recording instead</Button>}
      {file && (
        <div className="space-y-3 rounded-lg border border-[#a98fd4] p-4">
          <p className="break-words font-medium">{file.name}</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" checked={agreed} disabled={Boolean(progress)} onChange={(event) => setAgreed(event.target.checked)} className="h-5 w-5 shrink-0 accent-[#8a55d4]" />They agreed to be recorded
          </label>
          <div className="flex flex-wrap gap-3">
            <Button type="button" disabled={!agreed || Boolean(progress)} onClick={() => void start()} className="bg-white text-[#2a1650] hover:bg-[#efe8fb]">
              {progress && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}{work.current ? 'Continue' : 'Turn it into text'}
            </Button>
            {!progress && <Button type="button" variant="outline" className="border-[#a98fd4] bg-transparent text-white hover:bg-[#38216a] hover:text-white" onClick={() => { work.current = null; setFile(null); setProblem(null); }}>Remove</Button>}
          </div>
          <p className="text-sm text-[#dccff2]">Up to 45 minutes. Groq writes it down; we do not keep the sound.</p>
        </div>
      )}
      <p role="status" className="text-sm text-[#dccff2] empty:hidden">{progress}</p>
      {problem && <p role="alert" className="rounded-lg border border-[#f0b27a] p-3 text-sm">{problem}</p>}
    </div>
  );
}
