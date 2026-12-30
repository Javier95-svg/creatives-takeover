import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PMFAskCommunity } from '@/components/pmf/PMFAskCommunity';
import type { PMFCommunity } from '@/hooks/useCustomerDiscovery';
import { captureEvent } from '@/lib/analytics';
import { supabase } from '@/integrations/supabase/client';
import { canIntroduce, draftAsk, OUTCOME_LABEL, type AskedFor, type AskOutcome, type PlaceAsk } from '@/lib/pmfPlaces';
import type { PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';
import { Card, Heading, dayLabel, selectClass } from './shared';

const asks = () => (supabase as any).from('pmf_place_asks');

/** Asking an organiser for one introduction, or a group a question, from the founder's own account. */
export function PlaceAsks({ contextId, setup, places, onIntroduced, onLeadAdded }: {
  contextId: string; setup: PmfSetup; places: PMFCommunity[]; onIntroduced: (placeName: string) => void; onLeadAdded: () => void;
}) {
  const cache = useQueryClient();
  const queryKey = ['pmf-place-asks', contextId];
  const usable = places.filter((place): place is PMFCommunity & { url: string } => Boolean(place.url));
  const [url, setUrl] = useState(usable[0]?.url ?? '');
  const place = usable.find((item) => item.url === url) ?? usable[0];
  const [wanted, setWanted] = useState<AskedFor>('introduction');
  const askedFor: AskedFor = canIntroduce(place?.type) ? wanted : 'question';
  const draft = place ? draftAsk({ askedFor, place: place.name, customer: setup.customer, topic: setup.topic }) : '';
  const [text, setText] = useState(draft);
  useEffect(() => setText(draft), [draft]);

  const saved = useQuery({ queryKey, queryFn: async (): Promise<PlaceAsk[]> => {
    const { data, error } = await asks().select('id, place_name, place_url, asked_for, outcome, created_at').eq('validation_context_id', contextId).order('created_at', { ascending: false });
    if (error) throw error;
    return data ?? [];
  } });
  const refresh = () => cache.invalidateQueries({ queryKey });
  const failed = () => { toast.error('That was not saved. Try again.'); };
  const asked = useMutation({ onSuccess: refresh, onError: failed, mutationFn: async () => {
    const { error } = await asks().upsert({ validation_context_id: contextId, place_name: place!.name.slice(0, 120), place_url: place!.url.slice(0, 500), asked_for: askedFor, outcome: 'waiting' }, { onConflict: 'validation_context_id,place_url' });
    if (error) throw error;
    captureEvent('pmf_place_asked', { asked_for: askedFor, place_type: place!.type ?? 'unknown' });
  } });
  const answer = useMutation({ onSuccess: refresh, onError: failed, mutationFn: async ({ ask, outcome }: { ask: PlaceAsk; outcome: AskOutcome }) => {
    const { error } = await asks().update({ outcome }).eq('id', ask.id);
    if (error) throw error;
    captureEvent('pmf_place_answered', { outcome, asked_for: ask.asked_for });
    if (outcome === 'introduced') onIntroduced(ask.place_name);
  } });
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success('Copied. Send it from your own account.'); captureEvent('pmf_place_ask_copied', { asked_for: askedFor }); }
    catch { toast.error('Could not copy. Select the text and copy it by hand.'); }
  };

  return (
    <Card id="pmf-place-asks" className="space-y-6">
      <div className="space-y-2">
        <Heading>Ask where they meet</Heading>
        <p className="text-muted-foreground">One introduction from an organiser is worth many messages to strangers. Read the rules of a group before you post in it.</p>
      </div>
      {place && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="pmf-place">Where</Label>
              <select id="pmf-place" className={selectClass} value={place.url} onChange={(event) => setUrl(event.target.value)}>{usable.map((item) => <option key={item.url} value={item.url}>{item.name}</option>)}</select></div>
            {canIntroduce(place.type) && (
              <fieldset className="space-y-1"><legend className="text-sm font-medium">What to ask for</legend>
                {([['introduction', 'One introduction, from the organiser'], ['question', 'An answer, from the group']] as const).map(([value, label]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3"><input type="radio" name="pmf-asked-for" checked={wanted === value} onChange={() => setWanted(value)} className="h-5 !min-h-0 w-5 !min-w-0 shrink-0 accent-[hsl(var(--primary))]" />{label}</label>
                ))}
              </fieldset>
            )}
            {place.whyRelevant && <p className="text-muted-foreground">{place.whyRelevant}.</p>}
            <a href={place.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-primary underline underline-offset-4">Open {place.name}<ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" /></a>
          </div>
          <div className="space-y-3">
            <Label htmlFor="pmf-place-text">{askedFor === 'introduction' ? 'Message to the organiser' : 'Your question'}</Label>
            <Textarea id="pmf-place-text" rows={askedFor === 'introduction' ? 11 : 7} value={text} onChange={(event) => setText(event.target.value)} />
            <div className="flex flex-wrap gap-3">
              <Button type="button" onClick={() => void copy()}><Copy className="mr-2 h-4 w-4" aria-hidden="true" />Copy</Button>
              <Button type="button" variant="outline" disabled={asked.isPending} onClick={() => asked.mutate()}><Check className="mr-2 h-4 w-4" aria-hidden="true" />I asked</Button>
            </div>
          </div>
        </div>
      )}
      {saved.isError && <p className="text-muted-foreground">The places you asked could not load. Reload the page to see them.</p>}
      {Boolean(saved.data?.length) && (
        <div className="border-t border-border/70 pt-5">
          <h3 className="font-semibold">Places you asked</h3>
          <ul className="divide-y divide-border/70">{saved.data!.map((ask) => (
            <li key={ask.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <p className="min-w-0"><span className="font-medium">{ask.place_name}</span><span className="block text-sm text-muted-foreground">{OUTCOME_LABEL[ask.outcome]}. Asked {dayLabel(ask.created_at)}.</span></p>
              {ask.outcome === 'waiting' && <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" className="!text-primary-foreground" disabled={answer.isPending} onClick={() => answer.mutate({ ask, outcome: 'introduced' })}>They introduced me to someone</Button>
                {ask.asked_for === 'question' && <Button type="button" size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ ask, outcome: 'answered' })}>They answered</Button>}
                <Button type="button" size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ ask, outcome: 'no' })}>They said no</Button>
              </div>}
            </li>
          ))}</ul>
        </div>
      )}
      <PMFAskCommunity validationContextId={contextId} stage="problem_discovery" audience={setup.customer} problem={setup.problem} onLeadAdded={onLeadAdded} />
    </Card>
  );
}
