import { exclusion, inTest, type Observation } from '../../../../supabase/functions/_shared/pmf-findings';
import { useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { PmfDecision } from '@/hooks/usePmfDecision';
import { CLAIM_TITLE } from '../../../../supabase/functions/_shared/pmf-claims';
import { verdictWord, type ConversationRow, type EvidenceItem, type FindingClaim } from '../../../../supabase/functions/_shared/pmf-findings';
import { CLAIMS, type Strength } from '../../../../supabase/functions/_shared/pmf-verdict';
import { Card, Finding, Heading, selectClass, STRENGTH_LABEL } from './shared';

const CLAIM_OPTIONS: Array<[FindingClaim, string]> = [...CLAIMS.map((key): [FindingClaim, string] => [key, CLAIM_TITLE[key]]), ['other_problem', 'They have a different problem']];

function ClaimFields({ id, value, onChange }: { id: string; value: Pick<EvidenceItem, 'claim' | 'supports' | 'strength'>; onChange: (value: Pick<EvidenceItem, 'claim' | 'supports' | 'strength'>) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1.5"><Label htmlFor={`${id}-claim`}>It is about</Label>
        <select id={`${id}-claim`} className={selectClass} value={value.claim} onChange={(event) => { const claim = event.target.value as FindingClaim; onChange({ ...value, claim, supports: claim === 'other_problem' ? true : value.supports }); }}>
          {CLAIM_OPTIONS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
      <div className="space-y-1.5"><Label htmlFor={`${id}-side`}>It speaks</Label>
        <select id={`${id}-side`} className={selectClass} disabled={value.claim === 'other_problem'} value={value.supports ? 'for' : 'against'} onChange={(event) => onChange({ ...value, supports: event.target.value === 'for' })}>
          <option value="for">For it</option><option value="against">Against it</option></select></div>
      <div className="space-y-1.5"><Label htmlFor={`${id}-strength`}>What they gave you</Label>
        <select id={`${id}-strength`} className={selectClass} value={value.strength} onChange={(event) => onChange({ ...value, strength: event.target.value as Strength })}>
          {Object.entries(STRENGTH_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
    </div>
  );
}

/**
 * What the reading suggested. Nothing counts until the founder keeps it, and
 * a finding only says "They said it" when the words are in the transcript.
 */
export function FindingsReview({ lab, conversation, left, onReadRest, onClose }: {
  lab: PmfDecision; conversation: ConversationRow; left: { from: number; total: number } | null;
  onReadRest: () => Promise<void>; onClose: () => void;
}) {
  const items = lab.items.filter((item) => item.interview_id === conversation.id && item.status !== 'rejected');
  const [drafts, setDrafts] = useState<Record<string, Partial<Pick<EvidenceItem, 'claim' | 'supports' | 'strength' | 'observation' | 'theme'>>>>({});
  const [dropped, setDropped] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [own, setOwn] = useState<Pick<EvidenceItem, 'claim' | 'supports' | 'strength'>>({ claim: 'problem', supports: true, strength: 'example' });
  const [statement, setStatement] = useState('');
  const [source, setSource] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'add' | 'read' | null>(null);
  useEffect(() => { setSource(null); setDrafts({}); setDropped(new Set()); setEditing(null); setAdding(false); }, [conversation.id]);

  const run = async (what: 'save' | 'add' | 'read', work: () => Promise<void>) => {
    setBusy(what);
    try { await work(); } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save. Try again.'); } finally { setBusy(null); }
  };
  const revision = lab.setup?.revision ?? 1;
  const pending = items.some(i => !dropped.has(i.id) && (i.status === 'suggested' || drafts[i.id] || !inTest(i, lab.setup) || ((i.origin === 'ai_reading' || revision > 1) && !i.observation?.verified))
    && !drafts[i.id]?.observation?.verified);
  const save = () => run('save', async () => {
    const before = lab.view.result.verdict;
    // What was already kept and not touched needs no second save.
    const touched = items.filter((item) => item.status !== 'accepted' || drafts[item.id] || dropped.has(item.id));
    const answer = await lab.reviewItems(conversation.id, touched.map((item) => ({ id: item.id, ...drafts[item.id], status: dropped.has(item.id) ? 'rejected' : 'accepted' })));
    if (!answer) { toast.error('Findings saved. Retry the workspace refresh.'); onClose(); return; }
    toast.success(answer.result.verdict !== before ? `The verdict is now: ${verdictWord(answer.result.verdict)}.` : 'Saved. Your evidence is up to date.');
    onClose();
  });
  const add = () => run('add', async () => {
    await lab.addItem(conversation.id, { ...own, statement: statement.trim() });
    setStatement(''); setAdding(false);
  });

  return (
    <Card id="pmf-review" className="border-primary/50">
      <Heading>Check what {conversation.interviewee_name} told you</Heading>
      <p className="mt-2 text-muted-foreground">Keep what is right, correct what is not. Only what you keep counts.</p>
      {lab.readable.has(conversation.id) && <details className="my-4" onToggle={e => {
        if (e.currentTarget.open) void lab.loadTranscript(conversation.id).then(setSource).catch(() => toast.error('Could not load the source.'));
        else setSource(null);
      }}>
        <summary className="cursor-pointer">Check the full source before confirming</summary>
        <p className="max-h-72 overflow-auto whitespace-pre-wrap break-words p-2 text-sm">{source ?? 'Loading source…'}</p>
      </details>}
      {pending && <p role="status">Check each new or changed finding, or leave it out, before saving.</p>}
      {items.length === 0 && <p className="mt-5 rounded-lg border border-dashed border-border p-4">Nothing in this conversation speaks for or against your claims yet. Add what you heard, or ask more specific questions next time.</p>}
      <ul className="mt-5 divide-y divide-border/70 border-y border-border/70">
        {items.map((item) => {
          const shown = { ...item, ...drafts[item.id] };
          const out = dropped.has(item.id);
          const obs = shown.observation ?? {};
          const patch = (fields: Partial<EvidenceItem>, extra: Observation = {}) => setDrafts(current => ({
            ...current, [item.id]: { ...current[item.id], ...fields, observation: { ...obs, verified: false, revision, ...extra } }
          }));
          const test = lab.claims.find(c => c.key === shown.claim);
          const reason = exclusion(shown, lab.setup);
          return (
            <li key={item.id} className="space-y-3 py-5">
              <div className={out ? 'opacity-50' : undefined}>
                <p className="mb-2 text-sm font-medium text-foreground">{shown.claim === 'other_problem' ? 'A different problem' : `${shown.supports ? 'For' : 'Against'}: ${CLAIM_TITLE[shown.claim]}`}</p>
                <Finding item={shown} />
                {item.quote && <p className="mt-1 pl-6 text-sm text-muted-foreground">{item.statement}</p>}
              </div>
              <div className="flex flex-wrap gap-2 pl-6">
                <Button type="button" size="sm" variant="outline" aria-pressed={out} onClick={() => setDropped((ids) => { const next = new Set(ids); if (!next.delete(item.id)) next.add(item.id); return next; })}>{out ? 'Keep it' : 'Leave it out'}</Button>
                {!out && <Button type="button" size="sm" variant="ghost" aria-expanded={editing === item.id} onClick={() => setEditing(editing === item.id ? null : item.id)}>Correct it</Button>}
              </div>
              {!out && <div className="space-y-2 pl-6 text-sm">
                {test && <p>{test.statement}<br/>You are wrong if: {test.disproof}</p>}
                {shown.claim === 'commitment' && <p>Check buyer ({lab.setup?.buyer || 'unknown'}), timing ({lab.setup?.window || 'unspecified'}) and action ({lab.setup?.behavior || lab.setup?.requiredEvent || 'beyond a meeting'}).</p>}
                <details open={shown.claim === 'commitment' || undefined}>
                  <summary className="cursor-pointer">Event details and theme</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label>What happened?
                      <select className="block w-full rounded border bg-background p-2" value={obs.event ?? ''} onChange={e => patch({}, {event:e.target.value as Observation['event']})}>
                        <option value="">Unknown</option><option value="paid">Paid for this offer</option><option value="declined">Refused this offer</option>
                        <option value="booked">Booked meeting</option><option value="pilot">Started pilot</option><option value="intention">Expressed interest only</option><option value="other">Signed, introduced the person who decides, or gave up something else</option>
                      </select>
                    </label>
                    <label>Theme · use the same name to merge<Input maxLength={60} value={shown.theme ?? ''} onChange={e => patch({theme:e.target.value.toLowerCase() || null})}/></label>
                    {(obs.event === 'paid' || obs.event === 'declined') && <>
                      <label>Amount paid or refused<Input type="number" min={0} step="0.01" value={obs.amount ?? ''} onChange={e => patch({}, {amount:e.target.value ? Number(e.target.value) : undefined})}/></label>
                      <label>Currency<Input maxLength={3} value={obs.currency ?? ''} onChange={e => patch({}, {currency:e.target.value.toUpperCase()})}/></label>
                    </>}
                    {([['consequence','Impact or severity'],['frequency','Frequency and time window'],['alternative','Current alternative'],['existingSpend','Current cost or time'],['buyer','Buyer and approval process']] as const).map(([key,label]) =>
                      <label key={key}>{label}<Input placeholder="Unknown" maxLength={180} value={obs[key] ?? ''} onChange={e => patch({}, {[key]:e.target.value})}/></label>)}
                  </div>
                </details>
                {reason && <p className="font-medium">Excluded · {reason}</p>}
                <label className="flex gap-2"><input type="checkbox" checked={inTest(shown, lab.setup) && !!obs.verified} onChange={e => patch({}, {verified:e.target.checked})}/>
                  I checked the speaker, meaning and event against this test. Unmet criteria stay excluded.</label>
              </div>}
              {editing === item.id && !out && <div className="pl-6"><ClaimFields id={`pmf-item-${item.id}`} value={shown} onChange={value => patch({claim:value.claim, strength:value.strength, supports:value.supports})} /></div>}
            </li>
          );
        })}
      </ul>
      {adding ? (
        <div className="mt-5 space-y-4 rounded-xl border border-border p-4">
          <div className="space-y-1.5"><Label htmlFor="pmf-own-finding">What did they tell you?</Label>
            <Input id="pmf-own-finding" value={statement} maxLength={300} onChange={(event) => setStatement(event.target.value)} placeholder="e.g. Lost two paid hours to a late cancellation last week" /></div>
          <ClaimFields id="pmf-own" value={own} onChange={setOwn} />
          <div className="flex gap-2"><Button type="button" size="sm" disabled={statement.trim().length < 8 || busy !== null} onClick={() => void add()}>Add it</Button><Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button type="button" size="lg" disabled={pending || busy !== null} onClick={() => void save()}>{busy === 'save' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Save what I learned</Button>
        {!adding && <Button type="button" size="lg" variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Add something I heard</Button>}
        {left && <Button type="button" size="lg" variant="outline" disabled={busy !== null} onClick={() => void run('read', onReadRest)}>{busy === 'read' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Read the rest</Button>}
      </div>
      {left && <p className="mt-3 text-sm text-muted-foreground">Read {left.from} of {left.total} parts so far.</p>}
    </Card>
  );
}
