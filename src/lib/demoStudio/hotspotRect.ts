import type { DemoStudioStoryboardStep } from './types';

/** A normalized 0-1 rectangle, or null when the model gave us nothing usable. */
export function normalizeHotspot(value: unknown): DemoStudioStoryboardStep['hotspot'] | undefined {
  const row = value as Partial<Record<'x' | 'y' | 'w' | 'h', unknown>> | null | undefined;
  if (!row || typeof row !== 'object') return undefined;
  const nums = (['x', 'y', 'w', 'h'] as const).map((key) => {
    const raw = row[key];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  });
  if (nums.some((n) => n === null)) return undefined;
  const [x, y, w, h] = nums as number[];
  // Reject anything outside the frame rather than clamping: a hotspot the model
  // placed off-screen is a sign it did not find the element, and a clamped
  // guess pinned to an edge looks deliberate.
  if (w <= 0 || h <= 0) return undefined;
  if (x < 0 || y < 0 || x + w > 1 || y + h > 1) return undefined;
  return { x, y, w, h };
}
