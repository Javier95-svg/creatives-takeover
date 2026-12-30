import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { captureEvent } from '@/lib/analytics';
import { addBookingTime, loadBooking, removeBookingTime, type BookingPage } from '@/lib/pmfBooking';
import { bookingLink } from '@/lib/pmfBookingTimes';

/** The founder's free and taken times for one idea. */
export function usePmfBooking(contextId: string | null) {
  const { user } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<{ contextId: string; page: BookingPage | null } | null>(null);
  const page = state && state.contextId === contextId ? state.page : null;

  useEffect(() => {
    if (!userId || !contextId) return;
    let active = true;
    loadBooking(userId, contextId).then((next) => { if (active) setState({ contextId, page: next }); })
      .catch((error) => console.warn('Booking times could not load:', error));
    return () => { active = false; };
  }, [contextId, userId]);

  const add = useCallback(async (details: Parameters<typeof addBookingTime>[3]) => {
    if (!userId || !contextId) return;
    const next = await addBookingTime(userId, contextId, page, details);
    setState({ contextId, page: next });
    captureEvent('pmf_booking_time_added', { times: next.slots.length });
  }, [contextId, page, userId]);
  const remove = useCallback(async (slotId: string) => {
    await removeBookingTime(slotId);
    setState((current) => current?.page ? { ...current, page: { ...current.page, slots: current.page.slots.filter((slot) => slot.id !== slotId) } } : current);
  }, []);

  const open = page?.slots.some((slot) => !slot.booked_at && new Date(slot.starts_at).getTime() > Date.now()) ?? false;
  const link = page ? bookingLink(window.location.origin, page.token) : null;
  return { page, link, openLink: open ? link : null, add, remove };
}
export type PmfBooking = ReturnType<typeof usePmfBooking>;
