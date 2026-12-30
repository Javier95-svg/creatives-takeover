import { useEffect, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CalendarPlus, Loader2 } from 'lucide-react';

import SEO from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { bookTime, downloadCalendarFile, openBooking, type PublicBooking } from '@/lib/pmfBooking';
import { byDay, hourLabel, type BookedTime } from '@/lib/pmfBookingTimes';
import { cn } from '@/lib/utils';

const LINK = /^https:\/\/\S+$/i;

/** Where someone a founder invited picks a time to talk. No account, no menu. */
export default function PMFBookingPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [params] = useSearchParams();
  const [page, setPage] = useState<PublicBooking | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [slotId, setSlotId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [booked, setBooked] = useState<BookedTime | null>(null);

  useEffect(() => {
    let active = true;
    setState('loading');
    openBooking(token).then((next) => { if (active) { setPage(next); setState('ready'); } })
      .catch((error) => { if (active) setState(error.status === 404 ? 'missing' : 'failed'); });
    return () => { active = false; };
  }, [token]);

  const host = page?.name ?? 'your host';
  const title = `Conversation with ${host}`;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!slotId) return;
    setSending(true); setProblem(null);
    try { setBooked(await bookTime(token, { slotId, leadId: params.get('p'), name, email, website })); }
    catch (error) {
      setProblem(error instanceof Error ? error.message : 'Something went wrong. Try again.');
      if ((error as { code?: string }).code === 'taken') { setSlotId(null); await openBooking(token).then(setPage).catch(() => undefined); }
    } finally { setSending(false); }
  };
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone?.replace(/_/g, ' ');

  return (
    <main className="min-h-screen bg-background px-4 py-10 text-foreground sm:py-16">
      <SEO title={page?.name ? `Talk with ${page.name}` : 'Pick a time to talk'} description="Pick a time for a short conversation." url={`/talk/${token}`} noindex />
      <div className="mx-auto w-full max-w-2xl">
        {state === 'loading' && <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Looking for free times…</p>}
        {(state === 'missing' || state === 'failed') && <div role="alert" className="space-y-3"><h1 className="font-space-grotesk text-3xl font-semibold">{state === 'missing' ? 'This link does not work any more' : 'We could not load the times'}</h1>
          <p className="text-muted-foreground">{state === 'missing' ? 'Reply to the message you received and ask for a new one.' : 'Check your connection and try again.'}</p>
          {state === 'failed' && <Button type="button" onClick={() => window.location.reload()}>Try again</Button>}</div>}

        {state === 'ready' && page && (booked ? (
          <div className="space-y-5" role="status">
            <h1 className="font-space-grotesk text-4xl font-semibold tracking-tight">You are booked</h1>
            <p className="text-lg">{byDay([{ starts_at: booked.startsAt }])[0].day}, {hourLabel(booked.startsAt)}. {booked.minutes} minutes with {host}.</p>
            {booked.place && <p className="break-words"><span className="text-muted-foreground">How you will talk: </span>{LINK.test(booked.place) ? <a href={booked.place} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{booked.place}</a> : booked.place}</p>}
            <Button type="button" size="lg" onClick={() => downloadCalendarFile(booked, title)}><CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />Add it to my calendar</Button>
            <p className="text-sm text-muted-foreground">We do not send a reminder, so add it now. To change the time, reply to the message you received.</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-8">
            <header className="space-y-3">
              <h1 className="break-words font-space-grotesk text-4xl font-semibold tracking-tight">Pick a time to talk with {host}</h1>
              <p className="text-lg text-muted-foreground">{page.minutes} minutes{page.topic ? ` about ${page.topic}` : ''}. There is nothing to prepare.</p>
            </header>
            {page.slots.length === 0 ? <p>There are no free times right now. Reply to the message you received and suggest one.</p> : (
              <>
                <fieldset className="space-y-5"><legend className="text-sm text-muted-foreground">Times are shown in your time zone{zone ? ` (${zone})` : ''}.</legend>
                  {byDay(page.slots).map(({ day, slots }) => (
                    <div key={day} className="space-y-2"><h2 className="font-medium">{day}</h2>
                      <div className="flex flex-wrap gap-2">{slots.map((slot) => (
                        <label key={slot.id} className={cn('flex h-12 cursor-pointer items-center rounded-md border px-5 tabular-nums transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary', slotId === slot.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card')}>
                          <input type="radio" name="slot" className="sr-only" checked={slotId === slot.id} onChange={() => { setSlotId(slot.id); setProblem(null); }} />{hourLabel(slot.starts_at)}
                        </label>))}</div></div>))}
                </fieldset>
                {slotId && (
                  <div className="grid gap-4 border-t border-border pt-6 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor="talk-name">Your name</Label><Input id="talk-name" required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="h-11" /></div>
                    <div className="space-y-1.5"><Label htmlFor="talk-email">Your email</Label><Input id="talk-email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-11" /></div>
                    <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(event) => setWebsite(event.target.value)} className="hidden" />
                    <div className="space-y-3 sm:col-span-2">
                      <Button type="submit" size="lg" disabled={sending}>{sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Book this time</Button>
                      <p className="text-sm text-muted-foreground">{host} sees your name and email, to talk with you. Your email is deleted 90 days after the conversation. <a href="/privacy-policy" className="underline underline-offset-4">Privacy Policy</a></p>
                    </div>
                  </div>
                )}
              </>
            )}
            {problem && <p role="alert" className="rounded-md border border-destructive p-3">{problem}</p>}
          </form>
        ))}
        <p className="mt-14 text-sm text-muted-foreground">Times by <a href="/" className="underline underline-offset-4">Creatives Takeover</a></p>
      </div>
    </main>
  );
}
