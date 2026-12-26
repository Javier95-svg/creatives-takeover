import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Loader2, Redo2, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { detailPaths, moveStep, readText, removeStep, setColor, setDesign, setText } from '@/lib/demoStudio/workingDemoEdit';
import { DESIGNS, WORKING_DEMO_LIMITS, type Design, type WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';

const COLORS = ['#1f7a5c', '#2563eb', '#7c3aed', '#be185d', '#c2410c', '#b58900', '#0f766e', '#334155'];

const NAMES: Record<Design, string> = { classic: 'Classic', console: 'Console', studio: 'Studio', notebook: 'Notebook', pop: 'Pop' };

/** A tiny drawing of each design, in the demo's own colour. */
function DesignThumb({ design, color }: { design: Design; color: string }) {
  const bar = (x: number, y: number, width: number, height: number, fill: string, rx = 1) => <rect key={`${x}-${y}`} x={x} y={y} width={width} height={height} rx={rx} fill={fill} />;
  const grey = '#c5cad3';
  const shapes: Record<Design, ReactNode[]> = {
    classic: [bar(0, 0, 16, 40, '#fff', 0), bar(3, 5, 10, 4, color), bar(3, 12, 10, 3, grey), bar(20, 5, 18, 10, '#fff', 2), bar(41, 5, 19, 10, '#fff', 2), bar(20, 19, 40, 16, '#fff', 2)],
    console: [bar(0, 0, 8, 40, '#14171e', 0), bar(2, 4, 4, 4, color), ...[6, 12, 18, 24, 30].map((y) => bar(12, y, 48, 2, grey, 0))],
    studio: [bar(5, 4, 8, 3, color), bar(5, 11, 34, 6, '#121212'), bar(5, 22, 15, 14, color, 0), bar(24, 22, 15, 14, grey, 0), bar(43, 22, 15, 14, color, 0)],
    notebook: [bar(5, 4, 13, 7, '#fbf7ec'), bar(20, 5, 13, 6, '#dacdb5'), bar(0, 10, 64, 30, '#fbf7ec', 0), bar(8, 15, 26, 4, '#2b241b'), ...[24, 29, 34].map((y) => bar(8, y, 48, 1, '#a89a80', 0))],
    pop: [bar(0, 0, 64, 17, color, 0), bar(6, 9, 24, 14, '#fff', 5), bar(34, 9, 24, 14, '#fff', 5), bar(16, 30, 32, 7, '#17181d', 3.5)],
  };
  const ground: Record<Design, string> = { classic: '#eceef2', console: '#fff', studio: '#fff', notebook: '#efe6d4', pop: '#eef0f4' };
  return <svg viewBox="0 0 64 40" className="block w-full rounded" aria-hidden="true"><rect width="64" height="40" fill={ground[design]} />{shapes[design]}</svg>;
}

export interface DemoChanger {
  demo: WorkingDemoV1;
  /** `group` joins changes made in one go (typing in one field) into one undo. */
  change: (next: WorkingDemoV1, group?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

interface WorkingDemoEditorProps extends DemoChanger {
  /** The text picked in the product, as a path. */
  selected: string | null;
  onSelect: (path: string | null) => void;
  /** Asks the AI for a change in the founder's words. */
  onAsk: (request: string) => Promise<void>;
  asking: boolean;
  className?: string;
}

/** Everything a founder can change by hand, plus one box to ask for the rest. */
export default function WorkingDemoEditor({ demo, change, undo, redo, canUndo, canRedo, selected, onSelect, onAsk, asking, className }: WorkingDemoEditorProps) {
  const [request, setRequest] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState('');

  useEffect(() => { if (selected) { field.current?.focus({ preventScroll: true }); field.current?.select(); } }, [selected]);

  const attempt = (next: WorkingDemoV1 | null, why: string, group?: string) => {
    setNote(next ? '' : why);
    if (next) change(next, group);
  };

  return (
    <div className={cn('space-y-6', className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Make it yours</h2>
        <div className="flex">
          <Button variant="ghost" size="icon" aria-label="Undo" disabled={!canUndo || asking} onClick={undo}><Undo2 className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" aria-label="Redo" disabled={!canRedo || asking} onClick={redo}><Redo2 className="h-4 w-4" /></Button>
        </div>
      </div>

      {selected ? (
        <TextField key={selected} innerRef={field} label="Selected text" value={readText(demo, selected)} onChange={(value) => attempt(setText(demo, selected, value), 'This text cannot be empty.', selected)} />
      ) : (
        <p className="text-sm text-muted-foreground">Click any text in the demo to change it.</p>
      )}

      {selected && detailPaths(demo, selected).length > 0 && (
        <fieldset className="space-y-3 border-l-2 border-border pl-3">
          <legend className="sr-only">On this row's own page</legend>
          <p className="text-sm text-muted-foreground" aria-hidden="true">On this row's own page</p>
          {detailPaths(demo, selected).map(({ label, path }) => <TextField single key={path} label={label} value={readText(demo, path)} onChange={(value) => attempt(setText(demo, path, value), 'This text cannot be empty.', path)} />)}
        </fieldset>
      )}

      <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); const words = request.trim(); if (words && !asking) void onAsk(words).then(() => setRequest('')).catch(() => {}); }}>
        <Label htmlFor="demo-ask">Or ask for a change</Label>
        <Textarea id="demo-ask" rows={2} maxLength={500} value={request} disabled={asking} onChange={(event) => setRequest(event.target.value)} placeholder="Make it for dentists" />
        <Button type="submit" variant="outline" disabled={asking || !request.trim()}>{asking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{asking ? 'Changing your demo' : 'Change it'}</Button>
      </form>

      <fieldset>
        <legend className="text-sm font-medium">Design</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-3">
          {DESIGNS.map((design) => {
            const chosen = (demo.design ?? 'classic') === design;
            return (
              <button key={design} type="button" aria-pressed={chosen} onClick={() => { if (!chosen) attempt(setDesign(demo, design), ''); }}
                className={cn('rounded-lg border border-border p-1 text-center text-xs font-medium transition-colors hover:border-foreground/50 !min-h-0 !min-w-0', chosen && 'border-foreground ring-1 ring-foreground')}>
                <DesignThumb design={design} color={demo.color} /><span className="mt-1 block">{NAMES[design]}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Brand colour</legend>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {COLORS.map((color) => (
            <button key={color} type="button" aria-label={`Use ${color}`} aria-pressed={demo.color === color} onClick={() => attempt(setColor(demo, color), '')}
              className={cn('h-8 w-8 rounded-full border border-border !min-h-0 !min-w-0', demo.color === color && 'ring-2 ring-foreground ring-offset-2 ring-offset-background')} style={{ backgroundColor: color }} />
          ))}
          <input type="color" aria-label="Pick another colour" value={demo.color} onChange={(event) => attempt(setColor(demo, event.target.value), '', 'color')} className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent p-0.5" />
        </div>
      </fieldset>

      <section aria-labelledby="demo-story">
        <h3 id="demo-story" className="text-sm font-medium">The tour</h3>
        <ol className="mt-2 divide-y divide-border border-y border-border">
          {demo.tour.map((step, index) => (
            <li key={`${step.target}-${index}`} className="py-3">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="min-w-0 text-left text-sm font-medium underline-offset-4 hover:underline" onClick={() => onSelect(`tour.${index}.title`)}>{index + 1}. {step.title}</button>
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move "${step.title}" up`} disabled={index === 0} onClick={() => attempt(moveStep(demo, index, -1), 'That order would break the story: a step that adds something has to come right before the step that shows it.')}><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move "${step.title}" down`} disabled={index === demo.tour.length - 1} onClick={() => attempt(moveStep(demo, index, 1), 'That order would break the story: a step that adds something has to come right before the step that shows it.')}><ArrowDown className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove "${step.title}"`} disabled={demo.tour.length <= WORKING_DEMO_LIMITS.minTour} onClick={() => attempt(removeStep(demo, index), 'The tour needs this step to make sense.')}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
              <button type="button" className="mt-0.5 block text-left text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => onSelect(`tour.${index}.body`)}>{step.body}</button>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-3" aria-label="Last screen">
        <TextField label="Last screen" value={demo.end.headline} onChange={(value) => attempt(setText(demo, 'end.headline', value), 'The last screen needs a line.', 'end.headline')} />
        <TextField single label="Button" value={demo.end.cta} onChange={(value) => attempt(setText(demo, 'end.cta', value), 'The button needs a word.', 'end.cta')} />
        <TextField label="One line for the link preview" value={demo.tagline} onChange={(value) => attempt(setText(demo, 'tagline', value), 'The link preview needs a line.', 'tagline')} />
      </section>

      <p role="status" className="text-sm text-muted-foreground empty:hidden">{note}</p>
    </div>
  );
}

interface TextFieldProps { label: string; value: string; onChange: (value: string) => void; single?: boolean; innerRef?: React.Ref<HTMLTextAreaElement> }

/** Holds what is being typed, so spaces and a briefly empty box do not jump. */
function TextField({ label, value, onChange, single, innerRef }: TextFieldProps) {
  const [typed, setTyped] = useState(value);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTyped(value); }, [value]);
  const props = {
    value: typed,
    onFocus: () => { focused.current = true; },
    onBlur: () => { focused.current = false; setTyped(value); },
    onChange: (event: { target: { value: string } }) => { setTyped(event.target.value); onChange(event.target.value); },
  };
  return <label className="block space-y-1.5 text-sm font-medium">{label}{single ? <Input {...props} /> : <Textarea ref={innerRef} rows={2} {...props} />}</label>;
}
