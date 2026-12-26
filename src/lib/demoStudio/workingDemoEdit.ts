/** Changing a working demo by hand. Every change returns a new, checked demo, or null when it would break it. */
import { readWorkingDemo, type Design, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

type Node = Record<string, unknown> | unknown[];

const clone = (demo: WorkingDemoV1): WorkingDemoV1 => JSON.parse(JSON.stringify(demo)) as WorkingDemoV1;
const sound = (demo: WorkingDemoV1): WorkingDemoV1 | null => readWorkingDemo(demo, { wording: 'founder' }).demo;

/** Where a piece of text lives, e.g. "screens.0.blocks.1.items.2.title". */
export function readText(demo: WorkingDemoV1, path: string): string {
  const value = path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], demo);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

export function setText(demo: WorkingDemoV1, path: string, value: string): WorkingDemoV1 | null {
  const text = value.trim();
  if (!text) return null; // Every text on screen has a job; an empty one leaves a hole.
  const next = clone(demo);
  const keys = path.split('.');
  const last = keys.pop() as string;
  const parent = keys.reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], next) as Node | undefined;
  if (!parent || typeof (parent as Record<string, unknown>)[last] !== 'string') return null;
  const before = (parent as Record<string, unknown>)[last] as string;
  (parent as Record<string, unknown>)[last] = text;
  // Renaming a filter renames it on the rows it finds, or the filter would find nothing.
  if (keys[keys.length - 1] === 'filters') {
    const block = keys.slice(0, -1).reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], next) as { items: Array<{ tag?: string }> };
    block.items.forEach((row) => { if (row.tag === before) row.tag = text; });
  }
  // A side's name is what its screens carry, and a status's name is what views and totals look for.
  if (keys[0] === 'sides') next.screens.forEach((screen) => { if (screen.side === before) screen.side = text; });
  if (keys[keys.length - 1] === 'badge') renameStatus(next, before, text);
  return sound(next);
}

function renameStatus(node: unknown, before: string, after: string): void {
  if (!node || typeof node !== 'object') return;
  const item = node as Record<string, unknown>;
  if (item.label === before && typeof item.tone === 'string') item.label = after;
  for (const key of ['status', 'except']) if (item[key] === before) item[key] = after;
  Object.values(item).forEach((child) => renameStatus(child, before, after));
}

/** The details behind a selected row, as paths, so they can be changed without opening its page. */
export function detailPaths(demo: WorkingDemoV1, selected: string): Array<{ label: string; path: string }> {
  const row = selected.match(/^screens\.(\d+)\.blocks\.(\d+)\.items\.(\d+)\./);
  if (!row) return [];
  const block = demo.screens[Number(row[1])]?.blocks[Number(row[2])];
  if (block?.type !== 'list') return [];
  return (block.items[Number(row[3])]?.details ?? []).map((detail, index) => ({ label: detail.label, path: `${row[0]}details.${index}.value` }));
}

export function setColor(demo: WorkingDemoV1, color: string): WorkingDemoV1 | null {
  return /^#[0-9a-f]{6}$/i.test(color) ? sound({ ...clone(demo), color }) : null;
}

export function setDesign(demo: WorkingDemoV1, design: Design): WorkingDemoV1 | null {
  return sound({ ...clone(demo), design });
}

/** Moves a tour step. Null when it would leave its place, or when the story would stop making sense. */
export function moveStep(demo: WorkingDemoV1, index: number, by: -1 | 1): WorkingDemoV1 | null {
  const to = index + by;
  if (!demo.tour[index] || !demo.tour[to]) return null;
  const next = clone(demo);
  [next.tour[index], next.tour[to]] = [next.tour[to], next.tour[index]];
  next.tour.forEach((step) => { delete step.look; }); // Worked out again for the new order.
  return sound(next);
}

export function removeStep(demo: WorkingDemoV1, index: number): WorkingDemoV1 | null {
  if (!demo.tour[index]) return null;
  const next = clone(demo);
  next.tour.splice(index, 1);
  next.tour.forEach((step) => { delete step.look; });
  return sound(next);
}
