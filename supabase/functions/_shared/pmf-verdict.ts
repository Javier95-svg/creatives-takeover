/**
 * PMF Lab verdict rules. Plain code, no AI: the same evidence always gives the
 * same verdict. AI may suggest findings and explain a result, never choose it.
 *
 * The thresholds are starting rules, to be reviewed after ten real founders.
 */

export type ClaimKey = 'problem' | 'priority' | 'gap' | 'commitment' | 'fit';
export type Verdict = 'build' | 'narrow' | 'pivot' | 'stop' | 'none';
export type ClaimState = 'untested' | 'leaning_yes' | 'leaning_no' | 'supported' | 'rejected' | 'mixed';
export type Level = 'low' | 'medium' | 'high';

/** What a person actually gave us. Opinions are shown but never counted. */
export const STRENGTH = { opinion: 0, general: 0.25, example: 0.5, active: 0.75, committed: 1 } as const;
export type Strength = keyof typeof STRENGTH;

export interface Person {
  id: string;
  group: string;
  /** Is this the customer the founder is aiming at? */
  target: 'yes' | 'unsure' | 'no';
  /** Where the founder found them: network, referral, demo, community, research. */
  source: string;
  /** Position in the order the conversations happened. */
  order: number;
  friendOrFamily?: boolean;
  paidToTalk?: boolean;
  /** The idea was described before the problem questions. */
  pitchedFirst?: boolean;
  /** Our search found them because they complained about this problem in public. */
  pickedForPain?: boolean;
}

export interface Finding {
  id: string;
  personId: string;
  claim: ClaimKey | 'other_problem';
  supports: boolean;
  strength: Strength;
  /** The quote was found word for word in the saved transcript. */
  quoted: boolean;
  /** Names the problem when claim is other_problem. */
  theme?: string;
}

export interface ClaimResult {
  state: ClaimState;
  /** People, with less reliable ones counting for less than one. */
  people: number;
  strongPeople: number;
  /** 0 to 1: how much of the weight is in favour. */
  share: number;
  findingIds: string[];
}

export interface VerdictResult {
  verdict: Verdict;
  firm: boolean;
  confidence: Level | null;
  checks: Record<'people' | 'quotes' | 'sources' | 'agreement', Level> | null;
  /** The customer group for Narrow, the other problem for some Pivots. */
  focus: string | null;
  claims: Record<ClaimKey, ClaimResult>;
  commitments: number;
  targetPeople: number;
  directPeople?: number;
  decidingFindingIds: string[];
  missing: string[];
}

export const RULES = {
  peopleForState: 4,
  peopleForLeaning: 2,
  supportedShare: 0.75,
  rejectedShare: 0.3,
  strongPeople: 2,
  commitmentsForBuild: 3,
  sourcesForBuild: 2,
  peopleForStop: 6,
  firmPeople: 8,
  firmPeopleBuild: 10,
  firmQuoteShare: 0.5,
  pickedForPainShare: 0.5,
  stableOver: 3,
} as const;

export const CLAIMS: ClaimKey[] = ['problem', 'priority', 'gap', 'commitment', 'fit'];
const SKEWED_BY_PITCH = new Set<string>(['problem', 'priority', 'gap', 'other_problem']);
/**
 * What counts as strong proof depends on the claim. A specific past example
 * proves a problem happened; only time, money or access proves it matters.
 */
const STRONG_FROM: Record<Finding['claim'], number> = {
  problem: STRENGTH.example, gap: STRENGTH.example, fit: STRENGTH.example,
  priority: STRENGTH.active, commitment: STRENGTH.active, other_problem: STRENGTH.active,
};
const EPS = 1e-9;

/** How much of a person this person counts as, before looking at quotes. */
function reliability(person: Person, claim: string, ignoreTarget: boolean): number {
  let value = person.target === 'yes' || ignoreTarget ? 1 : person.target === 'unsure' ? 0.5 : 0;
  if (person.friendOrFamily) value *= 0.5;
  if (person.paidToTalk) value *= 0.5;
  if (person.pitchedFirst && SKEWED_BY_PITCH.has(claim)) value *= 0.5;
  return value;
}

interface Scope { people: Person[]; findings: Finding[]; ignoreTarget?: boolean }

