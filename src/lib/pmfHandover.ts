/**
 * What GTM Strategist and Demo Studio take from the interviews. Plain code:
 * the winning group and the objection come from the same rules as the verdict.
 */
import type { PmfSetup } from '../../supabase/functions/_shared/pmf-claims.ts';
import { reviewed, compareGroups, personKey, toVerdictInput, type ConversationRow, type EvidenceItem } from '../../supabase/functions/_shared/pmf-findings.ts';
import { decideVerdict, STRENGTH, type ClaimKey, type Verdict, type VerdictResult } from '../../supabase/functions/_shared/pmf-verdict.ts';

export interface HandoverInput { setup: PmfSetup; conversations: ConversationRow[]; items: EvidenceItem[] }

const accepted = (items: readonly EvidenceItem[]) => items.filter((item) => item.status === 'accepted' && STRENGTH[item.strength] > 0);
const strongest = (a: EvidenceItem, b: EvidenceItem) =>
  STRENGTH[b.strength] - STRENGTH[a.strength] || Number(Boolean(b.quote)) - Number(Boolean(a.quote));

const FOR_MESSAGES: string[] = ['problem', 'priority', 'gap', 'commitment'];

export interface WinningCustomer {
  group: string; people: number; verdict: Verdict; firm: boolean;
  /** Short findings, without names or quotes: these may go into the plan. */
  findings: string[];
  /** Exact words, for the founder's eyes only. They are never sent to an AI. */
  quotes: string[];
}

/** The customer the evidence is strongest for, or null while the problem is not proven for anyone. */
export function winningCustomer({ setup, conversations, items }: HandoverInput): WinningCustomer | null {
  items = reviewed(items, setup);
  const main = setup.groups[0] ?? setup.customer;
  const { people, findings } = toVerdictInput(conversations, items, main);
  const result = decideVerdict(people, findings);
  const groups = compareGroups(conversations.filter((row) => row.target_match !== 'no'), items, main);
  const proven = (group: { claims: Record<ClaimKey, string> }) => group.claims.problem === 'supported' && group.claims.priority === 'supported';
  const best = result.verdict === 'narrow' ? groups.find((group) => group.group === result.focus)
    : groups.filter(proven).sort((a, b) => Object.values(b.claims).filter((state) => state === 'supported').length - Object.values(a.claims).filter((state) => state === 'supported').length || b.people - a.people)[0];
  const everyone = !best && result.claims.problem.state === 'supported' && result.claims.priority.state === 'supported';
  if (!best && !everyone) return null;
  const name = best?.group ?? setup.customer;
  const inside = new Set(conversations.filter((row) => row.target_match !== 'no' && (!best || (row.segment.trim() || main) === best.group)).map((row) => row.id));
  const told = accepted(items).filter((item) => inside.has(item.interview_id) && item.supports && FOR_MESSAGES.includes(item.claim)).sort(strongest);
  return {
    group: name, people: best?.people ?? result.targetPeople, verdict: result.verdict, firm: result.firm,
    findings: [...new Set(told.map((item) => item.statement))].slice(0, 6),
    // Words about the problem make better messages than words about paying.
    quotes: [...new Set([...told].sort((a, b) => FOR_MESSAGES.indexOf(a.claim) - FOR_MESSAGES.indexOf(b.claim)).map((item) => item.quote).filter((quote): quote is string => Boolean(quote)))].slice(0, 3),
  };
}

export const segmentText = (customer: Pick<WinningCustomer, 'group'>, setup: PmfSetup) =>
  setup.topic === 'this problem' ? `${customer.group}: ${setup.problem}` : `${customer.group} who deal with ${setup.topic}`;

/**
 * A first draft of what the next tool may read. The founder edits and approves
 * it; without that, nothing from the conversations leaves PMF Lab.
 */
