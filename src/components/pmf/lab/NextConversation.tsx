import { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { PmfDecision } from '@/hooks/usePmfDecision';
import type { useDiscoveryLeads } from '@/hooks/useDiscoveryLeads';
import type { PmfBooking } from '@/hooks/usePmfBooking';
import { byDay, hourLabel } from '@/lib/pmfBookingTimes';
import { leadDisplayHandle, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import { fitReasons, outreachAdvice, rankPeople } from '@/lib/pmfPeople';
import { interviewGuide, problemClaimsOpen, questionProblem, type PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';
import { CLAIMS, type ClaimState, type ClaimKey } from '../../../../supabase/functions/_shared/pmf-verdict';
import { ConversationForm } from './ConversationForm';
import { InvitationComposer } from './InvitationComposer';

const ghost = 'border-[#a98fd4] bg-transparent text-white hover:bg-[#38216a] hover:text-white';

/** The top of the page: who is next, what to ask them, and where to put what they said. */
export function NextConversation({ lab, setup, leadsApi, chosenId, onChoose, onFindPeople, onRead, demoUrl, onOpenChat, booking, nextTask }: {
  /** What the next conversation should settle. Null before the first one. */
  nextTask: string | null;
  booking: PmfBooking;
  lab: PmfDecision;
  setup: PmfSetup;
  leadsApi: ReturnType<typeof useDiscoveryLeads>;
  chosenId: string | null;
  onChoose: (leadId: string | null) => void;
  onFindPeople: () => void;
  onRead: Parameters<typeof ConversationForm>[0]['onRead'];
  demoUrl?: string | null;
  onOpenChat: (lead: PMFDiscoveryLead) => void;
}) {
  const [writingTo, setWritingTo] = useState<string | null>(null);
  const [ownQuestions, setOwnQuestions] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const { wanted, result } = lab.view;
  const challenge = lab.conversations.some(row => row.picked_for_pain || row.incentivized || row.relationship === 'friend_family')
    || lab.view.result.verdict === 'build';
  const ranked = useMemo(() => rankPeople(leadsApi.leads, setup.groups, setup.groups.length > 1 ? wanted : null, new Date(), challenge), [leadsApi.leads, setup.groups, wanted, challenge]);
  const chosen = leadsApi.leads.find((lead) => lead.id === chosenId && lead.status !== 'dismissed') ?? ranked[0] ?? null;
  const bookedAt = booking.page?.slots.find((slot) => slot.lead_id === chosen?.id && new Date(slot.starts_at).getTime() > Date.now())?.starts_at;
  const others = ranked.filter((lead) => lead.id !== chosen?.id).slice(0, 3);
  const advice = outreachAdvice(leadsApi.leads);
  const states = Object.fromEntries(CLAIMS.map((key) => [key, result.claims[key].state])) as Record<ClaimKey, ClaimState>;
  const early = problemClaimsOpen(states);
  const guide = interviewGuide(setup.topic, states, setup.focus);
  const risk = lab.claims.find(c => c.key === setup.focus);
  if (setup.payment) guide.splice(1, 0, { claim: 'commitment', text: 'Walk me through the last purchase for this. Who approved it, what did you pay, and what made you decide?', provesWrong: true });
  const step = !chosen ? 'Step 1 of 3 · Find someone to talk to'
    : chosen.status === 'interview_scheduled' ? 'Step 3 of 3 · Talk, then add what they said'
    : 'Step 2 of 3 · Agree a time to talk';
  const questionIssue = question.trim().length >= 8 ? questionProblem(question) : null;

  const addQuestion = () => {
    if (questionProblem(question)) return;
    setOwnQuestions((items) => [...items, question.trim()]);
    setQuestion('');
  };
  const copyGuide = async () => {
    try {
      await navigator.clipboard.writeText([...guide.map((item) => item.text), ...ownQuestions].map((text, index) => `${index + 1}. ${text}`).join('\n'));
      toast.success('Questions copied.');
    } catch { toast.error('Could not copy. Select the questions and copy them by hand.'); }
  };

  return (
    <section aria-labelledby="pmf-next" className="space-y-7 rounded-2xl bg-[#2a1650] p-5 text-white sm:p-8">
      <div className="grid items-start gap-7 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-10">
      <div className="min-w-0 space-y-7">
      <div className="space-y-2">
        <p className="text-[#dccff2]">{step}</p>
        <h2 id="pmf-next" className="scroll-mt-32 break-words font-space-grotesk text-4xl font-semibold leading-none tracking-tight sm:text-5xl">
          {chosen ? leadDisplayHandle(chosen) : lab.conversations.length ? 'Who is next?' : 'Who do you know?'}
        </h2>
        {chosen?.role && <p className="text-lg">{chosen.role}</p>}
      </div>
      {nextTask && <p>{nextTask}</p>}

      {chosen ? (
        <>
          <ul className="space-y-1.5">{fitReasons(chosen, setup.groups, setup.groups.length > 1 ? wanted : null).map((reason) => <li key={reason}>{reason}</li>)}</ul>
          {chosen.status === 'interview_scheduled' && <p>{bookedAt ? `You talk on ${byDay([{ starts_at: bookedAt }])[0].day} at ${hourLabel(bookedAt)}.` : 'You agreed to talk.'} Take the questions below with you.</p>}
          {writingTo === chosen.id
            ? <InvitationComposer key={chosen.id} lead={chosen} dark onOpenChat={chosen.platform_user_id ? () => onOpenChat(chosen) : undefined}
                invitation={{ topic: setup.topic, customer: setup.customer, bookingUrl: booking.openLink ?? setup.bookingUrl, demoUrl, problemTested: !early }}
                onSent={async (when) => { await leadsApi.markContacted(chosen.id, when); setWritingTo(null); onChoose(null); }} />
            : (
              <div className="flex flex-wrap gap-3">
                {chosen.status === 'interview_scheduled' && <Button type="button" size="lg" className="bg-white text-[#2a1650] hover:bg-[#efe8fb]" onClick={() => {
                  const box = document.getElementById('pmf-paste');
                  box?.scrollIntoView({ block: 'center' }); box?.focus({ preventScroll: true });
                }}>Add what they said</Button>}
                {['new', 'saved', 'contacted'].includes(chosen.status) && <Button type="button" size="lg" className="bg-white text-[#2a1650] hover:bg-[#efe8fb]" onClick={() => setWritingTo(chosen.id)}>Write invitation</Button>}
                {['contacted', 'replied'].includes(chosen.status) && <Button type="button" size="lg" variant="outline" className={ghost} onClick={() => void leadsApi.setStatus(chosen.id, 'interview_scheduled').catch(() => toast.error('Could not update this person. Try again.'))}>We agreed a time</Button>}
                <Button type="button" size="lg" variant="outline" className={ghost} onClick={() => {
                  const at = ranked.findIndex((lead) => lead.id === chosen.id);
                  if (ranked.length > 1) onChoose(ranked[(at + 1) % ranked.length].id); else onFindPeople();
                }}>Someone else</Button>
              </div>
            )}
        </>
      ) : (
        <>
          <p className="text-lg leading-relaxed">
            Think of {setup.customer} you have met, or someone who knows them. People who know you, or were introduced, answer far more often than strangers.
          </p>
          <Button type="button" size="lg" className="bg-white text-[#2a1650] hover:bg-[#efe8fb]" onClick={onFindPeople}>Add people to talk to</Button>
        </>
      )}
      {advice && <p role="status" className="rounded-lg border border-[#a98fd4] p-4">{advice}</p>}
      </div>

      <div className="min-w-0 space-y-4 rounded-xl bg-white lg:col-start-2 lg:row-span-2 lg:row-start-1 p-5 text-[#141a27] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-space-grotesk text-xl font-semibold">What to ask</h3>
          <Button type="button" size="sm" variant="ghost" className="text-[#6d36b8] hover:bg-[#f1eafb] hover:text-[#4c2389]" onClick={() => void copyGuide()}><Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />Copy</Button>
        </div>
        <p className="text-[#4a5363]">{early ? 'Do not describe your idea until the end.' : 'Ask about the problem first, then show what you made.'}</p>
        {challenge && <p>Seek a counterexample. Invite a target customer outside your network who has not publicly complained. Ask what works well today.</p>}
        {risk && <div className="space-y-1 rounded-lg bg-[#f1eafb] p-4 text-sm">
          <p><strong className="font-semibold">Your riskiest assumption:</strong> {risk.statement}</p>
          <p><strong className="font-semibold">You are wrong if:</strong> {risk.disproof}</p>
          {setup.payment && <p>Only a payment of {setup.payment.currency} {setup.payment.amount} or more proves the price.</p>}
          {(setup.buyer || setup.window || setup.behavior) && <p>{[setup.buyer && `Who decides: ${setup.buyer}`, setup.window && `When: ${setup.window}`, setup.behavior && `What they must do: ${setup.behavior}`].filter(Boolean).join(' · ')}</p>}
        </div>}
          <ol className="list-decimal space-y-3 pl-5">
          {guide.map((item) => <li key={item.text}>{item.text}{item.provesWrong && <span className="block text-sm text-[#8f4a05]">This one could prove you wrong.</span>}</li>)}
          {ownQuestions.map((text) => <li key={text}>{text}</li>)}
        </ol>
        <div className="space-y-2 border-t border-[#d6dce6] pt-4">
          <Label htmlFor="pmf-own-question">Add your own question</Label>
          <div className="flex gap-2">
            <Input id="pmf-own-question" value={question} maxLength={200} onChange={(event) => setQuestion(event.target.value)} className="border-[#aab3c2] bg-white text-[#141a27]" aria-describedby="pmf-question-check"
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addQuestion(); } }} />
            <Button type="button" variant="outline" className="border-[#aab3c2] bg-white text-[#141a27] hover:bg-[#f3f4f8] hover:text-[#141a27]" disabled={Boolean(questionProblem(question))} onClick={addQuestion}>Add</Button>
          </div>
          <p id="pmf-question-check" role="status" className="text-sm text-[#8f4a05]">{questionIssue}</p>
        </div>
      </div>
      <div className="min-w-0 border-t border-[#5a409a] pt-6"><ConversationForm lab={lab} setup={setup} lead={chosen} onRead={onRead} /></div>
      </div>

      {others.length > 0 && (
        <div className="border-t border-[#5a409a] pt-4">
          <h3 className="font-semibold">After {chosen ? leadDisplayHandle(chosen) : 'them'}</h3>
          <ul>{others.map((lead) => (
            <li key={lead.id}>
              <button type="button" onClick={() => { onChoose(lead.id); setWritingTo(null); }} className="block min-h-11 w-full rounded-md py-3 text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b796e6]">
                <strong className="font-semibold">{leadDisplayHandle(lead)}</strong>{lead.role ? `, ${lead.role}` : ''}
                <span className="block text-sm text-[#dccff2]">{fitReasons(lead, setup.groups).slice(0, 2).join('. ')}</span>
              </button>
            </li>
          ))}</ul>
        </div>
      )}
    </section>
  );
}
