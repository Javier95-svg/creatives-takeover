/**
 * The five claims PMF Lab tests, the questions for each, and the check that
 * keeps leading and hypothetical questions out. Plain code, shared by the page
 * and the server, so a guide never depends on an AI answering.
 */
import { CLAIMS, type ClaimKey, type ClaimState } from './pmf-verdict.ts';

export interface PmfSetup {
  revision?: number;
  /** Earlier versions of this same test. Their findings still count, except about commitment. Set by the database. */
  alsoFrom?: number[];
  hypotheses?: Claim[];
  focus?: ClaimKey;
  buyer?: string;
  window?: string;
  behavior?: string;
  requiredEvent?: 'paid' | 'pilot' | 'other';
  payment?: { amount: number; currency: string };
  /** Plural, e.g. "salon owners". */
  customer: string;
  /** One sentence. */
  problem: string;
  /** Two to six words, e.g. "last-minute cancellations". */
  topic: string;
  /** Up to four customer groups to compare. */
  groups: string[];
  /** The founder's own booking page, added to invitations. */
  bookingUrl?: string;
  confirmedAt?: string;
}
export interface Claim { key: ClaimKey; statement: string; disproof: string }

export const CLAIM_TITLE: Record<ClaimKey, string> = {
  problem: 'The problem is real',
  priority: 'It matters to them',
  gap: 'Today’s options fall short',
  commitment: 'They will give something up',
  fit: 'Your answer fits',
};

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const upper = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function cleanSetup(value: unknown): PmfSetup | null {
  const raw = (value ?? {}) as Record<string, unknown>;
  const customer = text(raw.customer, 90).replace(/[.\s]+$/, '');
  const problem = text(raw.problem, 300);
  if (customer.length < 3 || problem.length < 8) return null;
  const topic = text(raw.topic, 70).replace(/[.\s]+$/, '');
  const groups = Array.isArray(raw.groups)
    ? [...new Set(raw.groups.map((item) => text(item, 60)).filter((item) => item.length > 1))].slice(0, 4)
    : [];
  const bookingUrl = text(raw.bookingUrl, 300);
  return {
    ...(text(raw.buyer,90) ? { buyer:text(raw.buyer,90) } : {}),
    ...(text(raw.window,80) ? { window:text(raw.window,80) } : {}),
    ...(text(raw.behavior,160) ? { behavior:text(raw.behavior,160) } : {}),
    ...(raw.requiredEvent === 'paid' || raw.requiredEvent === 'pilot' || raw.requiredEvent === 'other' ? {requiredEvent:raw.requiredEvent} : {}),
    ...(CLAIMS.includes(raw.focus as ClaimKey) ? { focus: raw.focus as ClaimKey } : {}),
    customer, problem, topic: topic.length >= 3 ? topic : 'this problem', groups: groups.length ? groups : [customer],
    ...(/^https:\/\/[^\s/]+\.[^\s]+$/i.test(bookingUrl) ? { bookingUrl } : {}),
    ...(typeof raw.confirmedAt === 'string' ? { confirmedAt: raw.confirmedAt } : {}),
  };
}

/** Claims that a conversation can prove wrong. The founder can edit each one. */
export function buildClaims({ customer, topic }: Pick<PmfSetup, 'customer' | 'topic'>): Claim[] {
  const who = upper(customer);
  return [
    { key: 'problem', statement: `${who} had to deal with ${topic} in the last three months.`, disproof: 'Most of them cannot describe a recent time it happened.' },
    { key: 'priority', statement: `${who} already spend time or money on ${topic}.`, disproof: 'Most of them have done nothing about it.' },
    { key: 'gap', statement: `What ${customer} use today does not solve ${topic} well enough.`, disproof: 'Most of them are happy with what they use now.' },
    { key: 'commitment', statement: `${who} will give something up for a better answer: money, time or an introduction.`, disproof: 'They like the idea but say no when you ask for a next step.' },
    { key: 'fit', statement: `Your answer to ${topic} works for ${customer}.`, disproof: 'They see it and still prefer what they do today.' },
  ];
}

/** A price written in a commercial claim requires an explicit checkout test. */
export const mentionsPrice = (claim: string) =>
  /(?:[$€\u00a3¥]|\b(?:USD|PEN|EUR|GBP|S\/))\s*\d|\d\s*(?:USD|PEN|EUR|GBP|dollars?|soles|euros?)\b/i.test(claim);

export function cleanClaims(value: unknown, setup: PmfSetup): Claim[] {
  const given = Array.isArray(value) ? value as Array<Record<string, unknown>> : [];
  return buildClaims(setup).map((claim) => {
    const edited = given.find((item) => item?.key === claim.key);
    const statement = text(edited?.statement, 240);
    const disproof = text(edited?.disproof, 240);
    return { key: claim.key, statement: statement.length >= 10 ? statement : claim.statement, disproof: disproof.length >= 10 ? disproof : claim.disproof };
  });
}

