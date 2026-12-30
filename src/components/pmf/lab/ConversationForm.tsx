import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { PmfDecision } from '@/hooks/usePmfDecision';
import { LEAD_SOURCE_LABEL, leadDisplayHandle, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import type { ConversationPerson } from '@/lib/pmfLab';
import { RecordingUpload } from './RecordingUpload';
import { cn } from '@/lib/utils';
import { speakerTurns, type ConversationRow } from '../../../../supabase/functions/_shared/pmf-findings';
import type { PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export const personFromLead = (lead: PMFDiscoveryLead | null, setup: PmfSetup): ConversationPerson => ({
  leadId: lead?.id ?? null, name: lead ? leadDisplayHandle(lead) : '', role: lead?.role ?? '',
  group: lead?.customer_group || setup.groups[0], target: 'yes',
  relationship: lead?.relationship ?? (lead?.source === 'referral' ? 'introduced' : 'stranger'),
  foundThrough: lead?.source ?? 'network', paid: false, pitchedFirst: false, talkedOn: today(),
});
export const personFromRow = (row: ConversationRow): ConversationPerson => ({
  leadId: row.source_lead_id, name: row.interviewee_name, role: row.basic_profile, group: row.segment, target: row.target_match,
  relationship: row.relationship ?? 'stranger', foundThrough: row.found_through ?? 'network', paid: row.incentivized,
  pitchedFirst: row.solution_pitched, talkedOn: row.talked_on ?? row.created_at.slice(0, 10),
});

/** Two or more named speakers taking turns is a transcript; anything else is the founder's notes. */
export function looksLikeTranscript(text: string): boolean {
  const turns = speakerTurns(text).filter((turn) => turn.speaker);
  return turns.length >= 4 && new Set(turns.map((turn) => turn.speaker)).size >= 2;
}

/** Who they are and how the talk went: the facts that decide how much it counts. */
export function PersonFields({ person, setup, onChange, idPrefix, dark = false }: {
  person: ConversationPerson; setup: PmfSetup; onChange: (person: ConversationPerson) => void; idPrefix: string; dark?: boolean;
}) {
  const set = <K extends keyof ConversationPerson>(key: K, value: ConversationPerson[K]) => onChange({ ...person, [key]: value });
  const field = dark ? 'border-[#a98fd4] bg-[#38216a] text-white' : 'border-input bg-background text-foreground';
  const select = cn('h-11 w-full rounded-md border px-3 text-sm', field);
  const row = (label: string, id: string, control: ReactNode) => <div className="space-y-1.5"><Label htmlFor={`${idPrefix}-${id}`}>{label}</Label>{control}</div>;
  const groups = [...new Set([...setup.groups, person.group].filter(Boolean))];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {row('Name', 'name', <Input id={`${idPrefix}-name`} required maxLength={80} value={person.name} className={field} onChange={(event) => set('name', event.target.value)} />)}
      {row('What they do', 'role', <Input id={`${idPrefix}-role`} maxLength={200} value={person.role} className={field} onChange={(event) => set('role', event.target.value)} placeholder="e.g. owner of a two-chair salon" />)}
      {row('Are they your customer?', 'target', <select id={`${idPrefix}-target`} className={select} value={person.target} onChange={(event) => set('target', event.target.value as ConversationPerson['target'])}>
        <option value="yes">Yes</option><option value="unsure">Not sure</option><option value="no">No</option></select>)}
      {groups.length > 1 && row('Kind of customer', 'group', <select id={`${idPrefix}-group`} className={select} value={person.group} onChange={(event) => set('group', event.target.value)}>
        {groups.map((group) => <option key={group} value={group}>{group}</option>)}</select>)}
      {row('How do you know them?', 'relationship', <select id={`${idPrefix}-relationship`} className={select} value={person.relationship} onChange={(event) => set('relationship', event.target.value as ConversationPerson['relationship'])}>
        <option value="stranger">I did not know them</option><option value="introduced">Someone introduced us</option><option value="friend_family">Friend or family</option></select>)}
      {row('Where did you find them?', 'found', <select id={`${idPrefix}-found`} className={select} value={person.foundThrough} onChange={(event) => set('foundThrough', event.target.value)}>
        {Object.entries(LEAD_SOURCE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>)}
      {row('When did you talk?', 'date', <Input id={`${idPrefix}-date`} type="date" max={today()} value={person.talkedOn} className={cn(field, dark && '[color-scheme:dark]')} onChange={(event) => set('talkedOn', event.target.value)} />)}
      <div className="space-y-2 sm:col-span-2">
        {([['pitchedFirst', 'I described my idea before asking about the problem'], ['paid', 'I paid or rewarded them for the talk']] as const).map(([key, label]) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" checked={person[key]} onChange={(event) => set(key, event.target.checked)} className="h-5 w-5 shrink-0 accent-[#8a55d4]" />{label}
          </label>
        ))}
      </div>
    </div>
  );
}

/** Paste what they said. The extra questions appear once there is something to read. */
export function ConversationForm({ lab, setup, lead, onRead }: {
  lab: PmfDecision; setup: PmfSetup; lead: PMFDiscoveryLead | null;
  onRead: (interviewId: string, left: { from: number; total: number } | null, leadId: string | null) => void;
}) {
  const [text, setText] = useState('');
  const [person, setPerson] = useState(() => personFromLead(lead, setup));
  const [kind, setKind] = useState<'transcript' | 'notes' | null>(null);
  const [reading, setReading] = useState(false);
  const [listening, setListening] = useState(false);
  // Set once a recording filled in the text: whether we could tell the two voices apart.
  const [heard, setHeard] = useState<{ named: boolean } | null>(null);
  // Kept across a retry, so a lost answer never saves the conversation twice.
  const interviewId = useRef(crypto.randomUUID());
  const leadId = lead?.id ?? null;
  useEffect(() => { setPerson(personFromLead(lead, setup)); /* a different person was chosen */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId]);

  const started = text.trim().length >= 40;
  const chosen = kind ?? (looksLikeTranscript(text) ? 'transcript' : 'notes');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!started || reading || listening) return;
    setReading(true);
    try {
      const read = await lab.addConversation({ interviewId: interviewId.current, person, kind: chosen, text });
      interviewId.current = crypto.randomUUID();
      setText(''); setKind(null); setHeard(null);
      // The next person starts clean: "not my customer" must never carry over.
      setPerson(personFromLead(lead, setup));
      onRead(read.interview.id, read.readParts < read.totalParts ? { from: read.readParts, total: read.totalParts } : null, person.leadId ?? null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read this. Your text is still here; try again.');
    } finally { setReading(false); }
  };

  return (
    <form id="pmf-add-conversation" onSubmit={submit} className="scroll-mt-28 space-y-4">
      <div className="space-y-2">
        <Label htmlFor="pmf-paste" className="text-base">After you talk, paste the transcript or your notes</Label>
        <Textarea id="pmf-paste" rows={started ? 8 : 4} maxLength={60_000} value={text} readOnly={listening} onChange={(event) => setText(event.target.value)} aria-describedby="pmf-paste-hint" className="border-[#a98fd4] bg-[#38216a] text-base text-white placeholder:text-[#b8a4dc]" />
        <p id="pmf-paste-hint" className="text-sm text-[#dccff2]">Only you can open it here. An AI provider reads it once to suggest what it shows. Ask before you record.</p>
        {(!started || listening) && <RecordingUpload onBusy={setListening} onText={(next, _done, named) => { setText(next.slice(0, 60_000)); setKind('transcript'); setHeard({ named }); }} />}
        {heard && !listening && <p role="status" className="rounded-lg border border-[#a98fd4] p-3 text-sm">{heard.named ? 'We guessed who said what: “Me” is you. Fix any line that is wrong before you continue, because only their words count as evidence.' : 'We could not tell the two voices apart in every part. Change “Someone” to “Me” or “Customer”; lines that stay “Someone” are never used as a quote.'}</p>}
      </div>
      {started && !listening && (
        <>
          <fieldset className="flex flex-wrap gap-x-6 gap-y-1">
            <legend className="sr-only">What did you paste?</legend>
            {([['transcript', 'This is a transcript'], ['notes', 'These are my notes']] as const).map(([value, label]) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="pmf-kind" checked={chosen === value} onChange={() => setKind(value)} className="h-5 w-5 accent-[#b796e6]" />{label}
              </label>
            ))}
          </fieldset>
          <PersonFields person={person} setup={setup} onChange={setPerson} idPrefix="pmf-new" dark />
          <Button type="submit" size="lg" disabled={reading || !person.name.trim()} className="bg-white text-[#2a1650] hover:bg-[#efe8fb]">
            {reading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}{reading ? 'Reading it…' : 'Read this conversation'}
          </Button>
          {reading && text.length > 10_000 && <p role="status" className="text-sm text-[#dccff2]">Long conversations are read in parts, so this can take a minute or two.</p>}
        </>
      )}
    </form>
  );
}
