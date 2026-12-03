import type { BusinessModel, Cohort, Organization, PmfDecision, Provenance } from '../model/types.ts';

/**
 * Synthetic demo data for Cohort Analytica. Every organization, person and
 * company here is fictional. The plans are written so the rules in
 * model/status.ts produce a realistic spread: in Fall 2026 (week 6) 7 founders
 * are on track, 3 need attention, 1 is at risk and 1 is inactive.
 */

export const DEMO_TODAY = '2026-11-27';

export const ORGANIZATION: Organization = {
  name: 'Lumen Bay Accelerator',
  short: 'LB',
  accent: '#0f9d8a',
  fictional: true,
  staff: [
    { name: 'Claire Dubois', role: 'org_admin', email: 'claire@lumenbay.example' },
    { name: 'Ben Carter', role: 'program_manager', email: 'ben@lumenbay.example' },
    { name: 'Dana Ruiz', role: 'mentor', email: 'dana@lumenbay.example' },
    { name: 'Michael Osei', role: 'mentor', email: 'michael@lumenbay.example' },
    { name: 'Sarah Lindgren', role: 'mentor', email: 'sarah@lumenbay.example' },
    { name: 'Arun Patel', role: 'mentor', email: 'arun@lumenbay.example' },
    { name: 'Bayside Innovation Fund', role: 'stakeholder', email: 'reports@bayside.example' },
  ],
};

export const MENTORS = ['Dana Ruiz', 'Michael Osei', 'Sarah Lindgren', 'Arun Patel'];

const milestones12 = (): Cohort['milestones'] => [
  { key: 'icp', label: 'ICP draft ready', stage: 'identity', metric: 'icp_ready', dueWeek: 2, target: 1 },
  { key: 'int8', label: '8 customer interviews', stage: 'validation', metric: 'interviews', dueWeek: 4, target: 8 },
  { key: 'demo', label: 'Demo page published', stage: 'prototype', metric: 'demo_published', dueWeek: 5, target: 1 },
  { key: 'int15', label: '15 customer interviews', stage: 'validation', metric: 'interviews', dueWeek: 7, target: 15 },
  { key: 'pmf', label: 'PMF Lab analysis run', stage: 'validation', metric: 'pmf_analysed', dueWeek: 8, target: 1 },
  { key: 'decision', label: 'Build / narrow / pivot decision', stage: 'validation', metric: 'decision', dueWeek: 10, target: 1 },
  { key: 'int25', label: '25 customer interviews', stage: 'validation', metric: 'interviews', dueWeek: 12, target: 25 },
];

export const COHORTS: Omit<Cohort, 'founderIds'>[] = [
  { id: 'fall-2026', name: 'Fall 2026', status: 'active', startDate: '2026-10-19', weeks: 12, todayDay: 39, milestones: milestones12(), interviewTargetPerFounder: 25 },
  { id: 'spring-2026', name: 'Spring 2026', status: 'completed', startDate: '2026-03-02', weeks: 12, todayDay: 84, milestones: milestones12(), interviewTargetPerFounder: 25 },
  { id: 'winter-2027', name: 'Winter 2027', status: 'upcoming', startDate: '2027-01-11', weeks: 12, todayDay: 0, milestones: milestones12(), interviewTargetPerFounder: 25 },
];

export interface FounderPlan {
  icpDay: number | null;
  /** [day, score out of 100, note] */
  icpScores: [number, number, string][];
  demoDay: number | null;
  visitors: number;
  signups: number;
  verifiedSignups: number;
  /** Interviews logged per program week (index 0 = week 1). */
  interviewsByWeek: number[];
  /** Weights for interview provenance. */
  mix: Partial<Record<Provenance, number>>;
  /** 0 (weak demand) to 1 (strong demand): shapes interest and intent. */
  strength: number;
  survey?: { responses: number; pct: number; day: number };
  pmf?: { score: number; demand: number; differentiation: number; timing: number; executionRisk: number; day: number };
  commitments?: [number, string, Provenance][];
  decisions?: { day: number; experiment: string; result: string; decision: PmfDecision | 'continue'; changedVariable: string | null; rationale: string }[];
  lastActivityDay: number | null;
  missedCheckins?: number[];
  blockers?: Record<number, string>;
  help?: Record<number, string>;
  tasksDone: number;
  positioningChanges?: { day: number; from: string; to: string }[];
}

export interface FounderSeed {
  id: string;
  cohortId: string;
  name: string;
  startup: string;
  oneLiner: string;
  industry: string;
  model: BusinessModel;
  country: string;
  mentor: string | null;
  segment: string;
  previousSegments?: { day: number; segment: string }[];
  pains: [string, string][];
  valueProposition: string;
  aiRecommendation: string;
  roles: string[];
  quotes: string[];
  objections: [string, string][];
  assumptions: { statement: string; status: 'untested' | 'testing' | 'confirmed' | 'rejected'; evidence: string; day: number | null }[];
  plan: FounderPlan;
}

/** Recurring tags, so the cohort view can find patterns across founders. */
export const PAIN_LABELS: Record<string, string> = {
  manual_work: 'Manual, repetitive work',
  cost: 'Cost is too high',
  compliance: 'Compliance risk',
  visibility: 'No visibility or reporting',
  staffing: 'Staffing and scheduling gaps',
  cash_flow: 'Cash flow is unpredictable',
  reach: 'Hard to reach customers',
  time: 'Not enough time',
};

