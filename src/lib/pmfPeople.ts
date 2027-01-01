import { registerName } from './officialRegisters.ts';
import { followUpState, type ConversationStatus } from './pmfConversations.ts';

/**
 * Who to talk to next and what to write to them. Pure code: every suggestion
 * comes with its reasons, never a mystery score.
 */

export interface PersonLead {
  id: string;
  status: ConversationStatus;
  source: string;
  username: string;
  display_name?: string | null;
  role?: string | null;
  customer_group?: string | null;
  personal_detail?: string | null;
  referred_by?: string | null;
  relationship?: string | null;
  latest_pain_quote?: string | null;
  latest_permalink?: string | null;
  profile_url?: string | null;
  company?: string | null;
  place?: string | null;
  contact_route?: string | null;
  platform_user_id?: string | null;
  rank_score: number;
  last_seen_at: string;
  follow_up_at?: string | null;
  contacted_at?: string | null;
  replied_at?: string | null;
}

const same = (a?: string | null, b?: string | null) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
const PUBLIC = new Set(['reddit', 'hackernews', 'platform', 'x', 'linkedin', 'web']);

const matchesGroup = (lead: PersonLead, groups: readonly string[]) => groups.some((group) => same(group, lead.customer_group));
const showsSigns = (lead: PersonLead) => lead.source === 'demo' || (PUBLIC.has(lead.source) && Boolean(lead.latest_pain_quote));
export const isWarm = (lead: PersonLead) => ['network', 'referral', 'demo'].includes(lead.source) || ['introduced', 'friend_family'].includes(lead.relationship ?? '');
export const isReachable = (lead: PersonLead) => isWarm(lead) || Boolean(lead.platform_user_id || lead.profile_url || lead.latest_permalink || lead.contact_route);

const registerOf = (lead: Pick<PersonLead, 'latest_permalink'>) => registerName(lead.latest_permalink);
/** Germany and Austria ask for consent before an unasked email, also to a business. */
export const askByPhone = (lead: PersonLead) => !isWarm(lead) && lead.source === 'company' && /(^|, )(Germany|Austria)$/.test(lead.place ?? '');

/** Why this person is on the list, best reason first. */
export function fitReasons(lead: PersonLead, groups: readonly string[], wanted?: string | null): string[] {
  const reasons: string[] = [];
  if (wanted && same(wanted, lead.customer_group)) reasons.push(`One of the ${wanted} you still need to hear from`);
  else if (matchesGroup(lead, groups)) reasons.push(`Matches ${lead.customer_group}`);
  if (lead.source === 'company') {
    reasons.push(`${registerOf(lead) ? `The ${registerOf(lead)}` : `${lead.company ?? 'Their company'}’s website`} names them${lead.role ? ` as ${lead.role.replace(/^Responsible/, 'responsible')}` : ''}${lead.place ? `, in ${lead.place}` : ''}`);
    if (!lead.latest_pain_quote) reasons.push('We do not know if they have this problem: ask');
  } else if (lead.source === 'demo') reasons.push('Answered your demo');
  else if (showsSigns(lead)) reasons.push('Described this problem in public');
  if (lead.referred_by) reasons.push(`Introduced by ${lead.referred_by}`);
  else if (lead.source === 'referral' || lead.relationship === 'introduced') reasons.push('Someone can introduce you');
  else if (lead.source === 'network' || lead.relationship === 'friend_family') reasons.push('You already know them');
  if (lead.source !== 'company' && !isWarm(lead) && isReachable(lead)) reasons.push('You can reach them where you found them');
  if (!reasons.length) reasons.push('Check that they have this problem before you write');
  return reasons;
}

const readiness: Partial<Record<ConversationStatus, number>> = { interview_scheduled: 4, replied: 3, new: 1, saved: 1 };

