import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { toast } from 'sonner';
import { captureEvent } from '@/lib/analytics';
import { firstName, inviteUrl, readNames, TEST_DEFAULTS, type TestInvite } from '@/lib/demoStudio/demandTest';

interface BetPeopleProps {
  product: string;
  publicId: string;
  invites: TestInvite[];
  ended: boolean;
  busy: boolean;
  onAdd: (names: string[]) => Promise<boolean>;
  onForget: (invite: TestInvite) => void;
}

const status = (invite: TestInvite) => invite.answer === 'reserve' ? 'Reserved a place'
  : invite.answer === 'book_call' ? 'Wants a call'
  : invite.answer === 'not_for_me' ? `Not for them${invite.reason ? `: ${invite.reason}` : ''}`
  : invite.finished_at ? 'Finished it, no answer yet' : invite.opened_at ? 'Opened it' : 'Not opened yet';

/** Names in, one personal message out for each. The founder sends them. */
export default function BetPeople({ product, publicId, invites, ended, busy, onAdd, onForget }: BetPeopleProps) {
  const [names, setNames] = useState('');
  const [message, setMessage] = useState(`Hi {name}, I'm deciding whether to build ${product}. Could you click through this short demo and tell me if you would use it? It takes about two minutes, and an honest no helps me too.`);
  const [copied, setCopied] = useState('');
  const room = TEST_DEFAULTS.maxInvites - invites.length;
  const fresh = readNames(names, invites.map((invite) => invite.name), room);

  const copy = async (invite: TestInvite) => {
    const text = `${message.split('{name}').join(firstName(invite.name) || 'there')}\n\n${inviteUrl(window.location.origin, publicId, invite.token)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(invite.id);
      setTimeout(() => setCopied((now) => (now === invite.id ? '' : now)), 1800);
      captureEvent('demand_test_message_copied', { opened: Boolean(invite.opened_at) });
    } catch { toast.error('Could not copy. Your browser blocked it.'); }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="space-y-5">
        {!ended && room > 0 && (
          <form onSubmit={(event) => { event.preventDefault(); if (fresh.length) void onAdd(fresh).then((added) => { if (added) setNames(''); }); }}>
            <label htmlFor="bet-names" className="mb-1.5 block font-semibold">Who will you ask? One name per line</label>
            <textarea id="bet-names" rows={6} className="bet-input" value={names} onChange={(event) => setNames(event.target.value)} placeholder={'Dana Ortiz\nTom Becker'} />
            <button type="submit" className="bet-btn go mt-2" disabled={busy || !fresh.length}>{fresh.length > 1 ? `Make ${fresh.length} links` : fresh.length ? 'Make 1 link' : 'Make their links'}</button>
          </form>
        )}
        <div>
          <label htmlFor="bet-message" className="mb-1.5 block font-semibold">Your message</label>
          <textarea id="bet-message" rows={5} className="bet-input" value={message} onChange={(event) => setMessage(event.target.value)} />
          <p className="bet-muted mt-1 text-sm">{'{name}'} becomes their first name, and their link goes at the end. You send it yourself. We never write to anyone.</p>
        </div>
      </div>
      <div>
        <h3 className="font-semibold">{invites.length ? `${invites.length} ${invites.length === 1 ? 'person' : 'people'}` : 'Nobody yet'}</h3>
        {!invites.length && <p className="bet-muted mt-1">Add people it is really for. Friends who want to be kind will give you the wrong answer.</p>}
        <ul className="mt-2 divide-y divide-[#d9deea]">
          {invites.map((invite) => (
            <li key={invite.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{invite.name || 'Name removed'}</p><p className="bet-muted text-sm [overflow-wrap:anywhere]">{status(invite)}</p></div>
              {!ended && !invite.answer && <button type="button" className="bet-btn shrink-0" onClick={() => void copy(invite)} aria-label={`Copy message for ${invite.name || 'this person'}`}>{copied === invite.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied === invite.id ? 'Copied' : 'Copy message'}</button>}
              {(invite.name || !invite.opened_at) && <button type="button" className="grid h-11 w-9 shrink-0 place-items-center rounded-md text-[#4b5366] hover:bg-[#eef2fb]" disabled={busy} title={invite.opened_at ? 'Remove their name. Their answer stays.' : 'Remove'} aria-label={`Remove ${invite.name || 'this person'}`} onClick={() => onForget(invite)}><X className="h-4 w-4" /></button>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
