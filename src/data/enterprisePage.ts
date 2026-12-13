/** Partnership copy. Examples are not customer results. SEO mirrors scripts/seo-route-config.mjs. */

// Offer A of the enterprise offer test (src/config/enterpriseOffers.ts); /enterprise is the overview since 2026-12-12.
export const ENTERPRISE_PATH = '/enterprise/cohort-tracking';
export const ENTERPRISE_SEO = {
  title: 'Cohort Tracking System for Accelerators | Creatives Takeover',
  description: 'Cohort tracking, founder follow-up and funder reports for accelerators, incubators and universities, starting with a 30-day pilot.',
  keywords: 'accelerator programs, incubators, university entrepreneurship, donor-funded programs, funder reporting, cohort reporting, founder validation',
};
/**
 * The hero's promises, shown as a list. Kept short on purpose: Javier
 * preferred these to longer "gains" wording (2026-11-20). A fourth, the
 * partner perks line was removed at Javier's request (2026-12-11).
 */
const HERO_PROMISES = [
  { key: 'dashboard', text: 'Interviews and experiments tracked per startup' },
  { key: 'follow-up', text: 'Weekly follow-up and summary from our team' },
  { key: 'reports', text: 'A written report with a next step per startup' },
] as const;

export const ENTERPRISE_HERO = {
  eyebrow: 'For cohort-based programs',
  titleLead: 'Know who’s moving.',
  titleAccent: 'Help who’s stuck.',
  promises: HERO_PROMISES,
  /** The same three promises as one sentence, for SEO (scripts/seo-route-config.mjs). */
  lede: HERO_PROMISES.map((promise) => `${promise.text}.`).join(' '),
  primaryCta: 'Book a pilot call',
  secondaryCta: { label: 'See the sample report', href: '#report' },
  facts: [
    { value: '30', label: 'day pilot' },
    { value: '5 to 10', label: 'startups' },
    { value: '4', label: 'weekly summaries' },
    // Founders don't pay to take part (pricing FAQ). Not a program price.
    { value: '$0', label: 'cost to founders' },
  ],
  trust: [
    // Both are in the program dashboard (src/components/cohort/ProgramDashboard.tsx): counts split
    // platform-verified from founder-reported, and an Export CSV of each week (checked 2026-11-19).
    { key: 'verified', label: 'Verified activity, not just self-reports' },
    { key: 'export', label: 'CSV export for funder reporting' },
    // Founders return to their own plan, keeping the account, work and free plan (pilot-playbook.md section 5).
    { key: 'keep', label: 'Founders keep their accounts after the program' },
  ],
};
export const ENTERPRISE_OUTCOMES = {
  eyebrow: 'Your program, better informed',
  title: 'What your program gets',
  // Works alongside the program's own software (Gohorto audit, 2026-12-07).
  copy: 'Keep the tools you use for applications, mentors and courses. We add what they don’t show: whether each startup is talking to customers and testing its idea.',
  items: [
    { key: 'visibility', when: 'Visibility', title: 'Identify support needs', body: 'Startups that go quiet, report a blocker or ask for help are flagged, so mentor time goes where it’s needed.' },
    { key: 'time', when: 'Follow-through', title: 'Reduce manual follow-up', body: 'We follow up with founders who go quiet. You get one summary a week.' },
    { key: 'evidence', when: 'Reporting', title: 'Document cohort progress', body: 'Each startup’s activity, decisions and next steps in one report, ready for funders, boards and ministries.' },
  ],
};
export const ENTERPRISE_REPORT = {
  // No eyebrow: Javier found "See the deliverable" unnecessary (2026-12-11).
  title: 'Progress you can measure.',
  points: [
    { key: 'cohort', title: 'A cohort-level view', body: 'Every startup’s stage, interviews, experiments, weekly updates and decision on one page.' },
    { key: 'next', title: 'Practical next steps', body: 'A recommended next step for every startup.' },
    { key: 'confirmed', title: 'Clear evidence sources', body: 'What the platform recorded is shown apart from what founders report, so you know what each number rests on.' },
    { key: 'funder', title: 'Written for funders, boards and ministries', body: 'It follows your stakeholder template where the platform records the data, with the weekly CSV attached.' },
  ],
};
/**
 * Partner perks (Javier, 2026-12-02): they come with the partnership, beside
 * the dashboard, and last as long as the program is a client. Laid out as
 * "the flow" (design A, picked 2026-12-03): three steps from event to founders,
 * then what stays on. Each line is something we do, never a reach or applicant
 * number. Sources: Rooms posts (from the Creatives Takeover account) and
 * platform_update notifications are sent by our team
 * (docs/enterprise/pilot-playbook.md); Pulse suggests active accelerators by fit
 * (supabase/functions/_shared/pulse-resources.ts) and labels partners without
 * ranking them higher.
 *
 * The one bonus on the page (Javier, 2026-12-11, after the offer feedback): the
 * Partner profile and Marketplace profile still exist in the product but are no
 * longer sold here, so the offer reads as one promise plus one bonus.
 */
