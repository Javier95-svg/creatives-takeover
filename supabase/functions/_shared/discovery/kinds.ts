/**
 * Which places to look in for which customer. The AI only answers one question,
 * "what kind of customer is this?"; this table picks the sources, so the choice
 * can be explained to the founder and tested. Import-free: the page uses it too.
 */

export type CustomerKind = 'job_role' | 'local_owner' | 'software' | 'founder_creator' | 'consumer';
/** Sources that can name people. Everything else is a place the founder visits. */
export type FinderKey = 'companies' | 'hackernews';
export type PlaceType = 'association' | 'forum' | 'group' | 'event' | 'search';

export interface Place { name: string; url: string; type: PlaceType; why: string }

export const KIND_LABEL: Record<CustomerKind, string> = {
  job_role: 'people with a job role in a company', local_owner: 'owners of small or local businesses', software: 'software and data people',
  founder_creator: 'founders, creators and freelancers', consumer: 'students or consumers',
};
export const FINDER_LABEL: Record<FinderKey, string> = { companies: 'Company websites', hackernews: 'Hacker News' };

const FINDERS: Record<CustomerKind, Array<{ key: FinderKey; why: string }>> = {
  job_role: [{ key: 'companies', why: 'they name the people who hold this job' }],
  local_owner: [{ key: 'companies', why: 'small businesses often name their owner' }],
  software: [{ key: 'hackernews', why: 'software people discuss their work there' }, { key: 'companies', why: 'they name the people who hold this job' }],
  founder_creator: [{ key: 'companies', why: 'founders and freelancers introduce themselves on their own site' }, { key: 'hackernews', why: 'many founders write there' }],
  // Naming private people would be neither reliable nor fair to them.
  consumer: [],
};
export const MAX_FINDERS = 3;
export const MAX_PLACES = 3;

export interface ReplyRate { customer_kind: string; source: string; invited: number; replied: number }
export const ENOUGH_INVITATIONS = 20;

/** The sources for this customer, best first. Real reply rates change the order once there are enough of them. */
export function planFinders(kind: CustomerKind, options: { sensitive?: boolean; rates?: readonly ReplyRate[]; chosen?: readonly string[] | null; resting?: readonly string[] } = {}): Array<{ key: FinderKey; why: string }> {
  if (options.sensitive) return [];
  const source = (key: FinderKey) => (key === 'companies' ? 'company' : key);
  const rate = (key: FinderKey) => {
    const row = options.rates?.find((item) => item.customer_kind === kind && item.source === source(key));
    return row && Number(row.invited) >= ENOUGH_INVITATIONS ? Number(row.replied) / Number(row.invited) : null;
  };
  const list = FINDERS[kind].filter((item) => !options.resting?.includes(item.key)
    && (!options.chosen || options.chosen.includes(item.key)));
  return list.map((item, index) => ({ item, index, rate: rate(item.key) }))
    // A source without enough answers keeps its place in the table.
    .sort((a, b) => (a.rate !== null && b.rate !== null ? b.rate - a.rate : 0) || a.index - b.index)
    .map(({ item, rate: measured }) => (measured === null ? item : { ...item, why: `${item.why}; ${Math.round(measured * 100)}% of people found there replied` }))
    .slice(0, MAX_FINDERS);
}

export const findersFor = (kind: CustomerKind): FinderKey[] => FINDERS[kind].map((item) => item.key);

/** Used when the AI gives no usable answer. */
export function guessKind(customer: string): CustomerKind {
  const text = customer.toLowerCase();
  if (/\b(students?|parents?|teenagers?|gamers?|travell?ers?|tourists?|pet owners?|(cat|dog|home|car) owners?|consumers?|families|mothers?|fathers?|renters?|patients?|runners?|cyclists?|hobbyists?)\b/.test(text)) return 'consumer';
  if (/\b(developers?|engineers?|programmers?|devops|data scientists?|sysadmins?|ctos?|software)\b/.test(text)) return 'software';
  if (/\b(founders?|creators?|freelance(rs?)?|youtubers?|podcasters?|influencers?|indie|solopreneurs?|artists?|writers?)\b/.test(text)) return 'founder_creator';
  if (/\b(owners?|shops?|salons?|restaurants?|caf[eé]s?|cafes|bakers?|bakeries|clinics?|gyms?|hotels?|studios?|stores?|florists?|barbers?|plumbers?|electricians?|landlords?)\b/.test(text)) return 'local_owner';
  return 'job_role';
}

