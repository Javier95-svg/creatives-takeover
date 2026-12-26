import type { ReactNode } from 'react';
import { groupReasons, likelyRange, type DemoTest, type TestResult, type Verdict } from '@/lib/demoStudio/demandTest';

const STAMP: Record<Verdict, string> = { build: 'Build', change: 'Change', stop: 'Stop', too_few: 'No answer yet' };
const people = (count: number) => (count === 1 ? '1 person' : `${count} people`);

function words(test: DemoTest, result: TestResult): [string, string] {
  const opened = result.counted.length;
  const yes = result.yes.length;
  const [low, high] = likelyRange(yes, opened);
  switch (result.verdict) {
    case 'build': return [`${yes} of ${opened} would take it at ${test.price}. You needed ${test.target}.`, `With ${opened} people, the true share could be anywhere from about ${low}% to ${high}%. Talk to the ones who said yes before you spend much.`];
    case 'change': return [`${yes} of ${opened} would take it at ${test.price}. You needed ${test.target}.`, 'Change one thing, using the reasons below, then ask new people.'];
    case 'stop': return [`Nobody in ${opened} would take it at ${test.price}.`, `You found out before building it. The true share is probably under about ${high}%.`];
    default: return [`${opened} of ${test.people} opened it, so there is no verdict.`, 'Too few people have seen it to decide anything. Ask more people, or people closer to the problem.'];
  }
}

/** The slip, settled: the verdict stamped on it, who said what, and one next step. */
export default function BetResult({ test, result, terms, actions }: { test: DemoTest; result: TestResult; terms: ReactNode; actions: ReactNode }) {
  if (!result.verdict) return null;
  const [headline, care] = words(test, result);
  return (
    <section className="bet-slip" aria-label="Result">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="bet-muted max-w-md">{terms}</p>
        <p className="bet-stamp" data-verdict={result.verdict}>{STAMP[result.verdict]}</p>
      </div>
      <h2 className="mt-8 text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">{headline}</h2>
      <p className="mt-3 max-w-2xl">{care}</p>
      <div className="bet-tear grid gap-6 sm:grid-cols-3">
        <div><h3 className="font-semibold">Said yes</h3><ul className="mt-1 space-y-1">{result.yes.map((invite) => <li key={invite.id}>{invite.name || 'Name removed'}, {invite.answer === 'book_call' ? 'wants a call' : 'reserved'}</li>)}{!result.yes.length && <li>Nobody</li>}</ul></div>
        <div><h3 className="font-semibold">Said no, because</h3><ul className="mt-1 space-y-1 [overflow-wrap:anywhere]">{groupReasons(result.no).map(([reason, count]) => <li key={reason}>{reason}{count > 1 ? ` (${count})` : ''}</li>)}{!result.no.length && <li>Nobody said no</li>}</ul></div>
        <div><h3 className="font-semibold">Gave no answer</h3><p className="mt-1">{result.silent.length ? `${people(result.silent.length)} opened it and left. Watching is not counted as interest.` : 'Everyone who opened it answered.'}</p></div>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">{actions}</div>
    </section>
  );
}
