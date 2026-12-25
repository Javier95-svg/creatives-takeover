// Demo Studio domain types. These mirror the demo_studio_* tables created in
// supabase/migrations/20260607120000_demo_studio_foundation.sql. The generated
// Supabase types do not yet include these tables, so the data layer casts table
// names with `as any` and relies on these interfaces for type safety.

import type { WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

export type DemoStatus = 'draft' | 'published';
export type HotspotType = 'hotspot' | 'tooltip' | 'callout';
export type HotspotAction = 'next' | 'goto' | 'url';
export type CaptureMethod = 'upload' | 'screen' | 'extension';
export type DemoStudioGeneratorMode = 'full_kit' | 'storyboard' | 'vsl_scripts' | 'launch_copy';
export type DemoStudioTone = 'professional' | 'friendly' | 'bold' | 'conversational' | 'inspirational';
export type DemoStudioProductStage = 'idea' | 'prototype' | 'mvp' | 'launched';
export type DemoStudioGoal = 'collect_signups' | 'book_calls' | 'validate_interest' | 'sell_product';
export type DemoStudioMetricsWindow = 'all' | '7d' | '30d';
export type DemoStudioEventType =
  | 'demo_view'
  | 'demo_start'
  | 'demo_complete'
  | 'demo_step'
  | 'launch_page_view'
  | 'vsl_impression'
  | 'vsl_play'
  | 'vsl_complete'
  | 'cta_click'
  | 'signup_attempt'
  | 'signup'
  | 'waitlist_signup'
  | 'share_click';

export interface DemoTheme {
  demoGoal?: DemoStudioGoal;
  primaryColor?: string;
  buttonStyle?: 'solid' | 'outline';
  watermark?: boolean;
  /** Snapshot of the owner's plan at publish time; drives public watermark enforcement. */
  ownerPlan?: string;
  endCtaLabel?: string;
  endCtaHref?: string;
  /** Ask viewers for their email on the end screen; leads go to demo_studio_signups. */
  collectEmail?: boolean;
  /** The line above the email box, e.g. "Get early access". */
  collectEmailPrompt?: string;
  brief?: {
    audience?: string;
    promise?: string;
    ahaMoment?: string;
    cta?: string;
  };
}

export interface DemoStudioProject {
  id: string;
  owner_id: string;
  name: string;
  tagline: string | null;
  logo_url: string | null;
  category: string | null;
  slug: string | null;
  launch_published: boolean;
  /** Founder opt-in to indexing and the public /launches gallery. Default false. */
  launch_listed: boolean;
  acquisition_source?: string | null;
  validation_context_id?: string | null;
  originating_handoff_id?: string | null;
  source_icp_analysis_id?: string | null;
  /** The workspace project this belongs to; one current Demo Studio project per workspace project. */
  project_id?: string | null;
  superseded_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DemoStudioDemo {
  id: string;
  project_id: string;
  owner_id: string;
  title: string;
  public_id: string | null;
  status: DemoStatus;
  capture_method: CaptureMethod;
  asset_mode?: 'uploaded_screenshots' | 'generated_placeholders' | 'working_demo' | null;
  /** The clickable product, for demos made as working demos. Null for screenshot demos. */
  prototype?: WorkingDemoV1 | null;
  theme: DemoTheme;
  created_at: string;
  updated_at: string;
}

export interface DemoStudioStep {
  id: string;
  demo_id: string;
  position: number;
  /** 'image' = screenshot; 'html' = self-contained HTML snapshot rendered in a sandboxed iframe. */
  asset_type: 'image' | 'html';
  asset_url: string | null;
  asset_width: number | null;
  asset_height: number | null;
  title: string | null;
  caption: string | null;
  speaker_notes: string | null;
  /** When the screenshot was captured/replaced; null for image-less storyboard steps. */
  asset_captured_at: string | null;
  created_at: string;
}

export interface DemoStudioHotspot {
  id: string;
  step_id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  type: HotspotType;
  label: string | null;
  action: HotspotAction;
  action_target: string | null;
  created_at: string;
}

export interface DemoStepWithHotspots extends DemoStudioStep {
  hotspots: DemoStudioHotspot[];
}

export interface PublicDemo {
  demo: DemoStudioDemo;
  steps: DemoStepWithHotspots[];
  /** Decided by the database from the owner's current plan. */
  showWatermark: boolean;
}

export interface DemoStudioStoryboardStep {
  title: string;
  caption: string;
  speaker_notes: string;
  hotspot_label: string;
  suggested_action: HotspotAction;
  /**
   * Which uploaded screenshot this step describes, 0-based.
   *
   * Previously the two were matched by array position, so upload order WAS
   * narrative order and a caption could describe a screen it was not sitting
   * on. Optional because only the vision draft path returns it; readers fall
   * back to positional matching.
   */
  screenshot_index?: number;
  /**
   * Where to put the pointer, normalized 0-1 against the screenshot.
   *
   * Absent when the model could not identify an element, in which case callers
   * use DEMO_STUDIO_TRY_HOTSPOT. A fixed rectangle on every step is not a
   * hotspot, it is a sticker.
   */
  hotspot?: { x: number; y: number; w: number; h: number };
  /** What the model actually saw. Used to detect unreadable or non-product screens. */
  screen_summary?: string;
  /** False when the model could not read this screenshot. */
  legible?: boolean;
  /**
   * True when this step is template filler rather than a description of the
   * screen. Filler must never render as narration - see getUsableTryStoryboard.
   */
  isFallback?: boolean;
}

export interface DemoStudioVslScript {
  variation: 'A' | 'B' | 'C';
  title: string;
  hook: string;
  outline: string[];
  script: string;
  target_duration_seconds: number;
}

export interface DemoStudioLaunchHeadline {
  variant: 'A' | 'B' | 'C';
  headline: string;
  subheadline: string;
  rationale: string;
}

export interface DemoStudioLaunchCopy {
  headlines: DemoStudioLaunchHeadline[];
  subheadline: string;
  cta_label: string;
  proof_bullets: string[];
  success_message?: string;
}

export interface DemoStudioAiKit {
  storyboard?: DemoStudioStoryboardStep[];
  vsl_scripts?: DemoStudioVslScript[];
  launch_copy?: DemoStudioLaunchCopy;
}

export interface DemoStudioBrief {
  id: string;
  project_id: string;
  owner_id: string;
  audience: string | null;
  problem: string | null;
  product_promise: string | null;
  aha_moment: string | null;
  primary_cta_label: string | null;
  primary_cta_url: string | null;
  tone: DemoStudioTone;
  product_stage: DemoStudioProductStage;
  demo_goal: DemoStudioGoal;
  ai_storyboard: DemoStudioStoryboardStep[] | null;
  ai_vsl_scripts: DemoStudioVslScript[] | null;
  ai_launch_copy: DemoStudioLaunchCopy | null;
  created_at: string;
  updated_at: string;
}

export interface DemoStudioVsl {
  id: string;
  project_id: string;
  owner_id: string;
  variation_label: string | null;
  title: string | null;
  hook: string | null;
  loom_video_id: string | null;
  loom_shared_url: string | null;
  loom_embed_url: string | null;
  video_url: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  script: string | null;
  script_outline: string[] | null;
  target_duration_seconds: number | null;
  is_primary: boolean;
  created_at: string;
}

export interface LaunchPageTheme {
  conceptTest?: boolean;
  primaryColor?: string;
  background?: 'dark' | 'light' | 'gradient';
  layoutStyle?: 'vsl_first' | 'demo_first' | 'split';
  successMessage?: string;
}

export interface DemoStudioLaunchPage {
  id: string;
  project_id: string;
  owner_id: string;
  headline: string | null;
  subheadline: string | null;
  cta_label: string;
  primary_vsl_id: string | null;
  primary_demo_id: string | null;
  theme: LaunchPageTheme;
  /** Outbound webhook POSTed with each signup (Slack/Zapier/Make/Sheets). */
  lead_webhook_url: string | null;
  /** When true, the project owner is emailed on each new signup. */
  lead_notify_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface DemoStudioSignup {
  id: string;
  project_id: string;
  email: string;
  referrer: string | null;
  vsl_variation_seen: string | null;
  created_at: string;
}

export interface DemoStudioWebhookDelivery {
  id: string;
  project_id: string;
  signup_id: string | null;
  webhook_url: string;
  status: 'pending' | 'success' | 'failed' | 'exhausted';
  attempts: number;
  max_attempts: number;
  last_status_code: number | null;
  last_error: string | null;
  next_attempt_at: string;
  created_at: string;
  updated_at: string;
}

export interface DemoStudioReadiness {
  hasPublishedDemo: boolean;
  hasVsl: boolean;
  hasBrief?: boolean;
  hasHeadline?: boolean;
  hasSubheadline?: boolean;
  hasCta?: boolean;
  hasSlug?: boolean;
  publishedDemoCount: number;
  vslCount: number;
  canPublishLaunchPage: boolean;
  missing: string[];
}

export interface DemoStudioMetrics {
  demoViews: number;
  demoStepEvents: number;
  launchPageViews: number;
  demoStarts: number;
  demoCompletions: number;
  vslImpressions: number;
  ctaClicks: number;
  signupAttempts: number;
  signups: number;
  signupRate: number;
  byVslVariation: Array<{
    variation: string;
    impressions: number;
    signups: number;
    signupRate: number;
  }>;
}

/** One row of the per-demo step funnel (how far viewers get before dropping off). */
export interface DemoStepFunnelRow {
  stepIndex: number;
  stepId: string | null;
  title: string;
  /** Unique sessions that reached this step. */
  reached: number;
  /** reached as a percentage of the funnel top (unique viewers). 0-100. */
  reachedPct: number;
  /** Drop from the previous step, as a percentage of the funnel top. 0-100. */
  dropFromPrevPct: number;
}

/** Per-demo engagement metrics derived from demo_studio_events. */
export interface DemoMetrics {
  /** Total demo_view events (raw, not de-duped). */
  views: number;
  /** Distinct viewer sessions. */
  uniqueViewers: number;
  /** Distinct sessions that started the walkthrough. */
  starts: number;
  /** Distinct sessions that reached the end. */
  completions: number;
  /** completions / uniqueViewers, 0-100. */
  completionRate: number;
  ctaClicks: number;
  /** ctaClicks / uniqueViewers, 0-100. */
  ctaClickRate: number;
  /** Average number of steps a viewer got through. */
  avgStepsViewed: number;
  funnel: DemoStepFunnelRow[];
  lastViewedAt: string | null;
  /** Oldest step screenshot timestamp; drives the "refresh stale screenshots" prompt. */
  oldestAssetCapturedAt: string | null;
}

export interface PublicLaunchPage {
  project: DemoStudioProject;
  launchPage: DemoStudioLaunchPage;
  demo: PublicDemo | null;
  vsl: DemoStudioVsl | null;
}

export type DemoEventType = DemoStudioEventType;
