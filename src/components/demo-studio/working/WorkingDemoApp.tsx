import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import {
  Activity, ArrowDownUp, BarChart3, Bell, BookOpen, Calendar, Camera, Check, Clock, Code, CreditCard, Dumbbell, File, Flag, Folder, Globe, GraduationCap,
  Heart, Home, Inbox, Leaf, Lock, MapPin, MessageCircle, Music, Package, Play, Search, Settings, Shield, ShoppingBag, ShoppingCart, Star, Tag,
  Truck, User, Users, Utensils, Wallet, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import { fillText, opensPage, readAmount, sourceList, type AssistBlock, type Badge, type Block, type IconName, type ListBlock, type Row, type WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import { findRow, inkOn, liveStat, rowsOf, type DemoEvent, type DemoState } from '@/lib/demoStudio/workingDemoRuntime';
import AssistView from './AssistView';
import RecordPage, { word } from './RecordPage';
import './working-demo.css';
import './working-demo-designs.css';

const ICON: Record<IconName, LucideIcon> = {
  home: Home, calendar: Calendar, users: Users, user: User, chart: BarChart3, inbox: Inbox, message: MessageCircle, bell: Bell, settings: Settings,
  search: Search, cart: ShoppingCart, bag: ShoppingBag, tag: Tag, heart: Heart, star: Star, map: MapPin, truck: Truck, package: Package,
  wallet: Wallet, card: CreditCard, file: File, folder: Folder, book: BookOpen, graduation: GraduationCap, camera: Camera, music: Music, play: Play,
  utensils: Utensils, leaf: Leaf, dumbbell: Dumbbell, activity: Activity, shield: Shield, lock: Lock, tool: Wrench, code: Code, globe: Globe,
  clock: Clock, check: Check, flag: Flag, zap: Zap,
};
const Icon = ({ name, size = 17 }: { name: IconName; size?: number }) => { const Shape = ICON[name] ?? Check; return <Shape size={size} aria-hidden />; };
const BadgePill = ({ badge, at }: { badge: Badge; at?: string }) => <span className="wd-badge" data-tone={badge.tone}>{at ? <T at={at}>{badge.label}</T> : badge.label}</span>;

/** Set while the founder edits: which text is selected. Null when the demo is being played. */
const Editing = createContext<string | null | false>(false);
/** Marks a text with where it lives in the demo, so a click can change it. */
function useEditable(at: string): Record<string, string | undefined> {
  const selected = useContext(Editing);
  return selected === false ? {} : { 'data-edit': at, 'data-selected': selected === at ? '' : undefined };
}
function T({ at, children }: { at: string; children: ReactNode }) {
  const attrs = useEditable(at);
  return attrs['data-edit'] ? <span {...attrs}>{children}</span> : <>{children}</>;
}

export interface DemoEditing { selected: string | null; onSelect: (path: string) => void }

interface ViewProps { state: DemoState; send: (event: DemoEvent) => void; /** Marks for the tour pointer and the "just changed" flash. */ mark: (id: string) => Record<string, string | undefined>; /** Path of this block in the demo. */ at?: string }

/** The founder's product, drawn from data. Every string is rendered as text. */
export default function WorkingDemoApp({ demo, state, send, spotlight, editing }: { demo: WorkingDemoV1; state: DemoState; send: (event: DemoEvent) => void; spotlight: string | null; editing?: DemoEditing }) {
  const main = useRef<HTMLDivElement>(null);
  const screen = demo.screens.find((item) => item.id === state.screen) ?? demo.screens[0];
  const phone = demo.layout === 'phone';

  // Scrolls the product's own pane, never the page around it.
  useEffect(() => {
    const pane = main.current;
    if (!pane) return;
    const wanted = spotlight ?? state.fresh;
    const target = wanted ? pane.querySelector<HTMLElement>(`[data-wd="${CSS.escape(wanted)}"]`) : null;
    const top = target ? pane.scrollTop + target.getBoundingClientRect().top - pane.getBoundingClientRect().top - Math.max(24, (pane.clientHeight - target.offsetHeight) / 2) : 0;
    pane.scrollTo({ top: Math.max(0, top) });
  }, [spotlight, state.fresh, screen.id, state.record]);

  const mark: ViewProps['mark'] = (id) => ({ 'data-wd': id, 'data-spot': spotlight === id ? '' : undefined, 'data-fresh': state.fresh === id ? '' : undefined });
  const style = { '--b': demo.color, '--on': inkOn(demo.color) } as CSSProperties;

  const at = `screens.${demo.screens.indexOf(screen)}`;
  // Editing is about the screens themselves, so no row page is open then.
  const record = !editing && state.record ? findRow(demo, state, state.record) : null;
  const helpers = record ? demo.screens.flatMap((item) => item.blocks).filter((block): block is AssistBlock => block.type === 'assist' && block.list === record.list.id && Boolean(state.written[block.id]?.row === record.row.id || fillText(block.text, record.row))) : [];
  // While editing, a press picks the text under it and never runs the product. The menu still opens screens.
  const pick = editing && ((event: MouseEvent<HTMLElement>) => {
    const from = event.target as HTMLElement;
    const inMenu = Boolean(from.closest('.wd-tabs, .wd-sides'));
    const text = from.closest<HTMLElement>('[data-edit]') ?? from.closest('button, .wd-row, .wd-tile')?.querySelector<HTMLElement>('[data-edit]');
    if (!inMenu) { event.preventDefault(); event.stopPropagation(); }
    if (text?.dataset.edit) editing.onSelect(text.dataset.edit);
  });

  return (
    <Editing.Provider value={editing ? editing.selected : false}>
    <div className="wd" data-look={demo.look} data-design={demo.design ?? 'classic'} data-layout={demo.design && demo.design !== 'classic' ? undefined : phone ? 'sidebar' : demo.layout} data-editing={editing ? '' : undefined} style={style} onClickCapture={pick}>
      {demo.sides && (
        <div className="wd-sides" role="group" aria-label={demo.sides.join(' / ')}>
          {demo.sides.map((side, index) => <button key={side} type="button" aria-pressed={state.side === side} onClick={() => send({ type: 'side', side })}><T at={`sides.${index}`}>{side}</T></button>)}
        </div>
      )}
      <div className="wd-shell">
        <nav className="wd-nav" aria-label={demo.productName}>
          <div className="wd-brand"><i><Icon name={demo.icon} size={16} /></i><T at="productName">{demo.productName}</T></div>
          <div className="wd-tabs">
            {demo.screens.map((item, index) => (!item.side || item.side === state.side) && (
              <button key={item.id} type="button" title={demo.design === 'console' ? item.label : undefined} aria-current={item.id === screen.id ? 'page' : undefined} onClick={() => send({ type: 'open', screen: item.id })}>
                <Icon name={item.icon} /><T at={`screens.${index}.label`}>{item.label}</T>
              </button>
            ))}
          </div>
        </nav>
        <div className="wd-main" ref={main} key={`${screen.id}/${record?.row.id ?? ''}`}>
          {record ? (
            <RecordPage demo={demo} list={record.list} row={record.row} send={send} mark={mark} badge={record.row.badge && <BadgePill badge={record.row.badge} />}>
              {helpers.map((block) => <AssistView key={block.id} demo={demo} block={block} state={state} send={send} mark={mark} about={record.row} heading={block.title} button={block.button} done={block.done?.label} />)}
            </RecordPage>
          ) : <>
          <header className="wd-head"><h2><T at={`${at}.title`}>{screen.title}</T></h2>{screen.subtitle && <p><T at={`${at}.subtitle`}>{screen.subtitle}</T></p>}</header>
          <div className="wd-blocks">
            {screen.blocks.map((block, index) => <BlockView key={block.id} at={`${at}.blocks.${index}`} demo={demo} block={block} state={state} send={send} mark={mark} />)}
          </div>
          </>}
        </div>
      </div>
      {state.toast && <Toast key={state.toast.id} text={state.toast.text} onDone={() => send({ type: 'dismiss' })} />}
    </div>
    </Editing.Provider>
  );
}

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => { const timer = setTimeout(() => done.current(), 3200); return () => clearTimeout(timer); }, []);
  return <div className="wd-toast" role="status">{text}</div>;
}

