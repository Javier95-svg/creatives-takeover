import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { PmfDecision } from '@/hooks/usePmfDecision';
import { suggestSetup } from '@/lib/pmfLab';
import { mentionsPrice, buildClaims, testChange, CLAIM_TITLE, type Claim, type PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';
import type { EarlierTest } from '@/lib/pmfLab';
import { Card, dayLabel, Heading } from './shared';

/**
 * What the founder is testing: who, which problem, and the five claims a
 * conversation can prove wrong. Filled in from their own work, then confirmed.
 */
export function PmfSetupForm({ lab, contextId, onDone, onCancel }: { lab: PmfDecision; contextId: string; onDone: () => void; onCancel?: () => void }) {
  const [customer, setCustomer] = useState(lab.setup?.customer ?? '');
  const [problem, setProblem] = useState(lab.setup?.problem ?? '');
  const [topic, setTopic] = useState(lab.setup?.topic ?? '');
  const [groups, setGroups] = useState((lab.setup?.groups ?? []).join(', '));
  const [bookingUrl, setBookingUrl] = useState(lab.setup?.bookingUrl ?? '');
  // Only the claims the founder changed by hand; the rest follow the fields above.
  const [edited, setEdited] = useState<Partial<Record<Claim['key'], string>>>(() => {
    if (!lab.setup) return {};
    const standard = buildClaims(lab.setup);
    return Object.fromEntries(lab.claims.filter((claim) => standard.find((item) => item.key === claim.key)?.statement !== claim.statement).map((claim) => [claim.key, claim.statement]));
  });
  const [focus, setFocus] = useState<Claim['key']>(lab.setup?.focus ?? 'problem');
  const [buyer,setBuyer] = useState(lab.setup?.buyer ?? '');
  const [window,setWindow] = useState(lab.setup?.window ?? '');
  const [behavior,setBehavior] = useState(lab.setup?.behavior ?? '');
  const [eventType,setEventType] = useState(lab.setup?.requiredEvent ?? '');
  const [amount, setAmount] = useState(String(lab.setup?.payment?.amount ?? ''));
  const [currency, setCurrency] = useState(lab.setup?.payment?.currency ?? 'USD');
  const [disproof, setDisproof] = useState<Record<string,string>>(Object.fromEntries(lab.claims.map(c => [c.key,c.disproof])));
  const [from, setFrom] = useState<string[]>([]);
  const [loading, setLoading] = useState(!lab.setup);
  const [saving, setSaving] = useState(false);
  const asked = useRef<string | null>(null);
  const [sameTest, setSameTest] = useState<boolean | null>(null);
  const [earlier, setEarlier] = useState<EarlierTest[]>([]);
  const loadEarlier = useRef(lab.earlierTests);
  loadEarlier.current = lab.earlierTests;
  const current = lab.setup?.revision;
  useEffect(() => {
    if (!current) return;
    let active = true;
    loadEarlier.current().then((rows) => { if (active) setEarlier(rows.filter((row) => row.revision !== current)); })
      .catch((error) => console.warn('Earlier tests could not load:', error));
    return () => { active = false; };
  }, [current]);

  useEffect(() => {
    if (lab.setup || asked.current === contextId) return;
    asked.current = contextId;
    suggestSetup(contextId).then(({ setup, from: sources }) => {
      if (asked.current !== contextId || !setup) return;
      setCustomer((value) => value || setup.customer);
      setProblem((value) => value || setup.problem);
      setTopic((value) => value || (setup.topic === 'this problem' ? '' : setup.topic));
      setGroups((value) => value || setup.groups.join(', '));
      setFrom(sources);
    }).catch((error) => console.warn('No suggestion for this idea:', error))
      .finally(() => { if (asked.current === contextId) setLoading(false); });
  }, [contextId, lab.setup]);

  const ready = customer.trim().length >= 3 && problem.trim().length >= 8;
  const claims = buildClaims({ customer: customer.trim() || 'these customers', topic: topic.trim() || 'this problem' });

  const next: PmfSetup = { customer, problem, topic, focus, buyer, window, behavior, requiredEvent: amount ? 'paid' : eventType === 'pilot' || eventType === 'other' ? eventType : undefined, revision: lab.setup?.revision ?? 1, payment: amount ? { amount: Number(amount), currency } : undefined, groups: groups.split(',').map((item) => item.trim()).filter(Boolean), bookingUrl: bookingUrl.trim() || undefined };
  const nextClaims = claims.map((claim) => ({ ...claim, disproof: disproof[claim.key] ?? claim.disproof, statement: edited[claim.key] ?? claim.statement }));
  // An edit can put evidence aside, so the founder decides before saving.
  const change = lab.setup && ready ? testChange(lab.setup, next, nextClaims) : { changed: false, terms: false };
  const counted = lab.eligible.length;
  const commitments = lab.eligible.filter((item) => item.claim === 'commitment').length;
  const asks = change.changed && counted > 0;
  const findingsText = (count: number) => `${count} ${count === 1 ? 'finding' : 'findings'}`;
  const keeps = !change.terms || !commitments ? `Your ${findingsText(counted)} ${counted === 1 ? 'keeps' : 'keep'} counting.`
    : `${findingsText(counted - commitments)} ${counted - commitments === 1 ? 'keeps' : 'keep'} counting. Check the ${commitments} about commitment again, because what you ask of people changed.`;

  const restore = async (test: EarlierTest) => {
    setSaving(true);
    try {
      await lab.restoreTest(test.revision);
      toast.success(`You are back on test ${test.revision}. Its findings count again.`);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not go back. Try again.');
    } finally { setSaving(false); }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || (asks && sameTest === null)) return;
    if (!amount && (eventType === 'paid' || mentionsPrice(edited.commitment ?? ''))) {
      toast.error('Set the minimum payment and currency to test your price claim.');
      return;
    }
    setSaving(true);
    try {
      await lab.saveSetup(next, nextClaims, asks ? sameTest === true : false);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save. Try again.');
    } finally { setSaving(false); }
  };

  return (
    <Card>
      <form onSubmit={submit} className="space-y-6">
        <div className="space-y-2">
          <Heading>What are you testing?</Heading>
          <p className="text-muted-foreground">
            {loading ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Reading what you already wrote…</span>
              : from.length ? `Filled in from ${from.join(', ').replace(/, ([^,]*)$/, ' and $1')}. Change anything that is wrong.`
              : 'Say who has the problem and what it is. Your interviews test the rest.'}
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="pmf-customer">Who has the problem?</Label>
            <Input id="pmf-customer" value={customer} maxLength={90} onChange={(event) => setCustomer(event.target.value)} placeholder="e.g. independent salon owners" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pmf-topic">The problem in a few words</Label>
            <Input id="pmf-topic" value={topic} maxLength={70} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. last-minute cancellations" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="pmf-problem">What happens to them?</Label>
            <Textarea id="pmf-problem" rows={2} value={problem} maxLength={300} onChange={(event) => setProblem(event.target.value)} placeholder="e.g. Customers cancel an hour before and the slot stays empty." required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pmf-groups">Kinds of customer to compare (optional)</Label>
            <Input id="pmf-groups" value={groups} onChange={(event) => setGroups(event.target.value)} placeholder="e.g. salons, clinics" aria-describedby="pmf-groups-hint" />
            <p id="pmf-groups-hint" className="text-sm text-muted-foreground">Separate them with commas, four at most.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pmf-booking">Your booking link (optional)</Label>
            <Input id="pmf-booking" type="url" pattern="https://.+" title="A link that starts with https://" value={bookingUrl} onChange={(event) => setBookingUrl(event.target.value)} placeholder="https://" aria-describedby="pmf-booking-hint" />
            <p id="pmf-booking-hint" className="text-sm text-muted-foreground">Only if you already use a calendar tool. You can also add free times on the next page.</p>
          </div>
        </div>
        {ready && (
          <><label className="block">Which assumption is riskiest?
            <select className="block w-full rounded border bg-background p-2" value={focus} onChange={e => setFocus(e.target.value as Claim['key'])}>
              {claims.map(c => <option key={c.key} value={c.key}>{CLAIM_TITLE[c.key]}</option>)}
            </select>
          </label>
          <details className="space-y-2">
            <summary className="cursor-pointer">Define the buyer, time window and action</summary>
            <label className="block">Who decides?<input className="block w-full rounded border bg-background p-2" maxLength={90} value={buyer} onChange={e => setBuyer(e.target.value)} placeholder="Unknown"/></label>
            <label className="block">Time window<input className="block w-full rounded border bg-background p-2" maxLength={80} value={window} onChange={e => setWindow(e.target.value)} placeholder="e.g. Within 30 days of the offer"/></label>
            <label className="block">Required evidence<select className="block w-full rounded border bg-background p-2" disabled={!!amount} value={amount ? 'paid' : eventType} onChange={e => setEventType(e.target.value)}>
              <option value="">Any concrete commitment beyond a meeting</option><option value="paid">Actual payment</option><option value="pilot">Started a pilot</option><option value="other">Another costly action</option>
            </select></label>
            <label className="block">What must they actually do?<input className="block w-full rounded border bg-background p-2" maxLength={160} required={!amount && eventType === 'other'} value={behavior} onChange={e => setBehavior(e.target.value)} placeholder="e.g. Move their active project into the pilot"/></label>
          </details>
          <label className="block">Minimum actual payment for a positive commitment (optional)
            <input className="ml-2 w-28 rounded border bg-background p-2" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} />
            <input aria-label="Currency" className="ml-2 w-20 rounded border bg-background p-2" required={!!amount} pattern="[A-Z]{3}" maxLength={3} value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} />
          </label>
          <p className="text-sm text-muted-foreground">If one of your claims names a price, enter it above.</p>
          <details className="group border-t border-border/70 pt-4" open={Boolean(lab.setup)}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium text-foreground">
              The five claims your interviews will test<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
            </summary>
            <ol className="mt-3 grid gap-4 md:grid-cols-2">
              {claims.map((claim) => (
                <li key={claim.key} className="space-y-1.5">
                  <Label htmlFor={`pmf-claim-${claim.key}`}>{CLAIM_TITLE[claim.key]}</Label>
                  <Textarea id={`pmf-claim-${claim.key}`} rows={2} minLength={10} required maxLength={240} value={edited[claim.key] ?? claim.statement} onChange={(event) => setEdited((current) => ({ ...current, [claim.key]: event.target.value }))} />
                  <label className="block text-sm">Proved wrong if
                    <Textarea minLength={10} required maxLength={240} value={disproof[claim.key] ?? claim.disproof} onChange={e => setDisproof({...disproof,[claim.key]:e.target.value})} />
                  </label>
                </li>
              ))}
            </ol>
          </details></>
        )}
        {asks && (
          <fieldset className="space-y-3 rounded-xl border border-primary/50 p-4">
            <legend className="px-1 font-semibold text-foreground">Is this still the same test?</legend>
            {([[true, 'Yes, the same test', keeps],
              [false, 'No, a new test', `Your ${findingsText(counted)} ${counted === 1 ? 'stops' : 'stop'} counting until you check ${counted === 1 ? 'it' : 'them'} again. You can go back to this test later.`]] as const).map(([value, label, hint]) => (
              <label key={label} className="flex min-h-11 cursor-pointer items-start gap-3">
                <input type="radio" name="pmf-same-test" className="mt-1 h-4 w-4 accent-primary" checked={sameTest === value} onChange={() => setSameTest(value)} />
                <span><span className="font-medium text-foreground">{label}</span><span className="block text-sm text-muted-foreground">{hint}</span></span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="lg" disabled={!ready || saving || (asks && sameTest === null)}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}{lab.setup ? 'Save changes' : 'Start testing this'}</Button>
          {onCancel && <Button type="button" size="lg" variant="outline" onClick={onCancel}>Cancel</Button>}
        </div>
      </form>
      {earlier.length > 0 && (
        <details className="group mt-6 border-t border-border/70 pt-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium text-foreground">
            Earlier tests ({earlier.length})<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
          </summary>
          <ul className="mt-2 divide-y divide-border/70">
            {earlier.map((test) => (
              <li key={test.revision} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0"><span className="font-medium text-foreground">Test {test.revision}, until {dayLabel(test.replaced_at)}</span>
                  <span className="block break-words text-sm text-muted-foreground">{test.setup.topic} with {test.setup.customer}{test.setup.payment ? `, ${test.setup.payment.currency} ${test.setup.payment.amount}` : ''}</span></span>
                <Button type="button" variant="outline" disabled={saving} onClick={() => void restore(test)}>Go back to this test</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
