/**
 * Cohort Analytica data model (P1 sales demo; P2 maps the same shapes onto
 * Supabase RPCs). Every evidence item carries its provenance so the UI can say
 * where each number comes from.
 */

export type Stage = 'identity' | 'prototype' | 'validation';

/**
 * Where a fact comes from, matching production's verification modes:
 * platform = observed by Creatives Takeover (platform_verified),
 * customer = a customer action or transaction (customer_action / transaction),
 * founder = reported by the founder, ai = an AI interpretation.
 */
export type Provenance = 'platform' | 'customer' | 'founder' | 'ai';

export type FounderStatus = 'on_track' | 'needs_attention' | 'at_risk' | 'inactive' | 'onboarding' | 'completed';

export type PmfDecision = 'build' | 'narrow' | 'pivot' | 'stop';

export type BusinessModel = 'B2B' | 'B2C' | 'B2B2C' | 'Marketplace';

export type MilestoneMetric = 'icp_ready' | 'interviews' | 'demo_published' | 'pmf_analysed' | 'decision';

export interface Milestone {
  key: string;
  label: string;
  stage: Stage;
  metric: MilestoneMetric;
  /** Program week the milestone is due (end of week). */
  dueWeek: number;
  /** For count metrics (interviews), the number to reach. */
  target: number;
}

export interface Cohort {
  id: string;
  name: string;
  status: 'completed' | 'active' | 'upcoming';
  /** ISO date of day 1. */
  startDate: string;
  weeks: number;
  /** Program day "today" (0 before start, weeks*7 when completed). */
  todayDay: number;
  milestones: Milestone[];
  interviewTargetPerFounder: number;
  founderIds: string[];
}

export interface Interview {
  id: string;
  /** Program day the interview was logged. */
  day: number;
  intervieweeRole: string;
  segment: string;
  painTag: string;
  quote: string;
  /** 1 (not interested) to 5 (very interested). */
  interest: number;
  buyingIntent: 'none' | 'low' | 'medium' | 'high';
  askedAboutPrice: boolean;
  offeredToPay: boolean;
  objectionTag: string | null;
  provenance: Provenance;
}

export interface Assumption {
  id: string;
  statement: string;
  status: 'untested' | 'testing' | 'confirmed' | 'rejected';
  evidence: string;
  updatedDay: number | null;
}

export interface DecisionRecord {
  id: string;
  day: number;
  experiment: string;
  result: string;
  decision: PmfDecision | 'continue';
  changedVariable: string | null;
  rationale: string;
}

export interface Task {
  id: string;
  label: string;
  stage: Stage;
  done: boolean;
  doneDay: number | null;
}

export interface CheckIn {
  week: number;
  wins: string;
  blockers: string;
  nextGoals: string;
  helpNeeded: string;
}

export interface TimelineEvent {
  id: string;
  day: number;
  stage: Stage | 'program';
  title: string;
  detail: string;
  provenance: Provenance;
}

export interface IcpState {
  ready: boolean;
  /** Program day the ICP draft first reached "ready" (negative = pre-program work). */
  readyDay: number | null;
  /** Viability score shown out of 100 (stored 1-10 in production as niche_score). */
  score: number | null;
  history: { day: number; score: number; note: string }[];
  segment: string;
  previousSegments: { day: number; segment: string }[];
  pains: { tag: string; text: string; rank: number }[];
  valueProposition: string;
  /** AI-generated recommendation, always labelled as such. */
  aiRecommendation: string;
}

export interface DemoState {
  published: boolean;
  publishedDay: number | null;
  visitors: number;
  signups: number;
  verifiedSignups: number;
  responses: { quote: string; objectionTag: string | null; provenance: Provenance }[];
  positioningChanges: { day: number; from: string; to: string }[];
}

export interface PmfState {
  score: number;
  demand: number;
  differentiation: number;
  timing: number;
  executionRisk: number;
  analysedDay: number;
}

export interface Founder {
  id: string;
  cohortId: string;
  name: string;
  startup: string;
  oneLiner: string;
  industry: string;
  model: BusinessModel;
  country: string;
  mentor: string | null;
  /** Program day of the founder's last meaningful activity (null = none yet). */
  lastActivityDay: number | null;
  icp: IcpState;
  demo: DemoState;
  interviews: Interview[];
  survey: { responses: number; veryDisappointedPct: number; day: number } | null;
  pmf: PmfState | null;
  /** Verified customer commitments (LOIs, pilots) and payments. */
  commitments: { day: number; label: string; provenance: Provenance }[];
  assumptions: Assumption[];
  decisions: DecisionRecord[];
  tasks: Task[];
  checkins: CheckIn[];
  timeline: TimelineEvent[];
}

export interface StaffMember {
  name: string;
  role: 'org_admin' | 'program_manager' | 'mentor' | 'stakeholder';
  email: string;
}

export interface Organization {
  name: string;
  short: string;
  accent: string;
  fictional: true;
  staff: StaffMember[];
}

export interface DemoDataset {
  organization: Organization;
  cohorts: Cohort[];
  founders: Founder[];
  /** ISO date the demo treats as today. */
  today: string;
}
