import { useState, type FormEvent } from 'react';
import { Copy, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { PmfBooking } from '@/hooks/usePmfBooking';
import { byDay, hourLabel } from '@/lib/pmfBookingTimes';
import { Card, Heading, selectClass } from './shared';

/** Times the founder can talk. The link goes into every invitation on its own. */
export function BookingTimes({ booking }: { booking: PmfBooking }) {
  const { page, link } = booking;
  const [when, setWhen] = useState('');
  const [minutes, setMinutes] = useState<number | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const upcoming = (page?.slots ?? []).filter((slot) => new Date(slot.starts_at).getTime() > Date.now());
  const booked = upcoming.filter((slot) => slot.booked_at);
  const free = upcoming.filter((slot) => !slot.booked_at);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const startsAt = new Date(when);
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now()) { toast.error('Pick a time in the future.'); return; }
    if (upcoming.some((slot) => new Date(slot.starts_at).getTime() === startsAt.getTime())) { toast.error('You already added this time.'); return; }
    setSaving(true);
    try { await booking.add({ startsAt, minutes: minutes ?? page?.minutes ?? 20, place: place ?? page?.place ?? '' }); setWhen(''); }
    catch (error) { console.error(error); toast.error('Could not save this time. Try again.'); } finally { setSaving(false); }
  };
  const remove = async (id: string, name: string | null) => {
    if (name && !window.confirm(`Cancel the time with ${name}? They are not told, so write to them first.`)) return;
    try { await booking.remove(id); } catch { toast.error('Could not remove this time. Try again.'); }
  };
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); toast.success('Link copied.'); } catch { toast.error('Could not copy the link.'); }
  };

  return (
    <Card id="pmf-times" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Heading>When can you talk?</Heading>
          <p className="text-muted-foreground">Add a few times. People you invite pick one, and you get a notification. The link is added to your invitations.</p>
        </div>
        {link && free.length > 0 && <Button type="button" variant="outline" onClick={() => void copy()}><Copy className="mr-2 h-4 w-4" aria-hidden="true" />Copy the link</Button>}
      </div>
      {booked.length > 0 && (
        <ul className="divide-y divide-border/70 border-y border-border/70">{booked.map((slot) => (
          <li key={slot.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0"><p className="font-medium">{slot.guest_name}</p>
              <p className="break-words text-sm text-muted-foreground">{byDay([slot])[0].day}, {hourLabel(slot.starts_at)}. <a className="text-primary underline underline-offset-4" href={`mailto:${slot.guest_email}`}>{slot.guest_email}</a></p></div>
            <Button type="button" size="sm" variant="ghost" onClick={() => void remove(slot.id, slot.guest_name)}>Cancel</Button>
          </li>))}</ul>
      )}
      {free.length > 0 && (
        <div className="space-y-3">{byDay(free).map(({ day, slots }) => (
          <div key={day} className="flex flex-wrap items-center gap-2"><p className="w-full text-sm text-muted-foreground sm:w-48">{day}</p>
            {slots.map((slot) => <span key={slot.id} className="inline-flex items-center rounded-md border border-border/70 pl-3 tabular-nums">{hourLabel(slot.starts_at)}
              <button type="button" className="grid h-11 w-11 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" aria-label={`Remove ${day}, ${hourLabel(slot.starts_at)}`} onClick={() => void remove(slot.id, null)}><X className="h-4 w-4" aria-hidden="true" /></button></span>)}
          </div>))}</div>
      )}
      <form onSubmit={add} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1.1fr_0.7fr_1.6fr_auto]">
        <div className="space-y-1.5"><Label htmlFor="pmf-time">A time you are free</Label><Input id="pmf-time" type="datetime-local" required value={when} onChange={(event) => setWhen(event.target.value)} className="h-11 dark:[color-scheme:dark]" /></div>
        <div className="space-y-1.5"><Label htmlFor="pmf-minutes">How long?</Label><select id="pmf-minutes" className={selectClass} value={minutes ?? page?.minutes ?? 20} onChange={(event) => setMinutes(Number(event.target.value))}>{[15, 20, 30, 45, 60].map((value) => <option key={value} value={value}>{value} minutes</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor="pmf-place">How will you talk?</Label><Input id="pmf-place" required maxLength={300} value={place ?? page?.place ?? ''} onChange={(event) => setPlace(event.target.value)} placeholder="Your video link, or “I will call you”" className="h-11" /></div>
        <Button type="submit" className="h-11" disabled={saving || !when}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Add this time</Button>
      </form>
    </Card>
  );
}
