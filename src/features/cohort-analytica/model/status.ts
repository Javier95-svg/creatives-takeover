import type { Cohort, Founder, FounderStatus, MilestoneMetric } from './types.ts';
import { currentWeek, daysSinceActivity, milestoneProgress, verifiedEvidence } from './kpis.ts';

/**
 * The early-warning rules. Every alert is a rule a program manager can read
 * and act on, never an AI guess. They extend the cohort-mode rules in
 * src/lib/cohorts.ts (quiet 7 days, missed check-in, blocker, help request)
 * with the program's own milestones and an evidence check. Missing data is
 * said as such and never counted as poor performance before it is due.
 */

export const QUIET_DAYS = 7;
export const INACTIVE_DAYS = 14;

export type AlertKey = 'inactive' | 'quiet' | 'missed_checkin' | 'blocked' | 'help' | 'milestone' | 'unverified';

export interface AlertReason {
  key: AlertKey;
  label: string;
  /** The data behind the alert, in plain words. */
  data: string;
  /** Program day the issue started (for "how long has this persisted"). */
  sinceDay: number | null;
  /** The milestone affected, if any. */
  milestone: string | null;
  /** A concrete intervention the program manager could consider. */
  suggestion: string;
}

const MILESTONE_SUGGESTION: Record<MilestoneMetric, string> = {
  icp_ready: 'Review the ICP draft together in a 20-minute session and agree one target segment.',
  interviews: 'Help book buyer interviews: ask a mentor for introductions to 3 target customers this week.',
  demo_published: 'Book Demo Studio office hours so the demo page goes live this week.',
  pmf_analysed: 'Ask the founder to run the PMF Lab analysis on the evidence they have.',
  decision: 'Hold a decision review: build, narrow, pivot or stop, with the evidence on screen.',
};

export function founderReasons(founder: Founder, cohort: Cohort): AlertReason[] {
  if (cohort.status !== 'active') return [];
  const week = currentWeek(cohort);
  const reasons: AlertReason[] = [];
  const quietDays = daysSinceActivity(founder, cohort);

  if (quietDays === null) {
    if (week >= 2) reasons.push({ key: 'quiet', label: 'No activity yet', data: 'Nothing recorded since joining', sinceDay: 0, milestone: null, suggestion: 'Check the founder has started: a short call to unblock the first step.' });
  } else if (quietDays >= INACTIVE_DAYS) {
    reasons.push({ key: 'inactive', label: `Inactive for ${quietDays} days`, data: `Last recorded activity on day ${founder.lastActivityDay}`, sinceDay: founder.lastActivityDay, milestone: null, suggestion: 'Ask directly whether the founder is still working on the project, and agree a restart date or a pause.' });
  } else if (quietDays >= QUIET_DAYS) {
    reasons.push({ key: 'quiet', label: `Quiet for ${quietDays} days`, data: `No interviews, tasks, tool activity or check-ins since day ${founder.lastActivityDay}`, sinceDay: founder.lastActivityDay, milestone: null, suggestion: 'Message the founder this week and offer a 15-minute check-in.' });
  }

  if (week >= 2 && !founder.checkins.some((checkin) => checkin.week === week - 1)) {
    reasons.push({ key: 'missed_checkin', label: `No check-in for week ${week - 1}`, data: `Last check-in: ${founder.checkins.length ? `week ${founder.checkins[founder.checkins.length - 1].week}` : 'none'}`, sinceDay: (week - 1) * 7, milestone: null, suggestion: `Ask for the week ${week - 1} check-in. Missed check-ins often come before a founder goes quiet.` });
  }

  const latest = founder.checkins[founder.checkins.length - 1];
  if (latest && latest.week >= week - 1) {
    if (latest.blockers.trim()) reasons.push({ key: 'blocked', label: 'Reported a blocker', data: `“${latest.blockers}” (week ${latest.week} check-in)`, sinceDay: latest.week * 7, milestone: null, suggestion: 'Reply to the blocker this week; a mentor introduction usually unblocks access problems.' });
    if (latest.helpNeeded.trim()) reasons.push({ key: 'help', label: 'Asked for help', data: `“${latest.helpNeeded}” (week ${latest.week} check-in)`, sinceDay: latest.week * 7, milestone: null, suggestion: 'Route the request to the mentor or partner best placed to answer it.' });
  }

  cohort.milestones.forEach((milestone) => {
    const progress = milestoneProgress(founder, milestone, cohort);
    if (progress.state !== 'overdue') return;
    reasons.push({
      key: 'milestone',
      label: `Behind: ${milestone.label}`,
      data: milestone.metric === 'interviews' ? `${progress.value} of ${milestone.target} interviews (due week ${milestone.dueWeek})` : `Not done (due week ${milestone.dueWeek})`,
      sinceDay: milestone.dueWeek * 7,
      milestone: `${milestone.label} · week ${milestone.dueWeek}`,
      suggestion: MILESTONE_SUGGESTION[milestone.metric],
    });
  });

  const evidence = verifiedEvidence(founder);
  if (week >= 5 && evidence.total > 0 && evidence.verified === 0) {
    reasons.push({ key: 'unverified', label: 'No verified evidence yet', data: `${founder.interviews.length} interviews and ${founder.demo.signups} signups, all founder-reported`, sinceDay: 5 * 7 - 6, milestone: null, suggestion: 'Ask for one interview logged in PMF Lab or a customer action (verified signup, letter of intent) before the next milestone.' });
  }

  return reasons;
}

export function founderStatus(founder: Founder, cohort: Cohort): FounderStatus {
  if (cohort.status === 'upcoming') return 'onboarding';
  if (cohort.status === 'completed') return 'completed';
  const reasons = founderReasons(founder, cohort);
  if (reasons.some((reason) => reason.key === 'inactive')) return 'inactive';
  if (reasons.length >= 2) return 'at_risk';
  if (reasons.length === 1) return 'needs_attention';
  return 'on_track';
}

export const STATUS_LABEL: Record<FounderStatus, string> = {
  on_track: 'On track',
  needs_attention: 'Needs attention',
  at_risk: 'At risk',
  inactive: 'Inactive',
  onboarding: 'Onboarding',
  completed: 'Completed',
};

export const STATUS_RULE: Record<FounderStatus, string> = {
  on_track: 'No alert rules triggered.',
  needs_attention: 'Exactly one alert rule triggered.',
  at_risk: 'Two or more alert rules triggered.',
  inactive: `No recorded activity for ${INACTIVE_DAYS}+ days.`,
  onboarding: 'The program has not started yet.',
  completed: 'The program has ended.',
};
