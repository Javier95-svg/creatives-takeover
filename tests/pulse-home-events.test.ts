import assert from 'node:assert/strict';
import test from 'node:test';
import { PULSE_CONTEXT_CHANGED, readPulseHomeEvents } from '../src/lib/pulseHomeEvents.ts';

// The browser's reading of a Pulse turn. Since 2026-12-21 the composer is freed
// at "complete" (the answer is saved); memory and task chips may follow it.
const line = (event: unknown) => `data: ${JSON.stringify(event)}\n\n`;
function body(events: unknown[], options: { failAfter?: boolean } = {}) {
  const encoder = new TextEncoder();
  let index = 0;
  // One event per read, then the end: a real connection drops after what it delivered.
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < events.length) { controller.enqueue(encoder.encode(line(events[index++]))); return; }
      if (options.failAfter) controller.error(new Error('connection dropped'));
      else controller.close();
    },
  });
}
function recorder() {
  const log: string[] = [];
  return {
    log,
    handlers: {
      onText: (text: string) => log.push(`text:${text}`),
      onActions: () => log.push('actions'),
      onTaskSuggestions: (tasks: { title: string }[]) => log.push(`tasks:${tasks.map(task => task.title).join('|')}`),
      onComplete: () => log.push('complete'),
    },
  };
}

test('complete frees the composer before the task chips that follow it', async () => {
  const { log, handlers } = recorder();
  await readPulseHomeEvents(body([
    { type: 'delta', content: 'Start with founders.' }, { type: 'recommendations', actions: [] }, { type: 'complete' },
    { type: 'task_suggestions', tasks: [{ title: 'Call five founders this week' }] },
  ]), handlers);
  assert.deepEqual(log, ['text:Start with founders.', 'actions', 'complete', 'tasks:Call five founders this week']);
});

test('after complete, an error or a dropped connection costs the chips, not the answer', async () => {
  const errored = recorder();
  await readPulseHomeEvents(body([{ type: 'delta', content: 'Answer' }, { type: 'complete' }, { type: 'error', error: 'late failure' }]), errored.handlers);
  assert.deepEqual(errored.log, ['text:Answer', 'complete']);
  const dropped = recorder();
  await readPulseHomeEvents(body([{ type: 'delta', content: 'Answer' }, { type: 'complete' }], { failAfter: true }), dropped.handlers);
  assert.deepEqual(dropped.log, ['text:Answer', 'complete']);
});

test('before complete, an error, a dropped connection or an early end is reported', async () => {
  await assert.rejects(readPulseHomeEvents(body([{ type: 'error', status: 409 }]), recorder().handlers), new RegExp(PULSE_CONTEXT_CHANGED.slice(0, 30)));
  await assert.rejects(readPulseHomeEvents(body([{ type: 'delta', content: 'Half' }], { failAfter: true }), recorder().handlers), /connection dropped/);
  await assert.rejects(readPulseHomeEvents(body([{ type: 'delta', content: 'Half' }]), recorder().handlers), /interrupted/);
});

test('complete is reported once, however often it is sent', async () => {
  const { log, handlers } = recorder();
  await readPulseHomeEvents(body([{ type: 'complete' }, { type: 'complete' }]), handlers);
  assert.deepEqual(log, ['complete']);
});
