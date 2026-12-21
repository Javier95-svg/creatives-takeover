/**
 * Pulse's Next Action: one action, why it comes first, and how the founder will
 * know it worked, as structured data instead of free text at the end of an answer.
 *
 * The answer model writes it in the same call as the answer, as one
 * <next_action>{json}</next_action> block after the prose. The server keeps the
 * block off the screen while streaming (createNextActionFilter), validates it
 * (parseNextActionBlock), strips it from the saved answer and sends it as its own
 * event. The card under the answer reads it with readNextAction.
 * Shared with the edge function, so keep this module dependency-free.
 */

export interface PulseNextActionTool { id: string; title: string; route: string }

export interface PulseNextAction {
  /** A verb and a specific object: what to do. */
  action: string;
  /** Why this comes before the alternatives, citing saved evidence. */
  why: string;
  /** The saved source the action relies on (a context stage, nextStep, memory…). */
  basis: string | null;
  /** True only when basis named a source that was in Pulse's context for this turn. */
  grounded: boolean;
  /** The validated workspace tool where the action happens, if any. */
  tool: PulseNextActionTool | null;
  /** The deliverable the founder ends up with. */
  output: string | null;
  /** Completion: when this action counts as done. */
  done: string;
  /** Evidence: what result to collect, thresholds as indicators. */
  evidence: string | null;
  /** Decision: what the result means next, including when it is inconclusive. */
  decide: string | null;
  dueInDays: number;
}

export const NEXT_ACTION_OPEN = '<next_action';
const NEXT_ACTION_CLOSE = '</next_action>';

const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
};

// A fence the model opened just before the block (```json), and blank lines.
const TRAILING_FENCE = /\s*`{3}[a-z]*\s*$/i;

/** The answer without the block, and the block's JSON text when it was written in full. */
export function splitNextAction(raw: string): { answer: string; block: string | null } {
  const at = raw.indexOf(NEXT_ACTION_OPEN);
  if (at < 0) return { answer: raw, block: null };
  const answer = raw.slice(0, at).replace(TRAILING_FENCE, '').trimEnd();
  const open = raw.indexOf('>', at);
  const close = raw.indexOf(NEXT_ACTION_CLOSE, at);
  if (open < 0 || close < 0 || close < open) return { answer, block: null };
  const block = raw.slice(open + 1, close).trim().replace(/^`{3}[a-z]*\s*/i, '').replace(/\s*`{3}$/, '').trim();
  return { answer, block: block || null };
}

/**
 * Validates the model's block. Unknown fields are dropped, text is bounded, the
 * tool key is kept only when the server's own lookup knows it, and grounded is
 * set by the server from the sources it actually supplied, never by the model.
 */
export function parseNextActionBlock(block: string | null, options: {
  basis: readonly string[];
  tool: (key: string) => PulseNextActionTool | null;
}): PulseNextAction | null {
  if (!block) return null;
  let data: unknown;
  try { data = JSON.parse(block); } catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const item = data as Record<string, unknown>;
  const action = clean(item.action, 160);
  const done = clean(item.done, 220);
  if (!action || action.length < 8 || !done) return null;
  const basis = clean(item.basis, 80);
  const toolKey = clean(item.tool, 40);
  const due = Number(item.dueInDays);
  return {
    action,
    why: clean(item.why, 260) ?? '',
    basis,
    grounded: Boolean(basis && options.basis.includes(basis)),
    tool: toolKey ? options.tool(toolKey) : null,
    output: clean(item.output, 200),
    done,
    evidence: clean(item.evidence, 260),
    decide: clean(item.decide, 260),
    dueInDays: Number.isInteger(due) && due >= 1 && due <= 14 ? due : 7,
  };
}

/** Reads a next action from an event or saved metadata, or null. */
export function readNextAction(raw: unknown): PulseNextAction | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;
  const action = clean(item.action, 160);
  const done = clean(item.done, 220);
  if (!action || !done) return null;
  const toolRaw = item.tool && typeof item.tool === 'object' ? item.tool as Record<string, unknown> : null;
  const route = toolRaw ? clean(toolRaw.route, 200) : null;
  const tool = toolRaw && route && route.startsWith('/') && !route.startsWith('//')
    ? { id: clean(toolRaw.id, 40) ?? '', title: clean(toolRaw.title, 80) ?? '', route } : null;
  const due = Number(item.dueInDays);
  return {
    action, done,
    why: clean(item.why, 260) ?? '',
    basis: clean(item.basis, 80),
    grounded: item.grounded === true,
    tool: tool && tool.id && tool.title ? tool : null,
    output: clean(item.output, 200),
    evidence: clean(item.evidence, 260),
    decide: clean(item.decide, 260),
    dueInDays: Number.isInteger(due) && due >= 1 && due <= 14 ? due : 7,
  };
}

/** The text a founder would put on a task's description: the success check. */
export function nextActionCheckText(next: Pick<PulseNextAction, 'done' | 'evidence' | 'decide'>): string {
  return [`Done when: ${next.done}`, next.evidence ? `Evidence: ${next.evidence}` : '', next.decide ? `Then decide: ${next.decide}` : '']
    .filter(Boolean).join('\n').slice(0, 1000);
}

/** The task key that ties a Pulse next action to its project (or the account) and turn. */
export function nextActionTaskKey(projectId: string | null, turnId: string): string {
  return `pulse:next:${projectId ?? 'account'}:${turnId}`;
}

/**
 * Keeps the block off the screen while the answer streams. Text is released as
 * soon as it cannot be the start of the block; a possible partial marker, or a
 * code fence line that may open the block, waits for the next chunk. Once the
 * marker appears, nothing after it is shown.
 */
export function createNextActionFilter() {
  let text = '';
  let shown = 0;
  let hidden = false;
  const heldFrom = (): number => {
    // A suffix that could still grow into the marker.
    for (let k = Math.min(NEXT_ACTION_OPEN.length - 1, text.length - shown); k > 0; k--) {
      if (NEXT_ACTION_OPEN.startsWith(text.slice(text.length - k))) return text.length - k;
    }
    // A trailing fence line (``` or ```json) that may open the block.
    const fence = /(?:^|\n)[ \t]*`{1,3}[a-z]*[ \t]*\n?$/i.exec(text.slice(shown));
    return fence ? shown + fence.index : text.length;
  };
  return {
    /** Adds streamed text; returns the part that is safe to show now. */
    push(delta: string): string {
      if (hidden) { text += delta; return ''; }
      text += delta;
      const at = text.indexOf(NEXT_ACTION_OPEN, shown);
      if (at >= 0) {
        hidden = true;
        const end = shown + text.slice(shown, at).replace(TRAILING_FENCE, '').length;
        const out = end > shown ? text.slice(shown, end) : '';
        shown = text.length;
        return out;
      }
      const end = heldFrom();
      const out = text.slice(shown, end);
      shown = end;
      return out;
    },
    /** At the end of the stream: whatever was held back and turned out to be prose. */
    end(): string {
      if (hidden) return '';
      const out = text.slice(shown);
      shown = text.length;
      return out;
    },
  };
}