function BlockView({ demo, block, state, send, mark, at }: ViewProps & { demo: WorkingDemoV1; block: Block }) {
  const heading = 'title' in block && block.title ? <T at={`${at}.title`}>{block.title}</T> : null;
  const card = (children: ReactNode, suffix = '') => (
    <section className="wd-card" {...mark(block.id)}>{heading && <h3>{heading}{suffix}</h3>}{children}</section>
  );
  switch (block.type) {
    case 'text': return card(<p><T at={`${at}.body`}>{block.body}</T></p>);
    case 'stats': return (
      <div className="wd-stats" {...mark(block.id)}>
        {block.items.map((item, index) => <div className="wd-card" key={index}><span><T at={`${at}.items.${index}.label`}>{item.label}</T></span><b>{liveStat(demo, state, item) ?? <T at={`${at}.items.${index}.value`}>{item.value}</T>}</b>{item.note && <small><T at={`${at}.items.${index}.note`}>{item.note}</T></small>}</div>)}
      </div>
    );
    case 'list': return <ListView demo={demo} at={at} block={block} state={state} send={send} mark={mark} />;
    case 'detail': {
      const badge = state.badges[block.id] ?? block.badge;
      return <section className="wd-card" {...mark(block.id)}><div className="wd-title"><h3>{heading}</h3>{badge && <BadgePill badge={badge} at={`${at}.badge.label`} />}</div><dl className="wd-kv">{block.rows.map((row, index) => <div key={index}><dt><T at={`${at}.rows.${index}.label`}>{row.label}</T></dt><dd><T at={`${at}.rows.${index}.value`}>{row.value}</T></dd></div>)}</dl></section>;
    }
    case 'board': {
      const cards = block.columns.flatMap((column, index) => column.cards.map((item, place) => ({ ...item, at: state.columns[item.id] ?? index, path: `${at}.columns.${index}.cards.${place}` })));
      return (
        <section className="wd-sec" {...mark(block.id)}><h3>{heading}</h3>
          <div className="wd-board">{block.columns.map((column, index) => {
            const here = cards.filter((item) => item.at === index);
            return <div className="wd-col" key={index}><h4><T at={`${at}.columns.${index}.title`}>{column.title}</T><span>{here.length}</span></h4>{here.map((item) => (
              <button type="button" key={item.id} {...mark(item.id)} title={`→ ${block.columns[(index + 1) % block.columns.length].title}`} onClick={() => send({ type: 'move', id: item.id })}><span className="wd-tx"><b><T at={`${item.path}.title`}>{item.title}</T></b>{item.meta && <small><T at={`${item.path}.meta`}>{item.meta}</T></small>}</span></button>
            ))}</div>;
          })}</div>
        </section>
      );
    }
    case 'chart': {
      const top = Math.max(...block.points.map((point) => point.value));
      return card(<div className="wd-chart">{block.points.map((point, index) => <div key={index}><em>{point.value}{block.unit && block.unit.length < 3 ? block.unit : ''}</em><i style={{ height: `${(point.value / top) * 72}%` }} /><T at={`${at}.points.${index}.label`}>{point.label}</T></div>)}</div>, block.unit && block.unit.length >= 3 ? ` (${block.unit})` : '');
    }
    case 'schedule': return card(<div className="wd-week">{block.days.map((day, index) => <div key={index}><h4><T at={`${at}.days.${index}.label`}>{day.label}</T></h4>{day.slots.map((slot, place) => <div className="wd-slot" key={slot.id} {...mark(slot.id)}><b><T at={`${at}.days.${index}.slots.${place}.time`}>{slot.time}</T></b><T at={`${at}.days.${index}.slots.${place}.title`}>{slot.title}</T></div>)}</div>)}</div>);
    case 'chat': return <ChatView at={at} block={block} state={state} send={send} mark={mark} />;
    case 'assist': return <AssistBlockView demo={demo} at={at} block={block} state={state} send={send} mark={mark} />;
    case 'form': return <FormView at={at} block={block} state={state} send={send} mark={mark} />;
    case 'buttons': return <div className="wd-btns" {...mark(block.id)}>{block.items.map((item, index) => <button type="button" className="wd-btn" data-primary={item.primary} key={item.id} {...mark(item.id)} onClick={() => send({ type: 'press', id: item.id })}><T at={`${at}.items.${index}.label`}>{item.label}</T></button>)}</div>;
  }
}

