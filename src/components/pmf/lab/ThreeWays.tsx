import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Loader2, Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { CountryPicker } from '@/components/gtm/research/CountryPicker';
import type { PMFCommunity, useCustomerDiscovery } from '@/hooks/useCustomerDiscovery';
import { supabase } from '@/integrations/supabase/client';
import { FIRST_READ_INTERVIEWS } from '@/lib/pmfConversations';
import { leadDisplayHandle, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import { fitReasons, isWarm, rankPeople } from '@/lib/pmfPeople';
import { invitationsNeeded } from '@/lib/pmfPlaces';
import { cn } from '@/lib/utils';
import type { PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';
import { FINDER_LABEL, findersFor, guessKind, searchPlaces, type FinderKey } from '../../../../supabase/functions/_shared/discovery/kinds';
import { selectClass } from './shared';

/** The places from the latest search, or ready-made searches before the first one. */
export function placesFor(setup: PmfSetup, found: PMFCommunity[] | undefined): PMFCommunity[] {
  const usable = (found ?? []).filter((place) => place.url && /^https?:\/\//i.test(place.url));
  return usable.length ? usable : searchPlaces(guessKind(setup.groups[0] ?? setup.customer), setup.groups[0] ?? setup.customer, setup.topic).map((place) => ({ ...place, whyRelevant: place.why }));
}

const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];
const listed = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

const sourceName = (key: FinderKey) => (key === 'companies' ? 'company websites' : FINDER_LABEL[key]);

function Lane({ count, title, text, hot, items, action, onAction, disabled }: {
  count: number; title: string; text: string; hot?: boolean; items: Array<{ key: string; name: string; note: string; href?: string }>; action: string; onAction: () => void; disabled?: boolean;
}) {
  const quiet = hot ? 'text-primary-foreground/90' : 'text-muted-foreground';
  return (
    <section className={cn('flex min-w-0 flex-col rounded-2xl border p-6 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transform-none motion-reduce:transition-none', hot ? 'border-primary bg-primary text-primary-foreground' : 'border-border/70 bg-card')}>
      <p className="font-space-grotesk text-5xl font-semibold leading-none tabular-nums">{count}</p>
      <h3 className="mt-3 font-space-grotesk text-xl font-semibold">{title}</h3>
      <p className={cn('mt-2', quiet)}>{text}</p>
      {items.length > 0 && <ul className="mt-4 space-y-2.5">{items.map((item) => (
        <li key={item.key} className={cn('rounded-xl p-3.5', hot ? 'bg-white/[0.12]' : 'bg-muted/50')}>
          {item.href ? <a href={item.href} target="_blank" rel="noreferrer" className="break-words font-semibold underline-offset-4 hover:underline">{item.name}</a> : <p className="break-words font-semibold">{item.name}</p>}
          <p className={cn('break-words text-sm', quiet)}>{item.note}</p>
        </li>
      ))}</ul>}
      <div className="mt-auto pt-5">
        <Button type="button" size="lg" disabled={disabled} onClick={onAction} className={cn('h-auto min-h-11 w-full whitespace-normal py-2.5', hot && 'bg-white text-[#2a1650] hover:bg-[#efe8fb]')}>{action}</Button>
      </div>
    </section>
  );
}

/** Three ways to reach customers: warm people first, then the places they meet, then strangers who match. */
export function ThreeWays({ setup, leads, interviews, search, onWrite, onAddPeople, onAskPlaces, onSeeAll, onPeopleFound, asking }: {
  setup: PmfSetup; leads: PMFDiscoveryLead[]; interviews: number; search: ReturnType<typeof useCustomerDiscovery>;
  onWrite: (leadId: string) => void; onAddPeople: () => void; onAskPlaces: () => void; onSeeAll: () => void; onPeopleFound: () => Promise<void>; asking?: ReactNode;
}) {
  const { discovery, running, starting, error, nextIsFree, start } = search;
  const latest = discovery?.engine === 2 ? discovery : null;
  const [countries, setCountries] = useState<string[] | null>(null);
  const [group, setGroup] = useState(setup.groups[0] ?? null);
  const [finders, setFinders] = useState<FinderKey[] | null>(null);
  const where = countries ?? latest?.plan.countries ?? [];
  const measured = useQuery({ queryKey: ['pmf-measured-yes'], staleTime: 3_600_000, queryFn: async () => {
    const { data, error: failed } = await supabase.rpc('pmf_measured_yes_v1' as never);
    if (failed) throw failed;
    return data as unknown as { warm: number | null; cold: number | null };
  } });

  // People appear as each source finishes.
  const seen = useRef(latest?.suggestedCount ?? 0);
  useEffect(() => {
    const count = latest?.suggestedCount ?? 0;
    if (count > seen.current) void onPeopleFound();
    seen.current = count;
  }, [latest?.id, latest?.suggestedCount, onPeopleFound]);

  const waiting = rankPeople(leads.filter((lead) => lead.status === 'new' || lead.status === 'saved'), setup.groups);
  const warm = waiting.filter(isWarm), strangers = waiting.filter((lead) => !isWarm(lead));
  const places = placesFor(setup, latest?.communities);
  const kind = latest?.customerKind ?? guessKind(group ?? setup.customer);
  const missing = Math.max(0, FIRST_READ_INTERVIEWS - interviews);
  const need = invitationsNeeded(missing, measured.data);
  const sources = latest?.plan.sources ?? [];
  const available = findersFor(kind);
  const chosen = finders ?? (sources.length ? sources.map((item) => item.key) : available);
  const person = (lead: PMFDiscoveryLead) => ({ key: lead.id, name: leadDisplayHandle(lead), note: [lead.role, lead.company, lead.place].filter(Boolean).join(', ') || fitReasons(lead, setup.groups)[0] });
  const find = () => void start({ group: setup.groups.length > 1 ? group : null, countries: where, finders: finders ? available.filter((key) => finders.includes(key)) : null });
  const missed = latest?.plan.missed ?? [];
  const noNames = latest?.plan.namesAllowed === false || latest?.plan.sensitive || (latest ? latest.customerKind === 'consumer' : false);

  return (
    <section aria-labelledby="pmf-three-ways" className="space-y-6">
      <div className="space-y-2">
        <h2 id="pmf-three-ways" className="font-space-grotesk text-2xl font-semibold text-foreground sm:text-3xl">Three ways to reach {setup.customer}</h2>
        <p className="text-muted-foreground">Start with people you can reach warmly. An introduction usually gets more replies than a message to a stranger.</p>
      </div>

      <div className="grid items-center gap-5 rounded-2xl border border-border/70 bg-card p-6 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-1.5">
          <h3 className="font-space-grotesk text-xl font-semibold">{missing ? `${interviews} of ${FIRST_READ_INTERVIEWS} relevant people counted` : `${interviews} relevant people counted`}</h3>
          <p className="text-muted-foreground">
            {missing
              ? `${words[missing]} more for your initial research goal. ${need.measured ? 'From how often people say yes on PMF Lab, plan' : 'Plan'} on about ${need.warm} introductions, or about ${need.cold} messages to strangers.`
              : 'Initial research goal reached. Evidence quality and agreement determine your verdict.'}
          </p>
        </div>
        <div className="flex gap-2.5" aria-hidden="true">
          {Array.from({ length: FIRST_READ_INTERVIEWS }, (_, index) => <i key={index} className={cn('h-9 w-9 rounded-full sm:h-11 sm:w-11', index < interviews ? 'bg-primary' : 'border-2 border-dashed border-primary/50')} />)}
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-border/70 bg-card p-6">
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className={cn('grid gap-4', setup.groups.length > 1 && 'sm:grid-cols-2')}>
            {setup.groups.length > 1 && <label className="space-y-1.5"><span className="text-sm font-medium">Who</span>
              <select className={selectClass} value={group ?? ''} onChange={(event) => setGroup(event.target.value)}>{setup.groups.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
            <div className="space-y-1.5"><span className="text-sm font-medium">Where</span><CountryPicker value={where} onChange={setCountries} /></div>
          </div>
          <div className="space-y-1.5 md:pt-6 md:text-right">
            <Button type="button" size="lg" variant={latest ? 'outline' : 'default'} disabled={running || starting || (finders !== null && !finders.length && available.length > 0)} onClick={find} className="w-full md:w-auto">
              {running || starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="mr-2 h-4 w-4" aria-hidden="true" />}{running ? 'Searching…' : latest ? 'Search again' : 'Find people and places'}
            </Button>
            <p className="text-sm text-muted-foreground">{nextIsFree ? 'Your first search is free.' : '5 credits. Free if it finds fewer than 3 people.'}</p>
          </div>
        </div>
        <div role="status" className="space-y-2">
          {running && <p>{sources.length ? `Looking on ${listed(sources.map((item) => sourceName(item.key)))}, and for places where they meet.` : 'Choosing where to look.'} {latest!.suggestedCount > 0 ? `${latest!.suggestedCount} found so far.` : ''} This takes a few minutes. You can leave the page.</p>}
          {error && <p className="text-destructive">{error}</p>}
          {latest?.status === 'completed' && !running && (
            noNames
              ? <p>{latest.plan.sensitive ? 'This is a sensitive subject, so we do not look people up by name.' : 'We could not confirm an adult professional audience, so we searched for places only.'} Use the places below and ask for introductions.</p>
              : latest.suggestedCount === 0
                ? <p>{missed.length ? `We could not reach ${listed(missed.map(sourceName))}, so this search found nobody. Nothing was charged. Try again in an hour, or start with the places below.` : `We found nobody${strangers.length ? ' new' : ''} who clearly fits, so nothing was charged. Try other countries, or start with the places below.`}</p>
                : <p>{latest.suggestedCount} {latest.suggestedCount === 1 ? 'person fits' : 'people fit'} your customer.{latest.suggestedCount < 3 ? ' Fewer than three, so nothing was charged.' : ''}</p>
          )}
          {latest?.plan.limited && <p>We reached this month&rsquo;s limit for company searches, so this one only used free sources.</p>}
        </div>
        {latest && !running && available.length > 0 && !noNames && (
          <details className="group border-t border-border/70 pt-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium"><ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />Where we looked, and why</summary>
            <ul className="space-y-1 pt-1">{available.map((key) => {
              const used = sources.find((item) => item.key === key);
              return <li key={key}><label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="checkbox" className="h-5 !min-h-0 w-5 !min-w-0 shrink-0 accent-[hsl(var(--primary))]" checked={chosen.includes(key)} onChange={(event) => setFinders(event.target.checked ? [...chosen, key] : chosen.filter((item) => item !== key))} />
                <span><span className="font-medium">{FINDER_LABEL[key]}</span><span className="text-muted-foreground">{used ? `: ${used.why}.` : ': not used last time.'}</span></span>
              </label></li>;
            })}</ul>
            <p className="pt-2 text-sm text-muted-foreground">Your choice is used the next time you search. We only read public pages, and never collect from LinkedIn, Facebook or Reddit.</p>
          </details>
        )}
      </div>

      <div className="grid items-stretch gap-5 lg:grid-cols-3">
        <Lane hot count={warm.length} title="People you can reach warmly" text={warm.length ? 'You know them, they tried your demo, or someone can introduce you.' : 'Nobody yet. Think of one person who has this problem, or who knows someone who does.'}
          items={warm.slice(0, 3).map(person)} action={warm.length ? `Write to ${leadDisplayHandle(warm[0]).split(' ')[0]}` : 'Add someone you know'} onAction={() => (warm.length ? onWrite(warm[0].id) : onAddPeople())} />
        <Lane count={places.length} title="Places they meet" text="Ask the organiser for one introduction, or post your question."
          items={places.slice(0, 3).map((place) => ({ key: place.url!, name: place.name, note: place.whyRelevant ?? '', href: place.url }))} action="Prepare the question" onAction={onAskPlaces} />
        <Lane count={strangers.length} title={kind === 'local_owner' ? 'Owners you can write to' : 'People you can write to'}
          text={strangers.length ? 'They match your customer. Whether they have the problem is for you to ask.' : noNames ? 'We do not look up private people by name. Places and introductions work better here.' : 'Nobody yet. Search, and we look for people whose public pages show they match your customer.'}
          items={strangers.slice(0, 3).map(person)} action={strangers.length ? (strangers.length === 1 ? 'See this person' : `See all ${strangers.length}`) : noNames ? 'Prepare the question' : running ? 'Searching…' : 'Find people'}
          disabled={!strangers.length && !noNames && (running || starting)} onAction={() => (strangers.length ? onSeeAll() : noNames ? onAskPlaces() : find())} />
      </div>
      {asking}
    </section>
  );
}