/** What an edit does to the evidence. Mirrors pmf_save_test, so the page can say it before saving. */
export function testChange(current: PmfSetup, next: PmfSetup, claims: readonly Claim[]): { changed: boolean; terms: boolean } {
  const clean = cleanSetup(next);
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const pay = (setup: PmfSetup) => setup.payment ? [Number(setup.payment.amount), setup.payment.currency] : null;
  const wanted = (setup: PmfSetup) => setup.payment ? 'paid' : setup.requiredEvent;
  const terms = !same(pay(current), pay(next)) || !same(wanted(current), wanted(next));
  const before = current.hypotheses ?? buildClaims(current);
  const wording = (['customer', 'problem', 'topic', 'buyer', 'window', 'behavior'] as const).some((key) => !same(current[key], clean?.[key]))
    || cleanClaims(claims, clean ?? current).some((claim) => { const old = before.find((item) => item.key === claim.key); return old?.statement !== claim.statement || old?.disproof !== claim.disproof; });
  return { changed: terms || wording, terms };
}

export interface Question { claim: ClaimKey | 'close'; text: string; provesWrong?: boolean }

/** Two questions per claim: the first asks for facts, the second could prove the founder wrong. */
export function questionBank(topic: string): Record<ClaimKey, [Question, Question]> {
  return {
    problem: [
      { claim: 'problem', text: `Tell me about the last time you had to deal with ${topic}. What happened?` },
      { claim: 'problem', text: `When did you last go a whole month without ${topic} coming up?`, provesWrong: true },
    ],
    priority: [
      { claim: 'priority', text: 'What did you do about it, and what did that cost you in time or money?' },
      { claim: 'priority', text: 'What is more urgent than this for you right now?', provesWrong: true },
    ],
    gap: [
      { claim: 'gap', text: 'What do you use for this today, and where does it let you down?' },
      { claim: 'gap', text: 'What makes the way you do it now good enough to keep?', provesWrong: true },
    ],
    commitment: [
      { claim: 'commitment', text: 'How did you decide on the last thing you bought or set up for this? Who else was involved?' },
      { claim: 'commitment', text: 'What did you look at for this and decide not to pay for? Why?', provesWrong: true },
    ],
    fit: [
      { claim: 'fit', text: 'Show them what you made, say nothing, then ask: what is this, and where does it fit in your week?' },
      { claim: 'fit', text: 'Which part of this does nothing for you?', provesWrong: true },
    ],
  };
}

export const CLOSING_QUESTION: Question = { claim: 'close', text: 'Who else should I talk to about this?' };

/** The two claims a founder must learn about before showing the idea. */
export const problemClaimsOpen = (states: Partial<Record<ClaimKey, ClaimState>>) =>
  (['problem', 'priority'] as ClaimKey[]).some((key) => states[key] !== 'supported');

/** Five questions for the next conversation: the open claims, one that could prove the founder wrong, and a referral. */
export function interviewGuide(topic: string, states: Partial<Record<ClaimKey, ClaimState>> = {}, priority?: ClaimKey): Question[] {
  const bank = questionBank(topic);
  const settled = (key: ClaimKey) => states[key] === 'supported' || states[key] === 'rejected';
  const early = problemClaimsOpen(states);
  // The idea stays out of the conversation until the problem is understood.
  const allowed = CLAIMS.filter((key) => key !== 'fit' || !early);
  const open = allowed.filter((key) => !settled(key)).sort((a,b) => Number(b === priority) - Number(a === priority));
  const chosen = [...open, ...allowed.filter(settled)].slice(0, 3).sort((a, b) => CLAIMS.indexOf(a) - CLAIMS.indexOf(b));
  const focus = open[0] ?? chosen[0];
  return [...chosen.map((key) => bank[key][0]), bank[focus][1], CLOSING_QUESTION];
}

const BAD_QUESTION: Array<[RegExp, string]> = [
  [/\b(comprar[ií]as|pagar[ií]as|usar[ií]as)\b|\b(would|could|might|will) (you|they|your)\b/i, 'It asks them to guess the future. Ask what they did last time.'],
  [/\bhow much would\b|\bwould (it|this|that)\b/i, 'It asks them to guess the future. Ask what they paid last time.'],
  [/\bif (i|we|there|someone|somebody|you) (built|made|had|were|was|could|offered)\b|\bimagine\b/i, 'It describes something that does not exist yet. Ask about today.'],
  [/\b(don['’]?t|wouldn['’]?t|isn['’]?t|doesn['’]?t|aren['’]?t) (you|it|this|that|they)\b|\b(right|correct|agree)\?/i, 'It pushes them to agree. Ask it without the answer inside.'],
  [/\bdo you (like|love|want|need)\b|\bhow (interested|excited|likely)\b/i, 'It asks for an opinion. Opinions do not count as evidence.'],
  [/\b(our|my) (app|product|tool|idea|platform|solution|startup)\b/i, 'It brings in your idea. Ask about their life first.'],
];

/** Null when the question is fine, else the reason and what to do. */
export function questionProblem(question: string): string | null {
  const value = question.trim();
  if (value.length < 8) return 'Write the full question.';
  return BAD_QUESTION.find(([pattern]) => pattern.test(value))?.[1] ?? null;
}
