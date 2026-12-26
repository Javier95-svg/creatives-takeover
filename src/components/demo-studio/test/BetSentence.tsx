import { useState } from 'react';
import type { DemoTest } from '@/lib/demoStudio/demandTest';
import type { TestTerms } from '@/lib/demoStudio/demandTestApi';
import { TEST_DEFAULTS } from '@/lib/demoStudio/demandTest';

export const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
/** The calendar day in the founder's own time zone, as a date field wants it. */
const dayValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const inDays = (days: number) => { const date = new Date(); date.setDate(date.getDate() + days); return dayValue(date); };
const width = (text: string, least: number, most = 26) => ({ width: `${Math.min(most, Math.max(least, text.length + 1))}ch` });

export function BetTerms({ product, test }: { product: string; test: DemoTest }) {
  return <>I bet that <b className="bet-term">{test.target} of {test.people} {test.audience}</b> will take {product} at <b className="bet-term">{test.price}</b> by <b className="bet-term">{dayLabel(test.ends_at)}</b>.</>;
}

interface BetFormProps {
  product: string;
  test?: DemoTest | null;
  audience?: string;
  busy: boolean;
  submit: string;
  onSubmit: (terms: TestTerms) => void;
  onCancel?: () => void;
}

/** The whole test in one sentence the founder fills in. */
export function BetForm({ product, test, audience: suggested = '', busy, submit, onSubmit, onCancel }: BetFormProps) {
  const [target, setTarget] = useState(String(test?.target ?? TEST_DEFAULTS.target));
  const [people, setPeople] = useState(String(test?.people ?? TEST_DEFAULTS.people));
  const [audience, setAudience] = useState(test?.audience ?? suggested);
  const [price, setPrice] = useState(test?.price ?? '');
  const [day, setDay] = useState(test ? dayValue(new Date(test.ends_at)) : inDays(TEST_DEFAULTS.days));
  const [error, setError] = useState('');
  const digits = (value: string) => value.replace(/\D/g, '').slice(0, 2);

  const send = () => {
    const problem = audience.trim().length < 2 ? 'Say who it is for, such as "salon owners".'
      : !price.trim() ? 'Add the price people will see, such as "$29 a month".'
      : Number(people) < 10 || Number(people) > 50 ? 'Ask between 10 and 50 people.'
      : Number(target) < 1 || Number(target) > Number(people) ? 'The number you need must be between 1 and the number of people.'
      : !day || day <= inDays(0) || day > inDays(60) ? 'Pick a day after today, within 60 days.' : '';
    setError(problem);
    if (!problem) onSubmit({ audience: audience.trim(), price: price.trim(), people: Number(people), target: Number(target), ends_at: new Date(`${day}T23:59:59`).toISOString() });
  };

  return (
    <form noValidate onChange={() => setError('')} onSubmit={(event) => { event.preventDefault(); send(); }}>
      <p className="bet-say">
        I bet that <input className="bet-field text-center" style={{ width: '2ch' }} inputMode="numeric" aria-label="How many must say yes" value={target} onChange={(event) => setTarget(digits(event.target.value))} /> of{' '}
        <input className="bet-field text-center" style={{ width: '2.4ch' }} inputMode="numeric" aria-label="How many people see it" value={people} onChange={(event) => setPeople(digits(event.target.value))} />{' '}
        <input className="bet-field" style={width(audience, 13)} maxLength={80} aria-label="Who it is for" placeholder="salon owners" value={audience} onChange={(event) => setAudience(event.target.value)} /> will take {product} at{' '}
        <input className="bet-field" style={width(price, 12)} maxLength={40} aria-label="Price they will see" placeholder="$29 a month" value={price} onChange={(event) => setPrice(event.target.value)} /> by{' '}
        <input className="bet-field" type="date" aria-label="Last day" min={inDays(1)} max={inDays(60)} value={day} onChange={(event) => setDay(event.target.value)} />.
      </p>
      {error && <p role="alert" className="mt-4 font-medium text-[#b3261e]">{error}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="submit" className="bet-btn go" disabled={busy}>{submit}</button>
        {onCancel && <button type="button" className="bet-btn" onClick={onCancel}>Cancel</button>}
        <p className="bet-muted text-sm">If nobody does, I stop. In between, I change it.</p>
      </div>
    </form>
  );
}
