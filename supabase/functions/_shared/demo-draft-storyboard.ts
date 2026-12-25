/**
 * Draft storyboard cleanup for /demo-studio/try and the editor's "Draft captions
 * with AI". Dependency-free so the node tests run the real code.
 *
 * Until 2026-12-25 this cleanup kept only the copy: which screenshot a step
 * describes, where the button is and what the model saw were all dropped here,
 * so every click target was the same rectangle and an unreadable screen was
 * narrated as if it had been read.
 */
import { isCleanCopy, cleanString } from "./demo-copy.ts";

export interface DraftHotspot { x: number; y: number; w: number; h: number }

export interface DraftStoryboardStep {
  title: string;
  caption: string;
  speaker_notes: string;
  hotspot_label: string;
  suggested_action: string;
  screenshot_index?: number;
  hotspot?: DraftHotspot;
  screen_summary?: string;
  /** False when the model could not read the screenshot. */
  legible?: boolean;
  /** True when the title or caption is template text, not a description of the screen. */
  isFallback?: boolean;
}

/** Fractions of the image. Off-frame means the model did not find the element, so it is dropped, not clamped. */
export function cleanDraftHotspot(value: unknown): DraftHotspot | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { x, y, w, h } = value as Record<string, unknown>;
  if (![x, y, w, h].every((n) => typeof n === "number" && Number.isFinite(n))) return undefined;
  const box = { x, y, w, h } as DraftHotspot;
  if (box.w <= 0 || box.h <= 0 || box.x < 0 || box.y < 0 || box.x + box.w > 1 || box.y + box.h > 1) return undefined;
  return box;
}

/**
 * Salvage whatever the model got right, field by field, and always return
 * exactly one step per fallback step. A step whose title or caption had to come
 * from the template, or whose screen was unreadable, is marked isFallback so the
 * client shows a gap instead of narration.
 */
export function sanitizeDraftSteps(rawSteps: unknown, fallback: DraftStoryboardStep[]): DraftStoryboardStep[] {
  const aiSteps = Array.isArray(rawSteps) ? rawSteps : [];
  return fallback.map((fallbackStep, index) => {
    const ai = (aiSteps[index] ?? {}) as Record<string, unknown>;
    const usable = (value: unknown, max: number) => {
      const text = cleanString(value, max);
      return text && isCleanCopy(text) ? text : "";
    };
    const title = usable(ai.title, 80);
    const caption = usable(ai.caption, 220);
    const legible = ai.legible !== false;
    const shot = ai.screenshot_index;
    const hotspot = legible ? cleanDraftHotspot(ai.hotspot) : undefined;
    const summary = cleanString(ai.screen_summary, 300);
    return {
      title: title || fallbackStep.title,
      caption: caption || fallbackStep.caption,
      speaker_notes: usable(ai.speaker_notes, 700) || fallbackStep.speaker_notes,
      hotspot_label: usable(ai.hotspot_label, 80) || fallbackStep.hotspot_label,
      suggested_action: ["next", "goto", "url"].includes(ai.suggested_action as string) ? ai.suggested_action as string : "next",
      ...(typeof shot === "number" && Number.isInteger(shot) && shot >= 0 && shot < fallback.length ? { screenshot_index: shot } : {}),
      ...(hotspot ? { hotspot } : {}),
      ...(summary ? { screen_summary: summary } : {}),
      ...(legible ? {} : { legible: false }),
      ...(!title || !caption || !legible ? { isFallback: true } : {}),
    };
  });
}
