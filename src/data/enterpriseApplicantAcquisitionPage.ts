/**
 * Offer B of the enterprise offer test (src/config/enterpriseOffers.ts):
 * the Applicant Acquisition Loop, in early access.
 *
 * Repositioned 2026-12-26 (Javier): the page sells qualified applicants before
 * a deadline, found and contacted by our team. Channel tracking is no longer
 * the offer. It matches the applicants email test (5 Jan to 5 Feb 2027).
 *
 * Honesty rules: this is a service run by our team for the first programs,
 * with no completed client project yet. Never promise a number of applicants,
 * never name a customer, never write it as live software. Visuals are concept
 * previews with fictional data and say so.
 * SEO mirrors scripts/seo-route-config.mjs (tests/enterprise-offers.test.ts).
 *
 * Look: Javier's pick "Pipeline" (2026-12-13): Swiss black, white and orange,
 * its own styles in src/components/enterprise/acquisition.css, so this page
 * doesn't share the Cohort Tracking page's look.
 */

export const ACQUISITION_PATH = '/enterprise/applicant-acquisition';

export const ACQUISITION_SEO = {
  title: 'Qualified Applicants for Accelerators | Creatives Takeover',
  description: 'We find people who match your criteria and invite them to apply before your deadline. You decide what counts as a qualified applicant. One fee per intake.',
  keywords: 'accelerator applicants, qualified startup applicants, increase accelerator applications, startup scouting for accelerators, program applicant acquisition, cohort recruitment',
};

const PROMISES = [
  { key: 'criteria', text: 'You decide what counts as a qualified applicant' },
  { key: 'contact', text: 'We find people who match and invite them to apply' },
  { key: 'fee', text: 'One fee per intake, with a maximum you know upfront' },
] as const;

export const ACQUISITION_HERO = {
  eyebrow: 'For programs with recurring intakes · Early access',
  /** The hero's top rule, left to right. */
  meta: ['Applicant Acquisition Loop', 'Early access', 'For programs with recurring intakes'],
  titleLead: 'More qualified applicants',
  titleAccent: 'before your deadline.',
  /** Same promise as the applicants email sequence (2026-12-26). */
  valueProp: 'We find people who match your criteria and invite them to apply to your next intake.',
  promises: PROMISES,
  /** The promises as one sentence, for SEO (scripts/seo-route-config.mjs). */
  lede: PROMISES.map((promise) => `${promise.text}.`).join(' '),
  primaryCta: 'Request early access',
  secondaryCta: { label: 'See how it works', href: '#how' },
  trust: [
    { key: 'approval', label: 'You approve every message first' },
    { key: 'form', label: 'Works with your current application form' },
    { key: 'team', label: 'Search and outreach by our team' },
  ],
};

/** The concept board in the hero and the weekly update. Fictional data, labelled as such on the page. */
export const ACQUISITION_CONCEPT = {
  label: 'Concept preview · Fictional data',
  title: 'Spring intake · Founders',
  columns: ['Where we found them', 'Contacted', 'Replied', 'Applied', 'Qualified'],
  rows: [
    { source: 'Founder communities', kind: 'Community', contacted: 70, replied: 16, applied: 8, qualified: 5 },
    { source: 'University networks', kind: 'University', contacted: 60, replied: 13, applied: 6, qualified: 3 },
    { source: 'Startup directories', kind: 'Directory', contacted: 50, replied: 9, applied: 4, qualified: 2 },
    { source: 'Startup events', kind: 'Event', contacted: 35, replied: 8, applied: 3, qualified: 2 },
    { source: 'Product launches', kind: 'Launch', contacted: 25, replied: 4, applied: 1, qualified: 0 },
  ],
} as const;

export const ACQUISITION_PROBLEM = {
  eyebrow: 'The problem',
  title: 'The right founders don’t know your intake is open.',
  copy: 'Most programs promote each intake through their newsletter, partner list and social accounts, then wait. The founders who fit best may never see it before applications close.',
  /** Each point's big mark in the black band. */
  points: [
    { key: 'reach', mark: 'Same', title: 'The same audience every time', body: 'Your newsletter and partners reach people who already know you. New founders who fit your program are somewhere else.' },
    { key: 'fit', mark: '?', title: 'More applications, not more fit', body: 'A wider announcement brings more forms to read. It doesn’t mean more founders you would accept.' },
    { key: 'time', mark: '0', title: 'No time left to search', body: 'Finding founders one by one takes hours your team needs for the cohort it already has.' },
  ],
};