export const OBJECTION_LABELS: Record<string, string> = {
  price: 'Price vs. current spreadsheet or habit',
  switching: 'Switching cost from current tool',
  trust: 'Trust in a new vendor',
  timing: 'Not a priority this quarter',
  integration: 'Needs to integrate with existing system',
  budget_owner: 'Not the budget owner',
};

const FALL: FounderSeed[] = [
  {
    id: 'f01', cohortId: 'fall-2026', name: 'Amara Nwosu', startup: 'Ledgerline',
    oneLiner: 'Accounts-payable automation for independent pharmacies.',
    industry: 'Health & Fintech', model: 'B2B', country: 'United Kingdom', mentor: 'Michael Osei',
    segment: 'Independent pharmacy owners with 1–3 sites and no finance staff',
    pains: [['manual_work', 'Owners key in 200+ wholesaler invoices a month by hand'], ['cash_flow', 'Missed early-payment discounts cost them 1–2% of spend'], ['visibility', 'No view of what is owed to which wholesaler until month end']],
    valueProposition: 'Invoices from every wholesaler matched and scheduled automatically, so owners capture early-payment discounts without a bookkeeper.',
    aiRecommendation: 'Interviews show the strongest pull from 2–3 site owners. Consider pricing per site and testing a paid pilot with the 4 owners who offered to pay.',
    roles: ['Pharmacy owner', 'Pharmacy owner', 'Practice manager', 'Pharmacist-owner', 'Bookkeeper (external)'],
    quotes: [
      'I spend Sunday nights matching invoices. If this gives me those back, I would pay tomorrow.',
      'We lost the 2% discount three months running because the invoices sat in a drawer.',
      'My accountant only sees the mess at year end.',
      'Show me it works with my two main wholesalers and I am in.',
    ],
    objections: [['integration', 'Has to read the wholesaler portals I already use'], ['price', 'Needs to cost less than the discount it saves']],
    assumptions: [
      { statement: 'Owners will pay for automation if it captures early-payment discounts', status: 'confirmed', evidence: '4 owners offered to pay; 2 signed a paid pilot', day: 37 },
      { statement: 'Single-site owners feel the pain as much as multi-site owners', status: 'rejected', evidence: 'Single-site owners rated interest 2.4/5 vs 4.4/5 for 2–3 sites', day: 30 },
      { statement: 'Owners trust bank-feed access from a new vendor', status: 'testing', evidence: 'Mixed: 5 of 9 asked about security first', day: 33 },
    ],
    plan: {
      icpDay: 5, icpScores: [[5, 76, 'First draft'], [19, 84, 'Narrowed to 1–3 site owners']], demoDay: 17, visitors: 212, signups: 46, verifiedSignups: 31,
      interviewsByWeek: [3, 5, 4, 5, 4, 3], mix: { platform: 6, customer: 2, founder: 2 }, strength: 0.9,
      survey: { responses: 38, pct: 47, day: 36 },
      pmf: { score: 78, demand: 84, differentiation: 72, timing: 80, executionRisk: 68, day: 38 },
      commitments: [[34, 'Paid pilot signed: 2 pharmacies at £90/month', 'customer'], [36, 'Letter of intent: 3-site group', 'customer']],
      decisions: [
        { day: 26, experiment: 'Landing page: single-site vs multi-site message', result: 'Multi-site page converted 3.1× better', decision: 'narrow', changedVariable: 'Target segment', rationale: 'Focus on 1–3 site owners, where the invoice volume makes the pain acute.' },
        { day: 38, experiment: 'Paid pilot offer to 6 interviewees', result: '2 signed, 2 asked for a call', decision: 'build', changedVariable: null, rationale: 'Willingness to pay confirmed with money, not words. Build the wholesaler integrations first.' },
      ],
      lastActivityDay: 39, tasksDone: 13,
    },
  },
  {
    id: 'f02', cohortId: 'fall-2026', name: 'Lucas Ferreira', startup: 'Shiftwise',
    oneLiner: 'Shift swaps and cover requests for restaurant teams.',
    industry: 'Hospitality', model: 'B2B', country: 'Portugal', mentor: 'Dana Ruiz',
    segment: 'Restaurant general managers running 25–60 hourly staff',
    pains: [['staffing', 'Last-minute no-shows leave the floor short twice a week'], ['manual_work', 'Swaps happen in WhatsApp groups nobody can audit'], ['compliance', 'Overtime breaches surface only on payroll day']],
    valueProposition: 'Staff swap shifts in one tap, managers approve with overtime already checked.',
    aiRecommendation: 'Managers value the overtime check more than the swap itself. Test leading with compliance in the demo headline.',
    roles: ['General manager', 'Restaurant owner', 'Shift lead', 'Operations manager'],
    quotes: [
      'Our WhatsApp group has 180 messages a day. I miss the one that matters.',
      'If it catches overtime before payroll, that alone pays for it.',
      'Staff would use it if it is quicker than texting me.',
    ],
    objections: [['switching', 'We already pay for a scheduling tool'], ['price', 'Margins are thin, it has to be cheap per location']],
    assumptions: [
      { statement: 'Managers will switch away from WhatsApp for swaps', status: 'testing', evidence: '7 of 13 said yes, if staff adopt it', day: 36 },
      { statement: 'Overtime alerts are worth paying for', status: 'confirmed', evidence: '9 of 13 ranked it the top benefit', day: 34 },
      { statement: 'Owners, not managers, approve the purchase', status: 'untested', evidence: '', day: null },
    ],
    plan: {
      icpDay: 9, icpScores: [[9, 72, 'First draft']], demoDay: 24, visitors: 140, signups: 18, verifiedSignups: 11,
      interviewsByWeek: [1, 2, 3, 2, 3, 2], mix: { platform: 5, customer: 1, founder: 3 }, strength: 0.65,
      survey: { responses: 14, pct: 36, day: 37 },
      lastActivityDay: 38, tasksDone: 10,
    },
  },
  {
    id: 'f03', cohortId: 'fall-2026', name: 'Priya Raman', startup: 'Clearlease',
    oneLiner: 'Lease abstracts in minutes for small property managers.',
    industry: 'PropTech', model: 'B2B', country: 'India', mentor: 'Arun Patel',
    segment: 'Property managers handling 20–200 commercial leases',
    pains: [['manual_work', 'Abstracting one lease takes 2–3 hours'], ['compliance', 'Missed break clauses and rent reviews cost money'], ['visibility', 'Key dates live in personal calendars']],
    valueProposition: 'Upload a lease, get the dates and obligations that matter, with reminders before they bite.',
    aiRecommendation: 'Interest is strongest where one person manages 50+ leases. The demo could show a portfolio calendar first.',
    roles: ['Property manager', 'Asset manager', 'Office manager', 'Paralegal'],
    quotes: [
      'We missed a rent review last year. That was a five-figure mistake.',
      'I would trust it if I could see the clause it pulled the date from.',
      'Two hours per lease, and I have forty renewals coming.',
    ],
    objections: [['trust', 'Needs to show the source clause for every date'], ['budget_owner', 'Purchases go through the landlord']],
    assumptions: [
      { statement: 'Managers trust AI-extracted dates if the clause is shown', status: 'confirmed', evidence: '8 of 12 said source clauses make it usable', day: 33 },
      { statement: 'Landlords will pay rather than managers', status: 'testing', evidence: 'Split: 5 landlord-paid, 4 manager-paid', day: 36 },
      { statement: 'Residential managers have the same pain', status: 'untested', evidence: '', day: null },
    ],
    plan: {
      icpDay: 8, icpScores: [[8, 69, 'First draft']], demoDay: 32, visitors: 96, signups: 14, verifiedSignups: 9,
      interviewsByWeek: [1, 2, 2, 3, 2, 2], mix: { platform: 4, customer: 1, founder: 3 }, strength: 0.6,
      lastActivityDay: 37, tasksDone: 9,
    },
  },
  {
    id: 'f04', cohortId: 'fall-2026', name: 'Jonah Whitfield', startup: 'Fieldnote',
    oneLiner: 'Voice notes that update the CRM for field sales reps.',
    industry: 'Sales software', model: 'B2B', country: 'United States', mentor: null,
    segment: 'Sales teams',
    pains: [['manual_work', 'Reps update the CRM late or not at all'], ['visibility', 'Managers cannot see pipeline from the field'], ['time', 'Admin eats selling time']],
    valueProposition: 'Reps talk after each visit; the CRM updates itself.',
    aiRecommendation: 'The segment "Sales teams" is broad. Interviews so far are with founders, not buyers. Consider narrowing to one industry with field reps (e.g. medical devices) and booking 8 buyer conversations.',
    roles: ['Startup founder (peer)', 'Account executive'],
    quotes: [
      'I would probably use it, but I am not the one who buys tools.',
      'Our reps already have a voice app. The CRM part is the hard bit.',
    ],
    objections: [['budget_owner', 'The rep is not the buyer'], ['integration', 'Has to work with our CRM exactly']],
    assumptions: [
      { statement: 'Field sales managers will pay per seat', status: 'untested', evidence: 'No conversation with a manager yet', day: null },
      { statement: 'Reps will record a note after every visit', status: 'untested', evidence: '', day: null },
      { statement: 'CRM accuracy is a top-3 problem for sales leaders', status: 'untested', evidence: '', day: null },
    ],
    plan: {
      icpDay: 13, icpScores: [[13, 54, 'First draft (broad segment)']], demoDay: 31, visitors: 37, signups: 0, verifiedSignups: 0,
      interviewsByWeek: [0, 0, 1, 1, 0, 0], mix: { founder: 1 }, strength: 0.25,
      lastActivityDay: 30, blockers: { 5: "Can't get meetings with sales managers" }, tasksDone: 5,
    },
  },
  {
    id: 'f05', cohortId: 'fall-2026', name: 'Sofía Márquez', startup: 'Bloomcart',
    oneLiner: 'Wholesale ordering for independent florists.',
    industry: 'Retail & Marketplaces', model: 'Marketplace', country: 'Spain', mentor: 'Sarah Lindgren',
    segment: 'Independent florists ordering from 3+ growers each week',
    previousSegments: [{ day: 0, segment: 'Consumers sending flowers as gifts' }],
    pains: [['manual_work', 'Florists phone 3–5 growers every Monday'], ['cost', 'No price comparison across growers'], ['time', 'Ordering takes half a day per week']],
    valueProposition: 'One weekly order across all your growers, with prices side by side.',
    aiRecommendation: 'The pivot from consumers to florists is supported by interview evidence. Next: confirm growers will list stock (supply side).',
    roles: ['Florist owner', 'Florist owner', 'Wedding florist', 'Flower grower'],
    quotes: [
      'Monday mornings are just phone calls. I would love that time back.',
      'I never know if I am getting a fair price on roses.',
      'As a grower I would list if it brings me five new shops.',
    ],
    objections: [['trust', 'Growers worry about price transparency'], ['switching', 'Relationships with growers are personal']],
    assumptions: [
      { statement: 'Consumers will pay a premium for local flowers', status: 'rejected', evidence: 'Survey of 40 consumers: 12% would pay more', day: 24 },
      { statement: 'Florists want one place to order from many growers', status: 'confirmed', evidence: '11 of 12 florists said yes', day: 35 },
      { statement: 'Growers will list stock on a marketplace', status: 'testing', evidence: '3 of 4 growers interested', day: 37 },
    ],
    plan: {
      icpDay: 4, icpScores: [[4, 48, 'Consumer gifting'], [27, 71, 'Re-drafted for florists after pivot']], demoDay: 31, visitors: 160, signups: 21, verifiedSignups: 15,
      interviewsByWeek: [3, 3, 2, 2, 3, 3], mix: { platform: 5, customer: 2, founder: 2 }, strength: 0.7,
      survey: { responses: 40, pct: 12, day: 22 },
      decisions: [
        { day: 24, experiment: 'Consumer survey on paying more for local flowers', result: 'Only 12% would pay a premium', decision: 'pivot', changedVariable: 'Customer: consumers → florists', rationale: 'Florists described the ordering pain unprompted in 6 interviews; consumers did not value it.' },
      ],
      positioningChanges: [{ day: 27, from: 'Local flowers, delivered', to: 'One weekly order across all your growers' }],
      lastActivityDay: 39, tasksDone: 11,
    },
  },
  {
    id: 'f06', cohortId: 'fall-2026', name: 'Hannah Kowalski', startup: 'Quillpath',
    oneLiner: 'Grant-writing assistant for small nonprofits.',
    industry: 'Nonprofit tech', model: 'B2B', country: 'Poland', mentor: 'Dana Ruiz',
    segment: 'Nonprofits with under 10 staff applying for 5+ grants a year',
    pains: [['time', 'One application takes 30–40 hours'], ['reach', 'They miss funders they never heard of'], ['manual_work', 'Reusing past answers means digging through folders']],
    valueProposition: 'Draft grant applications from your past answers, matched to funders you qualify for.',
    aiRecommendation: 'Activity is high but every interview is founder-reported and no signup is verified. Ask for one platform-logged interview or a customer action before the next milestone.',
    roles: ['Executive director', 'Development officer', 'Volunteer coordinator'],
    quotes: [
      'Every grant asks the same ten questions in a different order.',
      'We are three people. Grant writing is everyone’s second job.',
    ],
    objections: [['price', 'Small budgets; free tools exist'], ['trust', 'Funders may penalise AI-written text']],
    assumptions: [
      { statement: 'Nonprofits will pay monthly for grant drafting', status: 'untested', evidence: 'No pricing conversation logged', day: null },
      { statement: 'Reusing past answers saves over 50% of the time', status: 'testing', evidence: 'Founder estimate, not measured', day: 33 },
      { statement: 'Directors make the purchase decision', status: 'untested', evidence: '', day: null },
    ],
    plan: {
      icpDay: 7, icpScores: [[7, 66, 'First draft']], demoDay: 19, visitors: 88, signups: 12, verifiedSignups: 0,
      interviewsByWeek: [2, 2, 2, 2, 1, 0], mix: { founder: 1 }, strength: 0.45,
      lastActivityDay: 39, tasksDone: 22,
    },
  },
  {
    id: 'f07', cohortId: 'fall-2026', name: 'Kenji Mori', startup: 'Tallyroom',
    oneLiner: 'Fast inventory counts for small breweries.',
    industry: 'Food & Beverage', model: 'B2B', country: 'Japan', mentor: 'Arun Patel',
    segment: 'Craft breweries producing under 5,000 hl a year',
    pains: [['manual_work', 'Monthly counts take a full day with clipboards'], ['compliance', 'Duty returns depend on accurate stock'], ['visibility', 'Nobody knows what is in the cold room']],
    valueProposition: 'Count kegs and cans with a phone camera; duty-ready reports in one click.',
    aiRecommendation: 'No activity for over two weeks. Check whether the founder is still working on the project before the next milestone.',
    roles: ['Brewery owner', 'Head brewer', 'Taproom manager'],
    quotes: [
      'Counting day is the worst day of the month.',
      'If the duty report came out right, I would not care how the count happened.',
    ],
    objections: [['timing', 'Busy season until January'], ['integration', 'Has to export to our duty software']],
    assumptions: [
      { statement: 'Breweries will pay to save one day a month', status: 'untested', evidence: '', day: null },
      { statement: 'Phone-camera counts are accurate enough for duty', status: 'untested', evidence: '', day: null },
    ],
    plan: {
      icpDay: 10, icpScores: [[10, 61, 'First draft']], demoDay: null, visitors: 0, signups: 0, verifiedSignups: 0,
      interviewsByWeek: [1, 2, 2, 0, 0, 0], mix: { platform: 2, founder: 3 }, strength: 0.5,
      lastActivityDay: 22, missedCheckins: [4, 5], tasksDone: 6,
    },
  },
  {
    id: 'f08', cohortId: 'fall-2026', name: 'Fatima Haddad', startup: 'Carelink Home',
    oneLiner: 'Visit scheduling for home-care agencies.',
    industry: 'Health', model: 'B2B', country: 'Morocco', mentor: 'Michael Osei',
    segment: 'Home-care agencies with 20–80 caregivers',
    pains: [['staffing', 'Coordinators rebuild the rota every time a carer calls in sick'], ['compliance', 'Missed visits must be reported to the council'], ['manual_work', 'Travel time is calculated by hand']],
    valueProposition: 'Rotas that repair themselves when someone calls in sick, with travel time built in.',
    aiRecommendation: 'Strong demand signals. The missed week-5 check-in is the only gap; a short catch-up keeps the program view complete.',
    roles: ['Care coordinator', 'Agency owner', 'Registered manager'],
    quotes: [
      'When a carer calls in sick at 6am, I rebuild the whole day by hand.',
      'A missed visit is a safeguarding issue for us, not just a scheduling one.',
      'If it handled travel time properly, I would switch this month.',
    ],
    objections: [['switching', 'Rota data lives in our current care system'], ['price', 'Councils pay us late, budgets are tight']],
    assumptions: [
      { statement: 'Coordinators will trust auto-generated rotas', status: 'confirmed', evidence: '10 of 15 would use suggested rotas with approval', day: 34 },
      { statement: 'Agencies pay per carer per month', status: 'testing', evidence: '6 accepted per-carer pricing', day: 36 },
      { statement: 'Council reporting is a buying trigger', status: 'confirmed', evidence: '7 mentioned it unprompted', day: 31 },
    ],
    plan: {
      icpDay: 6, icpScores: [[6, 76, 'First draft']], demoDay: 26, visitors: 131, signups: 22, verifiedSignups: 15,
      interviewsByWeek: [2, 3, 3, 3, 2, 2], mix: { platform: 6, customer: 2, founder: 2 }, strength: 0.8,
      commitments: [[35, 'Pilot request from a 40-carer agency', 'customer']],
      lastActivityDay: 38, missedCheckins: [5], tasksDone: 12,
    },
  },
  {
    id: 'f09', cohortId: 'fall-2026', name: 'Ethan Brooks', startup: 'Gearloop',
    oneLiner: 'Peer-to-peer rental marketplace for outdoor gear.',
    industry: 'Consumer marketplaces', model: 'Marketplace', country: 'Canada', mentor: 'Sarah Lindgren',
    segment: 'Weekend hikers and campers in cities without gear storage',
    pains: [['cost', 'Buying gear for two trips a year is expensive'], ['reach', 'Owners cannot find renters they trust'], ['time', 'Pick-up and return is a hassle']],
    valueProposition: 'Rent quality gear from neighbours for the weekend, insured.',
    aiRecommendation: 'Demand from renters is clear (40 verified signups). Supply is the risk: the founder asked for retailer introductions, which a mentor could provide.',
    roles: ['Weekend camper', 'Gear owner', 'Outdoor club organiser'],
    quotes: [
      'I bought a tent for one trip. It has been in the cupboard for two years.',
      'I would rent my kayak out if someone insured it.',
    ],
    objections: [['trust', 'Worried about damage to lent gear'], ['timing', 'Seasonal: winter is quiet']],
    assumptions: [
      { statement: 'Renters will pay 15% of retail per weekend', status: 'confirmed', evidence: '22 of 40 signups chose the paid waitlist tier', day: 33 },
      { statement: 'Owners will list gear if insured', status: 'testing', evidence: '4 of 6 owners said yes', day: 36 },
      { statement: 'Outdoor retailers will partner for supply', status: 'untested', evidence: '', day: null },
    ],
    plan: {
      icpDay: 11, icpScores: [[11, 64, 'First draft']], demoDay: 33, visitors: 410, signups: 57, verifiedSignups: 40,
      interviewsByWeek: [1, 2, 3, 2, 2, 1], mix: { platform: 4, customer: 3, founder: 2 }, strength: 0.65,
      lastActivityDay: 37, help: { 5: 'Need intros to outdoor retailers for supply partnerships' }, tasksDone: 9,
    },
  },
  {
    id: 'f10', cohortId: 'fall-2026', name: 'Mei Lin', startup: 'Patchwork Learn',
    oneLiner: 'Ten-minute lessons for bilingual kids.',
    industry: 'EdTech', model: 'B2C', country: 'Singapore', mentor: 'Dana Ruiz',
    segment: 'Parents raising bilingual children aged 5–9',
    pains: [['time', 'Weekend language classes clash with everything'], ['visibility', 'Parents cannot see progress in the second language'], ['cost', 'Private tutors are expensive']],
    valueProposition: 'Daily ten-minute lessons in the family’s second language, with a progress view for parents.',
    aiRecommendation: 'Survey results (36% very disappointed) are close to the 40% benchmark. Interviews suggest the parent progress view is the hook.',
    roles: ['Parent', 'Parent', 'Heritage-language teacher'],
    quotes: [
      'My son answers in English every time. I need something he will actually do.',
      'Ten minutes is realistic. An hour on Saturday is not.',
      'I would pay if I could see what he learned this week.',
    ],
    objections: [['price', 'Free apps exist'], ['timing', 'Screen-time limits at home']],
    assumptions: [
      { statement: 'Parents pay monthly for daily short lessons', status: 'testing', evidence: '18 chose the paid tier on the waitlist', day: 35 },
      { statement: 'The parent progress view drives retention', status: 'confirmed', evidence: 'Top benefit in 9 of 14 interviews', day: 34 },
    ],
    plan: {
      icpDay: 9, icpScores: [[9, 70, 'First draft']], demoDay: 27, visitors: 380, signups: 64, verifiedSignups: 48,
      interviewsByWeek: [2, 2, 3, 2, 3, 2], mix: { platform: 4, customer: 3, founder: 2 }, strength: 0.65,
      survey: { responses: 21, pct: 36, day: 37 },
      lastActivityDay: 39, tasksDone: 11,
    },
  },
  {
    id: 'f11', cohortId: 'fall-2026', name: 'Rafael Costa', startup: 'Voltcrate',
    oneLiner: 'Battery-swap lockers for e-bike couriers.',
    industry: 'Mobility', model: 'B2B2C', country: 'Brazil', mentor: 'Arun Patel',
    segment: 'Delivery platforms with 200+ e-bike couriers per city',
    pains: [['time', 'Couriers lose 40 minutes a shift charging'], ['cost', 'Battery theft and degradation'], ['staffing', 'Couriers drop out on long shifts']],
    valueProposition: 'Swap a battery in 30 seconds at lockers along delivery routes.',
    aiRecommendation: 'Two verified commitments from fleet operators. The open question is unit economics per locker.',
    roles: ['Fleet operations lead', 'Courier', 'City partnerships manager'],
    quotes: [
      'Our couriers lose the last hour of the shift to charging.',
      'If you put lockers near our three hubs, we would pilot it.',
    ],
    objections: [['price', 'Who pays: platform or courier?'], ['integration', 'Needs battery models we already use']],
    assumptions: [
      { statement: 'Platforms will pay per swap for their couriers', status: 'confirmed', evidence: 'Letters of intent from 2 operators', day: 36 },
      { statement: 'Couriers will pay out of pocket', status: 'rejected', evidence: '0 of 7 couriers would pay', day: 30 },
    ],
    plan: {
      icpDay: 7, icpScores: [[7, 74, 'First draft']], demoDay: 33, visitors: 74, signups: 9, verifiedSignups: 7,
      interviewsByWeek: [1, 2, 2, 3, 2, 2], mix: { platform: 5, customer: 2, founder: 2 }, strength: 0.7,
      commitments: [[34, 'Letter of intent: courier platform (São Paulo)', 'customer'], [36, 'Letter of intent: grocery delivery fleet', 'customer']],
      lastActivityDay: 36, tasksDone: 10,
    },
  },
  {
    id: 'f12', cohortId: 'fall-2026', name: 'Zara Ahmed', startup: 'Paperlight',
    oneLiner: 'Compliance checklists for dental clinics.',
    industry: 'Health', model: 'B2B', country: 'Ireland', mentor: 'Michael Osei',
    segment: 'Independent dental clinics with 2–6 chairs',
    pains: [['compliance', 'Inspections need records clinics cannot find'], ['manual_work', 'Sterilisation logs are kept on paper'], ['time', 'Practice managers do compliance after hours']],
    valueProposition: 'Every inspection record in one place, filled in as the work happens.',
    aiRecommendation: 'PMF score 71 puts this in "narrow". Interviews point to sterilisation logs as the entry product.',
    roles: ['Practice manager', 'Dentist-owner', 'Dental nurse'],
    quotes: [
      'Inspection week is panic week. Everything is in a different binder.',
      'The sterilisation log alone would be worth it.',
      'We tried a big compliance suite. Too much, nobody used it.',
    ],
    objections: [['switching', 'Already bought a large compliance suite'], ['price', 'Has to be cheaper than the suite']],
    assumptions: [
      { statement: 'Clinics want a narrow tool over a full suite', status: 'confirmed', evidence: '12 of 17 preferred a single-purpose tool', day: 36 },
      { statement: 'Practice managers are the buyers', status: 'confirmed', evidence: 'Buyer in 11 of 14 clinics', day: 34 },
      { statement: 'Clinics pay annually', status: 'testing', evidence: '', day: 37 },
    ],
    plan: {
      icpDay: 5, icpScores: [[5, 79, 'First draft']], demoDay: 20, visitors: 120, signups: 19, verifiedSignups: 16,
      interviewsByWeek: [2, 3, 3, 3, 3, 3], mix: { platform: 6, customer: 1, founder: 2 }, strength: 0.72,
      survey: { responses: 17, pct: 41, day: 37 },
      pmf: { score: 71, demand: 76, differentiation: 64, timing: 74, executionRisk: 70, day: 38 },
      decisions: [{ day: 38, experiment: 'Demo: full compliance vs sterilisation-log entry', result: 'Entry product converted 2.4× better', decision: 'narrow', changedVariable: 'Product scope', rationale: 'Lead with sterilisation logs, expand after adoption.' }],
      lastActivityDay: 39, tasksDone: 12,
    },
  },
];