export const ENTERPRISE_PERKS = {
  eyebrow: 'Included with the partnership',
  title: 'Your events on our platform.',
  copy: 'When you open a new cohort, host a webinar or have news to share, we post it in Rooms and notify founders on the platform, for as long as you are a client.',
  steps: [
    { key: 'share', title: 'You share the event', body: 'Tell us what is coming and when.' },
    { key: 'post', title: 'We post it in Rooms', body: 'From the Creatives Takeover account, with your dates and how to apply.' },
    { key: 'notify', title: 'Founders get notified', body: 'A notification that opens the post.' },
  ],
  /** What a program can share (step 1). */
  events: [
    { key: 'cohort', label: 'A new cohort' },
    { key: 'webinar', label: 'A webinar' },
    { key: 'news', label: 'News to share' },
  ],
  honesty: 'Visibility on the platform guaranteed as long as the partnership continues.',
};
export const ENTERPRISE_PILOT = {
  eyebrow: 'How we work together',
  title: 'Your program. Our follow-through.',
  copy: '',
  steps: [
    { key: 'setup', when: 'Before day 1', owner: 'Both teams', title: 'Align on the scope', body: 'Agree dates, the weekly check-in day and your report template. You get your dashboard link.' },
    { key: 'join', when: 'Week 1', owner: 'Our team and your founders', title: 'Founders join', body: 'At a kickoff session, each founder sets up their project and starts their customer profile. Each one agrees to share progress, and their platform access is included.' },
    { key: 'track', when: 'Weeks 1 to 4', owner: 'Our team', title: 'Review progress weekly', body: 'We send the summary. You guide support.' },
    { key: 'report', when: 'Day 30', owner: 'Both teams', title: 'Decide what’s next', body: 'We present the day-30 report. You decide whether to continue.' },
  ],
  honesty: 'A structured process, not a promise of customers or funding.',
};
/** What the program holds at the end of the pilot (2026-11-20). All four come from the dashboard, the weekly summaries and the report. */
export const ENTERPRISE_DAY30 = {
  title: 'By day 30 you have',
  items: [
    { key: 'status', title: 'Each startup’s validation status', body: 'Customer profile, interviews and experiments, startup by startup.' },
    { key: 'summaries', title: 'Four weekly summaries', body: 'Who needed support each week, and why.' },
    { key: 'report', title: 'A day-30 report', body: 'With a recommended next step for every startup.' },
    { key: 'decision', title: 'A clear basis to decide', body: 'Whether to continue with your full cohort, and on what scope.' },
    // Export CSV is on the program dashboard; founders keep account, work and free plan after the end date.
    { key: 'data', title: 'Your data, any time', body: 'Export the cohort CSV whenever you like. Founders keep their accounts and their work after the program.' },
  ],
};
export const ENTERPRISE_DEAL = {
  eyebrow: 'The pilot',
  title: 'A 30-day pilot, shaped around your goals.',
  // No public price (Javier, 2026-12-11): programs differ, so each pilot is a proposal.
  copy: 'Every program has its own goals and answers to its own funders. Before day 1, we agree what your pilot needs to show, then set the dates, the weekly check-in day and the report format around it. The proposal and price follow that scope.',
  get: { title: 'We provide', items: [
    { key: 'dashboard', title: 'Dashboard and founder access', body: 'Track cohort activity and export progress data.' },
    { key: 'summary', title: 'Weekly follow-up', body: 'We follow up with founders and send you a summary every week.' },
    { key: 'report', title: 'Cohort report', body: 'Written by our team at day 30, in a format agreed at kickoff.' },
    // A named person (brief 2026-12-11). Public name is Javier Alonso.
    { key: 'kickoff', title: 'Javier Alonso runs your onboarding, a midpoint check-in and the exit review', body: 'Our founder introduces the workflow to your founders and reviews the pilot with you.' },
    { key: 'perks', title: 'Your events on our platform', body: 'A post in Rooms and a notification to founders each time you open a cohort, host a webinar or share news.' },
  ] },
  need: { title: 'You bring', items: [
    { title: '5 to 10 startups', body: 'Selected by you for the same 30-day period.' },
    { title: 'One program contact', body: 'To coordinate introductions and review summaries.' },
    { title: 'A kickoff session', body: 'Bring your founders together for onboarding.' },
    // Not an hours estimate (offer feedback, 2026-12-11): the work programs already ask for.
    { title: 'The work your program already asks for', body: 'Customer conversations and a short weekly update, recorded in one place.' },
  ] },
};
export const ENTERPRISE_FAQS = [
  { question: 'How much does it cost?', answer: 'It depends on what your program needs: cohort size, program length and the reporting your funders ask for. Founder access is included, there is no seat counting, and founders don’t pay to take part. After the call we send a written proposal with the scope and price.' },
  { question: 'What if our founders don’t engage?', answer: 'The dashboard flags any startup that goes quiet, misses a weekly check-in, reports a blocker or asks for help. Our team follows up with those founders, and the weekly summary tells you who needs your attention.' },
  { question: 'How much of our team’s time does it take?', answer: 'One contact, a kickoff and a weekly review. We handle onboarding, follow-up and reporting, so you read one summary a week instead of chasing each founder yourself.' },
  { question: 'What do we see, and what stays private?', answer: 'You see each startup’s stage, interviews, experiments, weekly check-ins and whether it needs attention. Founders’ files, ideas, messages and the companies they research are never shown. Each founder agrees to share progress before joining and can leave at any time.' },
  { question: 'Who owns the data, and where is it kept?', answer: 'Each founder owns their account and their work. They agree to share progress with your program, and leaving the cohort stops sharing at once. During the pilot you can export the dashboard as a CSV whenever you like, and the report and every export are yours to keep. The platform’s database is hosted in London, UK, and data is encrypted in transit.' },
  { question: 'Can the report follow our funder’s or donor’s template?', answer: 'Yes, for what the platform records. The weekly CSV has one row per startup: stage at join and now, interviews and evidence (verified / total), assumptions tested, experiments, check-ins and attention flags. Share your template before kickoff and we confirm which sections we can fill.' },
  { question: 'Does it replace our program software, curriculum or mentors?', answer: 'No. Keep the tools you use for applications, judging, mentor scheduling and courses, and your own curriculum and mentors. We add what those tools don’t show: whether each startup is talking to customers and testing its idea, and who needs support this week.' },
  { question: 'Does the partnership help us reach founders?', answer: 'It puts your program in front of founders already working on the platform: a post in Rooms and a notification each time you open applications, host a webinar or have news to promote, for as long as you are a client. We don’t promise a number of applicants.' },
  { question: 'What happens after the pilot?', answer: 'You decide whether to continue, and we scope continued support with you. Founders keep their work and free-plan access. You keep the day-30 report and every CSV you exported. Your events stay on the platform for as long as you are a client.' },
];
/**
 * The proposal card (#pilot), between the pilot copy and "By day 30 you have".
 * No price (Javier, 2026-12-11): accelerators, incubators and universities need
 * different things, so the card says what we fit to each program and leads to
 * the call. The written proposal carries the price.
 */
