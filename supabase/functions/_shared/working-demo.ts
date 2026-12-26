/**
 * The working demo: a small clickable product described as data.
 *
 * The AI never writes markup or code. It picks from the blocks below and says
 * what each control does; our components draw the blocks and one reducer runs
 * them (src/lib/demoStudio/workingDemoRuntime.ts). So nothing in a shared demo
 * can execute, text stays editable, and the checker can prove that every button
 * does something and every tour step points at something that exists.
 *
 * Dependency-free: imported by the edge function and by the browser.
 */
import { forbiddenCopyTerms, placeholderCopyPattern } from './demo-copy.ts';

export const LAYOUTS = ['sidebar', 'topbar', 'phone'] as const;
export const LOOKS = ['calm', 'crisp', 'warm', 'night'] as const;
/** How the product is built on screen. A demo without one is 'classic', so older links never change. */
export const DESIGNS = ['classic', 'console', 'studio', 'notebook', 'pop'] as const;
export const TONES = ['neutral', 'good', 'warn', 'bad', 'brand'] as const;
export const ICONS = [
  'home', 'calendar', 'users', 'user', 'chart', 'inbox', 'message', 'bell', 'settings', 'search', 'cart', 'bag', 'tag',
  'heart', 'star', 'map', 'truck', 'package', 'wallet', 'card', 'file', 'folder', 'book', 'graduation', 'camera', 'music',
  'play', 'utensils', 'leaf', 'dumbbell', 'activity', 'shield', 'lock', 'tool', 'code', 'globe', 'clock', 'check', 'flag', 'zap',
] as const;

export type Layout = typeof LAYOUTS[number];
export type Look = typeof LOOKS[number];
export type Design = typeof DESIGNS[number];
export type Tone = typeof TONES[number];
export type IconName = typeof ICONS[number];

export interface Badge { label: string; tone: Tone }
export interface Detail { label: string; value: string }
/** Pressing a row without an action opens its own page, drawn by us from `details`. */
export interface Row { id: string; title: string; details?: Detail[]; meta?: string; icon?: IconName; badge?: Badge; tag?: string; value?: string; action?: DemoAction }

export type DemoAction =
  /** Open another screen. */
  | { type: 'go'; screen: string }
  /** Put a new row at the top of a list and show that list. A form supplies its own row. */
  | { type: 'add'; list: string; item?: { title: string; meta?: string }; message?: string }
  /** Change the badge of an existing row. */
  | { type: 'set'; target: string; badge: Badge; message?: string }
  /** Only a confirmation. */
  | { type: 'toast'; message: string };

export interface Field { id: string; label: string; kind: 'text' | 'longtext' | 'select' | 'date' | 'number'; value: string; options?: string[] }

export interface StatItem { label: string; value: string; note?: string; countOf?: string; /** Adds up the values of a list's rows. */ sumOf?: string; /** Count or add only rows with this status, or without it. */ status?: string; except?: string }
export type ListBlock = Extract<Block, { type: 'list' }>;
export type AssistBlock = Extract<Block, { type: 'assist' }>;

export type Block =
  | { id: string; type: 'text'; title?: string; body: string }
  | { id: string; type: 'stats'; items: StatItem[] }
  | { id: string; type: 'list'; title: string; style: 'rows' | 'cards' | 'checklist'; filters?: string[]; /** The word for "All", in the demo's language. */ all?: string; items: Row[];
    /** The statuses a row can have. The first is the one a new row starts with. */ statuses?: Badge[];
    /** A view: shows the rows of this other list, only those with `status` when it is set. It has no rows of its own. */ of?: string; status?: string }
  | { id: string; type: 'detail'; title: string; badge?: Badge; rows: Array<{ label: string; value: string }> }
  | { id: string; type: 'board'; title: string; columns: Array<{ title: string; cards: Array<{ id: string; title: string; meta?: string }> }> }
  | { id: string; type: 'chart'; title: string; unit?: string; points: Array<{ label: string; value: number }> }
  | { id: string; type: 'schedule'; title: string; days: Array<{ label: string; slots: Array<{ id: string; time: string; title: string }> }> }
  | { id: string; type: 'chat'; title: string; messages: Array<{ from: 'me' | 'them'; text: string }>; suggested: string; reply: string }
  | { id: string; type: 'form'; title: string; fields: Field[]; submit: string; action: DemoAction }
  /** Something the product writes or suggests. The text is prepared, with {title}, {value} or {Detail label} filled in from a row of `list`. */
  | { id: string; type: 'assist'; title: string; button: string; text: string; list?: string; done?: { label: string; badge?: Badge; message?: string } }
  | { id: string; type: 'buttons'; items: Array<{ id: string; label: string; primary?: boolean; action: DemoAction }> };

export interface DemoScreen { id: string; label: string; icon: IconName; title: string; subtitle?: string; blocks: Block[]; /** Who sees this screen, one of the demo's `sides`. Without it, both do. */ side?: string }
export interface TourStep { screen: string; target: string; title: string; body: string; /** Only shows the control; the next step uses it. */ look?: true }
export interface ScreenshotNote { index: number; legible: boolean; note?: string }

/** The few words our own controls need, in the demo's language. */
export const WORDS = { back: 'Back', edit: 'Edit', save: 'Save', status: 'Status', search: 'Search', sort: 'Sort', empty: 'Nothing here yet', value: 'Value' } as const;
export type Word = keyof typeof WORDS;

