import { useState, type ReactNode } from 'react';
import { ArrowLeft, Pencil } from 'lucide-react';
import { WORDS, type ListBlock, type Row, type WorkingDemoV1, type Word } from '../../../../supabase/functions/_shared/working-demo';
import type { DemoEvent } from '@/lib/demoStudio/workingDemoRuntime';

export const word = (demo: WorkingDemoV1, name: Word): string => demo.words?.[name] ?? WORDS[name];

interface RecordPageProps {
  demo: WorkingDemoV1;
  list: ListBlock;
  row: Row;
  send: (event: DemoEvent) => void;
  mark: (id: string) => Record<string, string | undefined>;
  badge: ReactNode;
  /** Prepared texts that can be about this row. */
  children: ReactNode;
}

/** One row on a page of its own: what it says, where it stands, and a form to change it. The same for every list, so the AI designs no screen for it. */
export default function RecordPage({ demo, list, row, send, mark, badge, children }: RecordPageProps) {
  const [draft, setDraft] = useState<Pick<Row, 'title' | 'value' | 'details'> | null>(null);
  const details = row.details ?? [];
  // The amount is often one of the details too; it is shown and changed once.
  const doubled = details.some((detail) => detail.value === row.value);
  const statuses = list.statuses ?? [];
  const short = (text: string) => text.slice(0, 120);

  const save = () => {
    if (!draft) return;
    const kept = draft.details?.map((detail, index) => ({ ...detail, value: detail.value.trim() || details[index].value }));
    const at = doubled ? details.findIndex((detail) => detail.value === row.value) : -1;
    const value = at >= 0 ? kept?.[at].value : draft.value?.trim() || row.value;
    send({ type: 'edit', id: row.id, to: { title: draft.title.trim() || row.title, ...(value ? { value } : {}), ...(kept?.length ? { details: kept } : {}) } });
    setDraft(null);
  };

  return (
    <article className="wd-record">
      <button type="button" className="wd-back" onClick={() => send({ type: 'close' })}><ArrowLeft size={15} aria-hidden />{word(demo, 'back')}</button>
      <header className="wd-head"><h2>{row.title}</h2>{row.meta && <p>{row.meta}</p>}</header>
      <div className="wd-blocks">
        <section className="wd-card" {...mark(row.id)}>
          <div className="wd-title"><h3>{list.title}</h3><span className="wd-end">{!doubled && row.value && <span className="wd-val">{row.value}</span>}{badge}</span></div>
          {draft ? (
            <form className="wd-form" noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
              <label>{row.title}<input type="text" autoFocus value={draft.title} onChange={(event) => setDraft({ ...draft, title: short(event.target.value) })} /></label>
              {!doubled && row.value && <label>{word(demo, 'value')}<input type="text" value={draft.value ?? ''} onChange={(event) => setDraft({ ...draft, value: short(event.target.value) })} /></label>}
              {draft.details?.map((detail, index) => (
                <label key={detail.label}>{detail.label}<input type="text" value={detail.value} onChange={(event) => setDraft({ ...draft, details: draft.details?.map((item, place) => (place === index ? { ...item, value: short(event.target.value) } : item)) })} /></label>
              ))}
              <div><button type="submit" className="wd-btn" data-primary="true">{word(demo, 'save')}</button></div>
            </form>
          ) : (
            <>
              {details.length > 0 && <dl className="wd-kv">{details.map((detail) => <div key={detail.label}><dt>{detail.label}</dt><dd>{detail.value}</dd></div>)}</dl>}
              <button type="button" className="wd-btn wd-change" onClick={() => setDraft({ title: row.title, value: row.value, details })}><Pencil size={14} aria-hidden />{word(demo, 'edit')}</button>
            </>
          )}
        </section>
        {statuses.length > 1 && (
          <section className="wd-card"><h3>{word(demo, 'status')}</h3>
            <div className="wd-chips wd-status">{statuses.map((status) => <button type="button" key={status.label} aria-pressed={status.label === row.badge?.label} onClick={() => send({ type: 'status', id: row.id, badge: status })}>{status.label}</button>)}</div>
          </section>
        )}
        {children}
      </div>
    </article>
  );
}
