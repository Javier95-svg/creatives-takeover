/**
 * Offer B of the enterprise offer test (src/config/enterpriseOffers.ts):
 * the Applicant Acquisition Loop, in early access.
 *
 * Honesty rules (copy-accuracy, 2026-12-12): the tool is not built. Early
 * access means our team does the community research and the weekly channel
 * report by hand for the first programs while the tool is built. Never write
 * it as a live product, never promise a number of applicants, never name a
 * customer. Visuals are concept previews with fictional data and say so.
 * SEO mirrors scripts/seo-route-config.mjs (tests/enterprise-offers.test.ts).
 *
 * Look: Javier's pick "Pipeline" (2026-12-13): Swiss black, white and orange,
 * its own styles in src/components/enterprise/acquisition.css, so this page
 * doesn't share the Cohort Tracking page's look.
 */

export const ACQUISITION_PATH = '/enterprise/applicant-acquisition';

export const ACQUISITION_SEO = {
  title: 'Applicant Acquisition Loop for Accelerators | Creatives Takeover',
  description: 'Find the communities where your future applicants talk, track which channels bring applications, and keep the ones that work. Early access for cohort-based programs.',
  keywords: 'accelerator applicants, increase accelerator applications, incubator marketing, program applicant acquisition, cohort recruitment, community distribution',
};

const PROMISES = [
  { key: 'find', text: 'Communities where your future applicants already talk' },
  { key: 'track', text: 'Posts and outreach tracked to the applications they bring' },
  { key: 'keep', text: 'A weekly read on which channels to keep' },
] as const;

export const ACQUISITION_HERO = {
  eyebrow: 'For cohort-based programs · Early access',
  /** The hero's top rule, left to right. */
  meta: ['Applicant Acquisition', 'Early access', 'For cohort-based programs'],
  titleLead: 'Every channel. Every applicant.',
  titleAccent: 'Counted.',
  /** Javier's core value proposition, verbatim (offer test brief, 2026-12-12). */
  valueProp: 'An effective way to track, measure, and optimize applicant acquisition performance.',
  promises: PROMISES,
  /** The promises as one sentence, for SEO (scripts/seo-route-config.mjs). */
  lede: PROMISES.map((promise) => `${promise.text}.`).join(' '),
  primaryCta: 'Request early access',
  secondaryCta: { label: 'See how it works', href: '#how' },
  trust: [
    { key: 'rules', label: 'Every community’s rules respected' },
    { key: 'links', label: 'Works with your current application form' },
    { key: 'team', label: 'Research and reports by our team' },
  ],
};

/** The concept board in the hero and the metrics card. Fictional data, labelled as such on the page. */
export const ACQUISITION_CONCEPT = {
  label: 'Concept preview · Fictional data',
  title: 'Spring intake · Channels',
  kpis: [
    { label: 'Channels tested', value: '9' },
    { label: 'Visits to apply page', value: '1,240' },
    { label: 'Applications started', value: '86' },
    { label: 'Submitted', value: '41' },
  ],
  columns: ['Channel', 'Posts', 'Visits', 'Started', 'Submitted', 'Decision'],
  rows: [
    { channel: 'r/startups thread', kind: 'Reddit', posts: 2, visits: 410, started: 31, submitted: 15, decision: 'keep' },
    { channel: 'Founders Slack', kind: 'Community', posts: 3, visits: 260, started: 22, submitted: 12, decision: 'keep' },
    { channel: 'Climate newsletter', kind: 'Newsletter', posts: 1, visits: 320, started: 18, submitted: 9, decision: 'keep' },
    { channel: 'Startup directory', kind: 'Directory', posts: 1, visits: 180, started: 11, submitted: 4, decision: 'test' },
    { channel: 'Founder forum', kind: 'Forum', posts: 4, visits: 70, started: 4, submitted: 1, decision: 'drop' },
  ],
} as const;

export const ACQUISITION_PROBLEM = {
  eyebrow: 'The problem',
  title: 'Applications come from the same few places every intake.',
  copy: 'Most programs promote each intake through their newsletter, partner list and social accounts, then wait. Few can say which post brought which applicant, so next intake starts from the same guesswork.',
  /** Each point's big mark in the black band. */
  points: [
    { key: 'reach', mark: 'Same', title: 'The same audience every time', body: 'Your newsletter and partners reach people who already know you. New founders who fit your thesis are talking somewhere else.' },
    { key: 'blind', mark: '?', title: 'No link between effort and applications', body: 'Posts, emails and listings go out, but nobody can say which ones brought qualified applicants.' },
    { key: 'repeat', mark: '0', title: 'Next intake starts from zero', body: 'Without a record of what worked, the team repeats last year’s plan and hopes for a different result.' },
  ],
};

