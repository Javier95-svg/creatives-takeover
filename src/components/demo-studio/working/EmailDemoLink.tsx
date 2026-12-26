import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { captureEvent } from '@/lib/analytics';
import { emailDemoLink } from '@/lib/demoStudio/emailDemoLink';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';

/** For guests who are not ready for an account: one email with a link back to this demo. */
export default function EmailDemoLink({ demo, description }: { demo: WorkingDemoV1; description: string }) {
  const field = useId();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  /** The version that was sent: after a later change the form comes back. */
  const [sent, setSent] = useState<WorkingDemoV1 | null>(null);

  const send = async () => {
    setSending(true);
    setError('');
    try {
      await emailDemoLink(email.trim(), { demo, description });
      setSent(demo);
      captureEvent('demo_try_resume_email_requested', { tool: 'demo_studio_try', source: 'demo_try', kind: 'working_demo' });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'We could not send the email. Please try again in a moment.');
    } finally { setSending(false); }
  };

  if (sent === demo) return <p role="status" className="text-sm text-muted-foreground">Sent to {email.trim()}. The link opens this demo on any device for 14 days.</p>;
  return (
    <form className="max-w-md" onSubmit={(event) => { event.preventDefault(); if (!sending) void send(); }}>
      <Label htmlFor={field}>Not ready for an account? Email yourself a link to this demo.</Label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Input id={field} type="email" required autoComplete="email" maxLength={254} value={email} disabled={sending} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" />
        <Button type="submit" variant="outline" disabled={sending}>{sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Email me the link</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </form>
  );
}
