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
  const [drafts, setDrafts] = useState<Record<string, Pick<EvidenceItem, 'claim' | 'supports' | 'strength'>>>({});
  const [dropped, setDropped] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [own, setOwn] = useState<Pick<EvidenceItem, 'claim' | 'supports' | 'strength'>>({ claim: 'problem', supports: true, strength: 'example' });
  const [statement, setStatement] = useState('');
  const [busy, setBusy] = useState<'save' | 'add' | 'read' | null>(null);
  useEffect(() => { setDrafts({}); setDropped(new Set()); setEditing(null); setAdding(false); }, [conversation.id]);

  const run = async (what: 'save' | 'add' | 'read', work: () => Promise<void>) => {
    setBusy(what);
    try { await work(); } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save. Try again.'); } finally { setBusy(null); }
  };
  const save = () => run('save', async () => {
    const before = lab.view.result.verdict;
    const answer = await lab.reviewItems(conversation.id, items.map((item) => ({ id: item.id, ...drafts[item.id], status: dropped.has(item.id) ? 'rejected' : 'accepted' })));
    toast.success(answer && answer.result.verdict !== before ? `The verdict is now: ${verdictWord(answer.result.verdict)}.` : 'Saved. Your evidence is up to date.');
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
      {items.length === 0 && <p className="mt-5 rounded-lg border border-dashed border-border p-4">Nothing in this conversation speaks for or against your claims yet. Add what you heard, or ask more specific questions next time.</p>}
      <ul className="mt-5 divide-y divide-border/70 border-y border-border/70">
        {items.map((item) => {
          const shown = { ...item, ...drafts[item.id] };
          const out = dropped.has(item.id);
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
              {editing === item.id && !out && <div className="pl-6"><ClaimFields id={`pmf-item-${item.id}`} value={shown} onChange={(value) => setDrafts((current) => ({ ...current, [item.id]: value }))} /></div>}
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
        <Button type="button" size="lg" disabled={busy !== null} onClick={() => void save()}>{busy === 'save' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Save what I learned</Button>
        {!adding && <Button type="button" size="lg" variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Add something I heard</Button>}
        {left && <Button type="button" size="lg" variant="outline" disabled={busy !== null} onClick={() => void run('read', onReadRest)}>{busy === 'read' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Read the rest</Button>}
      </div>
      {left && <p className="mt-3 text-sm text-muted-foreground">Read {left.from} of {left.total} parts so far.</p>}
    </Card>
  );
}
