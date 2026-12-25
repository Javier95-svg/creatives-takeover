import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { createLaunchSignup } from '@/lib/demoStudio/api';
import { submitDemoResponse } from '@/lib/demoStudio/events';
import type { DemoTheme } from '@/lib/demoStudio/types';

interface DemoEndActionsProps {
  theme?: DemoTheme;
  mode: 'preview' | 'live';
  projectId?: string | null;
  demoId?: string | null;
  color: string;
  /** Label of the email button. */
  sendLabel?: string;
}

/** What a viewer can do at the end of any demo: leave an email, or react. */
export default function DemoEndActions({ theme, mode, projectId, demoId, color, sendLabel = 'Send' }: DemoEndActionsProps) {
  const [objection, setObjection] = useState('');
  const [responseSent, setResponseSent] = useState(false);
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  const submitLead = async () => {
    if (mode !== 'live' || !projectId || !demoId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return;
    setState('sending');
    try {
      await createLaunchSignup(projectId, email, { demoId, referrer: typeof document !== 'undefined' ? document.referrer || null : null });
      setState('done');
    } catch {
      setState('error');
    }
  };

  const sendResponse = async (response: 'interested' | 'not_for_me') => {
    if (mode !== 'live' || !demoId) return;
    try {
      await submitDemoResponse({ demoId, response, objection: objection.trim() || undefined });
      setResponseSent(true);
      toast.success('Response saved. Thank you.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save your response.');
    }
  };

  return (
    <>
      {theme?.collectEmail === true ? (
        state === 'done' ? (
          <p className="text-sm font-medium text-white" role="status">Thanks, you are on the list.</p>
        ) : (
          <form className="w-full max-w-sm space-y-2" onSubmit={(event) => { event.preventDefault(); void submitLead(); }}>
            <p className="text-sm text-white/80">{theme.collectEmailPrompt?.trim() || 'Want early access? Leave your email.'}</p>
            <div className="flex gap-2">
              <input
                type="email" required value={email} onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com" aria-label="Your email" disabled={mode !== 'live'}
                className="h-10 min-w-0 flex-1 rounded-md border border-white/20 bg-white/10 px-3 text-sm text-white placeholder:text-white/45"
              />
              <Button type="submit" disabled={mode !== 'live' || state === 'sending'} style={{ backgroundColor: color }}>
                {state === 'sending' ? <Loader2 className="h-4 w-4 animate-spin" /> : sendLabel}
              </Button>
            </div>
            {mode !== 'live' ? <p className="text-xs text-white/70">Viewers can leave their email here once the demo is published.</p> : null}
            {state === 'error' ? <p className="text-xs text-white/80" role="alert">That did not go through. Please try again.</p> : null}
          </form>
        )
      ) : null}
      {mode === 'live' && demoId && theme?.demoGoal === 'validate_interest' && !responseSent ? (
        <div className="w-full max-w-sm space-y-2">
          <textarea
            value={objection} onChange={(event) => setObjection(event.target.value)}
            placeholder="What would stop you from using this? (optional)" aria-label="What would stop you from using this?"
            className="min-h-20 w-full rounded-md border border-white/20 bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/45"
          />
          <div className="flex justify-center gap-2">
            <Button onClick={() => void sendResponse('interested')} style={{ backgroundColor: color }}>I'm interested</Button>
            <Button variant="outline" onClick={() => void sendResponse('not_for_me')} className="bg-white/10 text-white">Not for me</Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