function evaluate(scope: Scope, claim: Finding['claim'], theme?: string): ClaimResult {
  let count = 0, strong = 0, yes = 0, no = 0;
  const findingIds: string[] = [];
  for (const person of scope.people) {
    const base = reliability(person, claim, Boolean(scope.ignoreTarget));
    if (base === 0) continue;
    const mine = scope.findings.filter((item) => item.personId === person.id && item.claim === claim
      && (theme === undefined || item.theme === theme) && STRENGTH[item.strength] > 0);
    if (!mine.length) continue;
    // One person counts once on each side: their strongest finding.
    const weight = (item: Finding) => STRENGTH[item.strength] * (item.quoted ? 1 : 0.7);
    const best = (supports: boolean) => Math.max(0, ...mine.filter((item) => item.supports === supports).map(weight));
    count += base * (mine.some((item) => item.quoted) ? 1 : 0.7);
    if (mine.some((item) => item.supports && STRENGTH[item.strength] >= STRONG_FROM[claim])) strong += 1;
    yes += base * best(true);
    no += base * best(false);
    findingIds.push(...mine.map((item) => item.id));
  }
  const share = yes + no > 0 ? yes / (yes + no) : 0;
  let state: ClaimState = 'untested';
  if (count + EPS >= RULES.peopleForState) {
    if (share <= RULES.rejectedShare + EPS) state = 'rejected';
    else if (share + EPS < RULES.supportedShare) state = 'mixed';
    else state = strong >= RULES.strongPeople ? 'supported' : 'leaning_yes';
  } else if (count + EPS >= RULES.peopleForLeaning) state = share >= 0.5 ? 'leaning_yes' : 'leaning_no';
  return { state, people: Math.round(count * 10) / 10, strongPeople: strong, share, findingIds };
}

/** People who gave something up. A friend's purchase counts for half. */
function countCommitments({ people, findings, ignoreTarget }: Scope): number {
  return people.reduce((sum, person) => sum + (findings.some((item) => item.personId === person.id && item.claim === 'commitment'
    && item.supports && STRENGTH[item.strength] >= STRENGTH.active) ? reliability(person, 'commitment', Boolean(ignoreTarget)) : 0), 0);
}

const evaluateAll = (scope: Scope) =>
  Object.fromEntries(CLAIMS.map((claim) => [claim, evaluate(scope, claim)])) as Record<ClaimKey, ClaimResult>;

interface Decision { verdict: Verdict; focus: string | null; scope: Scope; claims: Record<ClaimKey, ClaimResult>; deciding: ClaimKey[]; findingIds: string[]; against: string[] }

const buildClaims: ClaimKey[] = ['problem', 'priority', 'gap', 'commitment', 'fit'];
function supportsBuild(claim: ClaimResult): boolean {
  return claim.share + EPS >= RULES.supportedShare;
}

function sourcesOf(scope: Scope, keys?: readonly ClaimKey[]): number {
  return new Set(scope.people.filter((person) => (scope.ignoreTarget || person.target === 'yes')
    && scope.findings.some((item) => item.personId === person.id && (!keys || keys.some((key) => key === item.claim)) && STRENGTH[item.strength] > 0)).map((person) => person.source)).size;
}

function corroboratingSources(scope: Scope) {
  return new Set(scope.people.filter(p => p.target === 'yes' && p.source && p.source !== 'unknown'
    && ['problem','priority'].every(key => {
      const votes = scope.findings.filter(f => f.personId === p.id && f.claim === key && STRENGTH[f.strength] > 0);
      return votes.some(f => f.supports) && !votes.some(f => !f.supports);
    })).map(p => p.source)).size;
}

