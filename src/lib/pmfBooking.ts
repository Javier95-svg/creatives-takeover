import { supabase } from '@/integrations/supabase/client';
import { calendarFile, type BookedTime } from '@/lib/pmfBookingTimes';

const db = supabase as any;

export interface BookingSlot { id: string; starts_at: string; guest_name: string | null; guest_email: string | null; lead_id: string | null; booked_at: string | null }
export interface BookingPage { id: string; token: string; minutes: number; place: string; slots: BookingSlot[] }

const must = <T,>({ data, error }: { data: T; error: unknown }): T => { if (error) throw error; return data; };
const PAGE = 'id,token,minutes,place';
const SLOT = 'id,starts_at,guest_name,guest_email,lead_id,booked_at';

export async function loadBooking(userId: string, contextId: string): Promise<BookingPage | null> {
  const page = must<any>(await db.from('pmf_booking_pages').select(PAGE).eq('user_id', userId).eq('validation_context_id', contextId).maybeSingle());
  if (!page) return null;
  const slots = must<BookingSlot[]>(await db.from('pmf_booking_slots').select(SLOT).eq('page_id', page.id)
    .gt('starts_at', new Date(Date.now() - 86_400_000).toISOString()).order('starts_at').limit(200));
  return { ...page, slots: slots ?? [] };
}

export async function addBookingTime(userId: string, contextId: string, page: BookingPage | null, details: { startsAt: Date; minutes: number; place: string }): Promise<BookingPage> {
  const wanted = { minutes: details.minutes, place: details.place.trim().slice(0, 300) };
  const saved = page
    ? page.minutes === wanted.minutes && page.place === wanted.place ? page
      : { ...must<any>(await db.from('pmf_booking_pages').update(wanted).eq('id', page.id).select(PAGE).single()), slots: page.slots }
    : { ...must<any>(await db.from('pmf_booking_pages').insert({ ...wanted, user_id: userId, validation_context_id: contextId }).select(PAGE).single()), slots: [] };
  const slot = must<BookingSlot>(await db.from('pmf_booking_slots').insert({ page_id: saved.id, user_id: userId, starts_at: details.startsAt.toISOString() }).select(SLOT).single());
  return { ...saved, slots: [...saved.slots, slot].sort((a, b) => a.starts_at.localeCompare(b.starts_at)) };
}

export async function removeBookingTime(slotId: string) {
  must(await db.from('pmf_booking_slots').delete().eq('id', slotId));
}

export interface PublicBooking { name: string | null; topic: string | null; minutes: number; slots: Array<{ id: string; starts_at: string }> }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('pmf-booking', { body });
  if (error) {
    const answer = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw Object.assign(new Error(answer?.error || 'We could not reach the page. Check your connection and try again.'), { code: answer?.code, status: (error as { context?: Response }).context?.status });
  }
  return data as T;
}
export const openBooking = (token: string) => call<PublicBooking>({ token });
export const bookTime = (token: string, input: { slotId: string; leadId: string | null; name: string; email: string; website: string }) =>
  call<{ booking: BookedTime }>({ action: 'book', token, ...input }).then((answer) => answer.booking);

export function downloadCalendarFile(booked: BookedTime, title: string) {
  const url = URL.createObjectURL(new Blob([calendarFile(booked, title, new Date())], { type: 'text/calendar' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'conversation.ics' });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