/** Spring 2026, completed. Slower start than Fall (fewer interviews by week 6). */
const spring = (
  id: string, name: string, startup: string, oneLiner: string, industry: string, model: BusinessModel, country: string, mentor: string,
  segment: string, pains: [string, string][], quotes: string[], objections: [string, string][],
  icpDay: number, icpScore: number, demoDay: number | null, interviewsByWeek: number[], strength: number,
  pmf: FounderPlan['pmf'], decision: PmfDecision, rationale: string, signups: number, verifiedSignups: number,
): FounderSeed => ({
  id, cohortId: 'spring-2026', name, startup, oneLiner, industry, model, country, mentor, segment, pains,
  valueProposition: oneLiner, aiRecommendation: 'Program complete. See the final decision and the evidence behind it.',
  roles: ['Buyer', 'User', 'Decision maker'], quotes, objections,
  assumptions: [
    { statement: `${segment} will pay for this`, status: decision === 'build' || decision === 'narrow' ? 'confirmed' : 'rejected', evidence: `Final decision: ${decision}`, day: 80 },
    { statement: 'The problem is frequent enough to matter', status: strength > 0.5 ? 'confirmed' : 'rejected', evidence: 'From interviews', day: 60 },
  ],
  plan: {
    icpDay, icpScores: [[icpDay, icpScore, 'First draft']], demoDay, visitors: signups * 6, signups, verifiedSignups,
    interviewsByWeek, mix: { platform: 4, customer: 2, founder: 3 }, strength,
    survey: { responses: Math.round(10 + strength * 30), pct: Math.round(15 + strength * 35), day: 70 },
    pmf,
    decisions: [{ day: pmf ? pmf.day + 4 : 80, experiment: 'End-of-program validation review', result: `PMF score ${pmf?.score ?? '—'}`, decision, changedVariable: decision === 'pivot' ? 'Customer segment' : null, rationale }],
    lastActivityDay: 84, tasksDone: 14,
  },
});

