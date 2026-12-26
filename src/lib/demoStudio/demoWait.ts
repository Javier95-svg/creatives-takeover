import type { DemoStage } from './workingDemo';

/** Seconds a demo usually takes from here, measured on our own runs: about 8 on a typical one, more with pictures. */
const DESIGN = 10;
const PER_SCREENSHOT = 3;
const FIX = 8;

export interface Wait { /** Seconds since the start at which we expect to be done. */ due: number; stage: DemoStage['stage'] }

export const firstWait = (shots: number): Wait => ({ due: DESIGN + PER_SCREENSHOT * shots, stage: 'designing' });

/** A stage changes the estimate: a repair or a second try adds time, a check means it is nearly there. */
export function nextWait(now: Wait, stage: DemoStage['stage'], elapsed: number, shots: number): Wait {
  if (stage === now.stage) return now;
  if (stage === 'fixing') return { stage, due: elapsed + FIX };
  if (stage === 'designing') return { stage, due: elapsed + firstWait(shots).due };
  return { stage, due: elapsed + 1 };
}

/** The bar never reaches the end by itself, and never pretends to know once the estimate has passed. */
export function waitView(wait: Wait, elapsed: number): { share: number; text: string } {
  const left = Math.ceil(wait.due - elapsed);
  const share = elapsed <= wait.due ? 0.9 * (elapsed / wait.due) : 0.9 + 0.08 * (1 - Math.exp((wait.due - elapsed) / 12));
  return { share, text: left > 1 ? `About ${left} seconds left` : elapsed - wait.due < 6 ? 'Almost ready' : 'Taking a little longer than usual. Still working.' };
}