/** People ready for a next step, best first: agreed calls, replies, then new people by fit. */
export function rankPeople<T extends PersonLead>(leads: readonly T[], groups: readonly string[], wanted?: string | null, now = new Date(), challenge = false): T[] {
  const key = (lead: T): number[] => {
    const due = followUpState(lead, now);
    return [
      readiness[lead.status] ?? (due === 'today' || due === 'overdue' ? 2 : 0),
      wanted && same(wanted, lead.customer_group) ? 2 : matchesGroup(lead, groups) ? 1 : 0,
      challenge ? Number(!showsSigns(lead) && !isWarm(lead) && isReachable(lead)) : Number(showsSigns(lead)), isWarm(lead) ? 1 : 0, isReachable(lead) ? 1 : 0, lead.rank_score,
      // A named owner before whoever signs the website.
      Number(!/^Responsible for/.test(lead.role ?? '')),
    ];
  };
  return leads.map((lead) => ({ lead, key: key(lead) })).filter((item) => item.key[0] > 0)
    .sort((a, b) => {
      const at = a.key.findIndex((value, index) => value !== b.key[index]);
      return at >= 0 ? b.key[at] - a.key[at] : b.lead.last_seen_at.localeCompare(a.lead.last_seen_at);
    }).map((item) => item.lead);
}

/** Ten people at a time: more names do not fix a message nobody answers. */
export const PEOPLE_AT_A_TIME = 10;

/** After ten messages and no reply, the answer is a different message or place. */
export function outreachAdvice(leads: readonly PersonLead[]): string | null {
  const answered = leads.some((lead) => lead.replied_at || ['replied', 'interview_scheduled', 'interviewed'].includes(lead.status));
  const waiting = leads.filter((lead) => lead.status === 'contacted').length;
  if (answered || waiting < PEOPLE_AT_A_TIME) return null;
  return `You wrote to ${waiting} people and nobody has answered. Do not add more names yet: make the first line more personal, or ask someone you know for an introduction.`;
}

export interface InvitationInput {
  name: string;
  /** Why this person: something only they would recognise. */
  detail: string;
  topic: string;
  customer: string;
  referredBy?: string | null;
  bookingUrl?: string | null;
  /** Only used once the problem itself has been tested. */
  demoUrl?: string | null;
  problemTested?: boolean;
  /** Where a stranger was found: people have a right to know. */
  foundAt?: string | null;
}

/** Said in the invitation to anyone our search found on a public page. */
export function foundAt(lead: Pick<PersonLead, 'source' | 'company' | 'latest_permalink'>): string | null {
  if (lead.source === 'company' && registerOf(lead)) return `the ${registerOf(lead)}`;
  if (lead.source === 'company') return lead.company ? `the ${lead.company} website` : 'your company website';
  return lead.source === 'hackernews' ? 'Hacker News' : null;
}
export const OPT_OUT_LINE = 'If you would rather not be found this way: https://creatives-takeover.com/research-opt-out';

export const MIN_DETAIL = 12;
const ends = (value: string) => (/[.!?]$/.test(value) ? value : `${value}.`);

/** What to say on the phone or at the counter: short, and it ends with a question. */
export function buildCallScript(input: InvitationInput): string | null {
  const detail = input.detail.replace(/\s+/g, ' ').trim();
  if (detail.length < MIN_DETAIL) return null;
  return [
    `Hello, may I speak to ${input.name.trim()}?`,
    `${input.foundAt ? `I found your name on ${input.foundAt}. ` : ''}${ends(detail)}`,
    `I am learning how ${input.customer} deal with ${input.topic}. I have nothing to sell. Could I ask you about the last time it happened? It takes 20 minutes.`,
    'When is a quiet moment for you this week or next?',
  ].join('\n\n');
}

/** Null until there is a personal detail: nothing generic is ever ready to send. */
export function buildInvitation(input: InvitationInput): string | null {
  const detail = input.detail.replace(/\s+/g, ' ').trim();
  if (detail.length < MIN_DETAIL) return null;
  const first = input.name.trim().split(/\s+/)[0] || 'there';
  const opening = input.referredBy ? `${input.referredBy.trim()} suggested I write to you. ` : '';
  return [
    `Hi ${first},`,
    `${opening}${input.foundAt ? `I found you on ${input.foundAt}. ` : ''}${ends(detail)}`,
    `I am learning how ${input.customer} deal with ${input.topic}. Can I ask you about the last time it happened? It takes 20 minutes and I have nothing to sell.`,
    ...(input.problemTested && input.demoUrl ? [`At the end I can show you what I am working on: ${input.demoUrl}`] : []),
    input.bookingUrl ? `You can pick a time here: ${input.bookingUrl}` : 'Which day this week or next is easiest for you?',
    'Thank you',
    ...(input.foundAt ? [OPT_OUT_LINE] : []),
  ].join('\n\n');
}