export interface WorkingDemoV1 {
  kind: 'working_demo';
  v: 1;
  productName: string;
  tagline: string;
  layout: Layout;
  look: Look;
  design?: Design;
  color: string;
  icon: IconName;
  screens: DemoScreen[];
  tour: TourStep[];
  end: { headline: string; cta: string };
  /** The two people who use the product, when there are two: "Client" and "Owner". */
  sides?: [string, string];
  words?: Partial<Record<Word, string>>;
  screenshots?: ScreenshotNote[];
}

export const WORKING_DEMO_LIMITS = { minScreens: 3, maxScreens: 5, maxBlocks: 5, maxItems: 8, maxDetails: 6, maxStatuses: 5, minTour: 4, maxTour: 6 } as const;

// ---------------------------------------------------------------------------
// Reading the model's answer: tidy what is harmless, report what is not.

type Raw = Record<string, unknown>;
const same = (a: string | undefined, b: string | undefined): boolean => Boolean(a) && a?.toLowerCase() === b?.toLowerCase();
const obj = (value: unknown): Raw => (value && typeof value === 'object' && !Array.isArray(value) ? value as Raw : {});
const arr = (value: unknown): Raw[] => (Array.isArray(value) ? value.map(obj) : []);
const str = (value: unknown, max: number): string =>
  (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim() : '').slice(0, max).trim();