export const ACQUISITION_HOW = {
  eyebrow: 'How early access works',
  title: 'Find the channels. Track them. Keep what works.',
  steps: [
    { key: 'map', when: 'Week 1', owner: 'Our team', title: 'Map where applicants talk', body: 'We search Reddit, forums, Slack and Discord groups, university boards, newsletters and directories for the founders your program wants.' },
    { key: 'plan', when: 'Week 1', owner: 'Both teams', title: 'Agree where and what to post', body: 'A short list of channels with each community’s rules, the topics that get answers there and a suggested post for each.' },
    { key: 'publish', when: 'Weeks 2 to 6', owner: 'Your team', title: 'Publish with tracked links', body: 'Each post and message links to your application page with its own tracking, so every visit and application has a source.' },
    { key: 'report', when: 'Every week', owner: 'Our team', title: 'Keep, test or drop', body: 'A weekly report per channel: visits, applications started and submitted, and a recommendation for each.' },
  ],
  honesty: 'Our team does the research and the weekly report by hand for the first programs while the tool is built. We don’t promise a number of applicants.',
};

export const ACQUISITION_TRACK = {
  title: 'Every channel, measured the same way.',
  points: [
    { key: 'source', title: 'A source for every application', body: 'Tracked links show which community, post or message each visit and application came from.' },
    { key: 'funnel', title: 'From visit to submitted application', body: 'Visits to your apply page per channel, then applications started and submitted where your application form records the link’s source.' },
    { key: 'decide', title: 'A decision for each channel', body: 'Keep, test again or drop, so the next intake starts from what worked.' },
    { key: 'history', title: 'A record across intakes', body: 'Each intake’s channels and results kept side by side.' },
  ],
};

export const ACQUISITION_ACCESS = {
  eyebrow: 'Early access',
  title: 'Join the first programs.',
  copy: 'We are opening early access to a small number of cohort-based programs before the tool is built. You get the channel research and weekly reports from our team, and you shape what the product does.',
  label: 'Your early access',
  cardTitle: 'Scoped to your next intake',
  points: [
    { key: 'map', text: 'A channel map for your next intake' },
    { key: 'report', text: 'A weekly report per channel until applications close' },
    { key: 'shape', text: 'A say in what the tool does first' },
  ],
  cta: 'Request early access',
  note: 'After the call we send a written proposal with the scope and price.',
};

export const ACQUISITION_CONTACT = {
  eyebrow: 'Early access',
  title: 'Tell us about your next intake',
  copy: '30 minutes to see whether early access fits your program.',
  stepsLabel: 'How it works',
  steps: [
    { title: 'Send your details', body: 'The form takes about two minutes.' },
    { title: 'Pick a time', body: 'Our calendar opens as soon as you send.' },
    { title: 'Talk for 30 minutes', body: 'Your intake, the founders you want and where they might be.' },
  ],
  formTitle: 'Request early access',
  formCopy: 'Two minutes. No commitment.',
  submitLabel: 'Request early access',
  /** Shown as the reason in the admin email (contact-form-submission prints unknown reasons as they are). */
  reason: 'Early access: Applicant Acquisition',
  person: { name: 'Javier Alonso', role: 'Founder (CEO)', line: 'Speak with me directly.', email: 'javier@creatives-takeover.com' },
};

export const ACQUISITION_FAQS = [
  { question: 'Is the tool live?', answer: 'Not yet. Early access is how we build it: our team does the channel research and the weekly report by hand for the first programs, and what we learn decides what the tool does first.' },
  { question: 'How do you find the communities?', answer: 'We search public communities, forums, Slack and Discord groups, university boards, newsletters and directories for the founders your program wants, then check each one for recent activity and its rules on promotion.' },
  { question: 'Will you spam communities with our program?', answer: 'No. We only suggest channels that allow posts like yours, follow each community’s rules, and recommend answering real questions over announcements. Your team decides what goes out.' },
  { question: 'Does it replace our application software?', answer: 'No. Keep your application form and review process. Tracked links point to your existing application page, so applicants see nothing new. If your form records where an applicant came from, the report counts started and submitted applications per channel; if not, it counts visits.' },
  { question: 'How much does it cost?', answer: 'It depends on your intake: how many channels, how long applications stay open and the reporting you need. After the call we send a written proposal with the scope and price.' },
];
