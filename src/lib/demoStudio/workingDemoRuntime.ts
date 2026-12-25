import { demoElements, type Badge, type DemoAction, type DemoElement, type Row, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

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
  | { type: 'next' }
  | { type: 'back' }
  /** Straight to a tour step, with everything before it already done. */
  | { type: 'jump'; step: number }
  | { type: 'explore' }
  | { type: 'finish' }
  | { type: 'dismiss' }
  | { type: 'restart' };

export function initialDemoState(demo: WorkingDemoV1): DemoState {
  return {
    screen: demo.tour[0]?.screen ?? demo.screens[0].id,
    added: {}, badges: {}, checked: {}, filters: {}, columns: {}, sent: {}, fresh: null, toast: null, tour: 0, finished: false,
  };
}

let serial = 0;
const toast = (text: string): DemoState['toast'] => ({ id: ++serial, text });

function runAction(state: DemoState, elements: Map<string, DemoElement>, action: DemoAction, item?: { title: string; meta?: string }): DemoState {
  switch (action.type) {
    case 'go':
      return { ...state, screen: action.screen, toast: null };
    case 'add': {
      const source = item ?? action.item;
      const list = elements.get(action.list);
      if (!source || !list) return state;
      const row: Row = { id: `new-${++serial}`, title: source.title, ...(source.meta ? { meta: source.meta } : {}), badge: { label: 'New', tone: 'brand' } };
      const filters = { ...state.filters };
      delete filters[action.list]; // A filter must not hide what was just added.
      return {
        ...state, filters, screen: list.screen, fresh: row.id,
        added: { ...state.added, [action.list]: [row, ...(state.added[action.list] ?? [])] },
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
  return state;
}

function submit(state: DemoState, elements: Map<string, DemoElement>, id: string, values: Record<string, string>): DemoState {
  const block = elements.get(id)?.block;
  if (block?.type !== 'form') return state;
  const answers = block.fields.map((field) => (values[field.id] ?? '').trim() || field.value);
  return runAction(state, elements, block.action, { title: answers[0], ...(answers.length > 1 ? { meta: answers.slice(1).join(' · ') } : {}) });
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
  return { ...state, tour: index, screen: demo.tour[index].screen, finished: false };
}

/** True when using `id` is what the current tour step asks for. */
function fulfils(elements: Map<string, DemoElement>, target: string, id: string): boolean {
  return target === id || elements.get(id)?.block?.id === target;
}

export function reduceDemo(demo: WorkingDemoV1, state: DemoState, event: DemoEvent): DemoState {
  const elements = demoElements(demo);
  const step = state.tour === null ? null : demo.tour[state.tour];
  /** After a viewer does what the tour asked, the tour moves on by itself. */
  const follow = (id: string, next: DemoState): DemoState =>
    step && next !== state && elements.get(step.target)?.interactive && fulfils(elements, step.target, id) ? toStep(demo, next, (state.tour ?? 0) + (step.look ? 2 : 1)) : next;

  switch (event.type) {
    case 'open': return demo.screens.some((screen) => screen.id === event.screen) ? { ...state, screen: event.screen, toast: null } : state;
    case 'press': return follow(event.id, operate(state, elements, event.id));
    case 'submit': return follow(event.id, submit(state, elements, event.id, event.values));
    case 'move': return follow(event.id, move(state, elements, event.id));
    case 'send': return follow(event.id, send(state, elements, event.id, event.text));
    case 'check': return follow(event.id, { ...state, checked: { ...state.checked, [event.id]: !state.checked[event.id] }, fresh: event.id });
    case 'filter': return follow(event.list, { ...state, filters: { ...state.filters, [event.list]: event.filter } });
    case 'next': {
      if (!step || state.tour === null) return state;
      // "Next" does the step for viewers who only watch, so the story still adds up.
      return toStep(demo, elements.get(step.target)?.interactive && !step.look ? operate({ ...state, toast: null }, elements, step.target) : { ...state, toast: null }, state.tour + 1);
    }
    case 'back': return state.finished ? toStep(demo, state, demo.tour.length - 1) : state.tour ? toStep(demo, state, state.tour - 1) : state;
    case 'jump': {
      let at = initialDemoState(demo);
      for (let guard = 0; guard < Math.min(event.step, demo.tour.length - 1); guard += 1) at = reduceDemo(demo, at, { type: 'next' });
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