function AssistBlockView({ demo, block, state, send, mark, at }: ViewProps & { demo: WorkingDemoV1; block: AssistBlock }) {
  const editing = useContext(Editing) !== false;
  return <AssistView demo={demo} block={block} state={state} send={send} mark={mark} heading={<T at={`${at}.title`}>{block.title}</T>} button={<T at={`${at}.button`}>{block.button}</T>} raw={editing ? <T at={`${at}.text`}>{block.text}</T> : undefined} done={<T at={`${at}.done.label`}>{block.done?.label}</T>} />;
}

/** Lists this long get a search box and an order. */
const LONG = 5;
type Order = 'given' | 'name' | 'value';

function ListView({ demo, block, state, send, mark, at }: ViewProps & { demo: WorkingDemoV1; block: ListBlock }) {
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<Order>('given');
  const source = sourceList(demo, block.id) ?? block;
  const filter = state.filters[block.id] ?? '';
  const all = rowsOf(demo, state, block.id);
  const wanted = query.trim().toLowerCase();
  const rows = all.filter((row) => (!filter || row.tag === filter) && (!wanted || [row.title, row.meta, row.value, row.badge?.label, ...(row.details ?? []).map((detail) => detail.value)].some((text) => text?.toLowerCase().includes(wanted))));
  if (order === 'name') rows.sort((a, b) => a.title.localeCompare(b.title));
  if (order === 'value') rows.sort((a, b) => (readAmount(b.value)?.number ?? -Infinity) - (readAmount(a.value)?.number ?? -Infinity));
  const orders: Order[] = ['given', 'name', ...(all.some((row) => readAmount(row.value)) ? ['value' as const] : [])];
  const badgeOf = (row: Row) => row.badge;
  // A view shows another list's rows, so their words live there.
  const home = source === block ? at : demo.screens.flatMap((screen, index) => screen.blocks.map((item, place) => (item === source ? `screens.${index}.blocks.${place}` : ''))).find(Boolean);
  const own = (row: Row) => `${home}.items.${source.items.findIndex((item) => item.id === row.id)}`;
  const heading = block.title ? <h3><T at={`${at}.title`}>{block.title}</T></h3> : null;
  const text = (row: Row) => <span className="wd-tx"><b><T at={`${own(row)}.title`}>{row.title}</T></b>{row.meta && <small><T at={`${own(row)}.meta`}>{row.meta}</T></small>}</span>;
  const end = (row: Row) => { const badge = badgeOf(row); return <>{row.value && <span className="wd-val"><T at={`${own(row)}.value`}>{row.value}</T></span>}{badge && <BadgePill badge={badge} at={`${own(row)}.badge.label`} />}</>; };
  const tools = block.style !== 'checklist' && all.length >= LONG && (
    <div className="wd-tools">
      <label><Search size={14} aria-hidden /><input type="search" aria-label={word(demo, 'search')} placeholder={word(demo, 'search')} value={query} onChange={(event) => setQuery(event.target.value.slice(0, 60))} /></label>
      <button type="button" onClick={() => setOrder(orders[(orders.indexOf(order) + 1) % orders.length])}><ArrowDownUp size={14} aria-hidden />{word(demo, 'sort')}{order === 'name' ? ': A–Z' : order === 'value' ? ': 9–1' : ''}</button>
    </div>
  );
  const empty = !rows.length && <p className="wd-empty">{word(demo, 'empty')}</p>;
  const chips = <>{tools}{block.filters && (
    <div className="wd-chips">{['', ...block.filters].map((name) => <button type="button" key={name || '*'} aria-pressed={filter === name} onClick={() => send({ type: 'filter', list: block.id, filter: name })}>{name ? <T at={`${at}.filters.${block.filters?.indexOf(name)}`}>{name}</T> : block.all || 'All'}</button>)}</div>
  )}</>;
  if (block.style === 'checklist') {
    return <section className="wd-card" {...mark(block.id)}>{heading}{chips}<div className="wd-rows">{rows.map((row) => <button type="button" role="checkbox" aria-checked={Boolean(state.checked[row.id])} className="wd-row" key={row.id} {...mark(row.id)} onClick={() => send({ type: 'check', id: row.id })}><span className="wd-tick"><Check size={14} /></span>{text(row)}{end(row)}</button>)}</div></section>;
  }
  // Only rows that do something are buttons.
  const wrap = (row: Row, className: string, children: ReactNode) => row.action || opensPage(source, row)
    ? <button type="button" className={className} key={row.id} {...mark(row.id)} onClick={() => send({ type: 'press', id: row.id })}>{children}</button>
    : <div className={className} key={row.id} {...mark(row.id)}>{children}</div>;
  if (block.style === 'cards') {
    return <section className="wd-sec" {...mark(block.id)}>{heading}{chips}<div className="wd-tiles">{rows.map((row) => wrap(row, 'wd-tile', <><span className="wd-art"><Icon name={row.icon ?? 'star'} size={28} /></span>{text(row)}<span className="wd-foot">{end(row)}</span></>))}</div>{empty}</section>;
  }
  return <section className="wd-card" {...mark(block.id)}>{heading}{chips}<div className="wd-rows">{rows.map((row) => wrap(row, 'wd-row', <>{row.icon && <span className="wd-ic"><Icon name={row.icon} /></span>}{text(row)}{end(row)}</>))}</div>{empty}</section>;
}

