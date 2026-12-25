import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Activity, BarChart3, Bell, BookOpen, Calendar, Camera, Check, Clock, Code, CreditCard, Dumbbell, File, Flag, Folder, Globe, GraduationCap,
  Heart, Home, Inbox, Leaf, Lock, MapPin, MessageCircle, Music, Package, Play, Search, Settings, Shield, ShoppingBag, ShoppingCart, Star, Tag,
  Truck, User, Users, Utensils, Wallet, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import type { Badge, Block, IconName, Row, WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import { inkOn, type DemoEvent, type DemoState } from '@/lib/demoStudio/workingDemoRuntime';
import './working-demo.css';

const ICON: Record<IconName, LucideIcon> = {
  home: Home, calendar: Calendar, users: Users, user: User, chart: BarChart3, inbox: Inbox, message: MessageCircle, bell: Bell, settings: Settings,
  search: Search, cart: ShoppingCart, bag: ShoppingBag, tag: Tag, heart: Heart, star: Star, map: MapPin, truck: Truck, package: Package,
  wallet: Wallet, card: CreditCard, file: File, folder: Folder, book: BookOpen, graduation: GraduationCap, camera: Camera, music: Music, play: Play,
  utensils: Utensils, leaf: Leaf, dumbbell: Dumbbell, activity: Activity, shield: Shield, lock: Lock, tool: Wrench, code: Code, globe: Globe,
  clock: Clock, check: Check, flag: Flag, zap: Zap,
};
const Icon = ({ name, size = 17 }: { name: IconName; size?: number }) => { const Shape = ICON[name] ?? Check; return <Shape size={size} aria-hidden />; };
const BadgePill = ({ badge }: { badge: Badge }) => <span className="wd-badge" data-tone={badge.tone}>{badge.label}</span>;

interface ViewProps { state: DemoState; send: (event: DemoEvent) => void; /** Marks for the tour pointer and the "just changed" flash. */ mark: (id: string) => Record<string, string | undefined> }

/** The founder's product, drawn from data. Every string is rendered as text. */
export default function WorkingDemoApp({ demo, state, send, spotlight }: { demo: WorkingDemoV1; state: DemoState; send: (event: DemoEvent) => void; spotlight: string | null }) {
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
  }, [spotlight, state.fresh, screen.id]);

  const mark: ViewProps['mark'] = (id) => ({ 'data-wd': id, 'data-spot': spotlight === id ? '' : undefined, 'data-fresh': state.fresh === id ? '' : undefined });
  const style = { '--b': demo.color, '--on': inkOn(demo.color) } as CSSProperties;

  return (
    <div className="wd" data-look={demo.look} data-layout={phone ? 'sidebar' : demo.layout} style={style}>
      <div className="wd-shell">
        <nav className="wd-nav" aria-label={demo.productName}>
          <div className="wd-brand"><i><Icon name={demo.icon} size={16} /></i>{demo.productName}</div>
          <div className="wd-tabs">
            {demo.screens.map((item) => (
              <button key={item.id} type="button" aria-current={item.id === screen.id ? 'page' : undefined} onClick={() => send({ type: 'open', screen: item.id })}>
                <Icon name={item.icon} />{item.label}
              </button>
            ))}
          </div>
        </nav>
        <div className="wd-main" ref={main} key={screen.id}>
          <header className="wd-head"><h2>{screen.title}</h2>{screen.subtitle && <p>{screen.subtitle}</p>}</header>
          <div className="wd-blocks">
            {screen.blocks.map((block) => <BlockView key={block.id} demo={demo} block={block} state={state} send={send} mark={mark} />)}
          </div>
        </div>
      </div>
      {state.toast && <Toast key={state.toast.id} text={state.toast.text} onDone={() => send({ type: 'dismiss' })} />}
    </div>
  );
}

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => { const timer = setTimeout(() => done.current(), 3200); return () => clearTimeout(timer); }, []);
  return <div className="wd-toast" role="status">{text}</div>;
}

