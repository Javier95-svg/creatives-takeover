import { PULSE_STAGES } from './pulseSources.ts';

/**
 * What Pulse is doing before its first word, as the server knows it: reading
 * the project, understanding the question (with the saved results it loaded),
 * looking something up, then thinking. Every line is a fact about this turn,
 * never a timed animation pretending to be progress.
 */
export type PulseProgressPhase = 'read' | 'understand' | 'lookup' | 'think';
export interface PulseProgress { phase: PulseProgressPhase; text: string; detail?: string }

const PHASES: PulseProgressPhase[] = ['read', 'understand', 'lookup', 'think'];

/** The three steps shown under the phase. A lookup is part of understanding the question. */
export const PULSE_PROGRESS_STEPS = ['Read', 'Understand', 'Think'] as const;
export const pulseProgressStep = (phase: PulseProgressPhase) => phase === 'read' ? 0 : phase === 'think' ? 2 : 1;

const LOOKUP_NAMES: Record<string, string> = {
  mentor: 'mentors', investor: 'angel investors', cofounder: 'co-founder listings', vc: 'VC firms',
  accelerator: 'accelerators and incubators', directory: 'directories', community: 'community posts', pedia: 'Startup Pedia',
  article: 'articles', podcast: 'podcast episodes', service: 'Marketplace services',
};

const list = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** "Using your ICP, GTM Strategy and Account tasks": only the saved results this turn really has. */
export function pulseSourcesDetail(sources: Array<{ stage: string; state: string }>): string | undefined {
  const titles = sources.filter(source => source.state === 'available' && source.stage in PULSE_STAGES)
    .map(source => PULSE_STAGES[source.stage as keyof typeof PULSE_STAGES].title);
  if (!titles.length) return undefined;
  const shown = titles.slice(0, 3);
  return `Using your ${list(titles.length > 3 ? [...shown, `${titles.length - 3} more`] : shown)}`;
}

/** "Looking up mentors and articles…" from the lookups this turn runs. */
export function pulseLookupText(kinds: string[]): string {
  const names = [...new Set(kinds.map(kind => LOOKUP_NAMES[kind]).filter(Boolean))].slice(0, 2);
  // "accelerators and incubators, VC firms", never "… and incubators and VC firms".
  return names.length ? `Looking up ${names.some(name => name.includes(' and ')) ? names.join(', ') : list(names)}…` : 'Looking it up…';
}

/** The server-sent event. `text` alone is what older screens read. */
export const pulseProgressEvent = (progress: PulseProgress) => ({ type: 'status', text: progress.text, phase: progress.phase, ...(progress.detail ? { detail: progress.detail } : {}) });

export function readPulseProgress(event: unknown): PulseProgress | null {
  if (!event || typeof event !== 'object') return null;
  const { phase, text, detail } = event as Record<string, unknown>;
  if (!PHASES.includes(phase as PulseProgressPhase) || typeof text !== 'string' || !text.trim()) return null;
  return { phase: phase as PulseProgressPhase, text: text.slice(0, 80), ...(typeof detail === 'string' && detail.trim() ? { detail: detail.slice(0, 120) } : {}) };
}