/**
 * Subjects where being on a list could hurt someone, and anyone under 18.
 * No named person is ever looked for: only places, introductions and paid services.
 */
export const isSensitive = (...texts: Array<string | null | undefined>) => isHarmful(...texts) || isAboutMinors(...texts);

/** The subjects alone. A problem may mention children (a nursery owner's day) without the person asked being one. */
export const isHarmful = (...texts: Array<string | null | undefined>) => {
  const text = texts.filter(Boolean).join(' ').toLowerCase();
  if (/\b(cancer|depress\w*|anxiety|mental health|suicid\w*|addict\w*|alcoholi\w*|hiv|dementia|autis\w*|adhd|eating disorder|miscarriage|infertil\w*|abortion|refugees?|asylum|undocumented|domestic (abuse|violence)|abuse survivors?|gay|lesbian|transgender|lgbt\w*|bankrupt\w*|in debt|gambl\w*|prison\w*|ex-offenders?)\b/.test(text)) return true;
  return /\b(patients? with|people (living )?with|sufferers?|diagnosed|chronic (illness|pain|disease))\b/.test(text);
};
const isAboutMinors = (...texts: Array<string | null | undefined>) => {
  const text = texts.filter(Boolean).join(' ').toLowerCase();
  return /\b(children|kids|teens?|teenagers?|minors?|pupils?|high.?school(ers)?|under.?18s?|schoolchildren)\b/.test(text)
    && !/\b(teachers?|heads?|parents?|schools? (leaders?|managers?|admin\w*)|nurser(y|ies)|owners?|managers?|directors?|coaches|tutors?)\b/.test(text);
};

/** Searches the founder opens in their own account. Nothing is collected from these sites. */
export function searchPlaces(kind: CustomerKind, customer: string, topic: string): Place[] {
  const q = encodeURIComponent;
  const all = {
    linkedin: { name: 'LinkedIn people search', url: `https://www.linkedin.com/search/results/people/?keywords=${q(customer)}`, why: 'Look for people with this job, and for anyone you both know' },
    reddit: { name: 'Reddit discussions', url: `https://www.reddit.com/search/?q=${q(`${customer} ${topic}`)}`, why: 'Read how they describe it, then ask in the group' },
    facebook: { name: 'Facebook groups', url: `https://www.facebook.com/search/groups/?q=${q(customer)}`, why: 'Read the group rules before you post' },
    meetup: { name: 'Meetup events', url: `https://www.meetup.com/find/?keywords=${q(customer)}`, why: 'Meet several of them in one evening' },
    indiehackers: { name: 'Indie Hackers', url: 'https://www.indiehackers.com', why: 'Founders answer each other’s questions there' },
    producthunt: { name: 'Product Hunt discussions', url: 'https://www.producthunt.com/discussions', why: 'Makers talk about how they work' },
    discord: { name: 'Discord servers', url: `https://discord.com/servers?query=${q(customer.split(/\s+/).slice(0, 3).join(' '))}`, why: 'Join, take part first, then ask' },
  };
  const order: Record<CustomerKind, Array<keyof typeof all>> = {
    job_role: ['linkedin', 'meetup', 'reddit'], local_owner: ['facebook', 'linkedin', 'meetup'], software: ['discord', 'reddit', 'meetup'],
    founder_creator: ['indiehackers', 'producthunt', 'discord'], consumer: ['reddit', 'discord', 'facebook'],
  };
  return order[kind].map((key) => ({ ...all[key], type: 'search' as const }));
}