const SPRING: FounderSeed[] = [
  spring('s01', 'Noah Petersen', 'Crumbly', 'Wholesale ordering for bakeries supplying cafés.', 'Food & Beverage', 'B2B', 'Denmark', 'Dana Ruiz',
    'Bakeries supplying 10+ cafés', [['manual_work', 'Orders arrive by text at 5am'], ['cash_flow', 'Invoices chased by hand']], ['Orders come in at 5am by text. Half are wrong.'], [['price', 'Thin margins']],
    16, 77, 40, [0, 1, 1, 2, 1, 2, 3, 3, 3, 2, 2, 2], 0.85, { score: 81, demand: 85, differentiation: 74, timing: 82, executionRisk: 70, day: 76 }, 'build', 'Verified orders from 3 bakeries during the pilot.', 34, 26),
  spring('s02', 'Aisha Bello', 'Tutorly Match', 'Matching tutors to students by learning style.', 'EdTech', 'B2C', 'Nigeria', 'Sarah Lindgren',
    'Parents of secondary students', [['cost', 'Tutors are expensive'], ['visibility', 'Hard to judge tutor quality']], ['I have tried four tutors this year.'], [['trust', 'Need reviews first']],
    19, 66, 47, [1, 1, 1, 1, 2, 1, 2, 2, 2, 2, 1, 1], 0.6, { score: 66, demand: 70, differentiation: 58, timing: 68, executionRisk: 66, day: 74 }, 'narrow', 'Focus on exam-year students where urgency is highest.', 48, 30),
  spring('s03', 'Mateo Silva', 'Harborpay', 'Invoice financing for fishing co-ops.', 'Fintech', 'B2B', 'Chile', 'Michael Osei',
    'Fishing co-operatives', [['cash_flow', 'Buyers pay in 60–90 days'], ['manual_work', 'Paper invoices']], ['We wait three months to be paid.'], [['trust', 'Banks have let us down']],
    21, 58, 52, [0, 1, 1, 1, 1, 2, 2, 2, 1, 2, 1, 1], 0.45, { score: 52, demand: 60, differentiation: 48, timing: 55, executionRisk: 45, day: 72 }, 'pivot', 'Co-ops want faster buyer payments, not financing. Pivot to buyer-side payment terms.', 9, 4),
  spring('s04', 'Grace Kim', 'Stitchbox', 'Monthly sewing pattern subscriptions.', 'Consumer', 'B2C', 'South Korea', 'Dana Ruiz',
    'Hobby sewers', [['cost', 'Patterns are expensive'], ['time', 'Finding patterns takes ages']], ['I buy one pattern a year.'], [['price', 'Free patterns online']],
    14, 49, 38, [1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1], 0.2, { score: 34, demand: 30, differentiation: 40, timing: 38, executionRisk: 35, day: 70 }, 'stop', 'Low frequency of need; free alternatives satisfy most sewers.', 22, 8),
  spring('s05', 'Omar Shah', 'Lotline', 'Parking analytics for shopping centres.', 'PropTech', 'B2B', 'United Arab Emirates', 'Arun Patel',
    'Shopping-centre operators', [['visibility', 'No data on parking turnover'], ['cost', 'Sensors are expensive']], ['We guess how busy we are.'], [['budget_owner', 'Operator vs landlord']],
    18, 63, 50, [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 1, 1], 0.55, { score: 63, demand: 66, differentiation: 60, timing: 62, executionRisk: 60, day: 75 }, 'narrow', 'Narrow to centres with paid parking, where data maps to revenue.', 6, 4),
  spring('s06', 'Elena Novak', 'Greenfold', 'Reusable packaging for meal-kit companies.', 'Sustainability', 'B2B', 'Czech Republic', 'Sarah Lindgren',
    'Meal-kit companies shipping 5,000+ boxes a week', [['cost', 'Packaging is 8% of cost'], ['compliance', 'New packaging waste rules']], ['Our packaging bill keeps rising.'], [['integration', 'Return logistics']],
    12, 82, 33, [1, 1, 2, 1, 2, 2, 3, 2, 2, 2, 2, 2], 0.85, { score: 79, demand: 82, differentiation: 76, timing: 84, executionRisk: 66, day: 77 }, 'build', 'Two meal-kit companies committed to a paid trial.', 12, 10),
  spring('s07', 'Samuel Adeyemi', 'Clinicqueue', 'Walk-in queue management for clinics.', 'Health', 'B2B', 'Ghana', 'Michael Osei',
    'Walk-in clinics with 50+ patients a day', [['staffing', 'Reception is overwhelmed'], ['visibility', 'Patients do not know wait times']], ['Patients wait three hours with no update.'], [['price', 'Public clinics have no budget']],
    15, 74, 41, [1, 1, 1, 2, 1, 2, 2, 3, 2, 2, 2, 2], 0.8, { score: 77, demand: 80, differentiation: 70, timing: 78, executionRisk: 72, day: 78 }, 'build', 'Private clinics paid for a 3-month pilot.', 18, 14),
  spring('s08', 'Lena Fischer', 'Draftboard', 'Structured hiring scorecards for agencies.', 'HR tech', 'B2B', 'Germany', 'Arun Patel',
    'Creative agencies hiring 10+ people a year', [['manual_work', 'Interview notes scattered'], ['visibility', 'No comparison across candidates']], ['Every interviewer uses their own notes.'], [['switching', 'ATS already has scorecards']],
    17, 61, 48, [0, 1, 1, 1, 2, 1, 2, 2, 1, 2, 1, 1], 0.5, { score: 61, demand: 62, differentiation: 55, timing: 64, executionRisk: 62, day: 74 }, 'narrow', 'Narrow to agencies without an ATS.', 15, 9),
  spring('s09', 'Diego Herrera', 'Pawpost', 'Appointment reminders for vet practices.', 'Pet care', 'B2B', 'Mexico', 'Dana Ruiz',
    'Independent vet practices', [['manual_work', 'Reminders by phone'], ['cash_flow', 'No-shows cost revenue']], ['No-shows are our biggest leak.'], [['integration', 'Practice software lock-in']],
    20, 57, 54, [0, 0, 1, 1, 1, 1, 2, 1, 2, 1, 1, 1], 0.4, { score: 48, demand: 55, differentiation: 40, timing: 50, executionRisk: 48, day: 73 }, 'pivot', 'Practice software already sends reminders. Pivot to vaccination recall campaigns.', 7, 3),
  spring('s10', 'Hana Sato', 'Roomtune', 'Acoustic panel rental for open offices.', 'Workplace', 'B2B', 'Japan', 'Sarah Lindgren',
    'Office managers in open-plan offices', [['time', 'Noise complaints'], ['cost', 'Panels are expensive to buy']], ['People wear headphones all day.'], [['budget_owner', 'Facilities budget is frozen']],
    16, 52, 45, [1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1], 0.25, { score: 38, demand: 36, differentiation: 45, timing: 32, executionRisk: 40, day: 71 }, 'stop', 'Return-to-office uncertainty; buyers deferred all spend.', 5, 2),
];