function FormView({ block, send, mark, at }: ViewProps & { block: Extract<Block, { type: 'form' }> }) {
  const editing = useContext(Editing) !== false;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(block.fields.map((field) => [field.id, field.value])));
  return (
    <section className="wd-card" {...mark(block.id)}><h3><T at={`${at}.title`}>{block.title}</T></h3>
      <form className="wd-form" noValidate onSubmit={(event) => { event.preventDefault(); send({ type: 'submit', id: block.id, values }); }}>
        {block.fields.map((field, index) => {
          const own = `${at}.fields.${index}`;
          const props = { ...(editing && field.kind !== 'select' ? { 'data-edit': `${own}.value`, readOnly: true } : {}), value: (editing ? field.value : values[field.id]) ?? '', onChange: (event: { target: { value: string } }) => setValues((now) => ({ ...now, [field.id]: event.target.value.slice(0, 140) })) };
          return <label key={field.id}><T at={`${own}.label`}>{field.label}</T>{field.kind === 'select' ? <select {...props}>{field.options?.map((option) => <option key={option}>{option}</option>)}</select> : field.kind === 'longtext' ? <textarea rows={3} {...props} /> : <input type="text" autoComplete="off" {...props} />}</label>;
        })}
        <div><button type="submit" className="wd-btn" data-primary="true"><T at={`${at}.submit`}>{block.submit}</T></button></div>
      </form>
    </section>
  );
}

function ChatView({ block, state, send, mark, at }: ViewProps & { block: Extract<Block, { type: 'chat' }> }) {
  const sent = state.sent[block.id];
  const [text, setText] = useState(sent ? '' : block.suggested);
  return (
    <section className="wd-card" {...mark(block.id)}><h3><T at={`${at}.title`}>{block.title}</T></h3>
      <div className="wd-chat" aria-live="polite">{[...block.messages, ...(sent ?? [])].map((message, index) => <div className="wd-msg" data-me={message.from === 'me'} key={index}>{index < block.messages.length ? <T at={`${at}.messages.${index}.text`}>{message.text}</T> : message.text}</div>)}</div>
      <form className="wd-send" onSubmit={(event) => { event.preventDefault(); if (!text.trim()) return; send({ type: 'send', id: block.id, text }); setText(''); }}>
        <input type="text" aria-label={block.title} value={text} onChange={(event) => setText(event.target.value)} /><button type="submit" className="wd-btn" data-primary="true" aria-label="Send">→</button>
      </form>
    </section>
  );
}