const idOf = (value: unknown): string => str(value, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? value as T : fallback;
const optional = <T extends object>(key: string, value: T | string | undefined) => (value ? { [key]: value } : {});

function readBadge(value: unknown): Badge | undefined {
  const raw = typeof value === 'string' ? { label: value } : obj(value);
  const label = str(raw.label, 24);
  return label ? { label, tone: oneOf(raw.tone, TONES, 'neutral') } : undefined;
}

function readAction(value: unknown): DemoAction | undefined {
  const raw = obj(value);
  const message = str(raw.message, 100);
  if (raw.type === 'go') return { type: 'go', screen: idOf(raw.screen) };
  if (raw.type === 'add') {
    const title = str(obj(raw.item).title, 70);
    const meta = str(obj(raw.item).meta, 100);
    return { type: 'add', list: idOf(raw.list), ...(title ? { item: { title, ...optional('meta', meta) } } : {}), ...optional('message', message) };
  }
  if (raw.type === 'set') {
    const badge = readBadge(raw.badge);
    return badge ? { type: 'set', target: idOf(raw.target), badge, ...optional('message', message) } : undefined;
  }
  if (raw.type === 'toast' && message) return { type: 'toast', message };
  return undefined;
}

const MAX = WORKING_DEMO_LIMITS.maxItems;
const readDetails = (value: unknown, max: number): Detail[] =>
  arr(value).map((row) => ({ label: str(row.label, 32), value: str(row.value, 120) })).filter((row) => row.label && row.value).slice(0, max);

function readBlock(raw: Raw, fallbackId: string): Block | null {
  const id = idOf(raw.id) || fallbackId;
  const title = str(raw.title, 60);
  const child = (value: unknown, index: number) => idOf(value) || `${id}-${index + 1}`;
  switch (raw.type) {
    case 'text': {
      const body = str(raw.body, 320);
      return body ? { id, type: 'text', body, ...optional('title', title) } : null;
    }
    case 'stats': {
      const items = arr(raw.items).slice(0, 4).map((item): StatItem => ({
        label: str(item.label, 32), value: str(item.value, 24), ...optional('note', str(item.note, 40)), ...optional('countOf', idOf(item.countOf)),
        ...optional('sumOf', idOf(item.sumOf)), ...optional('status', str(item.status, 24)), ...optional('except', str(item.except, 24)),
      })).filter((item) => item.label && (item.value || item.countOf || item.sumOf));
      return items.length ? { id, type: 'stats', items } : null;
    }
    case 'list': {
      const filters = Array.isArray(raw.filters) ? [...new Set(raw.filters.map((item) => str(item, 20)).filter(Boolean))].slice(0, 4) : [];
      const items = arr(raw.items).slice(0, MAX).map((item, index): Row => {
        const badge = readBadge(item.badge);
        const action = readAction(item.action);
        const value = str(item.value, 20);
        const repeats = [str(item.tag, 20), badge?.label].some((word) => word?.toLowerCase() === value.toLowerCase());
        return {
          id: child(item.id, index), title: str(item.title, 70), ...optional('meta', str(item.meta, 100)), ...optional('tag', str(item.tag, 20)),
          ...optional('value', repeats ? '' : value), ...(item.icon ? { icon: oneOf(item.icon, ICONS, 'check') } : {}),
          ...(badge ? { badge } : {}), ...(action ? { action } : {}),
          ...((details) => (details.length ? { details } : {}))(readDetails(item.details, WORKING_DEMO_LIMITS.maxDetails)),
        };
      }).filter((item) => item.title);
      // A filter that matches no row would empty the list, so it is dropped.
      const used = filters.filter((filter) => items.some((item) => item.tag === filter));
      const of = idOf(raw.of);
      const statuses = (Array.isArray(raw.statuses) ? raw.statuses : []).flatMap((item) => readBadge(item) ?? []).filter((item, index, all) => all.findIndex((other) => same(other.label, item.label)) === index).slice(0, WORKING_DEMO_LIMITS.maxStatuses);
      return items.length || of ? { id, type: 'list', title, style: oneOf(raw.style, ['rows', 'cards', 'checklist'] as const, 'rows'), items, ...(statuses.length ? { statuses } : {}), ...(of ? { of, ...optional('status', str(raw.status, 24)) } : {}), ...(used.length > 1 ? { filters: used, all: str(raw.all, 14) || 'All' } : {}) } : null;
    }
    case 'detail': {
      const rows = readDetails(raw.rows, MAX);
      const badge = readBadge(raw.badge);
      return rows.length ? { id, type: 'detail', title, rows, ...(badge ? { badge } : {}) } : null;
    }
    case 'board': {
      let count = 0;
      const columns = arr(raw.columns).slice(0, 4).map((column) => ({
        title: str(column.title, 24),
        cards: arr(column.cards).slice(0, 4).map((card) => ({ id: idOf(card.id) || `${id}-card-${++count}`, title: str(card.title, 60), ...optional('meta', str(card.meta, 60)) })).filter((card) => card.title),
      })).filter((column) => column.title);
      return columns.length > 1 && columns.some((column) => column.cards.length) ? { id, type: 'board', title, columns } : null;
    }
    case 'chart': {
      const points = arr(raw.points).slice(0, 12).map((point) => ({ label: str(point.label, 14), value: Number(point.value) }))
        .filter((point) => point.label && Number.isFinite(point.value) && point.value >= 0);
      return points.length > 1 && points.some((point) => point.value > 0) ? { id, type: 'chart', title, points, ...optional('unit', str(raw.unit, 12)) } : null;
    }
    case 'schedule': {
      let count = 0;
      const days = arr(raw.days).slice(0, 7).map((day) => ({
        label: str(day.label, 14),
        slots: arr(day.slots).slice(0, 5).map((slot) => ({ id: idOf(slot.id) || `${id}-slot-${++count}`, time: str(slot.time, 12), title: str(slot.title, 50) })).filter((slot) => slot.title),
      })).filter((day) => day.label);
      return days.length > 1 && days.some((day) => day.slots.length) ? { id, type: 'schedule', title, days } : null;
    }
    case 'chat': {
      const messages = arr(raw.messages).slice(0, 6).map((message) => ({ from: message.from === 'me' ? 'me' as const : 'them' as const, text: str(message.text, 220) })).filter((message) => message.text);
      return messages.length ? { id, type: 'chat', title, messages, suggested: str(raw.suggested, 140), reply: str(raw.reply, 220) } : null;
    }
    case 'form': {
      const fields = arr(raw.fields).slice(0, 5).map((field, index): Field => {
        const options = Array.isArray(field.options) ? [...new Set(field.options.map((item) => str(item, 40)).filter(Boolean))].slice(0, 6) : [];
        const kind = oneOf(field.kind, ['text', 'longtext', 'select', 'date', 'number'] as const, 'text');
        const value = str(field.value, 140);
        if (kind === 'select' && options.length > 1) return { id: child(field.id, index), label: str(field.label, 40), kind, options, value: options.includes(value) ? value : options[0] };
        return { id: child(field.id, index), label: str(field.label, 40), kind: kind === 'select' ? 'text' : kind, value: value || options[0] || '' };
      }).filter((field) => field.label);
      const action = readAction(raw.action);
      return fields.length && action ? { id, type: 'form', title, fields, submit: str(raw.submit, 30), action } : null;
    }
    case 'assist': {
      const text = str(raw.text, 500);
      const done = obj(raw.done);
      const badge = readBadge(done.badge);
      const label = str(done.label, 32);
      return text && str(raw.button, 32) ? { id, type: 'assist', title, button: str(raw.button, 32), text, ...optional('list', idOf(raw.list)), ...(label ? { done: { label, ...(badge ? { badge } : {}), ...optional('message', str(done.message, 100)) } } : {}) } : null;
    }
    case 'buttons': {
      const items = arr(raw.items).slice(0, 3).flatMap((item, index) => {
        const action = readAction(item.action);
        const label = str(item.label, 32);
        return action && label ? [{ id: child(item.id, index), label, action, ...(item.primary === true ? { primary: true } : {}) }] : [];
      });
      return items.length ? { id, type: 'buttons', items } : null;
    }
    default:
      return null;
  }
}

/** Told to the model when a block had to be dropped. */
const NEEDS: Record<string, string> = {
  text: 'needs a body', stats: 'needs items with a label and a value', list: 'needs items with a title', detail: 'needs rows with a label and a value',
  board: 'needs at least 2 columns and a card', chart: 'needs at least 2 points with numbers', schedule: 'needs at least 2 days and a slot',
  chat: 'needs messages', assist: 'needs a button and a text', form: 'needs labelled fields and an action that does something', buttons: 'every button needs a label and an action that does something',
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Claims a demo cannot back up. Sample rows may hold numbers; the pitch around them may not. */
const CLAIM = /\b\d+(?:[.,]\d+)?\s?(?:%|percent\b|x\b(?!\d))|\btrusted by\b|\bloved by\b|\baward[- ]winning\b|\bguaranteed?\b|\b#1\b|\bnumber one\b|\bthousands of (?:customers|users|teams|businesses)\b/i;
const FILLER = /\blorem ipsum\b|\bjohn doe\b|\bjane doe\b|\b(?:item|example|sample|placeholder|product|user|client|task|option|card) ?(?:#|no\.? ?)?\d{1,2}\b|\bfoo\b|\bacme\b/i;
const LINK = /https?:\/\/|\bwww\./i;

/** Rows open their own page once the list says more about them than it shows. All of its rows do, so none feels broken. */
export const opensPage = (list: ListBlock, row: Row): boolean => !row.action && list.style !== 'checklist' && list.items.some((item) => item.details?.length);

/** The list whose rows a block shows: itself, or the one it is a view of. */
export function sourceList(demo: Pick<WorkingDemoV1, 'screens'>, id: string): ListBlock | undefined {
  const lists = demo.screens.flatMap((screen) => screen.blocks.filter((block): block is ListBlock => block.type === 'list'));
  const list = lists.find((block) => block.id === id);
  return list?.of ? lists.find((block) => block.id === list.of) : list;
}

/** Reads "$1,200", "1.200 €" or "45 min". Null for dates, times and words. */
export function readAmount(text: string | undefined): { before: string; number: number; after: string; thousands?: string; decimals: number } | null {
  const parts = (text ?? '').trim().match(/^([^\d]*)(\d[\d.,' \u00a0\u202f]*\d|\d)([^\d]*)$/);
  if (!parts) return null;
  const decimal = parts[2].match(/[.,](\d{1,2})$/);
  const whole = decimal ? parts[2].slice(0, -decimal[0].length) : parts[2];
  const number = Number(`${whole.replace(/\D/g, '')}.${decimal?.[1] ?? 0}`);
  const thousands = whole.match(/\D/)?.[0] ?? (decimal?.[0][0] === ',' ? '.' : undefined);
  return { before: parts[1].trimStart(), number: /[-\u2212]\s*$|^\s*[-\u2212]/.test(parts[1]) ? -number : number, after: parts[3].trimEnd(), ...(thousands ? { thousands } : {}), decimals: decimal ? 2 : 0 };
}

export const PLACEHOLDER = /\{([^{}]{1,40})\}/g;

/** The prepared text for one row. Null when the row lacks something the text needs. */
export function fillText(text: string, row: Pick<Row, 'title' | 'meta' | 'value' | 'badge' | 'details'> | null): string | null {
  let whole = true;
  const filled = text.replace(PLACEHOLDER, (_, name: string) => {
    const key = name.trim().toLowerCase();
    const value = row && ({ title: row.title, meta: row.meta, value: row.value, status: row.badge?.label }[key] ?? row.details?.find((detail) => detail.label.toLowerCase() === key)?.value);
    if (!value) whole = false;
    return value || '';
  });
  return whole ? filled : null;
}

const wordsIn = (...texts: Array<string | undefined>): Set<string> => new Set(texts.join(' ').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((part) => part.length > 2 && !['list', 'block', 'the', 'new', 'add'].includes(part)).map((part) => part.replace(/s$/, '')));
const inCommon = (a: Set<string>, b: Set<string>): number => [...a].filter((part) => b.has(part)).length;

/** An AI often calls a list "plants" and forgets to give it that id. The words, or there being only one list, tell which it meant. */
function nameLists(demo: WorkingDemoV1): void {
  const blocks = demo.screens.flatMap((screen) => screen.blocks);
  const lists = blocks.filter((block): block is ListBlock => block.type === 'list' && !block.of && block.items.length > 0);
  const elements = demoElements(demo);
  const meant = (id: string, count = false): string => {
    if (!id || elements.has(id) || demo.screens.some((screen) => screen.id === id)) return id;
    const asked = wordsIn(id);
    const [best] = lists.map((list) => ({ list, score: inCommon(asked, wordsIn(list.id, list.title)) })).sort((a, b) => b.score - a.score);
    if (best?.score) return best.list.id;
    if (lists.length === 1) return lists[0].id;
    // A number counted from the wrong list would be false, so only an action may fall back on the main list.
    return count ? id : lists.find((list) => list.statuses || list.items.some((row) => row.details))?.id ?? id;
  };
  elements.forEach(({ action }) => { if (action?.type === 'add') action.list = meant(action.list); });
  blocks.forEach((block) => {
    if (block.type === 'list' && block.of) block.of = meant(block.of);
    if (block.type === 'assist' && block.list) block.list = meant(block.list);
    if (block.type === 'stats') block.items.forEach((item) => { if (item.countOf) item.countOf = meant(item.countOf, true); if (item.sumOf) item.sumOf = meant(item.sumOf, true); });
  });
}

/**
 * Connects the parts that depend on each other: views, live numbers, prepared texts and the two sides.
 * What the AI mislabelled is mended or left out, because asking it again costs the founder 10 to 20 seconds.
 */
function connect(demo: WorkingDemoV1, errors: string[], byAi: boolean): void {
  const lists = () => demo.screens.flatMap((screen) => screen.blocks.filter((block): block is ListBlock => block.type === 'list'));
  const real = (id: string | undefined) => lists().find((list) => !list.of && (list.id === id || list.items.some((row) => row.id === id)));
  const targeted = (id: string) => demo.tour.some((step) => step.target === id);
  const drop = (screen: DemoScreen, block: Block, why: string) => {
    if (screen.blocks.length < 2 || (targeted(block.id) && !byAi)) errors.push(`${block.id}: ${why}`);
    else screen.blocks = screen.blocks.filter((item) => item !== block);
  };
  /** A status somebody filters by or sets has to be one the rows can have. */
  const allow = (list: ListBlock, badge: Badge): string => {
    const known = (list.statuses ??= list.items.flatMap((row) => row.badge ?? []).filter((item, index, all) => all.findIndex((other) => same(other.label, item.label)) === index).slice(0, WORKING_DEMO_LIMITS.maxStatuses - 1));
    const found = known.find((item) => same(item.label, badge.label)) ?? list.items.find((row) => same(row.badge?.label, badge.label))?.badge;
    if (!found) known.push(badge);
    return found?.label ?? badge.label;
  };

  // A list that names a list that is not there still works when it brought its own rows.
  lists().forEach((list) => { if (list.of && (list.of === list.id || !lists().some((other) => other.id === list.of && other.items.length && !other.of))) { const source = real(list.of); if (source && source !== list) list.of = source.id; else { delete list.of; delete list.status; } } });
  demo.screens.forEach((screen) => [...screen.blocks].forEach((block) => {
    if (block.type === 'list') {
      const source = block.of ? real(block.of) : undefined;
      if (source) {
        block.items = [];
        delete block.filters; delete block.all; delete block.statuses;
        if (block.style === 'checklist') block.style = 'rows';
        if (block.status) block.status = allow(source, { label: block.status, tone: 'neutral' });
      } else if (!block.items.length) drop(screen, block, '"of" must name another list, or the list needs items');
    }
    if (block.type === 'stats') {
      block.items = block.items.filter((item) => {
        const source = sourceList(demo, item.sumOf ?? '') ?? real(item.sumOf);
        if (item.sumOf && source) {
          const amounts = source.items.flatMap((row) => readAmount(row.value) ?? []);
          // Adding dollars to hours would be a wrong number, which is worse than a still one.
          if (amounts.length > 1 && amounts.every((amount) => amount.before === amounts[0].before && amount.after === amounts[0].after)) item.sumOf = lists().some((list) => list.id === item.sumOf) ? item.sumOf : source.id;
          else delete item.sumOf;
        } else delete item.sumOf;
        if (item.sumOf) delete item.countOf;
        const counted = source && item.sumOf ? source : sourceList(demo, item.countOf ?? '') ?? real(item.countOf);
        for (const key of ['status', 'except'] as const) {
          if (!item[key]) continue;
          if (counted && (item.sumOf || item.countOf)) item[key] = allow(counted, { label: item[key], tone: 'neutral' });
          else delete item[key];
        }
        return Boolean(item.value || item.countOf || item.sumOf);
      });
      if (!block.items.length) drop(screen, block, 'needs items with a label and a value');
    }
    if (block.type === 'assist') {
      const source = block.list ? sourceList(demo, block.list) ?? real(block.list) : undefined;
      if (source) {
        block.list = source.id;
        if (block.done?.badge) block.done.badge = { ...block.done.badge, label: allow(source, block.done.badge) };
      } else { delete block.list; if (block.done) delete block.done.badge; }
      const fits = source ? source.items.some((row) => fillText(block.text, row)) : fillText(block.text, null);
      if (!fits) drop(screen, block, 'its text uses a {placeholder} that is not "title", "value" or the label of a detail in the rows of its "list"');
    }
  }));

  if (demo.sides) {
    const [one, two] = demo.sides;
    demo.screens.forEach((screen) => { if (!screen.side) return; const side = demo.sides?.find((name) => same(name, screen.side)); if (side) screen.side = side; else delete screen.side; });
    if (same(one, two) || ![one, two].every((side) => demo.screens.some((screen) => screen.side === side))) delete demo.sides;
  }
  if (!demo.sides) demo.screens.forEach((screen) => { delete screen.side; });
}

/** Everything a viewer can press or that a tour can point at, with its screen. */
export interface DemoElement { screen: string; block: Block | null; action?: DemoAction; interactive: boolean; badgeable: boolean; /** A row that opens its own page. */ opens?: boolean }

export function demoElements(demo: Pick<WorkingDemoV1, 'screens'>): Map<string, DemoElement> {
  const map = new Map<string, DemoElement>();
  for (const screen of demo.screens) {
    for (const block of screen.blocks) {
      const put = (id: string, rest: Partial<DemoElement> = {}) => map.set(id, { screen: screen.id, block, interactive: false, badgeable: false, ...rest });
      put(block.id, { interactive: ['form', 'board', 'chat', 'assist'].includes(block.type) || (block.type === 'list' && (block.style === 'checklist' || Boolean(block.filters))), ...(block.type === 'form' ? { action: block.action } : {}), badgeable: block.type === 'detail' });
      if (block.type === 'list') block.items.forEach((item) => {
        const opens = opensPage(block, item);
        put(item.id, { action: item.action, interactive: Boolean(item.action) || block.style === 'checklist' || opens, badgeable: true, ...(opens ? { opens } : {}) });
      });
      if (block.type === 'buttons') block.items.forEach((item) => put(item.id, { action: item.action, interactive: true }));
      if (block.type === 'board') block.columns.forEach((column) => column.cards.forEach((card) => put(card.id, { interactive: true })));
      if (block.type === 'schedule') block.days.forEach((day) => day.slots.forEach((slot) => put(slot.id)));
    }
  }
  return map;
}

/** Drops or straightens what an AI got mechanically wrong. Asking it again costs the founder 8 to 20 seconds; wording it must rewrite still goes back. */
function mend(demo: WorkingDemoV1): void {
  // References mean the first holder of an id, so later ones take a new name.
  const taken = new Set<string>();
  const own = (part: { id: string }) => { const base = part.id; for (let copy = 2; taken.has(part.id); copy += 1) part.id = `${base}-${copy}`; taken.add(part.id); };
  demo.screens.forEach(own);
  demo.screens.forEach((screen) => screen.blocks.forEach((block) => {
    own(block);
    if (block.type === 'list' || block.type === 'buttons') block.items.forEach(own);
    if (block.type === 'board') block.columns.forEach((column) => column.cards.forEach(own));
    if (block.type === 'schedule') block.days.forEach((day) => day.slots.forEach(own));
    if (block.type === 'form') { const filled = block.fields.filter((field) => field.value); if (filled.length) block.fields = filled; block.fields.forEach((field) => { field.value = field.value.replace(/https?:\/\/|\bwww\./gi, ''); }); }
    // An unusable detail is one line of a row's page; the row is fine without it.
    if (block.type === 'list') block.items.forEach((item) => {
      if (!item.details) return;
      item.details = item.details.filter(({ label, value }) => ![label, value].some((text) => LINK.test(text) || FILLER.test(text) || placeholderCopyPattern.test(text) || forbiddenCopyTerms.some((word) => text.toLowerCase().includes(word))));
      if (!item.details.length) delete item.details;
    });
  }));

  const elements = demoElements(demo);
  const leadsNowhere = (action: DemoAction | undefined, screen: string) => (action?.type === 'go' && (action.screen === screen || !demo.screens.some((other) => other.id === action.screen))) || (action?.type === 'set' && !elements.get(action.target)?.badgeable);
  demo.screens.forEach((screen) => screen.blocks.forEach((block) => {
    if (block.type === 'list') block.items.forEach((item) => { if (leadsNowhere(item.action, screen.id)) delete item.action; });
    if (block.type === 'buttons') { const working = block.items.filter((item) => !leadsNowhere(item.action, screen.id)); if (working.length) block.items = working; }
  }));

  const pointed = demoElements(demo);
  const fields = new Set(demo.screens.flatMap((screen) => screen.blocks.flatMap((block) => (block.type === 'form' ? block.fields.map((field) => field.id) : []))));
  // The step names its screen, so a wrong target can only mean one of the few things there.
  demo.tour.forEach((step, index) => {
    if (pointed.has(step.target) || fields.has(step.target)) return;
    const near = demo.screens.find((screen) => screen.id === step.screen)?.blocks ?? [];
    const asked = wordsIn(step.target, step.title);
    const score = (block: Block) => (step.target.includes(block.type) || (block.type === 'form' && step.target.includes('submit')) ? 4 : 0)
      + inCommon(asked, wordsIn(block.id, 'title' in block ? block.title : '', block.type === 'assist' ? block.button : '', block.type === 'form' ? block.submit : ''))
      + (pointed.get(block.id)?.interactive ? 0.5 : 0) - (demo.tour[index - 1]?.target === block.id ? 0.7 : 0);
    const [best] = [...near].sort((a, b) => score(b) - score(a));
    if (best) step.target = best.id;
  });
  const found = demo.tour.filter((step) => pointed.has(step.target) || fields.has(step.target));
  if (found.length >= WORKING_DEMO_LIMITS.minTour) demo.tour = found;
  // A sentence with an unproven number can go when another one still explains the step.
  demo.tour.forEach((step) => {
    const kept = (step.body.match(/[^.!?]+(?:[.!?]+(?=\s|$)|[.!?]+|$)/g) ?? []).filter((sentence) => !CLAIM.test(sentence)).join('').trim();
    if (kept.length >= 20) step.body = kept;
  });
}

export interface WorkingDemoResult { demo: WorkingDemoV1 | null; errors: string[] }

export interface ReadOptions {
  /**
   * 'ai' (default) also holds the wording to our rules: no unproven claims, filler or links.
   * 'founder' checks only that the demo works. The founder may state what they can prove.
   */
  wording?: 'ai' | 'founder';
  /** Wording the founder already approved, so a later AI change is not blamed for it. */
  known?: ReadonlySet<string>;
}

/** Reads an untrusted value into a demo. `demo` is null unless every rule holds. */
export function readWorkingDemo(value: unknown, { wording = 'ai', known }: ReadOptions = {}): WorkingDemoResult {
  // The stock company name an AI reaches for, whatever it is told.
  const raw = obj(wording === 'ai' && !known && value ? JSON.parse(JSON.stringify(value).replace(/\bacme\b/gi, 'Larkfield')) : value);
  const errors: string[] = [];
  const limits = WORKING_DEMO_LIMITS;
  const rawScreens = arr(raw.screens);

  const screens: DemoScreen[] = rawScreens.slice(0, limits.maxScreens).map((screen, index) => {
    const id = idOf(screen.id) || `screen-${index + 1}`;
    const rawBlocks = arr(screen.blocks).slice(0, limits.maxBlocks);
    const blocks = rawBlocks.flatMap((block, position) => {
      const read = readBlock(block, `${id}-block-${position + 1}`);
      if (!read) errors.push(`screens.${id}: block ${position + 1} (${str(block.type, 20) || 'no type'}) ${NEEDS[str(block.type, 20)] ?? 'is not a known block'}`);
      if (block.type === 'buttons' && read?.type === 'buttons' && read.items.length < Math.min(3, arr(block.items).length)) errors.push(`${read.id}: every button needs a label and an action that does something`);
      if (block.type === 'list' && read?.type === 'list') arr(block.items).slice(0, MAX).forEach((item, row) => { if (item.action && !readAction(item.action)) errors.push(`${read.id}: row ${row + 1} has an action that does nothing`); });
      return read ? [read] : [];
    });
    if (!blocks.length) errors.push(`screens.${id}: needs at least one block`);
    return { id, ...optional('side', str(screen.side, 16)), label: str(screen.label, 18) || str(screen.title, 18), icon: oneOf(screen.icon, ICONS, 'home'), title: str(screen.title, 60), blocks, ...optional('subtitle', str(screen.subtitle, 120)) };
  });
  if (rawScreens.length < limits.minScreens || rawScreens.length > limits.maxScreens) errors.push(`screens: needs ${limits.minScreens} to ${limits.maxScreens}, got ${rawScreens.length}`);

  const demo: WorkingDemoV1 = {
    kind: 'working_demo', v: 1,
    productName: str(raw.productName, 40), tagline: str(raw.tagline, 120),
    layout: oneOf(raw.layout, LAYOUTS, 'sidebar'), look: oneOf(raw.look, LOOKS, 'calm'),
    ...(DESIGNS.includes(raw.design as Design) ? { design: raw.design as Design } : {}),
    color: HEX.test(str(raw.color, 7)) ? str(raw.color, 7).toLowerCase() : '#3f5bd9', icon: oneOf(raw.icon, ICONS, 'zap'),
    screens,
    tour: arr(raw.tour).slice(0, limits.maxTour).map((step) => ({ screen: idOf(step.screen), target: idOf(step.target), title: str(step.title, 60), body: str(step.body, 200), ...(step.look === true ? { look: true as const } : {}) })),
    end: { headline: str(obj(raw.end).headline, 90), cta: str(obj(raw.end).cta, 32) || 'Get early access' },
    ...((sides) => (sides.length === 2 ? { sides: sides as [string, string] } : {}))((Array.isArray(raw.sides) ? raw.sides : []).map((side) => str(side, 16)).filter(Boolean)),
    ...((words) => (words.length ? { words: Object.fromEntries(words) } : {}))((Object.keys(WORDS) as Word[]).flatMap((word) => { const text = str(obj(raw.words)[word], 24); return text ? [[word, text]] : []; })),
    ...(Array.isArray(raw.screenshots) ? { screenshots: arr(raw.screenshots).slice(0, 3).map((shot, index) => ({ index: Number.isInteger(shot.index) ? Number(shot.index) : index, legible: shot.legible !== false, ...optional('note', str(shot.note, 160)) })) } : {}),
  };

  if (wording === 'ai') nameLists(demo);
  connect(demo, errors, wording === 'ai');
  if (!demo.productName) errors.push('productName is required');
  if (!demo.tagline) errors.push('tagline is required');
  if (!demo.end.headline) errors.push('end.headline is required');

  if (wording === 'ai') mend(demo);

  // Ids are the wiring, so a repeated one would send a click to the wrong place.
  const seen = new Set<string>();
  const claimId = (id: string) => { if (seen.has(id)) errors.push(`id "${id}" is used twice; every id must be unique`); seen.add(id); };
  screens.forEach((screen) => {
    claimId(screen.id);
    if (!screen.title) errors.push(`screens.${screen.id}: title is required`);
    screen.blocks.forEach((block) => {
      claimId(block.id);
      if (block.type === 'list') block.items.forEach((item) => claimId(item.id));
      if (block.type === 'buttons') block.items.forEach((item) => claimId(item.id));
      if (block.type === 'board') block.columns.forEach((column) => column.cards.forEach((card) => claimId(card.id)));
      if (block.type === 'schedule') block.days.forEach((day) => day.slots.forEach((slot) => claimId(slot.id)));
      if (block.type === 'form') {
        if (!block.submit) errors.push(`${block.id}: submit label is required`);
        block.fields.forEach((field) => { if (!field.value) errors.push(`${block.id}: field "${field.label}" needs a realistic example value`); });
      }
      if (block.type === 'chat' && (!block.suggested || !block.reply)) errors.push(`${block.id}: chat needs "suggested" and "reply"`);
    });
  });

  const screenIds = new Set(screens.map((screen) => screen.id));
  const elements = demoElements(demo);
  const lists = new Set(screens.flatMap((screen) => screen.blocks.filter((block) => block.type === 'list').map((block) => block.id)));
  // The model often points at a field; the viewer uses the form around it.
  const formOf = new Map(screens.flatMap((screen) => screen.blocks.flatMap((block) => block.type === 'form' ? block.fields.map((field): [string, string] => [field.id, block.id]) : [])));
  demo.tour.forEach((step) => { if (!elements.has(step.target)) step.target = formOf.get(step.target) ?? step.target; });
  // "Add to" often names a row, or the screen, instead of the list itself. When
  // that leaves only one possible list, it is a naming slip and not a fault.
  const listFor = (id: string): string => {
    if (lists.has(id)) return id;
    const element = elements.get(id);
    if (element?.block?.type === 'list') return element.block.id;
    const onScreen = screens.find((screen) => screen.id === (element?.screen ?? id))?.blocks.filter((block) => block.type === 'list') ?? [];
    return onScreen.length === 1 ? onScreen[0].id : id;
  };
  elements.forEach(({ action, block }, id) => {
    if (action?.type === 'add') action.list = listFor(action.list);
    if (block?.type === 'stats' && block.id === id) block.items.forEach((item) => {
      if (!item.countOf) return;
      item.countOf = listFor(item.countOf);
      if (!lists.has(item.countOf) && item.value) delete item.countOf;
    });
  });
  // Two steps in a row on one control read as "here it is", then "use it".
  demo.tour.forEach((step, index) => { if (elements.get(step.target)?.action && demo.tour[index + 1]?.target === step.target) step.look = true; });
  // An added row the tour never shows: point at the form instead of asking for a press nobody sees the result of.
  if (wording === 'ai') demo.tour.forEach((step, index) => {
    const action = elements.get(step.target)?.action;
    const shown = action?.type === 'add' ? elements.get(action.list)?.screen : undefined;
    const next = demo.tour[index + 1];
    if (shown && (next ? elements.get(next.target)?.screen : undefined) !== shown) step.look = true;
  });
  let changes = 0;
  elements.forEach(({ action, block, screen }, id) => {
    if (block?.type === 'stats') block.items.forEach((item) => { if (item.countOf && !lists.has(item.countOf)) errors.push(`${block.id}: countOf "${item.countOf}" is not a list`); });
    if (block && block.id === id && (['board', 'chat'].includes(block.type) || (block.type === 'assist' && block.done?.badge))) changes += 1;
    // On its own page, a row's status and details can be changed.
    if (block && block.id === id && block.type === 'list' && (block.style === 'checklist' || (block.statuses && block.items.some((row) => opensPage(block, row))))) changes += 1;
    if (!action) return;
    if (action.type === 'go' && !screenIds.has(action.screen)) errors.push(`${id}: goes to "${action.screen}", which is not a screen`);
    if (action.type === 'go' && action.screen === screen) errors.push(`${id}: goes to the screen it is already on`);
    if (action.type === 'add') {
      if (!lists.has(action.list)) errors.push(`${id}: adds to "${action.list}", which is not a list block`);
      if (!action.item && block?.type !== 'form') errors.push(`${id}: "add" needs an item with a title`);
      changes += 1;
    }
    if (action.type === 'set') {
      if (!elements.get(action.target)?.badgeable) errors.push(`${id}: "set" target "${action.target}" is not a list row or detail block`);
      changes += 1;
    }
  });
  if (!changes) errors.push('nothing in the product changes when it is used; add a form, a board or a button that adds or updates something');

  if (demo.tour.length < limits.minTour) errors.push(`tour: needs ${limits.minTour} to ${limits.maxTour} steps`);
  let hands = 0;
  demo.tour.forEach((step, index) => {
    const element = elements.get(step.target);
    if (!element) errors.push(`tour step ${index + 1}: target "${step.target}" does not exist`);
    else if (element.screen !== step.screen) {
      // The target decides the screen; a mislabelled one is harmless.
      step.screen = element.screen;
    }
    if (element?.interactive) hands += 1;
    if (!step.title || !step.body) errors.push(`tour step ${index + 1}: title and body are required`);
  });
  demo.tour.forEach((step, index) => {
    const action = elements.get(step.target)?.action;
    const next = demo.tour[index + 1];
    if (action && !step.look && action.type === 'add' && lists.has(action.list) && next?.screen !== elements.get(action.list)?.screen) errors.push(`tour step ${index + 1} adds to "${action.list}"; the next step must point at "${action.list}" to show the result`);
  });
  if (demo.tour.length && hands < 2) errors.push('tour: at least 2 steps must point at something the viewer can press');
  if (demo.tour.length && new Set(demo.tour.map((step) => step.screen)).size < 2) errors.push('tour: must visit at least 2 screens');

  if (wording === 'founder') return { demo: errors.length ? null : demo, errors: [...new Set(errors)] };

  // The words around the product make promises; the rows inside it are sample data.
  const pitch: Array<[string, string]> = [['tagline', demo.tagline], ['end.headline', demo.end.headline], ...demo.tour.flatMap((step, index): Array<[string, string]> => [[`tour step ${index + 1}`, step.title], [`tour step ${index + 1}`, step.body]])];
  pitch.forEach(([where, text]) => { if (!known?.has(text) && CLAIM.test(text)) errors.push(`${where}: states a number or claim nobody has proven ("${text.match(CLAIM)?.[0].trim()}")`); });
  const templates = new Set(screens.flatMap((screen) => screen.blocks.flatMap((block) => (block.type === 'assist' ? [block.text] : []))));
  walk({ ...demo, color: '', screenshots: [] }, (found, path) => {
    if (known?.has(found)) return;
    const text = templates.has(found) ? found.replace(PLACEHOLDER, 'it') : found;
    if (LINK.test(text)) errors.push(`${path}: remove the web address`);
    if (placeholderCopyPattern.test(text) || FILLER.test(text)) errors.push(`${path}: "${text.slice(0, 40)}" is filler; write a realistic value`);
    const term = forbiddenCopyTerms.find((word) => text.toLowerCase().includes(word));
    if (term) errors.push(`${path}: remove the word "${term}"`);
  });

  return { demo: errors.length ? null : demo, errors: [...new Set(errors)] };
}

/** Every piece of wording in a demo, for `ReadOptions.known`. */
export function demoWording(demo: WorkingDemoV1): Set<string> {
  const words = new Set<string>();
  walk(demo, (text) => words.add(text));
  return words;
}

const ID_KEYS = new Set(['id', 'screen', 'target', 'list', 'countOf', 'sumOf', 'of', 'design', 'kind', 'type', 'icon']);
function walk(value: unknown, visit: (text: string, path: string) => void, path = 'demo') {
  if (typeof value === 'string') { if (value) visit(value, path); return; }
  if (Array.isArray(value)) { value.forEach((item, index) => walk(item, visit, `${path}.${index}`)); return; }
  if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => { if (!ID_KEYS.has(key)) walk(item, visit, `${path}.${key}`); });
}
