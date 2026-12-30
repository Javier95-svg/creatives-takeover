import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { PmfDecision } from '@/hooks/usePmfDecision';
import { suggestSetup } from '@/lib/pmfLab';
import { buildClaims, CLAIM_TITLE, type Claim } from '../../../../supabase/functions/_shared/pmf-claims';
import { Card, Heading } from './shared';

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
  const [from, setFrom] = useState<string[]>([]);
  const [loading, setLoading] = useState(!lab.setup);
  const [saving, setSaving] = useState(false);
  const asked = useRef<string | null>(null);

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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setSaving(true);
    try {
      await lab.saveSetup(
        { customer, problem, topic, groups: groups.split(',').map((item) => item.trim()).filter(Boolean), bookingUrl: bookingUrl.trim() || undefined },
        claims.map((claim) => ({ ...claim, statement: edited[claim.key] ?? claim.statement })),
      );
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
          <details className="group border-t border-border/70 pt-4" open={Boolean(lab.setup)}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium text-foreground">
              The five claims your interviews will test<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
            </summary>
            <ol className="mt-3 grid gap-4 md:grid-cols-2">
              {claims.map((claim) => (
                <li key={claim.key} className="space-y-1.5">
                  <Label htmlFor={`pmf-claim-${claim.key}`}>{CLAIM_TITLE[claim.key]}</Label>
                  <Textarea id={`pmf-claim-${claim.key}`} rows={2} maxLength={240} value={edited[claim.key] ?? claim.statement} onChange={(event) => setEdited((current) => ({ ...current, [claim.key]: event.target.value }))} />
                  <p className="text-sm text-muted-foreground">Proved wrong if: {claim.disproof}</p>
                </li>
              ))}
            </ol>
          </details>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="lg" disabled={!ready || saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}{lab.setup ? 'Save changes' : 'Start testing this'}</Button>
          {onCancel && <Button type="button" size="lg" variant="outline" onClick={onCancel}>Cancel</Button>}
        </div>
      </form>
    </Card>
  );
}
