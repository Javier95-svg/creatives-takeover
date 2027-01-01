import { useState } from 'react';
import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { captureEvent } from '@/lib/analytics';
import { DEFAULT_FOLLOW_UP_DAYS, FOLLOW_UP_OPTIONS, followUpDate } from '@/lib/pmfConversations';
import { leadDisplayHandle, logDiscoveryLeadActivity, saveInvitationDetail, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import { askByPhone, buildCallScript, buildInvitation, foundAt, MIN_DETAIL } from '@/lib/pmfPeople';
import { personalLink } from '@/lib/pmfBookingTimes';
import { cn } from '@/lib/utils';

export interface InvitationContext { topic: string; customer: string; bookingUrl?: string | null; demoUrl?: string | null; problemTested: boolean }

/** One personal message for one person. It cannot be copied until it says why them. */
export function InvitationComposer({ lead, invitation, onSent, onOpenChat, dark = false }: {
  lead: PMFDiscoveryLead;
  invitation: InvitationContext;
  onSent: (followUpAt: Date | null) => Promise<void>;
  onOpenChat?: () => void;
  dark?: boolean;
}) {
  const { user } = useAuth();
  const [detail, setDetail] = useState(lead.personal_detail ?? '');
  const [edited, setEdited] = useState<string | null>(null);
  const [days, setDays] = useState(DEFAULT_FOLLOW_UP_DAYS);
  const [sending, setSending] = useState(false);
  const name = leadDisplayHandle(lead);
  const byPhone = askByPhone(lead);
  const draft = (byPhone ? buildCallScript : buildInvitation)({ name, detail, referredBy: lead.referred_by, foundAt: foundAt(lead), ...invitation, bookingUrl: personalLink(invitation.bookingUrl, lead.id) });
  const message = edited ?? draft;
  const quiet = dark ? 'text-[#dccff2]' : 'text-muted-foreground';
  const field = dark ? 'border-[#a98fd4] bg-[#38216a] text-white placeholder:text-[#b8a4dc]' : '';

  const copy = async () => {
    if (!message || !draft) return;
    try {
      await navigator.clipboard.writeText(message);
      toast.success(byPhone ? 'Copied. Keep it next to the phone.' : 'Copied. Send it from your own account.');
      captureEvent('pmf_invitation_copied', { source: lead.source, edited: edited !== null });
      if (user) void Promise.all([saveInvitationDetail(user.id, lead.id, detail), logDiscoveryLeadActivity(user.id, lead.id, 'outreach_copied')]).catch(() => undefined);
    } catch { toast.error('Could not copy. Select the text and copy it by hand.'); }
  };
  const sent = async () => {
    setSending(true);
    try {
      if (user) await saveInvitationDetail(user.id, lead.id, detail).catch(() => undefined);
      await onSent(days ? followUpDate(days) : null);
      toast.success('Saved as contacted.');
    } catch { toast.error('Could not update this person. Try again.'); } finally { setSending(false); }
  };

  return (
    <div className="space-y-4">
      {(lead.latest_permalink || lead.profile_url) && lead.source !== 'platform' && (
        <a href={lead.latest_permalink || lead.profile_url || '#'} target="_blank" rel="noreferrer" className={cn('inline-flex min-h-11 items-center gap-1.5 text-sm underline underline-offset-4', dark ? 'text-white' : 'text-primary')}>
          {lead.profile_url?.startsWith('mailto:') && !lead.latest_permalink ? 'Write to them by email' : lead.source === 'company' ? 'Look at their website first' : 'Read what they wrote first'}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
      <div className="space-y-2">
        <Label htmlFor={`why-${lead.id}`}>Why {name.split(' ')[0]}? One thing only they would recognise</Label>
        <Textarea id={`why-${lead.id}`} rows={2} maxLength={400} value={detail} className={field}
          onChange={(event) => { setDetail(event.target.value); setEdited(null); }} placeholder={lead.source === 'company' ? 'e.g. You make your own cheese and sell it the same week' : 'e.g. I saw your post about empty Friday slots in November'} />
        {!draft && <p className={cn('text-sm', quiet)}>{detail.trim().length ? `A few more words, at least ${MIN_DETAIL} letters.` : `${byPhone ? 'What to say' : 'The invitation'} appears once you add this. Generic messages are not answered.`}</p>}
      </div>
      {byPhone && <p className={cn('text-sm', quiet)}>In {lead.place?.split(', ').pop()}, an email they did not ask for can break the law. Call, visit, or ask someone to introduce you.</p>}
      {lead.source === 'company' && lead.contact_route && <p className={cn('text-sm', quiet)}>{/^https?:/i.test(lead.contact_route) ? <>{byPhone ? 'Their phone number is usually on' : 'You can write to them through'} <a href={lead.contact_route} target="_blank" rel="noreferrer" className="underline underline-offset-4">their contact page</a>.</> : `How to reach them: ${lead.contact_route}`}</p>}
      {draft && (
        <>
          <div className="space-y-2">
            <Label htmlFor={`invite-${lead.id}`}>{byPhone ? 'What to say' : 'Your invitation'}</Label>
            <Textarea id={`invite-${lead.id}`} rows={11} value={message ?? ''} className={field} onChange={(event) => setEdited(event.target.value)} />
            {!invitation.problemTested && <p className={cn('text-sm', quiet)}>Your idea is left out on purpose. Showing it first changes what people tell you.</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void copy()} className={cn(dark && 'bg-white text-[#2a1650] hover:bg-[#efe8fb]')}><Copy className="mr-2 h-4 w-4" aria-hidden="true" />{byPhone ? 'Copy what to say' : 'Copy invitation'}</Button>
            {onOpenChat && <Button type="button" variant="outline" className={cn(dark && 'border-[#a98fd4] bg-transparent text-white hover:bg-[#38216a] hover:text-white')} onClick={onOpenChat}>Open the chat</Button>}
            <Button type="button" variant="outline" disabled={sending} onClick={() => void sent()} className={cn(dark && 'border-[#a98fd4] bg-transparent text-white hover:bg-[#38216a] hover:text-white')}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="mr-2 h-4 w-4" aria-hidden="true" />}{byPhone ? 'I contacted them' : 'I sent it'}
            </Button>
            <label className={cn('flex items-center gap-2 text-sm', quiet)}>Remind me
              <select value={days} onChange={(event) => setDays(Number(event.target.value))} className={cn('h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground', field)}>
                {FOLLOW_UP_OPTIONS.map((option) => <option key={option.days} value={option.days}>{option.label}</option>)}
                <option value={0}>never</option>
              </select>
            </label>
          </div>
        </>
      )}
    </div>
  );
}