function decide(people: Person[], findings: Finding[]): Decision {
  const whole: Scope = { people, findings };
  const claims = evaluateAll(whole);
  let against: string[] = [];
  const ok = (key: ClaimKey, from = claims) => from[key].state === 'supported';
  const result = (verdict: Verdict, deciding: ClaimKey[], extra: Partial<Decision> = {}): Decision => {
    const used = extra.claims ?? claims;
    return { verdict, focus: null, against, scope: whole, claims, deciding, findingIds: deciding.flatMap((key) => used[key].findingIds), ...extra };
  };

  const groups = [...new Set(people.map((person) => person.group))].sort().map((name) => {
    const members = people.filter((person) => person.group === name);
    const targets = members.filter((person) => person.target !== 'no');
    // A promising adjacent market is exploratory until the founder retests it.
    const scope: Scope = { people: targets.length ? targets : members, findings, ignoreTarget: !targets.length };
    return { name, scope, claims: evaluateAll(scope) };
  });
  // A group we are still aiming at that says no: the answer is not for everyone.
  const saysNo = (state: ClaimState) => state === 'leaning_no' || state === 'rejected' || state === 'mixed';
  against = groups.filter((group) => group.scope.people.some((person) => person.target !== 'no')
    && (saysNo(group.claims.problem.state) || saysNo(group.claims.priority.state))).map((group) => group.name);
  const divided = against.length > 0;

  if (!divided && ok('problem') && ok('priority') && ok('gap') && countCommitments(whole) >= RULES.commitmentsForBuild
    && supportsBuild(claims.commitment)
    && (!claims.fit.findingIds.length || supportsBuild(claims.fit))
    && corroboratingSources(whole) >= RULES.sourcesForBuild) {
    return result('build', buildClaims.filter((key) => claims[key].findingIds.length > 0));
  }

  if ((divided || !(ok('problem') && ok('priority'))) && groups.length > 1) {
    const winners = groups.filter((group) => ok('problem', group.claims) && ok('priority', group.claims))
      .sort((a, b) => b.claims.priority.share * b.claims.priority.people - a.claims.priority.share * a.claims.priority.people);
    if (winners.length) return result('narrow', ['problem', 'priority'], { focus: winners[0].name, scope: winners[0].scope, claims: winners[0].claims });
  }

  const refuted = (['gap', 'commitment', 'fit'] as ClaimKey[]).filter((key) => claims[key].state === 'rejected');
  if (ok('problem') && ok('priority') && refuted.length) return result('pivot', ['problem', 'priority', ...refuted]);

  const doubted = (['problem', 'priority'] as ClaimKey[]).filter((key) => ['rejected', 'mixed'].includes(claims[key].state));
  const themes = [...new Set(findings.filter((item) => item.claim === 'other_problem' && item.theme).map((item) => item.theme!))].sort()
    .map((theme) => ({ theme, result: evaluate(whole, 'other_problem', theme) }));
  const other = themes.find((item) => item.result.state === 'supported');
  if (doubted.length && other) {
    return result('pivot', doubted, { focus: other.theme, findingIds: [...doubted.flatMap((key) => claims[key].findingIds), ...other.result.findingIds] });
  }

  const rejected = (['problem', 'priority'] as ClaimKey[]).filter((key) => claims[key].state === 'rejected' && claims[key].people >= RULES.peopleForStop);
  const hope = groups.some((group) => ['leaning_yes', 'supported'].includes(group.claims.problem.state) && ['leaning_yes', 'supported'].includes(group.claims.priority.state))
    || themes.some((item) => ['leaning_yes', 'supported'].includes(item.result.state));
  if (rejected.length && !hope) return result('stop', rejected);

  return result('none', []);
}

const CLAIM_LABEL: Record<ClaimKey, string> = {
  problem: 'the problem is real and recent',
  priority: 'they already act on it',
  gap: "today's options fall short",
  commitment: 'they will give something up for a solution',
  fit: 'your answer fits',
};
const more = (count: number) => `${count} more ${count === 1 ? 'person' : 'people'}`;

function whatIsMissing(decision: Decision, commitments: number): string[] {
  const missing: string[] = [];
  const doubted = (['problem', 'priority'] as ClaimKey[]).find((key) => decision.claims[key].state === 'rejected');
  if (doubted) {
    const before = Math.ceil(RULES.peopleForStop - decision.claims[doubted].people - EPS);
    return [before > 0 ? `Most people say no to "${CLAIM_LABEL[doubted]}". Ask ${more(before)} before you stop.`
      : 'The target customer says no, but another group or problem looks promising. Talk to more of them.'];
  }
  for (const key of ['problem', 'priority', 'gap'] as ClaimKey[]) {
    const claim = decision.claims[key];
    if (claim.state === 'untested' || claim.state === 'leaning_yes' || claim.state === 'leaning_no') {
      const left = Math.ceil(RULES.peopleForState - claim.people - EPS);
      missing.push(left > 0 ? `Ask ${more(left)} whether ${CLAIM_LABEL[key]}.`
        : `Find stronger proof that ${CLAIM_LABEL[key]}: ${key === 'priority' ? 'what they do or spend today' : 'a specific time it happened'}.`);
    } else if (claim.state === 'mixed') missing.push(`People disagree on whether ${CLAIM_LABEL[key]}. Compare your customer groups.`);
  }
  const left = Math.ceil(RULES.commitmentsForBuild - commitments);
  if (!missing.length && left > 0) missing.push(`Ask for a real commitment: ${more(left)} to pay, start a pilot, sign or introduce the person who decides. A booked call does not count, and a price test counts payments only.`);
  if (!missing.length && corroboratingSources(decision.scope) < RULES.sourcesForBuild) missing.push('Confirm both problem and priority with target customers from two different channels.');
  if (!missing.length && !supportsBuild(decision.claims.commitment)) missing.push('Resolve the conflicting commitments. Ask what stopped people from taking the next step.');
  if (decision.claims.fit.findingIds.length && !supportsBuild(decision.claims.fit)) missing.push('Test the solution with people who preferred their current option. Find out why.');
  if (!missing.length && decision.against.length) {
    const names = decision.against.join(' and ');
    missing.push(`${names[0].toUpperCase()}${names.slice(1)}: people here do not agree that the problem is real or matters. Talk to more of them, or mark them as not your customer.`);
  }
  // There is always a next step.
  if (!missing.length) missing.push('Talk to more target customers. The evidence does not point one way yet.');
  return missing;
}

