import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Loader2, Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { CountryPicker } from '@/components/gtm/research/CountryPicker';
import type { PMFCommunity, useCustomerDiscovery } from '@/hooks/useCustomerDiscovery';
import { supabase } from '@/integrations/supabase/client';
import { FIRST_READ_INTERVIEWS } from '@/lib/pmfConversations';
import { leadDisplayHandle, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import { isWarm, rankPeople } from '@/lib/pmfPeople';
import { invitationsNeeded } from '@/lib/pmfPlaces';
import { captureEvent } from '@/lib/analytics';
import { countryNames } from '@/lib/researchCountries';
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

const sourceName = (key: FinderKey) => (key === 'companies' ? 'company websites' : key === 'businesses' ? 'a list of real businesses' : FINDER_LABEL[key]);
const MAX_COUNTRIES = 6, FEW = 10;

/** Paid panels for live interviews (checked 2026-12-30). The founder's own account and money. */
const PANELS = [['Respondent', 'https://www.respondent.io'], ['User Interviews', 'https://www.userinterviews.com/recruit']] as const;
export type FindWay = 'know' | 'search';
const WAYS: Array<{ value: FindWay; title: string; text: string }> = [
  { value: 'know', title: 'Add someone you know', text: 'They answer most often. Start here.' },
  { value: 'search', title: 'Search for people', text: 'We look for strangers who match.' },
];

/** Step 1: one person the founder knows, or a search. Then the places customers meet, and everyone found so far. */
export function FindPeople({ setup, leads, interviews, search, way, onWay, onTalk, onAskPlaces, onPeopleFound, asking, known, list }: {
  setup: PmfSetup; leads: PMFDiscoveryLead[]; interviews: number; search: ReturnType<typeof useCustomerDiscovery>;
  way: FindWay; onWay: (way: FindWay) => void; onTalk: (leadId: string) => void; onAskPlaces: () => void; onPeopleFound: () => Promise<void>; asking?: ReactNode;
  /** The form to add one person, and the list of everyone. */
  known: ReactNode; list: ReactNode;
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
  const next = waiting[0] ?? null, strangers = waiting.filter((lead) => !isWarm(lead));
  const places = placesFor(setup, latest?.communities);
  const kind = latest?.customerKind ?? guessKind(group ?? setup.customer);
  const missing = Math.max(0, FIRST_READ_INTERVIEWS - interviews);
  const need = invitationsNeeded(missing, measured.data);
  const sources = latest?.plan.sources ?? [];
  const available = findersFor(kind);
  const chosen = finders ?? (sources.length ? sources.map((item) => item.key) : available);
  const find = () => void start({ group: setup.groups.length > 1 ? group : null, countries: where, finders: finders ? available.filter((key) => finders.includes(key)) : null });
  const findAnywhere = () => { setCountries([]); void start({ group: setup.groups.length > 1 ? group : null, countries: [], finders: null }); };
  const missed = latest?.plan.missed ?? [];
  const looked = latest?.plan.countries?.length ? countryNames(latest.plan.brief?.targets ?? []) : [];
  const checked = latest?.plan.progress;
  const moreLeft = (latest?.plan.countries?.length ?? 0) > MAX_COUNTRIES;
  const noNames = latest?.plan.namesAllowed === false || latest?.plan.sensitive || (latest ? latest.customerKind === 'consumer' : false);

  return (
    <section aria-labelledby="pmf-find" className="space-y-6">
      <div className="space-y-2">
        <h2 id="pmf-find" className="break-words font-space-grotesk text-2xl font-semibold text-foreground sm:text-3xl">Find {setup.customer} to talk to</h2>
        <p className="text-muted-foreground">
          {missing
            ? `You need ${words[missing].toLowerCase()} more ${missing === 1 ? 'conversation' : 'conversations'} for a first read. ${need.measured ? 'From how often people say yes on PMF Lab, plan' : 'Plan'} on about ${need.warm} introductions, or about ${need.cold} messages to strangers.`
            : 'You have enough conversations for a first read. Add more people to test your verdict.'}
        </p>
      </div>

      {next && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#2a1650] p-5 text-white sm:px-7">
          <p className="min-w-0 break-words text-lg">{waiting.length === 1 ? `${leadDisplayHandle(next)} is ready to invite.` : `${waiting.length} people are ready to invite. Start with ${leadDisplayHandle(next)}.`}</p>
          <Button type="button" size="lg" className="h-auto min-h-11 max-w-full whitespace-normal bg-white py-2.5 text-[#2a1650] hover:bg-[#efe8fb]" onClick={() => onTalk(next.id)}>Invite {leadDisplayHandle(next).split(' ')[0]}</Button>
        </div>
      )}

      <div role="group" aria-label="How do you want to find people?" className="grid gap-3 sm:grid-cols-2">
        {WAYS.map((item) => (
          <button key={item.value} type="button" aria-pressed={way === item.value} onClick={() => onWay(item.value)}
            className={cn('rounded-2xl border p-5 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transform-none motion-reduce:transition-none', way === item.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border/70 bg-card text-foreground')}>
            <span className="block font-space-grotesk text-xl font-semibold">{item.title}</span>
            <span className={cn('mt-1 block', way === item.value ? 'text-primary-foreground/90' : 'text-muted-foreground')}>{item.text}</span>
          </button>
        ))}
      </div>

      <div hidden={way !== 'know'}>{known}</div>

      <div hidden={way !== 'search'} className="space-y-4 rounded-2xl border border-border/70 bg-card p-6">
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className={cn('grid gap-4', setup.groups.length > 1 && 'sm:grid-cols-2')}>
            {setup.groups.length > 1 && <label className="space-y-1.5"><span className="text-sm font-medium">Who</span>
              <select className={selectClass} value={group ?? ''} onChange={(event) => setGroup(event.target.value)}>{setup.groups.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
            <div className="space-y-1.5"><span className="text-sm font-medium">Where</span><CountryPicker value={where} onChange={setCountries} note={where.length > MAX_COUNTRIES ? `Each search looks in ${MAX_COUNTRIES} of these countries. Search again to look in the next ones.` : where.length ? 'We look only in these countries.' : 'No country chosen: we look in several.'} /></div>
          </div>
          <div className="space-y-1.5 md:pt-6 md:text-right">
            <Button type="button" size="lg" variant={latest ? 'outline' : 'default'} disabled={running || starting || (finders !== null && !finders.length && available.length > 0)} onClick={find} className="w-full md:w-auto">
              {running || starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="mr-2 h-4 w-4" aria-hidden="true" />}{running ? 'Searching…' : latest ? 'Search again' : 'Find people and places'}
            </Button>
            <p className="text-sm text-muted-foreground">{nextIsFree ? 'Your first search is free.' : '5 credits. Free if it finds fewer than 3 people.'}</p>
          </div>
        </div>
        <div role="status" className="space-y-2">
          {running && <p>{checked ? `Checked ${checked.checked} businesses in ${listed(checked.towns.slice(-3))}.` : sources.length ? `Looking on ${listed(sources.map((item) => sourceName(item.key)))}, and for places where they meet.` : 'Choosing where to look.'} {latest!.suggestedCount > 0 ? `${latest!.suggestedCount} found so far.` : ''} This takes about two minutes. You can leave the page.</p>}
          {error && <p className="text-destructive">{error}</p>}
          {latest?.status === 'completed' && !running && (
            noNames
              ? <p>{latest.plan.sensitive ? 'This is a sensitive subject, so we do not look people up by name.' : 'We could not confirm an adult professional audience, so we searched for places only.'} Use the places below and ask for introductions.</p>
              : latest.suggestedCount === 0
                ? <p>{missed.length ? `We could not reach ${listed(missed.map(sourceName))}, so this search found nobody. Nothing was charged. Try again in an hour, or start with the places below.` : `We found nobody${strangers.length ? ' new' : ''} who clearly fits, so nothing was charged. ${moreLeft ? 'Search again to look in the next countries' : 'Try other countries'}, or start with the places below.`}</p>
                : <p>{latest.suggestedCount} {latest.suggestedCount === 1 ? 'person fits' : 'people fit'} your customer.{looked.length ? ` We looked in ${listed(looked)}.` : ''}{latest.suggestedCount < 3 ? ' Fewer than three, so nothing was charged.' : moreLeft ? ' Search again to look in the next countries.' : ''}</p>
          )}
          {latest?.status === 'completed' && !running && !noNames && latest.suggestedCount < FEW && Boolean(latest.plan.countries?.length) && !moreLeft && (
            <Button type="button" variant="outline" disabled={starting} onClick={findAnywhere}>Look in more countries</Button>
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
            <p className="pt-2 text-sm text-muted-foreground">Your choice is used the next time you search. We only read public pages, and never collect from LinkedIn, Facebook or Reddit. Business list from <a href="https://overturemaps.org" target="_blank" rel="noreferrer" className="underline underline-offset-4">Overture Maps</a>; some names from official company registers: Norway (Brønnøysund Register Centre, NLOD), Czechia (ARES) and the UK (Companies House).</p>
          </details>
        )}
      </div>

      <div className="rounded-2xl border border-border/70 bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h3 className="font-space-grotesk text-xl font-semibold">Places they meet</h3>
            <p className="text-muted-foreground">Ask the organiser for one introduction, or post your question.</p>
          </div>
          {!asking && <Button type="button" variant="outline" onClick={onAskPlaces}>Prepare the question</Button>}
        </div>
        <ul className="mt-4 grid gap-3 md:grid-cols-3">{places.slice(0, 3).map((place) => (
          <li key={place.url} className="min-w-0 rounded-xl bg-muted/50 p-3.5">
            <a href={place.url!} target="_blank" rel="noreferrer" className="break-words font-semibold underline-offset-4 hover:underline">{place.name}</a>
            <p className="break-words text-sm text-muted-foreground">{place.whyRelevant}</p>
          </li>
        ))}</ul>
      </div>
      {asking}

      {list}

      <details className="group rounded-2xl border border-border/70 bg-card px-6 py-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium"><ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />Pay to reach people you cannot find</summary>
        <div className="space-y-2 pb-3">
          <p className="text-muted-foreground">These services find people and pay them for their time. You pay the service directly; we earn nothing. When you add the conversation, tick “I paid or rewarded them”: it counts for half, because paid people are kinder.</p>
          <ul className="flex flex-wrap gap-x-6">{PANELS.map(([label, href]) => <li key={label}><a href={href} target="_blank" rel="noreferrer" onClick={() => captureEvent('pmf_paid_panel_opened', { panel: label })} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">{label}</a></li>)}</ul>
        </div>
      </details>
    </section>
  );
}
