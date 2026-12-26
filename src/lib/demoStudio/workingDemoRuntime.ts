import { demoElements, fillText, opensPage, readAmount, sourceList, type AssistBlock, type Badge, type DemoAction, type DemoElement, type Detail, type ListBlock, type Row, type StatItem, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

/** What a viewer has done so far. The demo itself is never changed. */
export interface DemoState {
  screen: string;
  added: Record<string, Row[]>;
  badges: Record<string, Badge>;
  checked: Record<string, boolean>;
  filters: Record<string, string>;
  /** Board card id → column index. */
  columns: Record<string, number>;
  sent: Record<string, Array<{ from: 'me' | 'them'; text: string }>>;
  /** What the viewer changed on a row's own page. */
  edits: Record<string, Pick<Row, 'title' | 'value' | 'details'>>;
  /** The row whose own page is open. */
  record: string | null;
  /** Prepared texts that were asked for: which row each is about, and whether it was used. */
  written: Record<string, { row: string | null; used: boolean }>;
  /** Which of the demo's two people is looking. */
  side: string | null;
  /** The row or card that just changed, for a short highlight. */
  fresh: string | null;
  toast: { id: number; text: string } | null;
  /** Tour position; null once the viewer explores alone. */
  tour: number | null;
  finished: boolean;
}

export type DemoEvent =
  | { type: 'open'; screen: string }
  | { type: 'press'; id: string }
  | { type: 'submit'; id: string; values: Record<string, string> }
  | { type: 'check'; id: string }
  | { type: 'filter'; list: string; filter: string }
  | { type: 'move'; id: string }
  | { type: 'send'; id: string; text: string }
  | { type: 'close' }
  | { type: 'edit'; id: string; to: Pick<Row, 'title' | 'value' | 'details'> }
  | { type: 'status'; id: string; badge: Badge }
  | { type: 'write'; id: string; row?: string }
  | { type: 'use'; id: string }
  | { type: 'side'; side: string }
  | { type: 'next' }
  | { type: 'back' }
  /** Straight to a tour step, with everything before it already done. */
  | { type: 'jump'; step: number }
  | { type: 'explore' }
  | { type: 'finish' }
  | { type: 'dismiss' }
  | { type: 'restart' };

export function initialDemoState(demo: WorkingDemoV1): DemoState {
  const screen = demo.tour[0]?.screen ?? demo.screens[0].id;
  return {
    screen, edits: {}, record: null, written: {}, side: demo.sides ? demo.screens.find((item) => item.id === screen)?.side ?? demo.sides[0] : null,
    added: {}, badges: {}, checked: {}, filters: {}, columns: {}, sent: {}, fresh: null, toast: null, tour: 0, finished: false,
  };
}

/** A row as it stands now, with everything the viewer changed. */
const current = (state: DemoState, row: Row): Row => ({ ...row, ...state.edits[row.id], ...(state.badges[row.id] ? { badge: state.badges[row.id] } : {}) });
const is = (row: Row, status: string) => row.badge?.label.toLowerCase() === status.toLowerCase();

/** The rows a list shows now. A view shows the rows of the list it belongs to. */
export function rowsOf(demo: WorkingDemoV1, state: DemoState, id: string): Row[] {
  const list = demo.screens.flatMap((screen) => screen.blocks).find((block): block is ListBlock => block.type === 'list' && block.id === id);
  const source = sourceList(demo, id);
  if (!list || !source) return [];
  const rows = [...(state.added[source.id] ?? []), ...source.items].map((row) => current(state, row));
  return list.of && list.status ? rows.filter((row) => is(row, list.status!)) : rows;
}

/** One row with its list, wherever it came from. */
export function findRow(demo: WorkingDemoV1, state: DemoState, id: string): { list: ListBlock; row: Row } | null {
  for (const screen of demo.screens) for (const block of screen.blocks) {
    if (block.type !== 'list' || block.of) continue;
    const row = [...(state.added[block.id] ?? []), ...block.items].find((item) => item.id === id);
    if (row) return { list: block, row: current(state, row) };
  }
  return null;
}

/** A number that follows the rows: how many there are, or what they add up to. Null when the demo gives it as text. */
export function liveStat(demo: WorkingDemoV1, state: DemoState, item: StatItem): string | null {
  const id = item.sumOf ?? item.countOf;
  if (!id) return null;
  const rows = rowsOf(demo, state, id).filter((row) => (!item.status || is(row, item.status)) && (!item.except || !is(row, item.except)));
  if (!item.sumOf) return String(sourceList(demo, id)?.style === 'checklist' ? rows.filter((row) => !state.checked[row.id]).length : rows.length);
  const model = (sourceList(demo, id)?.items ?? []).flatMap((row) => readAmount(row.value) ?? []);
  if (!model.length) return item.value || '0';
  const amounts = rows.flatMap((row) => readAmount(row.value) ?? []);
  const total = amounts.reduce((sum, amount) => sum + amount.number, 0);
  const thousands = model.find((amount) => amount.thousands)?.thousands ?? ',';
  const [whole, rest] = Math.abs(total).toFixed([...model, ...amounts].some((amount) => amount.decimals) ? 2 : 0).split('.');
  return `${total < 0 ? '-' : ''}${model[0].before}${whole.replace(/\B(?=(\d{3})+$)/g, thousands)}${rest ? `${thousands === '.' ? ',' : '.'}${rest}` : ''}${model[0].after}`;
}

/** The rows a prepared text can be about: only those that have everything it mentions. */
export function assistRows(demo: WorkingDemoV1, state: DemoState, block: AssistBlock): Row[] {
  return block.list ? rowsOf(demo, state, block.list).filter((row) => fillText(block.text, row)) : [];
}

function write(demo: WorkingDemoV1, state: DemoState, block: AssistBlock, row?: string): DemoState {
  const rows = assistRows(demo, state, block);
  const about = rows.find((item) => item.id === row) ?? rows.find((item) => item.id === state.record) ?? rows[0];
  if (block.list && !about) return state;
  return { ...state, toast: null, written: { ...state.written, [block.id]: { row: about?.id ?? null, used: false } } };
}

function applyText(state: DemoState, block: AssistBlock): DemoState {
  const done = state.written[block.id];
  if (!done || done.used || !block.done) return state;
  return {
    ...state, written: { ...state.written, [block.id]: { ...done, used: true } }, toast: toast(block.done.message || block.done.label),
    ...(done.row && block.done.badge ? { badges: { ...state.badges, [done.row]: block.done.badge }, fresh: done.row } : {}),
  };
}

let serial = 0;
const toast = (text: string): DemoState['toast'] => ({ id: ++serial, text });

function runAction(from: DemoState, elements: Map<string, DemoElement>, action: DemoAction, item?: Omit<Row, 'id'>): DemoState {
  // An action shows its result on a screen, so an open row page makes way.
  const state = action.type === 'toast' || !from.record ? from : { ...from, record: null };
  switch (action.type) {
    case 'go':
      return { ...state, screen: action.screen, toast: null };
    case 'add': {
      const source = item ?? action.item;
      const list = elements.get(action.list);
      const block = list?.block;
      if (!source || !list || block?.type !== 'list') return state;
      // Added through a view, the row goes to the list behind it, with the status that view shows.
      const home = block.of ?? block.id;
      const base = elements.get(home)?.block;
      const statuses = base?.type === 'list' ? base.statuses : undefined;
      const badge = statuses?.find((status) => status.label === block.status) ?? statuses?.[0] ?? { label: 'New', tone: 'brand' as const };
      const row: Row = { badge, ...source, id: `new-${++serial}` };
      const filters = { ...state.filters };
      delete filters[home]; // A filter must not hide what was just added.
      return {
        ...state, filters, screen: list.screen, fresh: row.id,
        added: { ...state.added, [home]: [row, ...(state.added[home] ?? [])] },
        toast: toast(action.message || `${row.title}: added`),
      };
    }
    case 'set':
      return { ...state, badges: { ...state.badges, [action.target]: action.badge }, fresh: action.target, screen: elements.get(action.target)?.screen ?? state.screen, toast: toast(action.message || action.badge.label) };
    case 'toast':
      return { ...state, toast: toast(action.message) };
  }
}

/** Runs what an element does when pressed, with sensible defaults for blocks that hold their own state. */
function operate(state: DemoState, elements: Map<string, DemoElement>, id: string): DemoState {
  const element = elements.get(id);
  const block = element?.block;
  if (!element || !block) return state;
  if (block.type === 'form' && block.id === id) return submit(state, elements, id, {});
  if (element.action) return runAction(state, elements, element.action);
  if (block.type === 'list' && block.style === 'checklist') {
    const row = block.id === id ? block.items.find((item) => !state.checked[item.id])?.id : id;
    return row ? { ...state, checked: { ...state.checked, [row]: true }, fresh: row } : state;
  }
  if (block.type === 'board') {
    const at = (card: string, column: number) => state.columns[card] ?? column;
    const card = block.id !== id ? id : block.columns.flatMap((column, index) => column.cards.map((item) => ({ id: item.id, index: at(item.id, index) }))).find((item) => item.index < block.columns.length - 1)?.id;
    return card ? move(state, elements, card) : state;
  }
  if (block.type === 'chat') return send(state, elements, id, block.suggested);
  if (element.opens) return { ...state, record: id, fresh: null, toast: null };
  return state;
}

function submit(state: DemoState, elements: Map<string, DemoElement>, id: string, values: Record<string, string>): DemoState {
  const block = elements.get(id)?.block;
  if (block?.type !== 'form') return state;
  const answers = block.fields.map((field) => (values[field.id] ?? '').trim() || field.value);
  const list = block.action.type === 'add' ? elements.get(block.action.list)?.block : undefined;
  const base = list?.type === 'list' && list.of ? elements.get(list.of)?.block : list;
  return runAction(state, elements, block.action, {
    title: answers[0], ...(answers.length > 1 ? { meta: answers.slice(1).join(' · ') } : {}),
    ...(base?.type === 'list' && base.items.some((row) => row.details?.length) ? { details: block.fields.map((field, index): Detail => ({ label: field.label, value: answers[index] })) } : {}),
    ...((value) => (value ? { value } : {}))(base?.type === 'list' ? amountFrom(base, block.fields.map((field, index) => ({ kind: field.kind, answer: answers[index] })).slice(1)) : undefined),
  });
}

/** What the viewer typed that belongs in the list's value column, so totals count the new row too. */
function amountFrom(list: ListBlock, answers: Array<{ kind: string; answer: string }>): string | undefined {
  const model = list.items.map((row) => readAmount(row.value)).find(Boolean);
  if (!model) return undefined;
  for (const { kind, answer } of answers) {
    const amount = readAmount(answer);
    if (!amount) continue;
    if (amount.before === model.before && amount.after === model.after && (model.before || model.after)) return answer;
    if (kind === 'number' && !amount.before && !amount.after) return `${model.before}${answer}${model.after}`;
  }
  return undefined;
}

function move(state: DemoState, elements: Map<string, DemoElement>, id: string): DemoState {
  const block = elements.get(id)?.block;
  if (block?.type !== 'board') return state;
  const start = block.columns.findIndex((column) => column.cards.some((card) => card.id === id));
  if (start < 0) return state;
  const next = ((state.columns[id] ?? start) + 1) % block.columns.length;
  return { ...state, columns: { ...state.columns, [id]: next }, fresh: id, toast: toast(`→ ${block.columns[next].title}`) };
}

function send(state: DemoState, elements: Map<string, DemoElement>, id: string, text: string): DemoState {
  const block = elements.get(id)?.block;
  if (block?.type !== 'chat' || !text.trim()) return state;
  const mine = { from: 'me' as const, text: text.trim().slice(0, 300) };
  // The scripted answer fits the suggested message, so it comes once.
  const earlier = state.sent[id] ?? [];
  return { ...state, sent: { ...state.sent, [id]: [...earlier, mine, ...(earlier.length ? [] : [{ from: 'them' as const, text: block.reply }])] } };
}

function toStep(demo: WorkingDemoV1, state: DemoState, index: number): DemoState {
  if (index >= demo.tour.length) return { ...state, tour: null, finished: true, toast: null };
  const { screen, target } = demo.tour[index];
  // Two steps on one row: the second is about its own page, so that stays open.
  return { ...state, tour: index, screen, record: state.record === target ? target : null, finished: false };
}

/** True when using `id` is what the current tour step asks for. */
function fulfils(elements: Map<string, DemoElement>, target: string, id: string): boolean {
  return target === id || elements.get(id)?.block?.id === target;
}

export function reduceDemo(demo: WorkingDemoV1, state: DemoState, event: DemoEvent): DemoState {
  const next = step(demo, state, event);
  if (!demo.sides || next === state) return next;
  // Whoever owns the screen that opened is the one looking now.
  const side = demo.screens.find((screen) => screen.id === next.screen)?.side ?? next.side;
  return side === next.side ? next : { ...next, side };
}

function step(demo: WorkingDemoV1, state: DemoState, event: DemoEvent): DemoState {
  const elements = demoElements(demo);
  const now = state.tour === null ? null : demo.tour[state.tour];
  const block = (id: string) => elements.get(id)?.block as AssistBlock;
  /** After a viewer does what the tour asked, the tour moves on by itself. */
  const follow = (id: string, next: DemoState): DemoState =>
    now && next !== state && elements.get(now.target)?.interactive && fulfils(elements, now.target, id) ? toStep(demo, next, (state.tour ?? 0) + (now.look ? 2 : 1)) : next;
  /** For what opens or writes in place: the tour moves on only when the next step is about the same thing, so nobody misses it. */
  const stay = (id: string, next: DemoState): DemoState => (now?.target === id && demo.tour[(state.tour ?? 0) + 1]?.target === id ? follow(id, next) : next);

  switch (event.type) {
    case 'open': return demo.screens.some((screen) => screen.id === event.screen) ? { ...state, screen: event.screen, record: null, toast: null } : state;
    case 'side': {
      const first = demo.screens.find((screen) => screen.side === event.side);
      return first && demo.sides?.includes(event.side) ? { ...state, side: event.side, screen: first.id, record: null, toast: null } : state;
    }
    case 'close': return { ...state, record: null };
    case 'edit': return { ...state, edits: { ...state.edits, [event.id]: event.to }, fresh: event.id };
    case 'status': return { ...state, badges: { ...state.badges, [event.id]: event.badge }, fresh: event.id };
    case 'write': return stay(event.id, write(demo, state, block(event.id), event.row));
    case 'use': return follow(event.id, applyText(state, block(event.id)));
    case 'press': {
      const target = elements.get(event.id);
      if (target?.block?.type === 'assist') return step(demo, state, { type: state.written[event.id] ? 'use' : 'write', id: event.id });
      // A row the viewer just added is not part of the demo's own elements.
      if (!target) { const found = findRow(demo, state, event.id); return found && opensPage(found.list, found.row) ? { ...state, record: event.id, toast: null } : state; }
      const after = operate(state, elements, event.id);
      return target.opens ? stay(event.id, after) : follow(event.id, after);
    }
    case 'submit': return follow(event.id, submit(state, elements, event.id, event.values));
    case 'move': return follow(event.id, move(state, elements, event.id));
    case 'send': return follow(event.id, send(state, elements, event.id, event.text));
    case 'check': return follow(event.id, { ...state, checked: { ...state.checked, [event.id]: !state.checked[event.id] }, fresh: event.id });
    case 'filter': return follow(event.list, { ...state, filters: { ...state.filters, [event.list]: event.filter } });
    case 'next': {
      if (!now || state.tour === null) return state;
      // "Next" does the step for viewers who only watch, so the story still adds up.
      const quiet = { ...state, toast: null };
      const target = elements.get(now.target)?.block;
      if (target?.type === 'assist') {
        const written = state.written[target.id] ? quiet : write(demo, quiet, target);
        const again = demo.tour[state.tour + 1]?.target === target.id;
        return toStep(demo, again ? written : applyText(written, target), state.tour + 1);
      }
      return toStep(demo, elements.get(now.target)?.interactive && !now.look ? operate(quiet, elements, now.target) : quiet, state.tour + 1);
    }
    case 'back': return state.finished ? toStep(demo, state, demo.tour.length - 1) : state.tour ? toStep(demo, state, state.tour - 1) : state;
    case 'jump': {
      let at = initialDemoState(demo);
      for (let guard = 0; guard < Math.min(event.step, demo.tour.length - 1); guard += 1) at = step(demo, at, { type: 'next' });
      return { ...at, toast: null };
    }
    case 'explore': return { ...state, tour: null, finished: false };
    case 'finish': return { ...state, tour: null, finished: true, toast: null };
    case 'dismiss': return { ...state, toast: null };
    case 'restart': return initialDemoState(demo);
  }
}

/** Black or white, whichever reads better on the brand colour. */
export function inkOn(hex: string): '#ffffff' | '#111111' {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.0555 ? '#ffffff' : '#111111';
}
