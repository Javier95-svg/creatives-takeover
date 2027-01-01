/**
 * How well a person fits, 0 to 100, added up by code from checked facts. The AI
 * only points at words on a page; without a quote found there, no points.
 * Popularity never counts. Whether they will say yes is a separate label.
 */

export type EvidenceKind = 'role' | 'organisation' | 'place' | 'problem' | 'workaround';
export interface Evidence { kind: EvidenceKind; quote: string; url: string; saidOn?: string | null }
export type Likelihood = 'warm' | 'possible' | 'cold';

export interface Signals {
  role: boolean;
  organisation: boolean;
  /** Are they where the founder is looking? */
  place: 'confirmed' | 'not_asked' | 'unknown' | 'elsewhere';
  /** Their own words: a time it happened, or a general remark. */
  problem: 'example' | 'general' | null;
  /** Unhappy with what they use, or built a way around it. */
  workaround: boolean;
  /** Days since they said it; null when they said nothing. */
  ageDays: number | null;
  /** The page was opened and the words were found on it. */
  checked: boolean;
}
export interface ScoreParts { customer: number; problem: number; unhappy: number; recent: number; source: number }
export interface Score { total: number; parts: ScoreParts; suggested: boolean }

export const SCORE_VERSION = 1;
export const SUGGEST_FROM = 50;
const NO_ROLE_MAX = 40;
const NO_PROBLEM_MAX = 60;

export function scorePerson(signals: Signals): Score {
  const inPlace = signals.place === 'confirmed' || signals.place === 'not_asked';
  const parts: ScoreParts = {
    customer: (signals.role ? 20 : 0) + (signals.organisation ? 10 : 0) + (inPlace ? 10 : 0),
    problem: signals.problem === 'example' ? 30 : signals.problem === 'general' ? 15 : 0,
    unhappy: signals.workaround ? 10 : 0,
    recent: signals.problem === null || signals.ageDays === null ? 0 : signals.ageDays <= 90 ? 10 : signals.ageDays <= 365 ? 5 : 0,
    source: signals.checked ? 10 : 0,
  };
  let total = parts.customer + parts.problem + parts.unhappy + parts.recent + parts.source;
  if (!signals.role) total = Math.min(total, NO_ROLE_MAX);
  if (signals.problem === null) total = Math.min(total, NO_PROBLEM_MAX);
  return { total, parts, suggested: signals.role && signals.checked && signals.place !== 'elsewhere' && total >= SUGGEST_FROM };
}

/** Never a percentage: nobody has measured it yet. */
export const likelihoodOf = (input: { warm?: boolean; ageDays?: number | null; publicContact?: boolean }): Likelihood =>
  input.warm ? 'warm' : (input.ageDays ?? Infinity) <= 90 || input.publicContact ? 'possible' : 'cold';

export interface FoundPerson {
  source: 'company' | 'hackernews';
  name: string;
  role: string | null;
  company: string | null;
  domain: string | null;
  place: string | null;
  profileUrl: string | null;
  /** Where the founder can read the words themselves. */
  permalink: string;
  contactRoute: string | null;
  problemQuote: string | null;
  evidence: Evidence[];
  signals: Signals;
}

const plain = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Same full name and same company, or the same profile. A shared name alone is two people. */
export const personKeyOf = (person: Pick<FoundPerson, 'source' | 'name' | 'domain' | 'company'>) =>
  person.source === 'hackernews' ? `hn|${person.name.toLowerCase()}` : `${plain(person.name)}|${person.domain ?? plain(person.company ?? '')}`;

export const PEOPLE_PER_SEARCH = 20;
/** At least four of ten are people whose problem we do not know: picking only people who complain would prove nothing. */
export const MAX_PICKED_FOR_PAIN = 12;

export interface SavedPerson extends FoundPerson { score: number; parts: ScoreParts; likelihood: Likelihood; pickedForPain: boolean; personKey: string }

/** The people worth suggesting, best first, within the room left in this search. */
export function choosePeople(found: readonly FoundPerson[], already: { total: number; forPain: number }): SavedPerson[] {
  const seen = new Set<string>();
  const scored = found.map((person) => {
    const { total, parts, suggested } = scorePerson(person.signals);
    return { ...person, score: total, parts, suggested, pickedForPain: person.signals.problem !== null, personKey: personKeyOf(person),
      likelihood: likelihoodOf({ ageDays: person.signals.ageDays, publicContact: Boolean(person.contactRoute) }) };
  }).filter((person) => person.suggested).sort((a, b) => b.score - a.score || a.personKey.localeCompare(b.personKey));
  const chosen: SavedPerson[] = [];
  let forPain = already.forPain;
  for (const { suggested: _suggested, ...person } of scored) {
    if (already.total + chosen.length >= PEOPLE_PER_SEARCH) break;
    if (seen.has(person.personKey) || (person.pickedForPain && forPain >= MAX_PICKED_FOR_PAIN)) continue;
    seen.add(person.personKey);
    if (person.pickedForPain) forPain += 1;
    chosen.push(person);
  }
  return chosen;
}

/** Under this, a search did not deliver, so it costs nothing. */
export const ENOUGH_TO_CHARGE = 3;
