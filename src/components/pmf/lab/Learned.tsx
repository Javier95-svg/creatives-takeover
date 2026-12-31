import { useState } from 'react';
import { Loader2, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { PmfDecision } from '@/hooks/usePmfDecision';
import type { ConversationPerson } from '@/lib/pmfLab';
import { CLAIM_TITLE, type PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';
import { inOrder, verdictWord, type ConversationRow } from '../../../../supabase/functions/_shared/pmf-findings';
import { STRENGTH } from '../../../../supabase/functions/_shared/pmf-verdict';
import { PersonFields, personFromRow } from './ConversationForm';
import { Card, dayLabel, Finding, Heading, STATE_LABEL } from './shared';

/** Every conversation, newest first, with what it showed and what it changed. */
export function Learned({ lab, setup, onReview }: { lab: PmfDecision; setup: PmfSetup; onReview: (interviewId: string) => void }) {
  const [all, setAll] = useState(false);
  const [transcript, setTranscript] = useState<{ name: string; body: string | null } | null>(null);
  const [editing, setEditing] = useState<{ id: string; person: ConversationPerson } | null>(null);
  const [removing, setRemoving] = useState<{ row: ConversationRow; what: 'conversation' | 'text' } | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = inOrder(lab.conversations).reverse();
  const effects = new Map(lab.view.effects.map((effect) => [effect.interviewId, effect]));

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not finish. Try again.'); } finally { setBusy(false); }
  };

  if (!rows.length) return null;
  return (
    <Card id="pmf-learned">
      <Heading>What {rows.length} {rows.length === 1 ? 'conversation' : 'conversations'} taught you</Heading>
      <ol className="mt-4">
        {rows.slice(0, all ? undefined : 5).map((row) => {
          const own = lab.items.filter((item) => item.interview_id === row.id);
          const waiting = own.filter((item) => item.status === 'suggested').length;
          const best = own.filter((item) => lab.eligible.includes(item)).sort((a, b) => STRENGTH[b.strength] - STRENGTH[a.strength] || Number(Boolean(b.quote)) - Number(Boolean(a.quote)))[0];
          return (
            <li key={row.id} className="grid gap-x-4 border-t border-border/70 grid-cols-[minmax(0,1fr)_auto] py-4 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]">
              <span className="text-sm leading-7 text-muted-foreground">{dayLabel(row.talked_on ?? row.created_at)}</span>
              <div className="col-span-2 min-w-0 space-y-2 sm:col-span-1">
                <p><strong className="font-semibold">{row.interviewee_name}</strong>{row.basic_profile ? `, ${row.basic_profile}` : ''}{row.target_match === 'no' ? <span className="text-muted-foreground"> · Not your customer, so not counted</span> : null}</p>
                {best ? <Finding item={best} /> : null}
                <p className="text-sm text-muted-foreground">{waiting ? `${waiting} ${waiting === 1 ? 'finding' : 'findings'} to check` : effects.get(row.id)?.text}</p>
                {waiting > 0 && <Button type="button" size="sm" className="!text-primary-foreground" onClick={() => onReview(row.id)}>Check them</Button>}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" className="col-start-2 row-start-1 justify-self-end sm:col-start-3" aria-label={`More options for ${row.interviewee_name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => onReview(row.id)}>See or change findings</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setEditing({ id: row.id, person: personFromRow(row) })}>Change who they are</DropdownMenuItem>
                  {lab.readable.has(row.id) && <>
                    <DropdownMenuItem onSelect={() => void run(async () => { setTranscript({ name: row.interviewee_name, body: null }); setTranscript({ name: row.interviewee_name, body: await lab.loadTranscript(row.id) ?? 'This text was deleted.' }); })}>Read the saved text</DropdownMenuItem>
                    <DropdownMenuItem disabled={busy} onSelect={() => void run(async () => { toast.info('Reading it again…'); await lab.readAgain(row.id); onReview(row.id); })}>Read it again for findings</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setRemoving({ row, what: 'text' })}>Delete the saved text</DropdownMenuItem>
                  </>}
                  <DropdownMenuItem className="text-destructive" onSelect={() => setRemoving({ row, what: 'conversation' })}>Delete the conversation</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ol>
      {!all && rows.length > 5 && <Button type="button" variant="outline" onClick={() => setAll(true)}>Show {rows.length - 5} earlier</Button>}

      <Dialog open={transcript !== null} onOpenChange={(open) => { if (!open) setTranscript(null); }}>
        <DialogContent className="tool-theme-pmf max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{transcript?.name}</DialogTitle><DialogDescription>Private to you.</DialogDescription></DialogHeader>
          {transcript?.body === null ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Opening the text" /> : <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{transcript?.body}</p>}
        </DialogContent>
      </Dialog>
      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent className="tool-theme-pmf max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>Who you talked to</DialogTitle><DialogDescription>These answers decide how much the conversation counts.</DialogDescription></DialogHeader>
          {editing && <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void run(async () => { await lab.updatePerson(editing.id, editing.person); await lab.recordVerdict(editing.id); setEditing(null); }); }}>
            <PersonFields idPrefix="pmf-edit" person={editing.person} setup={setup} onChange={(person) => setEditing({ ...editing, person })} />
            <Button type="submit" disabled={busy || !editing.person.name.trim()}>Save</Button>
          </form>}
        </DialogContent>
      </Dialog>
      <AlertDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{removing?.what === 'text' ? 'Delete the saved text?' : `Delete the conversation with ${removing?.row.interviewee_name}?`}</AlertDialogTitle>
            <AlertDialogDescription>{removing?.what === 'text' ? 'The findings and quotes you kept stay. The full text cannot be brought back.' : 'Its findings stop counting and your verdict is worked out again. This cannot be undone.'}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const target = removing; if (target) void run(() => target.what === 'text' ? lab.deleteTranscript(target.row.id) : lab.deleteConversation(target.row.id)); }}>Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/** Every change of verdict, with the conversation that caused it. */
export function VerdictHistory({ lab }: { lab: PmfDecision }) {
  if (!lab.history.length) return null;
  const names = new Map(lab.conversations.map((row) => [row.id, row.interviewee_name]));
  return (
    <Card>
      <Heading>How the verdict moved</Heading>
      <ol className="mt-4">
        {lab.history.slice(0, 12).map((entry) => {
          const record = entry.analysis_data ?? {};
          const cause = entry.cause_interview_id ? names.get(entry.cause_interview_id) : null;
          return (
            <li key={entry.id} className="grid gap-x-4 border-t border-border/70 py-4 sm:grid-cols-[3.5rem_minmax(0,1fr)]">
              <span className="text-sm leading-7 text-muted-foreground">{dayLabel(entry.created_at)}</span>
              <div className="space-y-1">
                <p className="font-semibold">{entry.verdict === 'narrow' && record.focus ? `Narrow to ${record.focus}` : verdictWord(entry.verdict)}
                  {entry.confidence_level && <span className="font-normal text-muted-foreground"> · {entry.is_firm ? 'Firm' : 'Provisional'}, {entry.confidence_level} confidence</span>}</p>
                <p className="text-muted-foreground">{record.original?.summaryInsight ?? record.summaryInsight}{cause ? ` Last conversation: ${cause}.` : ''}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/** What only shows up across several conversations. */
export function Patterns({ lab }: { lab: PmfDecision }) {
  const { groups, clashes } = lab.view;
  const pains = lab.view.pains.filter((pain) => pain.people > 1).slice(0, 6);
  const names = new Map(lab.conversations.map((row) => [row.id, row.interviewee_name]));
  if (!pains.length && !clashes.length && groups.length < 2) return null;
  return (
    <Card id="pmf-patterns" className="space-y-8">
      <Heading>What repeats, and where people disagree</Heading>
      {pains.length > 0 && (
        <div>
          <h3 className="font-semibold">Problems more than one person described</h3>
          <ul className="mt-2 divide-y divide-border/70 border-t border-border/70">
            {pains.map((pain) => <li key={pain.theme} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
              <span>{pain.theme.charAt(0).toUpperCase()}{pain.theme.slice(1)}{pain.other ? <span className="text-muted-foreground"> · not the problem you are testing</span> : null}</span>
              <span className="text-muted-foreground">{pain.people} people{pain.groups.length ? `, ${pain.groups.join(' and ')}` : ''}</span>
              <details className="basis-full"><summary className="cursor-pointer">Inspect sources and alternatives</summary>
                {lab.eligible.filter(i => pain.itemIds.includes(i.id)).map(i => <div className="my-3" key={i.id}>
                  <strong>{lab.conversations.find(c => c.id === i.interview_id)?.interviewee_name}</strong><Finding item={i}/>
                  <p>Impact — {i.observation?.consequence || 'unknown'} · Frequency — {i.observation?.frequency || 'unknown'}</p>
                  <p>Alternative — {i.observation?.alternative || 'unknown'} · Existing spend — {i.observation?.existingSpend || 'unknown'}</p>
                </div>)}
                <p>Positioning remains untested. Ask what made them keep or replace their current alternative.</p>
              </details></li>)}
          </ul>
        </div>
      )}
      {groups.length > 1 && (
        <div className="min-w-0">
          <h3 className="font-semibold">Your customer groups, compared</h3>
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Customer groups compared">
            <table className="w-full min-w-[44rem] text-left">
              <thead><tr className="border-b border-border/70 text-sm"><th scope="col" className="py-2 pr-4 font-semibold">Group</th>{Object.values(CLAIM_TITLE).map((title) => <th key={title} scope="col" className="py-2 pr-4 font-semibold">{title}</th>)}</tr></thead>
              <tbody>{groups.map((group) => <tr key={group.group} className="border-b border-border/70"><th scope="row" className="py-3 pr-4 font-medium">{group.group}<span className="block text-sm font-normal text-muted-foreground">{group.people} {group.people === 1 ? 'person' : 'people'}</span></th>
                {(Object.keys(CLAIM_TITLE) as Array<keyof typeof CLAIM_TITLE>).map((key) => <td key={key} className={group.claims[key] === 'supported' ? 'py-3 pr-4 font-semibold text-primary' : 'py-3 pr-4 text-muted-foreground'}>{STATE_LABEL[group.claims[key]]}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
      {clashes.length > 0 && (
        <div>
          <h3 className="font-semibold">Where people contradict each other</h3>
          <ul className="mt-2 divide-y divide-border/70 border-t border-border/70">
            {clashes.map((clash) => <li key={clash.claim} className="py-4"><p className="mb-3 text-muted-foreground">{CLAIM_TITLE[clash.claim]}</p>
              <div className="grid gap-5 md:grid-cols-2"><Finding item={clash.yes} name={names.get(clash.yes.interview_id)} /><Finding item={clash.no} name={names.get(clash.no.interview_id)} /></div></li>)}
          </ul>
        </div>
      )}
    </Card>
  );
}
