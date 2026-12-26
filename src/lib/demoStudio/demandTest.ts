/** "The bet": the rules that turn 20 people's answers into build, change or stop. */
export type TestAnswer = 'reserve' | 'book_call' | 'not_for_me';
export type Verdict = 'build' | 'change' | 'stop' | 'too_few';

export interface DemoTest {
  id: string;
  demo_id: string;
  audience: string;
  price: string;
  people: number;
  target: number;
  ends_at: string;
  locked_at: string | null;
  closed_at: string | null;
}

export interface TestInvite {
  id: string;
  name: string;
  token: string;
  opened_at: string | null;
  finished_at: string | null;
  answer: TestAnswer | null;
  reason: string | null;
}

export const TEST_DEFAULTS = { people: 20, target: 4, days: 14, maxInvites: 50 } as const;
export const saidYes = (invite: Pick<TestInvite, 'answer'>) => invite.answer === 'reserve' || invite.answer === 'book_call';

export interface TestResult {
  /** Null while the test is still open and undecided. */
  verdict: Verdict | null;
  ended: boolean;
  /** The people who count: the first ones to open it, up to the number agreed at the start. */
  counted: TestInvite[];
  yes: TestInvite[];
  no: TestInvite[];
  silent: TestInvite[];
  notOpened: TestInvite[];
}

export function decideTest(test: Pick<DemoTest, 'people' | 'target' | 'ends_at' | 'closed_at'>, invites: TestInvite[], now = Date.now()): TestResult {
  const ended = Boolean(test.closed_at) || Date.parse(test.ends_at) <= now;
  const opened = invites.filter((invite) => invite.opened_at).sort((a, b) => Date.parse(a.opened_at!) - Date.parse(b.opened_at!));
  // Sending it to more people must not make the same pass mark easier to reach.
  const counted = opened.slice(0, test.people);
  const yes = counted.filter(saidYes);
  const enough = counted.length >= test.people;
  const verdict: Verdict | null = !enough ? (ended ? 'too_few' : null)
    : yes.length >= test.target ? 'build'
    : ended ? (yes.length > 0 ? 'change' : 'stop') : null;
  return {
    verdict, ended, counted, yes,
    no: counted.filter((invite) => invite.answer === 'not_for_me'),
    silent: counted.filter((invite) => !invite.answer),
    notOpened: invites.filter((invite) => !invite.opened_at),
  };
}

/** Exact 95% range for the true share behind `yes` of `of`, in whole percents. */
export function likelyRange(yes: number, of: number): [number, number] {
  if (of <= 0) return [0, 100];
  if (yes === 0) return [0, Math.round((1 - 0.05 ** (1 / of)) * 100)];
  /** Chance of seeing at most k yeses when the true share is p. */
  const atMost = (k: number, p: number) => {
    let term = (1 - p) ** of; let sum = term;
    for (let i = 1; i <= k; i += 1) { term *= ((of - i + 1) / i) * (p / (1 - p)); sum += term; }
    return sum;
  };
  const solve = (tooLow: (p: number) => boolean) => {
    let low = 0; let high = 1 - 1e-9;
    for (let i = 0; i < 60; i += 1) { const mid = (low + high) / 2; if (tooLow(mid)) low = mid; else high = mid; }
    return Math.round(low * 100);
  };
  return [solve((p) => 1 - atMost(yes - 1, p) < 0.025), yes >= of ? 100 : solve((p) => atMost(yes, p) > 0.025)];
}

export function groupReasons(no: Pick<TestInvite, 'reason'>[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const { reason } of no) { const key = reason?.trim() || 'Gave no reason'; counts.set(key, (counts.get(key) ?? 0) + 1); }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** One name per line; repeated lines are kept once, so nobody is asked twice by mistake. */
export function readNames(text: string, already: string[] = [], room: number = TEST_DEFAULTS.maxInvites): string[] {
  const seen = new Set(already.map((name) => name.trim().toLowerCase()));
  const names: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const name = line.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
  }
  return names.slice(0, Math.max(0, room));
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
export const inviteUrl = (origin: string, publicId: string, token: string) => `${origin}/demo/${publicId}?for=${token}`;

/** The result in words, without anyone's name, so it can be shown to a cofounder or mentor. */
export function resultAsText(product: string, test: DemoTest, result: TestResult): string {
  const lines = [
    `${product}: ${{ build: 'Build', change: 'Change', stop: 'Stop', too_few: 'No answer yet' }[result.verdict ?? 'too_few']}`,
    `The bet: ${test.target} of ${test.people} ${test.audience} at ${test.price}.`,
    `${result.counted.length} opened it. ${result.yes.length} reserved a place or asked for a call. ${result.no.length} said no.`,
  ];
  const reasons = groupReasons(result.no);
  if (reasons.length) lines.push(`Why not: ${reasons.map(([reason, count]) => `${reason} (${count})`).join('; ')}`);
  return lines.join('\n');
}