export const ENTERPRISE_SCOPE = {
  label: 'Your pilot proposal',
  title: 'Scoped to your program',
  points: [
    { key: 'cohort', text: 'Cohort size, dates and weekly check-in day' },
    { key: 'report', text: 'The report your funders, board or university ask for' },
    { key: 'founders', text: 'Founder access included, founders never pay' },
  ],
  callCta: 'Book a pilot call',
  note: 'After the call we send a written proposal with the scope and price.',
};

/** Shown on /enterprise?pilot=paid, where the Payment Link sends buyers back. */
export const ENTERPRISE_PAID = {
  title: 'Thank you. Your pilot is booked.',
  body: 'Javier Alonso will email you within one working day to agree the dates and send your founder and staff links.',
};

export const ENTERPRISE_CONTACT = {
  eyebrow: 'Explore a partnership',
  title: 'Share your experience',
  copy: '30 minutes to explore the fit.',
  // A quiet link to the optional qualifying Typeform; the form beside it is the main action.
  quizPrompt: 'Ready?',
  quizLink: 'Answer 8 quick questions',
  // What happens after "Send details": the form opens Javier's Cal page as soon as it sends.
  stepsLabel: 'How it works',
  steps: [
    { title: 'Send your details', body: 'The form takes about two minutes.' },
    { title: 'Pick a time', body: 'Our calendar opens as soon as you send.' },
    { title: 'Talk for 30 minutes', body: 'Your goals, a product walkthrough, next steps.' },
  ],
  callLabel: 'What we will cover',
  callSteps: ['Your cohort and goals.', 'A dashboard walkthrough.', 'Scope and next steps.'],
  person: { name: 'Javier Alonso', role: 'Founder (CEO)', line: 'Speak with me directly.', email: 'javier@creatives-takeover.com' },
};