export function decideVerdict(allPeople: Person[], findings: Finding[]): VerdictResult {
  const decision = decide(allPeople, findings);
  const claims = evaluateAll({ people: allPeople, findings });
  const commitments = countCommitments({ people: allPeople, findings });
  const scope = decision.scope;
  const ids = new Set(decision.findingIds);
  const deciding = findings.filter((item) => ids.has(item.id));
  const relevant = decision.verdict === 'none' ? findings : deciding;
  const counted = scope.people.filter((person) => (scope.ignoreTarget || person.target === 'yes')
    && relevant.some((item) => item.personId === person.id && STRENGTH[item.strength] > 0));
  const direct = new Set(relevant.filter(item => item.quoted && STRENGTH[item.strength] > 0).map(item => item.personId));
  const base = {
    focus: decision.focus, claims, commitments, targetPeople: counted.length,
    directPeople: counted.filter(person => direct.has(person.id)).length, decidingFindingIds: decision.findingIds,
  };
  if (decision.verdict === 'none') {
    return { ...base, verdict: 'none', firm: false, confidence: null, checks: null, missing: whatIsMissing(decision, commitments) };
  }

  const quoteShare = deciding.length ? deciding.filter((item) => item.quoted).length / deciding.length : 0;
  const agreement = Math.min(...decision.deciding.map((key) => decision.verdict === 'build' ? decision.claims[key].share : Math.max(decision.claims[key].share, 1 - decision.claims[key].share)));
  const level = (value: number, medium: number, high: number): Level => (value + EPS >= high ? 'high' : value + EPS >= medium ? 'medium' : 'low');
  const checks = {
    people: level(counted.length, 8, 12),
    quotes: level(quoteShare, 0.5, 0.75),
    sources: level(decision.verdict === 'build' ? corroboratingSources(scope) : sourcesOf({ ...scope, findings: deciding }), 2, 3),
    agreement: level(agreement, 0.8, 0.9),
  };
  const confidence = (['low', 'medium', 'high'] as Level[]).find((item) => Object.values(checks).includes(item))!;

  // Firm: the answer was already the same before the last three conversations.
  const recent = new Set([...(decision.verdict === 'build' ? counted : allPeople)].sort((a, b) => b.order - a.order).slice(0, RULES.stableOver).map((person) => person.id));
  const before = decide(allPeople.filter((person) => !recent.has(person.id)), findings.filter((item) => !recent.has(item.personId)));
  const stable = before.verdict === decision.verdict && before.focus === decision.focus;
  const needed = decision.verdict === 'build' ? RULES.firmPeopleBuild : RULES.firmPeople;
  const missing: string[] = [];
  const independent = allPeople.filter(p => !p.friendOrFamily && !p.paidToTalk);
  if (independent.length !== allPeople.length) {
    const check = decide(independent, findings);
    if (check.verdict !== decision.verdict || check.focus !== decision.focus)
      missing.push('Confirm this direction without friends, family or paid participants.');
  }
  if (scope.ignoreTarget) missing.push('This group was outside your target. Confirm the new audience and interview them before relying on this direction.');
  if (confidence === 'low') missing.push('Resolve the weak evidence before relying on this direction.');
  if (decision.verdict === 'build') {
    if (claims.fit.state !== 'supported') missing.push('Test a small prototype first. Check whether customers actually prefer it to their current option.');
    if (claims.commitment.state !== 'supported') missing.push('Confirm commitments with more customers who take a concrete next step.');
  }
  if (counted.length < needed) missing.push(`Talk to ${more(needed - counted.length)} to make this firm.`);
  if (quoteShare < RULES.firmQuoteShare) missing.push('Add transcripts: less than half of the deciding evidence has a checked quote.');
  // People picked because they complained will say the problem is real. That cannot settle a yes.
  const speakers = counted.filter((person) => deciding.some((item) => item.personId === person.id));
  const picked = speakers.filter((person) => person.pickedForPain).length;
  if (decision.verdict !== 'stop' && picked > speakers.length * RULES.pickedForPainShare) {
    const balance = Math.ceil(picked / RULES.pickedForPainShare - EPS) - speakers.length;
    missing.push(`Most of these people were found because they complained about it. Talk to ${more(balance)} who match your customer but never mentioned the problem.`);
  }
  if (!stable) missing.push('The answer changed in your last three conversations. See if it holds.');
  return { ...base, verdict: decision.verdict, firm: missing.length === 0, confidence, checks, missing };
}