function BlockView({ demo, block, state, send, mark }: ViewProps & { demo: WorkingDemoV1; block: Block }) {
  const card = (children: ReactNode, title = 'title' in block ? block.title : '') => (
    <section className="wd-card" {...mark(block.id)}>{title && <h3>{title}</h3>}{children}</section>
  );
  switch (block.type) {
    case 'text': return card(<p>{block.body}</p>);
    case 'stats': return (
      <div className="wd-stats" {...mark(block.id)}>
        {block.items.map((item, index) => <div className="wd-card" key={index}><span>{item.label}</span><b>{item.countOf ? countRows(demo, state, item.countOf) : item.value}</b>{item.note && <small>{item.note}</small>}</div>)}
      </div>
    );
    case 'list': return <ListView block={block} state={state} send={send} mark={mark} />;
    case 'detail': {
      const badge = state.badges[block.id] ?? block.badge;
      return <section className="wd-card" {...mark(block.id)}><div className="wd-title"><h3>{block.title}</h3>{badge && <BadgePill badge={badge} />}</div><dl className="wd-kv">{block.rows.map((row, index) => <div key={index}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl></section>;
    }
    case 'board': {
      const cards = block.columns.flatMap((column, index) => column.cards.map((item) => ({ ...item, at: state.columns[item.id] ?? index })));
      return (
        <section className="wd-sec" {...mark(block.id)}><h3>{block.title}</h3>
          <div className="wd-board">{block.columns.map((column, index) => {
            const here = cards.filter((item) => item.at === index);
            return <div className="wd-col" key={index}><h4>{column.title}<span>{here.length}</span></h4>{here.map((item) => (
              <button type="button" key={item.id} {...mark(item.id)} title={`→ ${block.columns[(index + 1) % block.columns.length].title}`} onClick={() => send({ type: 'move', id: item.id })}><span className="wd-tx"><b>{item.title}</b>{item.meta && <small>{item.meta}</small>}</span></button>
            ))}</div>;
          })}</div>
        </section>
      );
    }
    case 'chart': {
      const top = Math.max(...block.points.map((point) => point.value));
      return card(<div className="wd-chart">{block.points.map((point, index) => <div key={index}><em>{point.value}{block.unit && block.unit.length < 3 ? block.unit : ''}</em><i style={{ height: `${(point.value / top) * 72}%` }} />{point.label}</div>)}</div>, block.unit && block.unit.length >= 3 ? `${block.title} (${block.unit})` : block.title);
    }
    case 'schedule': return card(<div className="wd-week">{block.days.map((day, index) => <div key={index}><h4>{day.label}</h4>{day.slots.map((slot) => <div className="wd-slot" key={slot.id} {...mark(slot.id)}><b>{slot.time}</b>{slot.title}</div>)}</div>)}</div>);
    case 'chat': return <ChatView block={block} state={state} send={send} mark={mark} />;
    case 'form': return <FormView block={block} state={state} send={send} mark={mark} />;
    case 'buttons': return <div className="wd-btns" {...mark(block.id)}>{block.items.map((item) => <button type="button" className="wd-btn" data-primary={item.primary} key={item.id} {...mark(item.id)} onClick={() => send({ type: 'press', id: item.id })}>{item.label}</button>)}</div>;
  }
}

function countRows(demo: WorkingDemoV1, state: DemoState, list: string): number {
  const block = demo.screens.flatMap((screen) => screen.blocks).find((item) => item.id === list);
  if (block?.type !== 'list') return 0;
  const rows = block.items.length + (state.added[list]?.length ?? 0);
  return block.style === 'checklist' ? rows - Object.keys(state.checked).filter((id) => state.checked[id] && block.items.some((item) => item.id === id)).length : rows;
}

function ListView({ block, state, send, mark }: ViewProps & { block: Extract<Block, { type: 'list' }> }) {
  const filter = state.filters[block.id] ?? '';
  const rows = [...(state.added[block.id] ?? []), ...block.items].filter((row) => !filter || row.tag === filter);
  const badgeOf = (row: Row) => state.badges[row.id] ?? row.badge;
  const text = (row: Row) => <span className="wd-tx"><b>{row.title}</b>{row.meta && <small>{row.meta}</small>}</span>;
  const end = (row: Row) => { const badge = badgeOf(row); return <>{row.value && <span className="wd-val">{row.value}</span>}{badge && <BadgePill badge={badge} />}</>; };
  const chips = block.filters && (
    <div className="wd-chips">{['', ...block.filters].map((name) => <button type="button" key={name || '*'} aria-pressed={filter === name} onClick={() => send({ type: 'filter', list: block.id, filter: name })}>{name || block.all || 'All'}</button>)}</div>
  );
  if (block.style === 'checklist') {
    return <section className="wd-card" {...mark(block.id)}>{block.title && <h3>{block.title}</h3>}{chips}<div className="wd-rows">{rows.map((row) => <button type="button" role="checkbox" aria-checked={Boolean(state.checked[row.id])} className="wd-row" key={row.id} {...mark(row.id)} onClick={() => send({ type: 'check', id: row.id })}><span className="wd-tick"><Check size={14} /></span>{text(row)}{end(row)}</button>)}</div></section>;
  }
  // Only rows that do something are buttons.
  const wrap = (row: Row, className: string, children: ReactNode) => row.action
    ? <button type="button" className={className} key={row.id} {...mark(row.id)} onClick={() => send({ type: 'press', id: row.id })}>{children}</button>
    : <div className={className} key={row.id} {...mark(row.id)}>{children}</div>;
  if (block.style === 'cards') {
    return <section className="wd-sec" {...mark(block.id)}>{block.title && <h3>{block.title}</h3>}{chips}<div className="wd-tiles">{rows.map((row) => wrap(row, 'wd-tile', <><span className="wd-art"><Icon name={row.icon ?? 'star'} size={28} /></span>{text(row)}<span className="wd-foot">{end(row)}</span></>))}</div></section>;
  }
  return <section className="wd-card" {...mark(block.id)}>{block.title && <h3>{block.title}</h3>}{chips}<div className="wd-rows">{rows.map((row) => wrap(row, 'wd-row', <>{row.icon && <span className="wd-ic"><Icon name={row.icon} /></span>}{text(row)}{end(row)}</>))}</div></section>;
}

function FormView({ block, send, mark }: ViewProps & { block: Extract<Block, { type: 'form' }> }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(block.fields.map((field) => [field.id, field.value])));
  return (
    <section className="wd-card" {...mark(block.id)}><h3>{block.title}</h3>
      <form className="wd-form" noValidate onSubmit={(event) => { event.preventDefault(); send({ type: 'submit', id: block.id, values }); }}>
        {block.fields.map((field) => {
          const props = { value: values[field.id] ?? '', onChange: (event: { target: { value: string } }) => setValues((now) => ({ ...now, [field.id]: event.target.value.slice(0, 140) })) };
          return <label key={field.id}>{field.label}{field.kind === 'select' ? <select {...props}>{field.options?.map((option) => <option key={option}>{option}</option>)}</select> : field.kind === 'longtext' ? <textarea rows={3} {...props} /> : <input type="text" autoComplete="off" {...props} />}</label>;
        })}
        <div><button type="submit" className="wd-btn" data-primary="true">{block.submit}</button></div>
      </form>
    </section>
  );
}

function ChatView({ block, state, send, mark }: ViewProps & { block: Extract<Block, { type: 'chat' }> }) {
  const sent = state.sent[block.id];
  const [text, setText] = useState(sent ? '' : block.suggested);
  return (
    <section className="wd-card" {...mark(block.id)}><h3>{block.title}</h3>
      <div className="wd-chat" aria-live="polite">{[...block.messages, ...(sent ?? [])].map((message, index) => <div className="wd-msg" data-me={message.from === 'me'} key={index}>{message.text}</div>)}</div>
      <form className="wd-send" onSubmit={(event) => { event.preventDefault(); if (!text.trim()) return; send({ type: 'send', id: block.id, text }); setText(''); }}>
        <input type="text" aria-label={block.title} value={text} onChange={(event) => setText(event.target.value)} /><button type="submit" className="wd-btn" data-primary="true" aria-label="Send">→</button>
      </form>
    </section>
  );
}
