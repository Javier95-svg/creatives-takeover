import { countPmfSignals, getPmfDecision, PMF_SIGNAL_THRESHOLDS } from '../../../lib/pmfConfidence.ts';
import { VIABILITY_THRESHOLDS } from '../../../lib/icpViabilityScore.ts';
import type { Cohort, Founder, Milestone, PmfDecision, Provenance, Stage } from './types.ts';

/**
 * KPI definitions for Cohort Analytica. Pure functions: the same numbers feed
 * the dashboard, the reports and the tests. Thresholds come from the product
 * (PMF Lab signal weights and decision bands, ICP viability bands), never
 * invented for the dashboard.
 */

export const DAY_MS = 86_400_000;

export const weekOfDay = (day: number) => Math.max(1, Math.ceil(day / 7));

/** The program week "today" falls in: 0 before start, `weeks` once completed. */
export function currentWeek(cohort: Cohort): number {
  if (cohort.status === 'upcoming') return 0;
  if (cohort.status === 'completed') return cohort.weeks;
  return Math.min(cohort.weeks, weekOfDay(cohort.todayDay));
}

export function dateOfDay(cohort: Cohort, day: number): Date {
  return new Date(Date.parse(`${cohort.startDate}T00:00:00Z`) + (day - 1) * DAY_MS);
}