export function suggestedNote(result: Pick<VerdictResult, 'verdict' | 'focus' | 'claims'>, items: readonly EvidenceItem[], names: readonly string[]): string {
  const hidden = [...new Set(names.flatMap((name) => [name.trim(), ...name.trim().split(/\s+/)]))].filter((name) => name.length > 2).sort((a, b) => b.length - a.length);
  const withoutNames = (value: string) => hidden.reduce((text, name) =>
    text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), 'a customer'), value);
  const said = (claim: ClaimKey, supports: boolean) => [...new Set(items.filter((item) => item.claim === claim && item.supports === supports && STRENGTH[item.strength] >= STRENGTH.example)
    .sort((a, b) => STRENGTH[b.strength] - STRENGTH[a.strength]).map((item) => `- ${withoutNames(item.statement).slice(0, 140)}`))].slice(0, 3);
  const block = (title: string, lines: string[]) => (lines.length ? `${title}\n${lines.join('\n')}` : '');
  const missing = block('What they lack today:', said('gap', true));
  const parts = result.verdict === 'narrow' ? [`The strongest evidence comes from ${withoutNames(result.focus ?? 'one group')}.`, missing]
    : result.verdict === 'pivot' ? [result.focus ? `They describe a different problem: ${withoutNames(result.focus)}.`
      : block('What held it back:', (['gap', 'commitment', 'fit'] as ClaimKey[]).filter((key) => ['rejected', 'mixed'].includes(result.claims[key].state)).flatMap((key) => said(key, false)).slice(0, 3))]
    : [missing];
  return parts.filter(Boolean).join('\n').slice(0, 600);
}

const NOTE = 'From PMF Lab interviews';
/** Discard legacy automatically appended interview text before a draft is sent. */
export function withoutLegacyInterviewNotes(notes: string): string {
  return notes.split(/\n{2,}/).filter(block => !block.startsWith(NOTE + ' (') || !block.includes('):\n- ')).join('\n\n');
}

/** Adds a count without copying any interview text to the founder's notes, once: using them again replaces the earlier block. */
export function withInterviewNotes(notes: string, customer: WinningCustomer): string {
  const rest = notes.split(/\n{2,}/).filter((block) => block.trim() && !block.startsWith(NOTE));
  const block = `${NOTE} (${customer.people} people). Review the supporting findings privately in PMF Lab.`;
  return [...rest, block].join('\n\n');
}

export interface NextObjection { claim: ClaimKey; people: number; heard: Array<{ text: string; quoted: boolean }>; advice: string }

const ADVICE: Record<ClaimKey, string> = {
  fit: 'Change the step they did not believe, or show the result they asked about.',
  gap: 'Show the one thing your answer does that what they use today cannot.',
  commitment: 'Show what they get in the first week, then ask for one small next step.',
  priority: 'Show what the problem costs them before you show the product.',
  problem: 'Open with the exact moment it goes wrong. If they still do not recognise it, this may not be their problem.',
};
// On a tie, what a demo can answer comes first.
const ORDER: ClaimKey[] = ['fit', 'gap', 'commitment', 'priority', 'problem'];

/** The objection most target customers raised. People who are not customers do not steer the demo. */
export function nextObjection({ conversations, items }: Pick<HandoverInput, 'conversations' | 'items'>): NextObjection | null {
  const rows = new Map(conversations.filter((row) => row.target_match !== 'no').map((row) => [row.id, row]));
  const against = accepted(items).filter((item) => !item.supports && rows.has(item.interview_id));
  const found = ORDER.map((claim) => {
    const own = against.filter((item) => item.claim === claim).sort(strongest);
    return { claim, own, people: new Set(own.map((item) => personKey(rows.get(item.interview_id)!))).size };
  }).filter((entry) => entry.people > 0).sort((a, b) => b.people - a.people)[0];
  if (!found) return null;
  return { claim: found.claim, people: found.people, advice: ADVICE[found.claim], heard: found.own.map((item) => ({ text: item.quote ?? item.statement, quoted: Boolean(item.quote) }))
    .filter((entry, index, all) => all.findIndex((other) => other.text === entry.text) === index).slice(0, 3) };
}
