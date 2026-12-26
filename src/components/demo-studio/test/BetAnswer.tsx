import { useState } from 'react';
import { visitInvite, type InviteView } from '@/lib/demoStudio/demandTestApi';
import type { TestAnswer } from '@/lib/demoStudio/demandTest';
import './bet.css';

const REASONS = ['The price', 'I have something that works', 'I don’t have this problem'];

interface BetAnswerProps {
  demoId: string;
  invite: string;
  product: string;
  view: InviteView;
  onView: (view: InviteView) => void;
}

/** The last screen for someone invited to a demand test: a price and three honest answers. */
export default function BetAnswer({ demoId, invite, product, view, onView }: BetAnswerProps) {
  const [changing, setChanging] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sender = view.sender || 'The person who sent this';

  const send = async (answer: TestAnswer, why?: string) => {
    if (view.ownerView) return;
    setBusy(true); setFailed(false);
    try { onView(await visitInvite(demoId, invite, answer, why)); setChanging(false); } catch { setFailed(true); } finally { setBusy(false); }
  };

  if (view.ended) return <p className="max-w-sm text-white/80">This test has ended, so answers are closed. Thank you for looking.</p>;
  const answered = view.answer && !changing;
  return (
    <div className="bet-slip w-full max-w-md" aria-busy={busy}>
      {answered ? (
        <div role="status">
          <p className="text-lg font-semibold">
            {view.answer === 'reserve' ? `Your place is reserved at ${view.price}.` : view.answer === 'book_call' ? `${sender} will see that you want a call.` : view.reason ? 'Thank you. That is useful to know.' : 'Thank you. What stops you?'}
          </p>
          {view.answer === 'reserve' && <p className="bet-muted mt-1 text-sm">You have paid nothing. {sender} will see your answer.</p>}
          {view.answer === 'book_call' && <p className="bet-muted mt-1 text-sm">Reply to the message they sent you to pick a time.</p>}
          {view.answer === 'not_for_me' && !view.reason && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-2">{REASONS.map((item) => <button key={item} type="button" className="bet-btn" disabled={busy} onClick={() => void send('not_for_me', item)}>{item}</button>)}</div>
              <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (reason.trim()) void send('not_for_me', reason); }}>
                <input className="bet-input min-w-0" aria-label="Another reason" placeholder="Something else" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
                <button type="submit" className="bet-btn" disabled={busy || !reason.trim()}>Send</button>
              </form>
            </div>
          )}
          <button type="button" className="bet-muted mt-3 text-sm underline underline-offset-4" onClick={() => setChanging(true)}>Change my answer</button>
        </div>
      ) : (
        <>
          <p className="text-2xl font-bold leading-tight tracking-tight">{view.name ? `${view.name}, would` : 'Would'} you take {product} at {view.price}?</p>
          <div className="mt-4 grid gap-2">
            <button type="button" className="bet-btn go" disabled={busy} onClick={() => void send('reserve')}>Reserve my place</button>
            <button type="button" className="bet-btn" disabled={busy} onClick={() => void send('book_call')}>Ask for a call first</button>
            <button type="button" className="bet-btn" disabled={busy} onClick={() => void send('not_for_me')}>Not for me</button>
          </div>
          <p className="bet-muted mt-4 text-sm">{product} is not available yet. Reserving is free and you pay nothing today. {sender} will see your name and answer.</p>
        </>
      )}
      {view.ownerView && <p className="mt-3 text-sm font-medium">This is your own test, so your visit and clicks are not counted.</p>}
      {failed && <p role="alert" className="mt-3 text-sm font-medium text-[#b3261e]">That did not go through. Please try again.</p>}
    </div>
  );
}