/** Winter 2027: onboarding. Only pre-program work so far. */
const winter = (id: string, name: string, startup: string, oneLiner: string, industry: string, model: BusinessModel, country: string, segment: string, icpPre: number | null): FounderSeed => ({
  id, cohortId: 'winter-2027', name, startup, oneLiner, industry, model, country, mentor: null, segment,
  pains: [['manual_work', 'To be explored in week 1']], valueProposition: oneLiner,
  aiRecommendation: 'Program not started. Pre-work only.', roles: ['Buyer'], quotes: [], objections: [],
  assumptions: [{ statement: `${segment} has this problem weekly`, status: 'untested', evidence: '', day: null }],
  plan: {
    icpDay: icpPre, icpScores: icpPre === null ? [] : [[icpPre, 58 + (id.charCodeAt(2) % 3) * 6, 'Pre-program draft']], demoDay: null, visitors: 0, signups: 0, verifiedSignups: 0,
    interviewsByWeek: [], mix: { founder: 1 }, strength: 0.5, lastActivityDay: icpPre, tasksDone: icpPre === null ? 0 : 2,
  },
});

const WINTER: FounderSeed[] = [
  winter('w01', 'Tariq Mansour', 'Shelfsense', 'Shelf audits for independent grocers.', 'Retail', 'B2B', 'Jordan', 'Independent grocers', -6),
  winter('w02', 'Chloe Martin', 'Lingo Loop', 'Language exchange for international nurses.', 'Health & EdTech', 'B2C', 'France', 'International nurses', -3),
  winter('w03', 'Arjun Mehta', 'Fleetfix', 'Maintenance logs for van fleets.', 'Logistics', 'B2B', 'India', 'Fleets of 10–50 vans', null),
  winter('w04', 'Nora Lindqvist', 'Coldtrace', 'Temperature monitoring for small food producers.', 'Food & Beverage', 'B2B', 'Sweden', 'Small food producers', -9),
  winter('w05', 'Kwame Asante', 'Harvestline', 'Pick-up scheduling for farm co-ops.', 'AgTech', 'B2B', 'Ghana', 'Farm co-operatives', null),
  winter('w06', 'Julia Weber', 'Studiokey', 'Booking and kiln slots for pottery studios.', 'Creative studios', 'B2B', 'Austria', 'Pottery studios', null),
];

export const FOUNDER_SEEDS: FounderSeed[] = [...FALL, ...SPRING, ...WINTER];