export const ACQUISITION_HOW = {
  eyebrow: 'How early access works',
  title: 'Agree the criteria. Find the founders. Invite them.',
  steps: [
    { key: 'criteria', when: 'Week 1', owner: 'Both teams', title: 'Agree what qualified means', body: 'Stage, sector, location and anything else you need, in writing, before any outreach starts.' },
    { key: 'list', when: 'Week 1', owner: 'Our team', title: 'Find founders who match', body: 'We search founder communities, university networks, directories, events and launches. You review the list and the message.' },
    { key: 'invite', when: 'Until applications close', owner: 'Our team', title: 'Invite them to apply', body: 'We contact each founder personally, with your approval, and point them to your existing application form.' },
    { key: 'update', when: 'Every week', owner: 'Our team', title: 'Send you one clear update', body: 'Founders contacted, replies, applications and how many met your criteria.' },
  ],
  honesty: 'Our team does this work by hand for the first programs. We don’t promise a number of applicants.',
};

export const ACQUISITION_TRACK = {
  title: 'You see every step, from first contact to qualified.',
  points: [
    { key: 'criteria', title: 'Your definition of qualified', body: 'You confirm which applicants met the criteria. We only charge the per application fee for those.' },
    { key: 'approval', title: 'Your approval on every message', body: 'Nothing goes out in your program’s name until you have read it.' },
    { key: 'source', title: 'A source for each application', body: 'We record where each founder came from, as long as your form asks how they heard about you.' },
    { key: 'record', title: 'A record for next time', body: 'You keep the results, so your next intake starts from what worked.' },
  ],
};

export const ACQUISITION_ACCESS = {
  eyebrow: 'Early access',
  title: 'One intake. One fee.',
  copy: '$1,500 per intake, plus $100 for each qualified application. You never pay more than $3,000 per intake. This is the price for our first programs.',
  label: 'Your early access',
  cardTitle: 'Scoped to your next intake',
  points: [
    { key: 'sample', text: 'Five sample founders before you pay anything' },
    { key: 'outreach', text: 'Search and personal outreach until applications close' },
    { key: 'update', text: 'One update every week' },
    { key: 'nofee', text: 'No per application fee if nobody qualifies' },
  ],
  cta: 'Request early access',
  note: 'After the call we send a written proposal with the criteria, the dates and the price.',
};

export const ACQUISITION_CONTACT = {
  eyebrow: 'Early access',
  title: 'Tell us about your next intake',
  copy: '30 minutes to see whether we can help before your deadline.',
  stepsLabel: 'How it works',
  steps: [
    { title: 'Send your details', body: 'The form takes about two minutes.' },
    { title: 'Pick a time', body: 'Our calendar opens as soon as you send.' },
    { title: 'Talk for 30 minutes', body: 'Your closing date, the founders you want and what your last intake cost.' },
  ],
  formTitle: 'Request early access',
  formCopy: 'Two minutes. No commitment.',
  submitLabel: 'Request early access',
  /** Shown as the reason in the admin email (contact-form-submission prints unknown reasons as they are). */
  reason: 'Early access: Applicant Acquisition',
  person: { name: 'Javier Alonso', role: 'Founder (CEO)', line: 'Speak with me directly.', email: 'javier@creatives-takeover.com' },
};

export const ACQUISITION_FAQS = [
  { question: 'Is this software?', answer: 'Not today. It is a service: our team finds the founders, contacts them and sends you a weekly update. You don’t need to install or learn anything.' },
  { question: 'How do you find the founders?', answer: 'We search public founder communities, university networks, startup directories, events and product launches for people who match the criteria you gave us. You review the list before we contact anyone.' },
  { question: 'Will you spam founders with our program?', answer: 'No. We write to each founder individually, only when they match your criteria, and we stop as soon as someone asks. You approve the message first.' },
  { question: 'What counts as a qualified applicant?', answer: 'You decide. Before we start, we agree the criteria in writing, such as stage, sector and location. An application counts only if it meets them.' },
  { question: 'Do you promise a number of applicants?', answer: 'No. We commit to the work: the search, the outreach and a weekly update. Founders decide whether to apply, and you decide who gets in.' },
  { question: 'Does it replace our application software?', answer: 'No. Keep your application form and review process. Founders apply through your existing page.' },
  { question: 'How much does it cost?', answer: '$1,500 per intake, plus $100 for each qualified application, up to a maximum of $3,000 per intake. If nobody qualifies, you pay only the $1,500.' },
];
