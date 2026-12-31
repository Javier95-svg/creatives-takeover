/**
 * Findings from a conversation: checking quotes against the saved transcript,
 * tidying what the AI suggested, and turning saved rows into verdict input.
 * Pure code, no network, shared by the page and the server.
 */
import { mentionsPrice } from './pmf-claims.ts';
import { decideVerdict, STRENGTH, type ClaimKey, type ClaimState, type Finding, type Person, type Strength, type VerdictResult, CLAIMS } from './pmf-verdict.ts';

export const RULES_VERSION = '2026-12-31.2';
export type FindingClaim = Finding['claim'];
export type FindingOrigin = 'they_said' | 'you_reported' | 'ai_reading';
export type FindingStatus = 'suggested' | 'accepted' | 'rejected';

export const ORIGIN_LABEL: Record<FindingOrigin, string> = {
  they_said: 'They said it', you_reported: 'You reported it', ai_reading: 'AI reading',
};

export interface Observation {
  revision?: number;
  verified?: boolean;
  event?: 'paid' | 'declined' | 'booked' | 'pilot' | 'intention' | 'other';
  amount?: number;
  currency?: string;
  consequence?: string;
  frequency?: string;
  alternative?: string;
  existingSpend?: string;
  buyer?: string;
}

export interface EvidenceItem {
  observation?: Observation;
  id: string;
  interview_id: string;
  source_id: string | null;
  claim: FindingClaim;
  supports: boolean;
  strength: Strength;
  statement: string;
  quote: string | null;
  origin: FindingOrigin;
  theme: string | null;
  status: FindingStatus;
  created_at: string;
}

export interface ConversationRow {
  id: string;
  interviewee_name: string;
  basic_profile: string;
  segment: string;
  target_match: 'yes' | 'unsure' | 'no';
  relationship: 'stranger' | 'introduced' | 'friend_family' | null;
  found_through: string | null;
  solution_pitched: boolean;
  incentivized: boolean;
  source_lead_id: string | null;
  participant_key: string | null;
  talked_on: string | null;
  created_at: string;
  picked_for_pain?: boolean;
}

// ── Quotes ─────────────────────────────────────────────────────────────────

/** Lower case, plain quotes and dashes, single spaces. Words are never changed. */
export function normalizeForQuote(value: string): string {
  return value.toLowerCase().normalize('NFKC')
    .replace(/[\u2018\u2019\u201b\u2032]/g, "'").replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-').replace(/\u2026/g, '...').replace(/\s+/g, ' ').trim();
}