export interface WhatIf { claim: ClaimKey; /** Every claim these people would have to speak to. */ claims: ClaimKey[]; source: string; sources: string[]; firm: boolean; people: number; answer: 'yes' | 'no'; group: string; verdict: Verdict; focus: string | null }

/** Re-runs the rules with imagined next conversations: the fewest that change the verdict. */
export function whatWouldChange(allPeople: Person[], findings: Finding[], group: string, max = 5): WhatIf[] {
  const current = decideVerdict(allPeople, findings);
  const last = Math.max(0, ...allPeople.map((person) => person.order));
  let changes: WhatIf[] = [];
  const source = allPeople.find(p => p.target === 'yes')?.source || 'community';
  for (const claim of ['commitment','problem','priority','gap','fit'] as ClaimKey[])
  for (const answer of ['yes', 'no'] as const) {
    const extraPeople: Person[] = [];
    const extraFindings: Finding[] = [];
    for (let index = 1; index <= max; index += 1) {
      const id = `what-if-${index}`;
      extraPeople.push({ id, group, target: 'yes', source, order: last + index });
      extraFindings.push({ id: `${id}-${claim}`, personId: id, claim, supports: answer === 'yes', strength: 'active', quoted: true });
      const next = decideVerdict([...allPeople, ...extraPeople], [...findings, ...extraFindings]);
      if (next.verdict !== current.verdict || next.focus !== current.focus || next.firm !== current.firm) {
        changes.push({ claim, claims: [claim], source, sources: [source], firm: next.firm, people: index, answer, group, verdict: next.verdict, focus: next.focus });
        break;
      }
    }
  }
  // When yes and no lead to the same place, the question decides nothing: more people do.
  const result = (change: WhatIf) => JSON.stringify([change.claim, change.verdict, change.focus, change.firm]);
  const idle = new Set(changes.filter((change) => change.answer === 'yes' && changes.some((other) => other.answer === 'no' && result(other) === result(change))).map((change) => result(change)));
  changes = changes.filter((change) => !idle.has(result(change)));
  // Early on, no single claim can decide anything. Show the shortest honest route instead of nothing.
  if (current.verdict === 'none' && !changes.some((change) => change.answer === 'yes')) {
    const other = allPeople.find((person) => person.target === 'yes' && person.source !== source)?.source ?? (source === 'event' ? 'referral' : 'event');
    const sets = Array.from({ length: 2 ** CLAIMS.length - 1 }, (_, bits) => CLAIMS.filter((_, index) => (bits + 1) & (1 << index))).sort((a, b) => a.length - b.length);
    for (let count = 1; count <= max; count += 1) for (const claims of sets) {
      // A Build needs two channels, so the imagined people come from two.
      const extra = Array.from({ length: count }, (_, index): Person => ({ id: `what-if-${index + 1}`, group, target: 'yes', source: index % 2 ? source : other, order: last + index + 1 }));
      const next = decideVerdict([...allPeople, ...extra], [...findings, ...extra.flatMap((person) => claims.map((claim): Finding =>
        ({ id: `${person.id}-${claim}`, personId: person.id, claim, supports: true, strength: 'active', quoted: true })))]);
      if (next.verdict === 'none') continue;
      return [{ claim: claims[0], claims, source: other, sources: [...new Set(extra.map((person) => person.source))], firm: next.firm, people: count, answer: 'yes', group, verdict: next.verdict, focus: next.focus }, ...changes];
    }
  }
  return changes;
}
