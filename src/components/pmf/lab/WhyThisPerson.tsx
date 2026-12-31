import { isReachable } from '@/lib/pmfPeople';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ExternalLink } from 'lucide-react';

import { fetchLeadEvidence, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import type { EvidenceKind, Likelihood, ScoreParts } from '../../../../supabase/functions/_shared/discovery/score';
import { dayLabel } from './shared';

const KIND: Record<EvidenceKind, string> = { role: 'What they do', organisation: 'Where they work', place: 'Where they are', problem: 'The problem, in their words', workaround: 'What they do about it today' };
const PART: Array<[keyof ScoreParts, string, number]> = [['customer', 'matches your customer', 40], ['problem', 'shows the problem', 30], ['unhappy', 'unhappy with today’s option', 10], ['recent', 'said it recently', 10], ['source', 'checked on the page', 10]];
const REPLY: Record<Likelihood, string> = { warm: 'Likely to reply: you have a warm way in.', possible: 'May reply: their page says how to contact them.', cold: 'Less likely to reply: they do not know you.' };

/** Every point of the score, with the words behind it and what is still unknown. */
export function WhyThisPerson({ lead }: { lead: PMFDiscoveryLead }) {
  const [open, setOpen] = useState(false);
  const evidence = useQuery({ queryKey: ['pmf-lead-evidence', lead.id, lead.last_seen_at], enabled: open, queryFn: () => fetchLeadEvidence(lead.id) });
  const kinds = new Set(evidence.data?.map((item) => item.kind));
  const unknown = evidence.data ? [!kinds.has('problem') && 'whether they have this problem', !kinds.has('workaround') && 'what they use today', !kinds.has('place') && 'where they are'].filter(Boolean) as string[] : [];
  return (
    <details className="group rounded-lg border border-border/60 px-3 text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2"><span className="font-medium tabular-nums">Fit {lead.rank_score} of 100</span><span className="text-muted-foreground">Why this person</span><ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" /></summary>
      <div className="space-y-3 pb-3">
        {lead.score_parts && <p className="text-muted-foreground">Points: {PART.map(([key, label, max]) => `${label} ${lead.score_parts![key] ?? 0} of ${max}`).join(', ')}.</p>}
        {evidence.isError && <p className="text-muted-foreground">The quotes could not load. Close and open this to try again.</p>}
        {evidence.data?.map((item) => (
          <figure key={item.kind}>
            <figcaption className="font-medium">{KIND[item.kind]}{item.said_on ? `, ${dayLabel(item.said_on)}` : ''}</figcaption>
            <blockquote className="break-words text-muted-foreground">“{item.quote}”</blockquote>
            <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1 text-primary underline underline-offset-4">Read it there<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
          </figure>
        ))}
        {unknown.length > 0 && <p><span className="font-medium">We do not know</span> {unknown.length > 1 ? `${unknown.slice(0, -1).join(', ')} or ${unknown[unknown.length - 1]}` : unknown[0]}.</p>}
        {!lead.place && <p>Location unknown</p>}
        {!isReachable(lead) && <p>Contact route unknown</p>}
        {isReachable(lead) && lead.likelihood && <p>{lead.likelihood === 'possible' && Number(lead.score_parts?.recent) >= 10 ? 'May reply: they wrote about this recently.' : REPLY[lead.likelihood]}</p>}
      </div>
    </details>
  );
}
