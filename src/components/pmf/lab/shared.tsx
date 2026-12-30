import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { ORIGIN_LABEL, type EvidenceItem } from '../../../../supabase/functions/_shared/pmf-findings';
import type { ClaimState, Strength } from '../../../../supabase/functions/_shared/pmf-verdict';

export const STATE_LABEL: Record<ClaimState, string> = {
  untested: 'Untested', leaning_yes: 'Leaning yes', leaning_no: 'Leaning no', supported: 'Supported', rejected: 'Rejected', mixed: 'Mixed',
};

export const STRENGTH_LABEL: Record<Strength, string> = {
  opinion: 'An opinion or compliment (not counted)', general: 'It usually happens', example: 'A specific time it happened',
  active: 'Spends time or money on it, or booked a next step', committed: 'Paid, signed or introduced the person who decides',
};

/** Filled dot for evidence in favour, ring for evidence against. Always next to words. */
export function Mark({ yes, className }: { yes: boolean; className?: string }) {
  return <span aria-hidden="true" className={cn('mt-1.5 inline-block h-3 w-3 shrink-0 rounded-full', yes ? 'bg-primary' : 'border-[3px] border-[#c2680c] bg-background', className)} />;
}

export function Finding({ item, name }: { item: EvidenceItem; name?: string }) {
  return (
    <figure className="flex gap-3">
      <Mark yes={item.supports} />
      <div className="min-w-0">
        <blockquote className="break-words text-foreground">{item.quote ? `“${item.quote}”` : item.statement}</blockquote>
        <figcaption className="mt-0.5 text-sm text-muted-foreground">{name ? `${name} · ` : ''}{ORIGIN_LABEL[item.origin]}{item.strength === 'opinion' ? ' · Opinion, not counted' : ''}</figcaption>
      </div>
    </figure>
  );
}

export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={cn('scroll-mt-28 rounded-2xl border border-border/70 bg-card p-5 transition-shadow duration-200 hover:shadow-md motion-reduce:transition-none sm:p-7', className)}>{children}</section>;
}

export const Heading = ({ children, id }: { children: ReactNode; id?: string }) =>
  <h2 id={id} className="font-space-grotesk text-xl font-semibold text-foreground sm:text-2xl">{children}</h2>;

export const selectClass = 'h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
export const dayLabel = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
