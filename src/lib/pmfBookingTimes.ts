/** Booking times without the database, so node tests load it. */
export interface BookedTime { startsAt: string; minutes: number; place: string }

export const bookingLink = (origin: string, token: string) => `${origin}/talk/${token}`;
/** The same link, remembering who it was sent to. Links to other calendars are left alone. */
export const personalLink = (url: string | null | undefined, leadId: string) =>
  url && /\/talk\/[0-9a-f]{32}$/.test(url) ? `${url}?p=${leadId}` : url ?? null;

const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function calendarFile(booked: BookedTime, title: string, now: Date): string {
  const start = new Date(booked.startsAt);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Creatives Takeover//PMF Lab//EN', 'BEGIN:VEVENT',
    `UID:${stamp(start)}-pmf@creatives-takeover.com`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + booked.minutes * 60_000))}`, `SUMMARY:${escape(title)}`,
    ...(booked.place ? [`LOCATION:${escape(booked.place)}`] : []), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

/** Groups times by the reader's own day, in their own time zone. */
export function byDay<T extends { starts_at: string }>(slots: readonly T[]): Array<{ day: string; slots: T[] }> {
  const days = new Map<string, T[]>();
  for (const slot of slots) {
    const day = new Date(slot.starts_at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    days.set(day, [...(days.get(day) ?? []), slot]);
  }
  return [...days].map(([day, list]) => ({ day, slots: list }));
}
export const hourLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
