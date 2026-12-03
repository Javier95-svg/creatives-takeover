import type {
  CheckIn, Cohort, DemoDataset, Founder, Interview, Provenance, Stage, Task, TimelineEvent,
} from '../model/types.ts';
import { COHORTS, DEMO_TODAY, FOUNDER_SEEDS, ORGANIZATION, PAIN_LABELS, type FounderSeed } from './fixtures.ts';

/**
 * Builds the Cohort Analytica demo dataset from the fixtures. Deterministic:
 * a seeded generator means every load, test and screenshot sees the same data.
 */

/** mulberry32: small, fast, seedable. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (text: string) => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

const TASKS: { label: string; stage: Stage }[] = [
  { label: 'Write a one-sentence problem statement', stage: 'identity' },
  { label: 'Build the ICP draft in ICP Builder', stage: 'identity' },
  { label: 'Interview 3 people about the problem', stage: 'identity' },
  { label: 'List 20 people who match the ICP', stage: 'identity' },
  { label: 'Rank the top three pains', stage: 'identity' },
  { label: 'Write the value proposition', stage: 'identity' },
  { label: 'Map the current alternatives', stage: 'identity' },
  { label: 'Choose the first assumption to test', stage: 'identity' },
  { label: 'Write the demo brief', stage: 'prototype' },
  { label: 'Draft the landing headline', stage: 'prototype' },
  { label: 'Publish the demo page in Demo Studio', stage: 'prototype' },
  { label: 'Write the interview script', stage: 'validation' },
  { label: 'Book 8 customer interviews', stage: 'validation' },
  { label: 'Share the demo with 10 target customers', stage: 'prototype' },
  { label: 'Log interviews in PMF Lab', stage: 'validation' },
  { label: 'Tag pains in interview notes', stage: 'validation' },
  { label: 'Review visitor objections', stage: 'prototype' },
  { label: 'Collect 10 signups', stage: 'prototype' },
  { label: 'A/B test the headline', stage: 'prototype' },
  { label: 'Add pricing to the demo', stage: 'prototype' },
  { label: 'Share weekly learning in Rooms', stage: 'validation' },
  { label: 'Send the Sean Ellis survey', stage: 'validation' },
  { label: 'Run one market experiment', stage: 'validation' },
  { label: 'Request a customer commitment', stage: 'validation' },
  { label: 'Run the PMF Lab analysis', stage: 'validation' },
  { label: 'Record a build / narrow / pivot decision', stage: 'validation' },
];

function pickProvenance(mix: Partial<Record<Provenance, number>>, r: number): Provenance {
  const entries = Object.entries(mix) as [Provenance, number][];
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let cursor = r * total;
  for (const [provenance, weight] of entries) {
    cursor -= weight;
    if (cursor <= 0) return provenance;
  }
  return entries[entries.length - 1][0];
}

function buildInterviews(seed: FounderSeed, cohort: Omit<Cohort, 'founderIds'>, rng: () => number): Interview[] {
  const { plan } = seed;
  const interviews: Interview[] = [];
  const topProvenance = (Object.entries(plan.mix) as [Provenance, number][]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'founder';
  plan.interviewsByWeek.forEach((count, weekIndex) => {
    for (let n = 0; n < count; n += 1) {
      const index = interviews.length;
      const day = Math.min(cohort.todayDay, weekIndex * 7 + 1 + Math.floor(rng() * 7));
      const pivotDay = plan.decisions?.find((d) => d.decision === 'pivot')?.day ?? 0;
      const earlierSegment = day < pivotDay ? seed.previousSegments?.[0] : undefined;
      const interest = Math.max(1, Math.min(5, Math.round(1 + plan.strength * 4 + (rng() - 0.5) * 1.6 - (earlierSegment ? 1.5 : 0))));
      const intentRoll = rng();
      const buyingIntent: Interview['buyingIntent'] = interest >= 5 && intentRoll < 0.7 ? 'high' : interest >= 4 ? 'medium' : interest >= 3 ? 'low' : 'none';
      const pain = seed.pains[index % seed.pains.length];
      const objection = seed.objections.length && rng() < 0.45 ? seed.objections[index % seed.objections.length][0] : null;
      interviews.push({
        id: `${seed.id}-i${index + 1}`,
        day,
        intervieweeRole: seed.roles[index % seed.roles.length],
        segment: earlierSegment?.segment ?? seed.segment,
        painTag: pain[0],
        quote: seed.quotes.length ? seed.quotes[index % seed.quotes.length] : pain[1],
        interest,
        buyingIntent,
        askedAboutPrice: rng() < 0.25 + plan.strength * 0.4,
        offeredToPay: interest >= 4 && rng() < plan.strength * 0.4,
        objectionTag: objection,
        provenance: index === 0 ? topProvenance : pickProvenance(plan.mix, rng()),
      });
    }
  });
  return interviews.sort((a, b) => a.day - b.day);
}

function completedWeeks(cohort: Omit<Cohort, 'founderIds'>) {
  if (cohort.status === 'upcoming') return 0;
  if (cohort.status === 'completed') return cohort.weeks;
  return Math.floor((cohort.todayDay - 1) / 7);
}

function buildCheckins(seed: FounderSeed, cohort: Omit<Cohort, 'founderIds'>, interviews: Interview[]): CheckIn[] {
  const { plan } = seed;
  const checkins: CheckIn[] = [];
  for (let week = 1; week <= completedWeeks(cohort); week += 1) {
    if (plan.missedCheckins?.includes(week)) continue;
    if (plan.lastActivityDay !== null && plan.lastActivityDay < (week - 1) * 7) continue;
    const thisWeek = interviews.filter((interview) => interview.day > (week - 1) * 7 && interview.day <= week * 7).length;
    const wins = [
      thisWeek ? `${thisWeek} customer interview${thisWeek === 1 ? '' : 's'}` : '',
      plan.icpDay !== null && plan.icpDay > (week - 1) * 7 && plan.icpDay <= week * 7 ? 'ICP draft ready' : '',
      plan.demoDay !== null && plan.demoDay > (week - 1) * 7 && plan.demoDay <= week * 7 ? 'Demo page published' : '',
    ].filter(Boolean).join('; ');
    checkins.push({
      week,
      wins: wins || 'Worked on the plan for next week',
      blockers: plan.blockers?.[week] ?? '',
      nextGoals: week < 3 ? 'Finish the ICP and book interviews' : week < 6 ? 'More buyer interviews; share the demo' : 'Run the analysis and decide',
      helpNeeded: plan.help?.[week] ?? '',
    });
  }
  return checkins;
}

function buildTasks(seed: FounderSeed): Task[] {
  const { plan } = seed;
  const last = Math.max(1, plan.lastActivityDay ?? 1);
  return TASKS.map((task, index) => {
    const done = index < plan.tasksDone;
    return {
      id: `${seed.id}-t${index + 1}`,
      label: task.label,
      stage: task.stage,
      done,
      doneDay: done ? Math.max(1, Math.round(((index + 1) / Math.max(1, plan.tasksDone)) * last)) : null,
    };
  });
}

function buildTimeline(seed: FounderSeed, interviews: Interview[], checkins: CheckIn[]): TimelineEvent[] {
  const { plan } = seed;
  const events: TimelineEvent[] = [];
  const add = (day: number, stage: TimelineEvent['stage'], title: string, detail: string, provenance: Provenance) =>
    events.push({ id: `${seed.id}-e${events.length + 1}`, day, stage, title, detail, provenance });

  if (seed.cohortId !== 'winter-2027') add(0, 'program', 'Joined the cohort', 'Agreed to share progress with the program', 'platform');
  plan.icpScores.forEach(([day, score, note], index) =>
    add(day, 'identity', index === 0 ? 'ICP draft ready' : 'ICP draft revised', `Viability ${score}/100. ${note}`, 'platform'));
  seed.previousSegments?.forEach((previous) =>
    add(plan.decisions?.find((d) => d.decision === 'pivot')?.day ?? previous.day, 'identity', 'Target segment changed', `${previous.segment} → ${seed.segment}`, 'founder'));
  if (plan.demoDay !== null) add(plan.demoDay, 'prototype', 'Demo page published', `${plan.visitors} visitors and ${plan.signups} signups so far`, 'platform');
  plan.positioningChanges?.forEach((change) => add(change.day, 'prototype', 'Positioning changed', `"${change.from}" → "${change.to}"`, 'founder'));
  interviews.forEach((interview, index) => {
    if ((index + 1) % 5 === 0) add(interview.day, 'validation', `${index + 1} interviews logged`, `Latest: ${interview.intervieweeRole}, ${PAIN_LABELS[interview.painTag] ?? interview.painTag}`, interview.provenance);
  });
  if (plan.survey) add(plan.survey.day, 'validation', 'Sean Ellis survey closed', `${plan.survey.responses} responses, ${plan.survey.pct}% "very disappointed"`, 'customer');
  if (plan.pmf) add(plan.pmf.day, 'validation', 'PMF Lab analysis', `Score ${plan.pmf.score}/100`, 'ai');
  plan.commitments?.forEach(([day, label, provenance]) => add(day, 'validation', 'Customer commitment', label, provenance));
  plan.decisions?.forEach((decision) =>
    add(decision.day, 'validation', `Decision: ${decision.decision}`, `${decision.experiment}: ${decision.result}`, 'founder'));
  seed.assumptions.forEach((assumption) => {
    if (assumption.day !== null && (assumption.status === 'confirmed' || assumption.status === 'rejected')) {
      add(assumption.day, 'validation', `Assumption ${assumption.status}`, assumption.statement, 'founder');
    }
  });
  checkins.forEach((checkin) => {
    if (checkin.blockers) add(checkin.week * 7, 'program', 'Reported a blocker', checkin.blockers, 'founder');
    if (checkin.helpNeeded) add(checkin.week * 7, 'program', 'Asked for help', checkin.helpNeeded, 'founder');
  });
  return events.sort((a, b) => b.day - a.day);
}

export function buildFounder(seed: FounderSeed, cohort: Omit<Cohort, 'founderIds'>): Founder {
  const rng = seededRandom(hash(seed.id));
  const { plan } = seed;
  const interviews = buildInterviews(seed, cohort, rng);
  const checkins = buildCheckins(seed, cohort, interviews);
  const icpScores = plan.icpScores;
  return {
    id: seed.id,
    cohortId: seed.cohortId,
    name: seed.name,
    startup: seed.startup,
    oneLiner: seed.oneLiner,
    industry: seed.industry,
    model: seed.model,
    country: seed.country,
    mentor: seed.mentor,
    lastActivityDay: plan.lastActivityDay,
    icp: {
      ready: plan.icpDay !== null && plan.icpDay <= Math.max(0, cohort.todayDay),
      readyDay: plan.icpDay,
      score: icpScores.length ? icpScores[icpScores.length - 1][1] : null,
      history: icpScores.map(([day, score, note]) => ({ day, score, note })),
      segment: seed.segment,
      previousSegments: seed.previousSegments ?? [],
      pains: seed.pains.map(([tag, text], index) => ({ tag, text, rank: index + 1 })),
      valueProposition: seed.valueProposition,
      aiRecommendation: seed.aiRecommendation,
    },
    demo: {
      published: plan.demoDay !== null,
      publishedDay: plan.demoDay,
      visitors: plan.visitors,
      signups: plan.signups,
      verifiedSignups: plan.verifiedSignups,
      responses: seed.objections.map(([tag, text], index) => ({ quote: text, objectionTag: tag, provenance: index % 2 === 0 ? 'customer' : 'platform' })),
      positioningChanges: plan.positioningChanges ?? [],
    },
    interviews,
    survey: plan.survey ? { responses: plan.survey.responses, veryDisappointedPct: plan.survey.pct, day: plan.survey.day } : null,
    pmf: plan.pmf ? { score: plan.pmf.score, demand: plan.pmf.demand, differentiation: plan.pmf.differentiation, timing: plan.pmf.timing, executionRisk: plan.pmf.executionRisk, analysedDay: plan.pmf.day } : null,
    commitments: (plan.commitments ?? []).map(([day, label, provenance]) => ({ day, label, provenance })),
    assumptions: seed.assumptions.map((assumption, index) => ({ id: `${seed.id}-a${index + 1}`, statement: assumption.statement, status: assumption.status, evidence: assumption.evidence, updatedDay: assumption.day })),
    decisions: (plan.decisions ?? []).map((decision, index) => ({ id: `${seed.id}-d${index + 1}`, ...decision })),
    tasks: buildTasks(seed),
    checkins,
    timeline: buildTimeline(seed, interviews, checkins),
  };
}

export function buildDemoDataset(): DemoDataset {
  const cohorts: Cohort[] = COHORTS.map((cohort) => ({
    ...cohort,
    founderIds: FOUNDER_SEEDS.filter((seed) => seed.cohortId === cohort.id).map((seed) => seed.id),
  }));
  const founders = FOUNDER_SEEDS.map((seed) => buildFounder(seed, cohorts.find((cohort) => cohort.id === seed.cohortId)!));
  return { organization: ORGANIZATION, cohorts, founders, today: DEMO_TODAY };
}
