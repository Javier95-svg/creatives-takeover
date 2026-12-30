import type { ClaimKey, Finding, Person, Strength, Verdict } from '../../supabase/functions/_shared/pmf-verdict.ts';

/**
 * Written example cases for the PMF Lab verdict rules. Each says in plain words
 * what happened and which verdict a careful adviser would give.
 */
type Side = `${'+' | '-'}${Strength}`;
type Answers = Partial<Record<ClaimKey, Side>> & { other?: [string, Strength] };
interface Batch extends Partial<Omit<Person, 'id' | 'order'>> { n: number; says: Answers; quoted?: boolean }
export interface VerdictCase { name: string; story: string; expect: Verdict; firm?: boolean; focus?: string; batches: Batch[] }

export function buildCase(batches: Batch[]): { people: Person[]; findings: Finding[] } {
  const people: Person[] = [];
  const findings: Finding[] = [];
  for (const { n, says, quoted = true, ...profile } of batches) {
    for (let i = 0; i < n; i += 1) {
      const id = `p${people.length + 1}`;
      people.push({ group: 'Main group', target: 'yes', source: i % 2 ? 'referral' : 'network', ...profile, id, order: people.length + 1 });
      for (const [claim, value] of Object.entries(says)) {
        if (claim === 'other') {
          const [theme, strength] = value as [string, Strength];
          findings.push({ id: `${id}-other`, personId: id, claim: 'other_problem', supports: true, strength, quoted, theme });
        } else {
          const side = value as Side;
          findings.push({ id: `${id}-${claim}`, personId: id, claim: claim as ClaimKey, supports: side[0] === '+', strength: side.slice(1) as Strength, quoted });
        }
      }
    }
  }
  return { people, findings };
}

const feels: Answers = { problem: '+example', priority: '+active', gap: '+example' };
const buys: Answers = { ...feels, commitment: '+committed' };
const noProblem: Answers = { problem: '-example', priority: '-example' };

export const CASES: VerdictCase[] = [
  { name: 'No conversations', story: 'Nothing logged yet.', expect: 'none', batches: [] },
  { name: 'Six compliments', story: 'Six people love the idea and would "definitely use it". Nobody describes the problem.', expect: 'none',
    batches: [{ n: 6, says: { problem: '+opinion', commitment: '+opinion' } }] },
  { name: 'Three great first calls', story: 'Three target customers with a real problem, one already paid.', expect: 'none',
    batches: [{ n: 2, says: feels }, { n: 1, says: buys }] },
  { name: 'Six strong calls, nobody asked to commit', story: 'The problem is clear, but the founder never asked for anything.', expect: 'none',
    batches: [{ n: 6, says: feels }] },
  { name: 'Six strong calls, three commitments', story: 'Clear problem, weak alternatives, three people paid.', expect: 'build', firm: false,
    batches: [{ n: 3, says: feels }, { n: 3, says: buys }] },
  { name: 'Fourteen calls, steady commitments', story: 'The same picture held for the last eight conversations.', expect: 'build', firm: true,
    batches: [{ n: 4, says: buys }, { n: 10, says: { ...feels, fit: '+example' } }] },
  { name: 'Friends only', story: 'Six friends agree and three of them pre-order.', expect: 'none',
    batches: [{ n: 3, says: feels, friendOrFamily: true }, { n: 3, says: buys, friendOrFamily: true }] },
  { name: 'One source only', story: 'Eight strong customers, all from the same community.', expect: 'none',
    batches: [{ n: 8, says: buys, source: 'community' }] },
  { name: 'Twenty weak calls', story: 'Twenty people say it "usually" happens. Nobody does anything about it.', expect: 'none',
    batches: [{ n: 20, says: { problem: '+general', priority: '+general' } }] },
  { name: 'Notes without transcripts', story: 'Five strong calls written from memory, three payments.', expect: 'none',
    batches: [{ n: 2, says: feels, quoted: false }, { n: 3, says: buys, quoted: false }] },
  { name: 'Clinics yes, salons no', story: 'Six clinics act on the problem every week. Six salons do not have it.', expect: 'narrow', focus: 'Clinics', firm: false,
    batches: [{ n: 6, says: feels, group: 'Clinics' }, { n: 6, says: noProblem, group: 'Salons' }] },
  { name: 'Ready to build, but not for everyone', story: 'Ten clinics buy. Three salons, also in the target, do not have the problem.', expect: 'narrow', focus: 'Clinics',
    batches: [{ n: 3, says: noProblem, group: 'Salons' }, { n: 10, says: buys, group: 'Clinics' }] },
  { name: 'Demand outside the target', story: 'The target shrugs, but five accountants already pay for a workaround.', expect: 'narrow', focus: 'Accountants',
    batches: [{ n: 5, says: noProblem, group: 'Freelancers' }, { n: 5, says: feels, group: 'Accountants', target: 'no' }] },
  { name: 'Real problem, happy with the alternative', story: 'Eight people have the problem and a spreadsheet solves it well enough.', expect: 'pivot',
    batches: [{ n: 8, says: { problem: '+example', priority: '+active', gap: '-example' } }] },
  { name: 'Real problem, everybody declines the offer', story: 'Eight people act on the problem and all said no when asked to pay.', expect: 'pivot',
    batches: [{ n: 8, says: { ...feels, commitment: '-active' } }] },
  { name: 'Real problem, the demo misses', story: 'Strong problem and three deposits, but five people say the demo does not solve it.', expect: 'pivot',
    batches: [{ n: 3, says: buys }, { n: 5, says: { ...feels, fit: '-example' } }] },
  { name: 'A different problem keeps coming up', story: 'The planned problem is rare, but five people spend hours on late payments.', expect: 'pivot', focus: 'Late payments',
    batches: [{ n: 5, says: { ...noProblem, other: ['Late payments', 'active'] } }, { n: 2, says: noProblem }] },
  { name: 'Nobody has the problem', story: 'Nine target customers cannot recall it happening.', expect: 'stop', firm: true,
    batches: [{ n: 9, says: noProblem }] },
  { name: 'Four early rejections', story: 'Four people do not have the problem. Too soon to stop.', expect: 'none',
    batches: [{ n: 4, says: noProblem }] },
  { name: 'It happens, nobody cares', story: 'Eight people have it and never tried to fix it.', expect: 'stop',
    batches: [{ n: 8, says: { problem: '+example', priority: '-example' } }] },
  { name: 'Split opinions in one group', story: 'Four act on it, four do not, with no visible difference between them.', expect: 'none',
    batches: [{ n: 4, says: feels }, { n: 4, says: noProblem }] },
  { name: 'Idea pitched first', story: 'The founder opened with a pitch, then five people agreed they have the problem.', expect: 'none',
    batches: [{ n: 5, says: buys, pitchedFirst: true }] },
];
