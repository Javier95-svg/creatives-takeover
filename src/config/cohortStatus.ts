// When a founder on the program dashboard needs attention or counts as
// inactive (brief 2026-12-11, section 5.4). Kept here, not in the code, so the
// first pilot can tune them. Used by src/lib/cohorts.ts.
export const COHORT_STATUS_THRESHOLDS = {
  /** Days without activity before a founder "needs attention". */
  quietDays: 7,
  /** Days without activity before a founder is "inactive". */
  inactiveDays: 14,
  /** Days without completing a new stage (counted from joining) before a founder "needs attention". */
  noStageProgressDays: 21,
} as const;

export type CohortStatusThresholds = { [K in keyof typeof COHORT_STATUS_THRESHOLDS]: number };
