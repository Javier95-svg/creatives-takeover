import assert from 'node:assert/strict';
import test from 'node:test';
import { pulseLookupText, pulseProgressEvent, pulseProgressStep, pulseSourcesDetail, readPulseProgress } from '../src/lib/pulseProgress.ts';
import { readPulseHomeEvents } from '../src/lib/pulseHomeEvents.ts';

// What Pulse shows before its first word (design D, 2026-12-21): each line is a
// fact about the turn, so these pin what may and may not be claimed.

test('the detail line names only the saved results this turn really has', () => {
  assert.equal(pulseSourcesDetail([{ stage: 'icp', state: 'available' }, { stage: 'pmf', state: 'missing' }, { stage: 'gtm', state: 'available' }]),
    'Using your ICP and GTM Strategy');
  assert.equal(pulseSourcesDetail([{ stage: 'icp', state: 'unavailable' }]), undefined);
  assert.equal(pulseSourcesDetail([{ stage: 'unknown', state: 'available' }]), undefined);
  const five = ['icp', 'pmf', 'gtm', 'demo', 'tasks'].map(stage => ({ stage, state: 'available' }));
  assert.equal(pulseSourcesDetail(five), 'Using your ICP, PMF Lab, GTM Strategy and 2 more');
});

test('a lookup names what is being looked up, at most two kinds', () => {
  assert.equal(pulseLookupText(['accelerator']), 'Looking up accelerators and incubators…');
  assert.equal(pulseLookupText(['accelerator', 'vc']), 'Looking up accelerators and incubators, VC firms…');
  assert.equal(pulseLookupText(['mentor', 'mentor', 'article', 'podcast']), 'Looking up mentors and articles…');
  assert.equal(pulseLookupText(['something-new']), 'Looking it up…');
});

test('the phases map onto Read, Understand and Think', () => {
  assert.deepEqual(['read', 'understand', 'lookup', 'think'].map(phase => pulseProgressStep(phase as never)), [0, 1, 1, 2]);
});

test('the event keeps its text for older screens, and only known phases are read', () => {
  const event = pulseProgressEvent({ phase: 'think', text: 'Thinking it through…', detail: 'Strategy question · deeper reasoning' });
  assert.deepEqual(event, { type: 'status', text: 'Thinking it through…', phase: 'think', detail: 'Strategy question · deeper reasoning' });
  assert.deepEqual(readPulseProgress(event), { phase: 'think', text: 'Thinking it through…', detail: 'Strategy question · deeper reasoning' });
  assert.equal(readPulseProgress({ type: 'status', text: 'Thinking…' }), null);
  assert.equal(readPulseProgress({ type: 'status', phase: 'dream', text: 'x' }), null);
  assert.equal(readPulseProgress({ type: 'status', phase: 'read', text: 'x'.repeat(200) })!.text.length, 80);
});

test('the browser passes the phase along with the status text', async () => {
  const seen: unknown[] = [];
  const encoder = new TextEncoder();
  const events = [{ type: 'status', text: 'Reading your project…', phase: 'read' }, { type: 'status', text: 'Thinking…' },
    { type: 'delta', content: 'Hi.' }, { type: 'recommendations', actions: [] }, { type: 'complete' }];
  const body = new ReadableStream<Uint8Array>({ start(controller) { for (const event of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); controller.close(); } });
  await readPulseHomeEvents(body, { onText: () => {}, onActions: () => {}, onStatus: (text, progress) => seen.push([text, progress]) });
  assert.deepEqual(seen, [['Reading your project…', { phase: 'read', text: 'Reading your project…' }], ['Thinking…', undefined]]);
});
