import { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Loader2 } from 'lucide-react';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import { usePageTopOffset } from '@/hooks/usePageTopOffset';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';

/** Public page where a company or a person asks to be left out of customer research. */
export default function ResearchOptOut() {
  const topOffset = usePageTopOffset();
  const [who, setWho] = useState<'company' | 'person'>('company');
  const [website, setWebsite] = useState('');
  const [profile, setProfile] = useState('');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [trap, setTrap] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setState('sending');
    setError(null);
    const { data, error: invokeError } = await supabase.functions.invoke('gtm-research-optout', {
      body: { who, website, profile, email, reason, company_fax: trap },
    });
    if (invokeError || data?.error) {
      let message = data?.error as string | undefined;
      const context = (invokeError as { context?: Response } | null)?.context;
      if (!message && context && typeof context.json === 'function') message = (await context.json().catch(() => null))?.error;
      setError(message ?? 'Something went wrong. Email admin@creatives-takeover.com instead.');
      setState('idle');
      return;
    }
    setState('done');
  };

  return (
    <>
      <Helmet>
        <title>Opt out of customer research | Creatives Takeover</title>
        <meta name="description" content="Ask Creatives Takeover to leave you or your company out of the customer research founders run on the platform." />
        <link rel="canonical" href="/research-opt-out" />
      </Helmet>
      <div className="min-h-screen bg-background">
        <Navigation />
        <main className={`container mx-auto max-w-2xl px-4 pb-24 sm:px-6 ${topOffset}`}>
          <h1 className="text-3xl font-semibold text-foreground sm:text-4xl">Opt out of customer research</h1>
          <p className="mt-4 text-muted-foreground">
            Founders on Creatives Takeover can search for companies that might need their product, and for people to interview about a problem. The search reads public pages, such as a company’s team page or a comment on Hacker News, and shows the founder why each result might fit. We never contact the companies or people found; founders decide whether to.
          </p>
          <p className="mt-3 text-muted-foreground">
            Use this form to leave your company, or only yourself, out of all future searches, for every founder. We also delete what past searches saved: named people, and the copies of a company’s public pages.
          </p>

          {state === 'done' ? (
            <div className="mt-8 rounded-2xl border border-primary/30 bg-primary/5 p-6" role="status">
              <p className="font-semibold text-foreground">Done. {who === 'company' ? 'Your company is' : 'You are'} excluded from future searches.</p>
              <p className="mt-2 text-sm text-muted-foreground">We'll confirm by email. Questions: admin@creatives-takeover.com.</p>
            </div>
          ) : (
            <form className="mt-8 space-y-5 rounded-2xl border border-border/60 bg-card p-6" onSubmit={(event) => void submit(event)}>
              <fieldset>
                <legend className="text-sm font-medium text-foreground">Who should we leave out?</legend>
                <div className="mt-1 flex flex-wrap gap-x-6">
                  {([['company', 'My whole company'], ['person', 'Only me']] as const).map(([value, label]) => (
                    <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2.5"><input type="radio" name="who" className="h-5 !min-h-0 w-5 !min-w-0 shrink-0 accent-[hsl(var(--primary))]" checked={who === value} onChange={() => setWho(value)} />{label}</label>
                  ))}
                </div>
              </fieldset>
              {who === 'company' ? (
                <label className="block">
                  <span className="text-sm font-medium text-foreground">Your company's website</span>
                  <Input className="mt-1.5" required inputMode="url" placeholder="yourcompany.com" value={website} onChange={(event) => setWebsite(event.target.value)} maxLength={300} />
                </label>
              ) : (
                <label className="block">
                  <span className="text-sm font-medium text-foreground">The page that names you</span>
                  <Input className="mt-1.5" required inputMode="url" placeholder="https://news.ycombinator.com/user?id=you" value={profile} onChange={(event) => setProfile(event.target.value)} maxLength={500} />
                  <span className="mt-1.5 block text-xs text-muted-foreground">Your public profile, or the page of the website where you are named. Everyone named on that page is left out.</span>
                </label>
              )}
              <label className="block">
                <span className="text-sm font-medium text-foreground">Your email, to confirm</span>
                <Input className="mt-1.5" required type="email" placeholder="you@yourcompany.com" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={200} />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-foreground">Anything else (optional)</span>
                <Textarea className="mt-1.5" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} />
              </label>
              <label className="sr-only" aria-hidden="true">
                Fax
                <input tabIndex={-1} autoComplete="off" value={trap} onChange={(event) => setTrap(event.target.value)} />
              </label>
              {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
              <Button type="submit" disabled={state === 'sending'}>
                {state === 'sending' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}{who === 'company' ? 'Leave my company out' : 'Leave me out'}
              </Button>
              <p className="text-xs text-muted-foreground">See sections 1.5 and 1.7 of our <a href="/privacy-policy" className="underline underline-offset-4">privacy policy</a>.</p>
            </form>
          )}
        </main>
        <Footer />
      </div>
    </>
  );
}
