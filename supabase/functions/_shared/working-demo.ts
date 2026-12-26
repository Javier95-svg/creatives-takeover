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
export interface Row { id: string; title: string; meta?: string; icon?: IconName; badge?: Badge; tag?: string; value?: string; action?: DemoAction }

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

export type Block =
  | { id: string; type: 'text'; title?: string; body: string }
  | { id: string; type: 'stats'; items: Array<{ label: string; value: string; note?: string; countOf?: string }> }
  | { id: string; type: 'list'; title: string; style: 'rows' | 'cards' | 'checklist'; filters?: string[]; /** The word for "All", in the demo's language. */ all?: string; items: Row[] }
  | { id: string; type: 'detail'; title: string; badge?: Badge; rows: Array<{ label: string; value: string }> }
  | { id: string; type: 'board'; title: string; columns: Array<{ title: string; cards: Array<{ id: string; title: string; meta?: string }> }> }
  | { id: string; type: 'chart'; title: string; unit?: string; points: Array<{ label: string; value: number }> }
  | { id: string; type: 'schedule'; title: string; days: Array<{ label: string; slots: Array<{ id: string; time: string; title: string }> }> }
  | { id: string; type: 'chat'; title: string; messages: Array<{ from: 'me' | 'them'; text: string }>; suggested: string; reply: string }
  | { id: string; type: 'form'; title: string; fields: Field[]; submit: string; action: DemoAction }
  | { id: string; type: 'buttons'; items: Array<{ id: string; label: string; primary?: boolean; action: DemoAction }> };

export interface DemoScreen { id: string; label: string; icon: IconName; title: string; subtitle?: string; blocks: Block[] }
export interface TourStep { screen: string; target: string; title: string; body: string; /** Only shows the control; the next step uses it. */ look?: true }
export interface ScreenshotNote { index: number; legible: boolean; note?: string }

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
  screenshots?: ScreenshotNote[];
}

export const WORKING_DEMO_LIMITS = { minScreens: 3, maxScreens: 5, maxBlocks: 5, maxItems: 8, minTour: 4, maxTour: 6 } as const;

// ---------------------------------------------------------------------------
// Reading the model's answer: tidy what is harmless, report what is not.

type Raw = Record<string, unknown>;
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
      const items = arr(raw.items).slice(0, 4).map((item): { label: string; value: string; note?: string; countOf?: string } => ({
        label: str(item.label, 32), value: str(item.value, 24), ...optional('note', str(item.note, 40)), ...optional('countOf', idOf(item.countOf)),
      })).filter((item) => item.label && (item.value || item.countOf));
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
        };
      }).filter((item) => item.title);
      // A filter that matches no row would empty the list, so it is dropped.
      const used = filters.filter((filter) => items.some((item) => item.tag === filter));
      return items.length ? { id, type: 'list', title, style: oneOf(raw.style, ['rows', 'cards', 'checklist'] as const, 'rows'), items, ...(used.length > 1 ? { filters: used, all: str(raw.all, 14) || 'All' } : {}) } : null;
    }
    case 'detail': {
      const rows = arr(raw.rows).slice(0, MAX).map((row) => ({ label: str(row.label, 32), value: str(row.value, 120) })).filter((row) => row.label && row.value);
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
  chat: 'needs messages', form: 'needs labelled fields and an action that does something', buttons: 'every button needs a label and an action that does something',
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Claims a demo cannot back up. Sample rows may hold numbers; the pitch around them may not. */
const CLAIM = /\b\d+(?:[.,]\d+)?\s?(?:%|percent\b|x\b(?!\d))|\btrusted by\b|\bloved by\b|\baward[- ]winning\b|\bguaranteed?\b|\b#1\b|\bnumber one\b|\bthousands of (?:customers|users|teams|businesses)\b/i;
const FILLER = /\blorem ipsum\b|\bjohn doe\b|\bjane doe\b|\b(?:item|example|sample|placeholder|product|user|client|task|option|card) ?(?:#|no\.? ?)?\d{1,2}\b|\bfoo\b|\bacme\b/i;
const LINK = /https?:\/\/|\bwww\./i;

/** Everything a viewer can press or that a tour can point at, with its screen. */
export interface DemoElement { screen: string; block: Block | null; action?: DemoAction; interactive: boolean; badgeable: boolean }

export function demoElements(demo: Pick<WorkingDemoV1, 'screens'>): Map<string, DemoElement> {
  const map = new Map<string, DemoElement>();
  for (const screen of demo.screens) {
    for (const block of screen.blocks) {
      const put = (id: string, rest: Partial<DemoElement> = {}) => map.set(id, { screen: screen.id, block, interactive: false, badgeable: false, ...rest });
      put(block.id, { interactive: ['form', 'board', 'chat'].includes(block.type) || (block.type === 'list' && (block.style === 'checklist' || Boolean(block.filters))), ...(block.type === 'form' ? { action: block.action } : {}), badgeable: block.type === 'detail' });
      if (block.type === 'list') block.items.forEach((item) => put(item.id, { action: item.action, interactive: Boolean(item.action) || block.style === 'checklist', badgeable: true }));
      if (block.type === 'buttons') block.items.forEach((item) => put(item.id, { action: item.action, interactive: true }));
      if (block.type === 'board') block.columns.forEach((column) => column.cards.forEach((card) => put(card.id, { interactive: true })));
      if (block.type === 'schedule') block.days.forEach((day) => day.slots.forEach((slot) => put(slot.id)));
    }
  }
  return map;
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
  const raw = obj(value);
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
    return { id, label: str(screen.label, 18) || str(screen.title, 18), icon: oneOf(screen.icon, ICONS, 'home'), title: str(screen.title, 60), blocks, ...optional('subtitle', str(screen.subtitle, 120)) };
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
    ...(Array.isArray(raw.screenshots) ? { screenshots: arr(raw.screenshots).slice(0, 3).map((shot, index) => ({ index: Number.isInteger(shot.index) ? Number(shot.index) : index, legible: shot.legible !== false, ...optional('note', str(shot.note, 160)) })) } : {}),
  };

  if (!demo.productName) errors.push('productName is required');
  if (!demo.tagline) errors.push('tagline is required');
  if (!demo.end.headline) errors.push('end.headline is required');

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
  let changes = 0;
  elements.forEach(({ action, block, screen }, id) => {
    if (block?.type === 'stats') block.items.forEach((item) => { if (item.countOf && !lists.has(item.countOf)) errors.push(`${block.id}: countOf "${item.countOf}" is not a list`); });
    if (block && block.id === id && ['board', 'chat'].includes(block.type)) changes += 1;
    if (block && block.id === id && block.type === 'list' && block.style === 'checklist') changes += 1;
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
  walk({ ...demo, color: '', screenshots: [] }, (text, path) => {
    if (known?.has(text)) return;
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

const ID_KEYS = new Set(['id', 'screen', 'target', 'list', 'countOf', 'kind', 'type', 'icon']);
function walk(value: unknown, visit: (text: string, path: string) => void, path = 'demo') {
  if (typeof value === 'string') { if (value) visit(value, path); return; }
  if (Array.isArray(value)) { value.forEach((item, index) => walk(item, visit, `${path}.${index}`)); return; }
  if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => { if (!ID_KEYS.has(key)) walk(item, visit, `${path}.${key}`); });
}
