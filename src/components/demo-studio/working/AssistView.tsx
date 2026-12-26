import { useEffect, useRef, useState, type ReactNode } from 'react';
import { WandSparkles } from 'lucide-react';
import { fillText, type AssistBlock, type Row, type WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import { assistRows, type DemoEvent, type DemoState } from '@/lib/demoStudio/workingDemoRuntime';

const THINKING_MS = 700;
const PER_WORD_MS = 45;

/** Shows a text as if it were being written now. What was already there on arrival is shown whole. */
function useWriting(text: string | null, key: string | null) {
  const words = text?.split(' ') ?? [];
  const [shown, setShown] = useState(words.length);
  const [seen, setSeen] = useState(key);
  if (key !== seen) {
    setSeen(key);
    setShown(key && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : words.length);
  }
  const busy = Boolean(text) && shown < words.length;
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setShown((now) => now + 1), shown ? PER_WORD_MS : THINKING_MS);
    return () => clearTimeout(timer);
  }, [busy, shown]);
  return { busy, thinking: busy && shown === 0, words: words.slice(0, shown).join(' ') };
}

interface AssistViewProps {
  demo: WorkingDemoV1;
  block: AssistBlock;
  state: DemoState;
  send: (event: DemoEvent) => void;
  mark: (id: string) => Record<string, string | undefined>;
  heading: ReactNode;
  button: ReactNode;
  /** While the founder edits: the text as it was written, with its {places}. */
  raw?: ReactNode;
  done?: ReactNode;
  /** Set on a row's own page: the text is about that row. */
  about?: Row;
}

/** Something the product writes or suggests. The text comes with the demo, so playing it costs nothing. */
export default function AssistView({ demo, block, state, send, mark, heading, button, raw, done, about }: AssistViewProps) {
  const rows = about ? [about] : assistRows(demo, state, block);
  const written = state.written[block.id];
  const mine = written && (!about || written.row === about.id) ? written : undefined;
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = rows.find((row) => row.id === (picked ?? mine?.row)) ?? rows[0];
  const row = mine?.row ? rows.find((item) => item.id === mine.row) ?? assistRows(demo, state, block).find((item) => item.id === mine.row) : undefined;
  // The status it sets may be one the text mentions, so the words stay as they were first written.
  const kept = useRef<{ key: string; text: string } | null>(null);
  const key = mine ? `${block.id}:${mine.row ?? ''}` : null;
  if (key && kept.current?.key !== key) { const text = fillText(block.text, row ?? null); kept.current = text ? { key, text } : null; }
  if (!key) kept.current = null;
  const text = key ? kept.current?.text ?? null : null;
  const writing = useWriting(text, text ? key : null);

  return (
    <section className="wd-card wd-assist" {...mark(block.id)}>
      <h3>{heading}</h3>
      {raw ? <p>{raw}</p> : (
        <>
          <div className="wd-ask">
            {!about && rows.length > 1 && <select aria-label={block.title || block.button} value={chosen?.id} onChange={(event) => { setPicked(event.target.value); if (mine) send({ type: 'write', id: block.id, row: event.target.value }); }}>{rows.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select>}
            {!mine && <button type="button" className="wd-btn" data-primary="true" onClick={() => send({ type: 'write', id: block.id, row: chosen?.id })}><WandSparkles size={15} aria-hidden />{button}</button>}
          </div>
          {text && (
            <div className="wd-written" aria-live="polite" aria-busy={writing.busy}>
              {writing.thinking ? <span className="wd-think" aria-hidden="true"><i /><i /><i /></span> : <p>{writing.words}</p>}
            </div>
          )}
        </>
      )}
      {(raw || (text && !writing.busy)) && block.done && <button type="button" className="wd-btn" data-primary="true" disabled={mine?.used} onClick={() => send({ type: 'use', id: block.id })}>{mine?.used ? '✓ ' : ''}{done}</button>}
    </section>
  );
}