const SPEAKER = /^\s*(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*[-–]?\s*)?([\p{L}][\p{L}\p{N} .'’()&-]{0,40}?)\s*(?:\[?\(?\d{1,2}:\d{2}(?::\d{2})?\)?\]?)?\s*:\s*/u;

interface Turn { speaker: string | null; text: string }

/** A transcript as speaker turns. Lines without a name belong to the speaker before them. */
export function speakerTurns(transcript: string): Turn[] {
  const turns: Turn[] = [];
  for (const line of transcript.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = SPEAKER.exec(line);
    if (match) turns.push({ speaker: match[1].trim().toLowerCase(), text: line.slice(match[0].length) });
    else if (turns.length) turns[turns.length - 1].text += `\n${line}`;
    else turns.push({ speaker: null, text: line });
  }
  return turns;
}

/** Names that can only be the person asking the questions, or a recording where nobody could tell who spoke. */
const ASKING = /^(me|i|founder|interviewer|host|q|question|someone)$/i;

/**
 * True only when these exact words are in the transcript and the founder did
 * not say them. At least three words, so "yes" proves nothing.
 */
export function quoteIsInTranscript(quote: string, transcript: string, founderSpeaker?: string | null): boolean {
  const wanted = normalizeForQuote(quote).replace(/^["'.\s]+|["'\s]+$/g, '');
  if (wanted.split(' ').length < 3) return false;
  const founder = founderSpeaker?.trim().toLowerCase();
  const turns = speakerTurns(transcript);
  // Without speaker names, a question is most likely the founder's.
  if (wanted.endsWith('?') && turns.every((turn) => !turn.speaker)) return false;
  return turns.some((turn) => {
    if (turn.speaker && (turn.speaker === founder || ASKING.test(turn.speaker))) return false;
    // "The thing is: we lose a day" is a sentence, not a speaker.
    const line = normalizeForQuote(turn.speaker ? `${turn.speaker}: ${turn.text}` : turn.text);
    const at = line.indexOf(wanted);
    return at >= 0 && !/\b(false that|not true that|never said|did not say|no es cierto que)\b[^.!?]*$/i.test(line.slice(0, at));
  });
}

// ── What the AI suggested ──────────────────────────────────────────────────

/** "I would use it", "sounds great": a guess or a compliment, whatever the AI called it. */
const HYPOTHETICAL = /\b(comprar|pagar|usar)[ií]a(s|mos|n)?\b|\b(i|we|they|he|she)(['’]d| would| could| might| may)( \w+)? (use|buy|pay|try|like|love|consider|be|want|recommend)\b|\bsounds (good|great|interesting|useful)\b|\b(great|good|cool|nice|amazing) idea\b|\blet me know when\b/i;
export const soundsHypothetical = (value: string) => HYPOTHETICAL.test(value);

export interface SuggestedFinding {
  claim: FindingClaim; supports: boolean; strength: Strength; statement: string;
  quote: string | null; origin: FindingOrigin; theme: string | null;
}

const CLAIM_KEYS = new Set<string>([...CLAIMS, 'other_problem']);
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** The AI's answer, checked. Anything malformed is dropped, never guessed. */
export function checkSuggestions(raw: unknown, source: { kind: 'transcript' | 'notes'; body: string; founderSpeaker?: string | null }): SuggestedFinding[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const checked: SuggestedFinding[] = [];
  for (const item of list as Array<Record<string, unknown>>) {
    const claim = clean(item?.claim, 30);
    const strength = clean(item?.strength, 20);
    const statement = clean(item?.statement, 300);
    if (!CLAIM_KEYS.has(claim) || !(strength in STRENGTH) || statement.length < 8 || typeof item.supports !== 'boolean') continue;
    const given = clean(item.quote, 600);
    const quoted = source.kind === 'transcript' && given.length > 0 && quoteIsInTranscript(given, source.body, source.founderSpeaker);
    // Notes are the founder's own account, so they are never "They said it".
    const origin: FindingOrigin = quoted ? 'they_said' : source.kind === 'notes' ? 'you_reported' : 'ai_reading';
    const guess = soundsHypothetical(quoted ? given : `${given} ${statement}`);
    const theme = claim === 'problem' || claim === 'other_problem' || claim === 'gap' ? clean(item.theme, 60).toLowerCase() : '';
    const key = `${claim}:${item.supports}:${normalizeForQuote(quoted ? given : statement).slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    checked.push({
      claim: claim as FindingClaim, supports: claim === 'other_problem' ? true : item.supports,
      strength: guess ? 'opinion' : strength as Strength, statement,
      quote: quoted ? given.replace(/^["“”']+|["“”']+$/g, '') : null, origin,
      theme: theme || (claim === 'other_problem' ? statement.toLowerCase().slice(0, 60) : null),
    });
  }
  // The strongest first, evidence against before evidence for, eight at most.
  return checked.sort((a, b) => STRENGTH[b.strength] - STRENGTH[a.strength] || Number(a.supports) - Number(b.supports)).slice(0, 8);
}

/** Splits long text at line breaks so each part fits the smallest AI limit. */
export function splitTranscript(body: string, size = 10_000): string[] {
  const parts: string[] = [];
  let rest = body.trim();
  while (rest.length > size) {
    const window = rest.slice(0, size);
    const at = Math.max(window.lastIndexOf('\n'), window.lastIndexOf('. ') + 1);
    const cut = at > size / 2 ? at : size;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// ── Saved rows into verdict input ──────────────────────────────────────────

/** Where people came from, in the few kinds the rules compare. */
export function sourceKind(foundThrough: string | null | undefined): string {
  switch (foundThrough) {
    case 'reddit': case 'hackernews': case 'platform': return 'community';
    case 'x': case 'linkedin': case 'web': case 'gtm': case 'company': return 'research';
    case 'referral': case 'demo': case 'event': return foundThrough;
    default: return 'network';
  }
}

/** The same person interviewed twice is still one person. */
export function personKey(row: Pick<ConversationRow, 'id' | 'source_lead_id' | 'participant_key' | 'interviewee_name' | 'basic_profile'>): string {
  if (row.source_lead_id) return `lead:${row.source_lead_id}`;
  if (row.participant_key) return `participant:${row.participant_key}`;
  const name = normalizeForQuote(row.interviewee_name);
  return name && !/^(interviewee|person|anonymous|unknown|customer|imported)\b/.test(name)
    ? `name:${name}|${normalizeForQuote(row.basic_profile)}` : `row:${row.id}`;
}

export const inOrder = <T extends Pick<ConversationRow, 'talked_on' | 'created_at'>>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => (a.talked_on ?? a.created_at.slice(0, 10)).localeCompare(b.talked_on ?? b.created_at.slice(0, 10))
    || a.created_at.localeCompare(b.created_at));

/** Does this finding belong to what is being tested now? New terms ask only for the commitments again. */
export function inTest(item: Pick<EvidenceItem, 'claim' | 'observation'>, setup?: import('./pmf-claims.ts').PmfSetup | null): boolean {
  const from = item.observation?.revision ?? 1;
  return from === (setup?.revision ?? 1) || (item.claim !== 'commitment' && Boolean(setup?.alsoFrom?.includes(from)));
}

export function exclusion(item: EvidenceItem, setup?: import('./pmf-claims.ts').PmfSetup | null): string | null {
  const o = item.observation;
  if (!inTest(item, setup)) return 'From another test. Recheck the source for this claim.';
  if ((item.origin === 'ai_reading' || (setup?.revision ?? 1) > 1) && !o?.verified) return 'Check the speaker, context and exact claim.';
  if (o?.event === 'intention') return 'Intent alone is insufficient.';
  if (item.claim === 'commitment') {
    if (o?.event === 'booked') return 'Booking an interview demonstrates engagement only.';
    if (o?.verified && !o.event) return 'Select the observed action or refusal.';
    if (!item.supports && o?.event && o.event !== 'declined') return 'Check whether the offer was explicitly refused.';
    if (item.supports && o?.event === 'declined') return 'A refusal cannot support commitment.';
    if (setup?.requiredEvent && o?.event !== (item.supports ? setup.requiredEvent : 'declined'))
      return 'Check the required action or record an explicit refusal.';
  }
  if (item.claim === 'commitment' && !setup?.payment && setup?.hypotheses?.some(c => c.key === 'commitment' && mentionsPrice(c.statement)))
    return 'Set a minimum payment and currency in setup.';
  if (item.claim === 'commitment' && setup?.payment) {
    const { amount, currency } = setup.payment;
    const price = currency + ' ' + amount;
    const given = Number.isFinite(o?.amount) ? o!.amount! : 0;
    if (!o?.verified || o.currency !== currency || given <= 0 || o.event !== (item.supports ? 'paid' : 'declined'))
      return item.supports ? 'Requires an actual payment of ' + price + ' or more.' : 'Requires an explicit refusal at ' + price + ' or less.';
    // Paying more proves they would pay this. Refusing more proves nothing about this price; refusing less does.
    if (item.supports && given < amount) return 'They paid less than the ' + price + ' you are testing.';
    if (!item.supports && given > amount) return 'They refused a higher price. That says nothing about ' + price + '.';
  }
  return null;
}

export function reviewed(items: readonly EvidenceItem[], setup?: import('./pmf-claims.ts').PmfSetup | null) {
  return items.filter(i => i.status === 'accepted' && !exclusion(i, setup));
}

export function toVerdictInput(conversations: readonly ConversationRow[], items: readonly EvidenceItem[], defaultGroup: string): { people: Person[]; findings: Finding[] } {
  const accepted = items.filter((item) => item.status === 'accepted' && (item.origin !== 'ai_reading' || item.observation?.verified));
  const people = new Map<string, Person>();
  const keyOf = new Map<string, string>();
  inOrder(conversations).forEach((row, order) => {
    const key = personKey(row);
    keyOf.set(row.id, key);
    const known = people.get(key);
    // A second conversation can only make a person less reliable, never more.
    people.set(key, {
      id: key, group: known?.group ?? (row.segment.trim() || defaultGroup), target: known?.target === 'no' || row.target_match === 'no' ? 'no'
        : known?.target === 'unsure' ? 'unsure' : row.target_match,
      source: known?.source ?? sourceKind(row.found_through), order,
      friendOrFamily: known?.friendOrFamily || row.relationship === 'friend_family',
      paidToTalk: known?.paidToTalk || row.incentivized,
      pitchedFirst: known?.pitchedFirst || row.solution_pitched,
      pickedForPain: known?.pickedForPain || row.picked_for_pain === true,
    });
  });
  const findings = accepted.filter((item) => keyOf.has(item.interview_id)).map((item): Finding => ({
    id: item.id, personId: keyOf.get(item.interview_id)!, claim: item.claim, supports: item.supports,
    strength: item.strength, quoted: item.origin === 'they_said', ...(item.theme ? { theme: item.theme } : {}),
  }));
  return { people: [...people.values()], findings };
}

const VERDICT_WORD = { build: 'Build', narrow: 'Narrow', pivot: 'Pivot', stop: 'Stop', none: 'No verdict yet' } as const;
export const verdictWord = (verdict: VerdictResult['verdict']) => VERDICT_WORD[verdict];

/** One or two plain sentences on why, written by code from the counts. */
export function explainVerdict(result: VerdictResult, customer: string): string {
  const people = `${result.targetPeople} ${result.targetPeople === 1 ? 'person' : 'people'}`;
  const saidNo = (key: ClaimKey) => result.claims[key].state === 'rejected';
  const rejected = (keys: ClaimKey[]) => keys.filter((key) => ['rejected', 'mixed'].includes(result.claims[key].state));
  switch (result.verdict) {
    case 'build':
      return `${result.firm ? 'Build a small first version and measure repeat use.' : 'Try a small experiment before committing to a build.'} This does not establish product-market fit. ${Math.floor(result.commitments)} people gave something up for a better answer. Based on ${people}.`;
    case 'narrow':
      return `The evidence is strong for ${result.focus}, but not for everyone you are aiming at. Based on ${people} in that group.`;
    case 'pivot': {
      if (result.focus) return `People keep describing a different problem with stronger evidence: ${result.focus}. Based on ${people}.`;
      const reasons = { gap: 'what they use today is good enough', commitment: 'they will not give anything up for a better one', fit: 'your answer does not fit' } as const;
      const why = rejected(['gap', 'commitment', 'fit']).map((key) => reasons[key as keyof typeof reasons]).join(' and ');
      return `The problem is real and it matters, but ${why || 'something else has to change'}. Based on ${people}.`;
    }
    case 'stop':
      return `Most ${customer} say ${saidNo('problem') ? 'this problem does not happen to them' : 'it does not matter enough to act on'}, and no other group or problem looks promising. Based on ${people}.`;
    default:
      return result.targetPeople === 0 ? 'Nothing to decide on yet. Your first conversation starts the evidence.'
        : saidNo('problem') || saidNo('priority') ? `Most of the ${people} so far say no. That is a warning, not yet a reason to stop.`
        : `${people[0].toUpperCase()}${people.slice(1)} so far. That is not enough to decide, and it does not mean the idea is bad.`;
  }
}

/** Changes when the verdict, its confidence or any claim's state changes. */
export const verdictSignature = (result: VerdictResult) => JSON.stringify([
  RULES_VERSION, result.verdict, Boolean(result.focus), result.firm, result.confidence, CLAIMS.map((key) => result.claims[key].state)]);

/** Keep free text and segment labels in the founder's private evidence view. */
export function verdictRecord(result: VerdictResult, _items: readonly EvidenceItem[], _customer: string, now: string, groups: readonly string[] = []) {
  // Only a group the founder named in the setup leaves the evidence view by itself. Anything else needs their approval.
  const focus = result.verdict === 'narrow' ? groups.find((group) => group.trim().toLowerCase() === result.focus?.trim().toLowerCase()) ?? null : null;
  const summary = result.verdict === 'narrow' ? 'A narrower group merits a separate test.'
    : result.focus ? 'Test the alternative problem identified in PMF Lab.'
    : explainVerdict(result, 'target customers');
  return {
    decision: result.verdict, verdictLabel: verdictWord(result.verdict), rulesVersion: RULES_VERSION,
    firm: result.firm, confidence: result.confidence, checks: result.checks, focus,
    claims: Object.fromEntries(CLAIMS.map((key) => [key, { state: result.claims[key].state, people: result.claims[key].people, share: Math.round(result.claims[key].share * 100) / 100 }])),
    signature: verdictSignature(result),
    summaryInsight: summary,
    gaps: result.missing, nextExperiment: result.missing[0] ?? null,
    evidenceGrade: result.firm ? 'decision_grade' : result.verdict === 'none' ? 'insufficient' : 'directional',
    evidenceSignalCount: result.targetPeople, directEvidenceSignalCount: result.directPeople,
    commitments: result.commitments, decidingFindingIds: result.decidingFindingIds, generatedAt: now,
  };
}

// ── The page: what each conversation changed, and patterns ─────────────────

export interface ConversationEffect { interviewId: string; before: VerdictResult['verdict']; after: VerdictResult['verdict']; changed: Array<{ claim: ClaimKey; from: ClaimState; to: ClaimState }>; text: string }

const STATE_WORD: Record<ClaimState, string> = {
  untested: 'untested', leaning_yes: 'leaning yes', leaning_no: 'leaning no', supported: 'supported', rejected: 'rejected', mixed: 'mixed',
};
const CLAIM_SHORT: Record<ClaimKey, string> = { problem: 'the problem', priority: 'priority', gap: 'the gap', commitment: 'commitment', fit: 'fit' };

/** Replays the conversations in order, so each one shows what it moved. */
export function conversationEffects(conversations: readonly ConversationRow[], items: readonly EvidenceItem[], defaultGroup: string): ConversationEffect[] {
  const ordered = inOrder(conversations);
  let before = decideVerdict([], []);
  return ordered.map((row, index) => {
    const { people, findings } = toVerdictInput(ordered.slice(0, index + 1), items, defaultGroup);
    const after = decideVerdict(people, findings);
    const changed = CLAIMS.filter((key) => before.claims[key].state !== after.claims[key].state)
      .map((claim) => ({ claim, from: before.claims[claim].state, to: after.claims[claim].state }));
    const own = items.filter((item) => item.interview_id === row.id && item.status === 'accepted' && STRENGTH[item.strength] > 0);
    const say = before.verdict !== after.verdict ? `Moved the verdict to ${verdictWord(after.verdict)}`
      : changed.length ? `${CLAIM_SHORT[changed[0].claim][0].toUpperCase()}${CLAIM_SHORT[changed[0].claim].slice(1)}: now ${STATE_WORD[changed[0].to]}`
      : !own.length ? 'No evidence counted'
      : own.some((item) => !item.supports) ? 'Added evidence against' : 'Added evidence for';
    const effect = { interviewId: row.id, before: before.verdict, after: after.verdict, changed, text: say };
    before = after;
    return effect;
  });
}

export interface Pattern { theme: string; people: number; groups: string[]; strongest: Strength; itemIds: string[]; other: boolean }

/** Problems that more than one person described, most people first. */
export function repeatedPains(conversations: readonly ConversationRow[], items: readonly EvidenceItem[], defaultGroup: string): Pattern[] {
  const rows = new Map(conversations.map((row) => [row.id, row]));
  const themes = new Map<string, { people: Set<string>; groups: Set<string>; strongest: Strength; ids: string[]; other: boolean }>();
  for (const item of items) {
    const row = rows.get(item.interview_id);
    if (!row || item.status !== 'accepted' || !item.theme || !item.supports || STRENGTH[item.strength] === 0) continue;
    const theme = item.theme.trim().toLowerCase();
    const entry = themes.get(theme) ?? { people: new Set(), groups: new Set(), strongest: 'general' as Strength, ids: [], other: item.claim === 'other_problem' };
    entry.people.add(personKey(row)); entry.groups.add(row.segment.trim() || defaultGroup); entry.ids.push(item.id);
    if (STRENGTH[item.strength] > STRENGTH[entry.strongest]) entry.strongest = item.strength;
    themes.set(theme, entry);
  }
  return [...themes].map(([theme, entry]) => ({ theme, people: entry.people.size, groups: [...entry.groups].sort(), strongest: entry.strongest, itemIds: entry.ids, other: entry.other }))
    .sort((a, b) => b.people - a.people || STRENGTH[b.strongest] - STRENGTH[a.strongest] || a.theme.localeCompare(b.theme));
}

export interface GroupResult { group: string; people: number; claims: Record<ClaimKey, ClaimState> }

/** The same rules, run for each customer group alone. */
export function compareGroups(conversations: readonly ConversationRow[], items: readonly EvidenceItem[], defaultGroup: string): GroupResult[] {
  const { people, findings } = toVerdictInput(conversations, items, defaultGroup);
  return [...new Set(people.map((person) => person.group))].map((group) => {
    const members = people.filter((person) => person.group === group);
    const mine = members.some(p => p.target !== 'no') ? members.filter(p => p.target !== 'no') : members.map((person) => ({ ...person, target: 'yes' as const }));
    const ids = new Set(mine.map((person) => person.id));
    const result = decideVerdict(mine, findings.filter((item) => ids.has(item.personId)));
    return { group, people: result.targetPeople, claims: Object.fromEntries(CLAIMS.map((key) => [key, result.claims[key].state])) as Record<ClaimKey, ClaimState> };
  }).sort((a, b) => b.people - a.people || a.group.localeCompare(b.group));
}

/** Claims where two people both gave real evidence and said opposite things. */
export function contradictions(items: readonly EvidenceItem[], rows: readonly ConversationRow[] = []): Array<{ claim: ClaimKey; yes: EvidenceItem; no: EvidenceItem }> {
  const keys = new Map(rows.map(row => [row.id, personKey(row)]));
  if (keys.size < 2) return [];
  const strong = items.filter((item) => keys.has(item.interview_id) && item.status === 'accepted' && STRENGTH[item.strength] >= STRENGTH.example)
    .sort((a, b) => STRENGTH[b.strength] - STRENGTH[a.strength] || Number(b.origin === 'they_said') - Number(a.origin === 'they_said'));
  return CLAIMS.flatMap((claim) => {
    const yes = strong.find((item) => item.claim === claim && item.supports);
    const no = strong.find((item) => item.claim === claim && !item.supports && (keys.get(item.interview_id) ?? item.interview_id) !== (yes && (keys.get(yes.interview_id) ?? yes.interview_id)));
    return yes && no ? [{ claim, yes, no }] : [];
  });
}