export const formatDay = (cohort: Cohort, day: number) =>
  dateOfDay(cohort, day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const daysSinceActivity = (founder: Founder, cohort: Cohort): number | null =>
  founder.lastActivityDay === null ? null : Math.max(0, cohort.todayDay - founder.lastActivityDay);

export const interviewsUpTo = (founder: Founder, day: number) => founder.interviews.filter((interview) => interview.day <= day);

export const isVerified = (provenance: Provenance) => provenance === 'platform' || provenance === 'customer';

/** Weighted PMF signals as PMF Lab counts them: interview 1, survey 0.75, demo 0.75 (max 10 demo). */
export function signalsFor(founder: Founder, upToDay = Number.POSITIVE_INFINITY): number {
  return countPmfSignals({
    interviews: interviewsUpTo(founder, upToDay).length,
    surveyResponses: founder.survey && founder.survey.day <= upToDay ? founder.survey.responses : 0,
    demoBehaviors: founder.demo.published && (founder.demo.publishedDay ?? 0) <= upToDay ? founder.demo.verifiedSignups : 0,
  });
}

export type SignalGrade = 'insufficient' | 'directional' | 'emerging' | 'decision_grade';
export const SIGNAL_THRESHOLDS = PMF_SIGNAL_THRESHOLDS;

export function signalGrade(signals: number): SignalGrade {
  if (signals >= PMF_SIGNAL_THRESHOLDS.decisionGrade) return 'decision_grade';
  if (signals >= PMF_SIGNAL_THRESHOLDS.emerging) return 'emerging';
  if (signals >= PMF_SIGNAL_THRESHOLDS.directional) return 'directional';
  return 'insufficient';
}

export const SIGNAL_GRADE_LABEL: Record<SignalGrade, string> = {
  insufficient: 'Gathering signals',
  directional: 'Directional',
  emerging: 'Emerging',
  decision_grade: 'Decision-grade',
};

/** Evidence items by source: interviews, verified signups and commitments. */
export function evidenceBySource(founder: Founder): Record<Provenance, number> {
  const counts: Record<Provenance, number> = { platform: 0, customer: 0, founder: 0, ai: 0 };
  founder.interviews.forEach((interview) => { counts[interview.provenance] += 1; });
  counts.customer += founder.demo.verifiedSignups;
  counts.founder += Math.max(0, founder.demo.signups - founder.demo.verifiedSignups);
  founder.commitments.forEach((commitment) => { counts[commitment.provenance] += 1; });
  return counts;
}

export function verifiedEvidence(founder: Founder) {
  const counts = evidenceBySource(founder);
  const verified = counts.platform + counts.customer;
  const total = verified + counts.founder;
  return { verified, total, share: total ? verified / total : null };
}

export type IcpBand = 'strong' | 'promising' | 'needs_work';
/** ICP viability bands from icpViabilityScore.ts (stored 1-10, shown out of 100). */
export function icpBand(score: number): IcpBand {
  if (score >= VIABILITY_THRESHOLDS.strong * 10) return 'strong';
  if (score >= VIABILITY_THRESHOLDS.promising * 10) return 'promising';
  return 'needs_work';
}
export const ICP_BAND_LABEL: Record<IcpBand, string> = { strong: 'Strong', promising: 'Promising', needs_work: 'Needs work' };

/** PMF Lab decision bands: build ≥75, narrow ≥60, pivot ≥40, stop below. */
export const pmfDecision = (score: number): PmfDecision => getPmfDecision(score);

export const DECISION_LABEL: Record<PmfDecision | 'continue', string> = {
  build: 'Build', narrow: 'Narrow', pivot: 'Pivot', stop: 'Stop', continue: 'Continue testing',
};

/** The founder's current stage, from what they have completed (never self-declared). */
export function founderStage(founder: Founder, cohort: Cohort): Stage {
  const today = Math.max(cohort.todayDay, founder.icp.readyDay ?? 0);
  const interviews = interviewsUpTo(founder, today).length;
  if (founder.pmf || founder.decisions.length || (founder.demo.published && interviews >= 8)) return 'validation';
  if (founder.icp.ready) return 'prototype';
  return 'identity';
}

export const STAGE_LABEL: Record<Stage, string> = { identity: 'Identity', prototype: 'Prototype', validation: 'Validation' };
export const STAGE_TOOL: Record<Stage, string> = { identity: 'ICP Builder', prototype: 'Demo Studio', validation: 'PMF Lab' };

export type MilestoneState = 'met' | 'met_late' | 'overdue' | 'due' | 'upcoming';

export interface MilestoneProgress {
  milestone: Milestone;
  state: MilestoneState;
  value: number;
  target: number;
  metDay: number | null;
}

function milestoneValueAt(founder: Founder, milestone: Milestone, day: number): { value: number; metDay: number | null } {
  switch (milestone.metric) {
    case 'icp_ready':
      return { value: founder.icp.readyDay !== null && founder.icp.readyDay <= day ? 1 : 0, metDay: founder.icp.readyDay };
    case 'demo_published':
      return { value: founder.demo.publishedDay !== null && founder.demo.publishedDay <= day ? 1 : 0, metDay: founder.demo.publishedDay };
    case 'pmf_analysed':
      return { value: founder.pmf && founder.pmf.analysedDay <= day ? 1 : 0, metDay: founder.pmf?.analysedDay ?? null };
    case 'decision': {
      const decision = founder.decisions.find((item) => item.decision !== 'continue' && item.day <= day);
      return { value: decision ? 1 : 0, metDay: founder.decisions.find((item) => item.decision !== 'continue')?.day ?? null };
    }
    case 'interviews': {
      const sorted = founder.interviews.map((interview) => interview.day).sort((a, b) => a - b);
      return { value: sorted.filter((d) => d <= day).length, metDay: sorted[milestone.target - 1] ?? null };
    }
  }
}

export function milestoneProgress(founder: Founder, milestone: Milestone, cohort: Cohort): MilestoneProgress {
  const today = cohort.todayDay;
  const dueDay = milestone.dueWeek * 7;
  const { value, metDay } = milestoneValueAt(founder, milestone, today);
  const met = value >= milestone.target;
  const week = currentWeek(cohort);
  let state: MilestoneState;
  if (met) state = metDay !== null && metDay <= dueDay ? 'met' : 'met_late';
  else if (cohort.status !== 'upcoming' && today > dueDay) state = 'overdue';
  else if (week === milestone.dueWeek) state = 'due';
  else state = 'upcoming';
  return { milestone, state, value, target: milestone.target, metDay: met ? metDay : null };
}

export const nextMilestone = (founder: Founder, cohort: Cohort) =>
  cohort.milestones.map((milestone) => milestoneProgress(founder, milestone, cohort)).find((item) => item.state === 'due' || item.state === 'upcoming' || item.state === 'overdue') ?? null;

/** Weekly cohort activity: interviews logged and the share of founders who checked in. */
export function weeklySeries(cohort: Cohort, founders: Founder[]) {
  const weeks = currentWeek(cohort);
  return Array.from({ length: weeks }, (_, index) => {
    const week = index + 1;
    const from = (week - 1) * 7;
    const to = week * 7;
    const interviews = founders.reduce((sum, founder) => sum + founder.interviews.filter((interview) => interview.day > from && interview.day <= to).length, 0);
    const checkedIn = founders.filter((founder) => founder.checkins.some((checkin) => checkin.week === week)).length;
    const active = founders.filter((founder) =>
      founder.timeline.some((event) => event.day > from && event.day <= to) || founder.interviews.some((interview) => interview.day > from && interview.day <= to),
    ).length;
    const checkinOpen = cohort.status === 'completed' || to < cohort.todayDay;
    return {
      week: `W${week}`,
      interviews,
      checkinRate: checkinOpen && founders.length ? Math.round((checkedIn / founders.length) * 100) : null,
      active,
    };
  });
}

/** Recurring pains and objections across founders, with how many founders and interviews show each. */
export function patterns(founders: Founder[], field: 'painTag' | 'objectionTag') {
  const map = new Map<string, { interviews: number; founders: Set<string> }>();
  founders.forEach((founder) => founder.interviews.forEach((interview) => {
    const tag = interview[field];
    if (!tag) return;
    const entry = map.get(tag) ?? { interviews: 0, founders: new Set<string>() };
    entry.interviews += 1;
    entry.founders.add(founder.id);
    map.set(tag, entry);
  }));
  return [...map.entries()]
    .map(([tag, entry]) => ({ tag, interviews: entry.interviews, founders: entry.founders.size }))
    .sort((a, b) => b.founders - a.founders || b.interviews - a.interviews);
}

const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

/** Benchmarks at the same point in the program, normalised per founder. */
export function benchmarkAt(_cohort: Cohort, founders: Founder[], week: number) {
  const day = week * 7;
  const n = founders.length || 1;
  const icpDays = founders.map((founder) => founder.icp.readyDay).filter((value): value is number => value !== null && value <= day).map((value) => Math.max(0, value));
  return {
    founders: founders.length,
    interviewsPerFounder: founders.reduce((sum, founder) => sum + interviewsUpTo(founder, day).length, 0) / n,
    icpReadyPct: (founders.filter((founder) => founder.icp.readyDay !== null && founder.icp.readyDay <= day).length / n) * 100,
    avgDaysToIcp: average(icpDays),
    demoPublishedPct: (founders.filter((founder) => founder.demo.publishedDay !== null && founder.demo.publishedDay <= day).length / n) * 100,
    directionalPct: (founders.filter((founder) => signalsFor(founder, day) >= PMF_SIGNAL_THRESHOLDS.directional).length / n) * 100,
    verifiedSharePct: (() => {
      const shares = founders.map((founder) => {
        const items = interviewsUpTo(founder, day);
        return items.length ? items.filter((interview) => isVerified(interview.provenance)).length / items.length : null;
      }).filter((value): value is number => value !== null);
      return shares.length ? (average(shares) ?? 0) * 100 : 0;
    })(),
    decisionsMade: founders.filter((founder) => founder.decisions.some((decision) => decision.decision !== 'continue' && decision.day <= day)).length,
  };
}

/** Final decision mix (latest non-"continue" decision per founder). */
export function decisionMix(founders: Founder[]): Record<PmfDecision, number> {
  const mix: Record<PmfDecision, number> = { build: 0, narrow: 0, pivot: 0, stop: 0 };
  founders.forEach((founder) => {
    const latest = [...founder.decisions].reverse().find((decision) => decision.decision !== 'continue');
    if (latest && latest.decision !== 'continue') mix[latest.decision] += 1;
  });
  return mix;
}

/**
 * What the record looked like at the end of a given program day, so reports
 * for earlier periods recompute every figure (and status) from what was known
 * then, rather than reusing today's numbers.
 */
export function cohortAtDay(cohort: Cohort, day: number): Cohort {
  if (cohort.status !== 'active' && cohort.status !== 'completed') return cohort;
  const capped = Math.min(day, cohort.status === 'completed' ? cohort.weeks * 7 : cohort.todayDay);
  return { ...cohort, status: capped >= cohort.weeks * 7 ? 'completed' : 'active', todayDay: capped };
}

export function founderAtDay(founder: Founder, day: number): Founder {
  const known = <T extends { day: number }>(items: T[]) => items.filter((item) => item.day <= day);
  const completedWeeks = Math.floor(day / 7);
  const activityDays = [
    ...known(founder.interviews).map((item) => item.day),
    ...known(founder.timeline).filter((event) => event.stage !== 'program' || event.day <= day).map((event) => event.day),
    ...founder.tasks.filter((task) => task.doneDay !== null && task.doneDay <= day).map((task) => task.doneDay as number),
  ];
  const lastActivityDay = founder.lastActivityDay === null
    ? null
    : Math.min(founder.lastActivityDay, Math.max(...activityDays, founder.icp.readyDay !== null && founder.icp.readyDay <= day ? founder.icp.readyDay : Number.NEGATIVE_INFINITY));
  return {
    ...founder,
    lastActivityDay: Number.isFinite(lastActivityDay ?? Number.NaN) ? lastActivityDay : null,
    icp: { ...founder.icp, ready: founder.icp.readyDay !== null && founder.icp.readyDay <= day, history: founder.icp.history.filter((item) => item.day <= day), score: [...founder.icp.history].reverse().find((item) => item.day <= day)?.score ?? null },
    demo: founder.demo.publishedDay !== null && founder.demo.publishedDay <= day ? founder.demo : { ...founder.demo, published: false, publishedDay: null, visitors: 0, signups: 0, verifiedSignups: 0 },
    interviews: known(founder.interviews),
    survey: founder.survey && founder.survey.day <= day ? founder.survey : null,
    pmf: founder.pmf && founder.pmf.analysedDay <= day ? founder.pmf : null,
    commitments: known(founder.commitments),
    decisions: known(founder.decisions),
    tasks: founder.tasks.map((task) => (task.doneDay !== null && task.doneDay > day ? { ...task, done: false, doneDay: null } : task)),
    checkins: founder.checkins.filter((checkin) => checkin.week <= completedWeeks),
    timeline: known(founder.timeline),
  };
}
