import test from 'node:test';
import assert from 'node:assert/strict';
import { demoElements, fillText, readAmount, readWorkingDemo, type WorkingDemoV1 } from '../supabase/functions/_shared/working-demo.ts';
import { workingDemoPrompt } from '../supabase/functions/_shared/working-demo-generation.ts';
import { assistRows, findRow, initialDemoState, liveStat, reduceDemo, rowsOf, type DemoEvent, type DemoState } from '../src/lib/demoStudio/workingDemoRuntime.ts';
import { bookly, latepay, mercado, studioflow } from './fixtures/working-demos.ts';

const read = (value: unknown): WorkingDemoV1 => {
  const { demo, errors } = readWorkingDemo(value);
  assert.ok(demo, errors.join('\n'));
  return demo;
};
const mended = (change: (draft: any) => void): WorkingDemoV1 => { const draft = structuredClone(studioflow) as any; change(draft); return read(draft); };
const free = (demo: WorkingDemoV1): DemoState => ({ ...initialDemoState(demo), tour: null });
const play = (demo: WorkingDemoV1, state: DemoState, ...events: DemoEvent[]) => events.reduce((now, event) => reduceDemo(demo, now, event), state);
const totals = (demo: WorkingDemoV1, state: DemoState) => { const block = demo.screens.flatMap((s) => s.blocks).find((b) => b.id === 'totals'); assert.ok(block?.type === 'stats'); return block.items.map((item) => liveStat(demo, state, item)); };

test('older demos are read as before, and gain nothing they were not made for', () => {
  for (const source of [bookly, mercado, latepay]) {
    const demo = read(source) as any;
    assert.equal(demo.sides ?? demo.words, undefined);
    assert.ok([...demoElements(demo).values()].every((element) => !element.opens));
    assert.ok(!JSON.stringify(demo).includes('statuses'));
  }
});

test('a demo with depth reads the same twice', () => { const demo = read(studioflow); assert.deepEqual(read(JSON.parse(JSON.stringify(demo))), demo); });

test('one change shows everywhere: list, view, count and total', () => {
  const demo = read(studioflow);
  let state = free(demo);
  assert.deepEqual(totals(demo, state), ['2', '$1,250', '$1,730']);
  assert.deepEqual(rowsOf(demo, state, 'confirmed').map((row) => row.id), ['omar']);
  state = play(demo, state, { type: 'status', id: 'lena', badge: { label: 'Confirmed', tone: 'good' } });
  assert.deepEqual(totals(demo, state), ['1', '$1,730', '$1,250']);
  assert.deepEqual(rowsOf(demo, state, 'confirmed').map((row) => row.id), ['lena', 'omar']);
  state = play(demo, state, { type: 'edit', id: 'lena', to: { title: 'Lena F.', value: '$500' } });
  assert.equal(totals(demo, state)[1], '$1,750');
  assert.equal(rowsOf(demo, state, 'confirmed')[0].title, 'Lena F.');
});

test('a client asks, the owner sees it: with a status, details and a price that counts', () => {
  const demo = read(studioflow);
  const start = initialDemoState(demo);
  assert.equal(start.side, 'Client');
  const state = play(demo, start, { type: 'submit', id: 'ask-form', values: { name: 'Mina', budget: '900' } });
  assert.deepEqual([state.screen, state.side, state.tour], ['desk', 'Owner', 1]);
  const row = rowsOf(demo, state, 'jobs')[0];
  assert.deepEqual([row.title, row.value, row.badge?.label], ['Mina', '$900', 'Requested']);
  assert.equal(row.details?.find((detail) => detail.label === 'Shoot')?.value, 'Product');
  assert.equal(totals(demo, state)[2], '$2,630');
  assert.equal(play(demo, { ...state, tour: null }, { type: 'press', id: row.id }).record, row.id, 'the new row opens too');
});

test('a row opens in place, the tour waits, and Next puts it away', () => {
  const demo = read(studioflow);
  const at = reduceDemo(demo, initialDemoState(demo), { type: 'jump', step: 2 });
  const open = play(demo, at, { type: 'press', id: 'lena' });
  assert.deepEqual([open.record, open.tour], ['lena', 2]);
  const next = play(demo, open, { type: 'next' });
  assert.deepEqual([next.record, next.tour, next.screen], [null, 3, 'reply']);
  assert.equal(play(demo, open, { type: 'close' }).record, null);
  assert.equal(play(demo, open, { type: 'open', screen: 'desk' }).record, null);
});

test('it writes about the chosen row, and using it moves that row on', () => {
  const demo = read(studioflow);
  const block = demo.screens[3].blocks[0];
  assert.ok(block.type === 'assist');
  let state = play(demo, free(demo), { type: 'write', id: 'writer', row: 'rafa' });
  assert.equal(state.written.writer.row, 'rafa');
  assert.match(fillText(block.text, findRow(demo, state, 'rafa')!.row)!, /^Hi Rafa Molina, .*Portrait shoot on Thursday at Studio 1 comes to \$180/);
  state = play(demo, state, { type: 'use', id: 'writer' });
  assert.equal(findRow(demo, state, 'rafa')?.row.badge?.label, 'Quoted');
  assert.equal(play(demo, state, { type: 'use', id: 'writer' }), state, 'once');
  assert.equal(assistRows(demo, state, block).length, 5);
});

test('Next alone and pressing everything both play the whole story', () => {
  const demo = read(studioflow);
  let watched = initialDemoState(demo);
  demo.tour.forEach((step, index) => { assert.deepEqual([watched.tour, watched.screen], [index, step.screen]); watched = reduceDemo(demo, watched, { type: 'next' }); });
  assert.equal(watched.finished, true);
  assert.equal(watched.written.writer.used, true);
  const done = play(demo, initialDemoState(demo), { type: 'press', id: 'ask-form' }, { type: 'next' }, { type: 'press', id: 'lena' }, { type: 'next' }, { type: 'write', id: 'writer' }, { type: 'use', id: 'writer' });
  assert.equal(done.finished, true);
});

test('every control does something', () => {
  const demo = read(studioflow);
  demoElements(demo).forEach((element, id) => {
    if (!element.interactive || (element.block?.type === 'list' && element.block.id === id)) return;
    const before = { ...free(demo), screen: element.screen };
    assert.notDeepEqual(reduceDemo(demo, before, { type: 'press', id }), before, id);
  });
});

test('switching sides opens that person\'s first screen', () => {
  const demo = read(studioflow);
  const owner = play(demo, free(demo), { type: 'side', side: 'Owner' });
  assert.deepEqual([owner.side, owner.screen], ['Owner', 'desk']);
  assert.equal(play(demo, owner, { type: 'side', side: 'Nobody' }).side, 'Owner');
});

test('what the AI mislabels is mended or left out, never sent back', () => {
  const lists = (demo: WorkingDemoV1) => demo.screens.flatMap((s) => s.blocks).filter((b) => b.type === 'list') as any[];
  // A view of a row's id, or in other letters.
  assert.equal(lists(mended((d) => { d.screens[1].blocks[0].of = 'omar'; d.screens[1].blocks[0].status = 'confirmed'; }))[0].status, 'Confirmed');
  // A view that also repeats the rows would clash on every id.
  assert.equal(lists(mended((d) => { d.screens[1].blocks[0].items = structuredClone(d.screens[2].blocks[1].items); }))[0].items.length, 0);
  // A status nobody listed becomes one the rows can have.
  assert.ok(lists(mended((d) => { d.screens[1].blocks[0].status = 'Delivered'; }))[1].statuses.some((s: any) => s.label === 'Delivered'));
  // Dollars and hours do not add up: the written number stays.
  const mixed = mended((d) => { d.screens[2].blocks[1].items[0].value = '3 hours'; });
  assert.deepEqual(totals(mixed, free(mixed)), ['2', null, null]);
  // Sides without a screen each are no sides.
  const one = mended((d) => { d.screens.forEach((s: any) => { s.side = 'Owner'; }); });
  assert.equal(one.sides, undefined);
  assert.ok(one.screens.every((screen) => !screen.side));
  // A text that needs facts no row has goes, when the tour can do without it.
  const quiet = mended((d) => { d.screens[3].blocks.push({ id: 'note', type: 'text', body: 'Quotes stay open for a week.' }); d.screens[3].blocks[0].text = 'Hi {Phone number}'; d.tour[3].target = 'note'; d.tour[4].target = 'note'; });
  assert.deepEqual(quiet.screens[3].blocks.map((block) => block.id), ['note']);
  const draft = structuredClone(studioflow) as any; draft.screens[3].blocks[0].text = 'Hi {Phone number}';
  assert.match(readWorkingDemo(draft).errors.join(), /placeholder/);
});

test('amounts are read the way people write them', () => {
  const cases: Array<[string, number | null]> = [['$1,200', 1200], ['1.200 €', 1200], ['€95.50', 95.5], ['1.250,00 €', 1250], ['45 min', 45], ['R$ 2 400', 2400], ['12 Dec 2026', null], ['14:15', null], ['Friday', null], ['', null]];
  for (const [text, number] of cases) assert.equal(readAmount(text)?.number ?? null, number, text);
});

test('hand edits keep statuses, sides and row pages connected', async () => {
  const { detailPaths, readText, setText } = await import('../src/lib/demoStudio/workingDemoEdit.ts');
  const demo = read(studioflow);
  const renamed = setText(demo, 'screens.2.blocks.1.items.1.badge.label', 'Booked')!;
  assert.deepEqual(totals(renamed, free(renamed)), ['2', '$1,250', '$1,730']);
  assert.deepEqual(rowsOf(renamed, free(renamed), 'confirmed').map((row) => row.id), ['omar']);
  assert.deepEqual(setText(demo, 'sides.0', 'Customer')!.screens.map((s) => s.side), ['Customer', 'Customer', 'Owner', 'Owner']);
  const [first] = detailPaths(demo, 'screens.2.blocks.1.items.0.title');
  assert.equal(first.label, 'Shoot');
  assert.equal(readText(setText(demo, first.path, 'Food')!, first.path), 'Food');
});

test('the build hand-off carries data, statuses, both people, what it writes and the look', async () => {
  const { buildPromptFromDemo } = await import('../src/lib/demoStudio/buildHandoff.ts');
  const prompt = buildPromptFromDemo(read({ ...studioflow, design: 'pop' }));
  for (const part of [/Client and Owner/, /\[Owner\] All jobs/, /Shoot, Day, Place/, /Requested, Quoted, Confirmed/, /Write the quote/, /floating menu/]) assert.match(prompt, part);
});

test('only pages that can draw it ask for depth', () => {
  assert.doesNotMatch(workingDemoPrompt({ description: 'x' }), /DEPTH/);
  assert.match(workingDemoPrompt({ description: 'x', deep: true }), /DEPTH[\s\S]*RULES/);
});

test('mechanical slips are repaired without asking the AI again', () => {
  const draft = structuredClone(studioflow) as any;
  const lists = draft.screens.flatMap((screen: any) => screen.blocks).filter((block: any) => block.type === 'list' && block.items?.some((row: any) => row.details));
  const [row, other] = lists[0].items;
  const kept = row.details.length;
  row.details.push({ label: 'Site', value: 'https://lena.example' });
  row.action = { type: 'go', screen: 'nowhere' };
  other.id = row.id;
  draft.tour[0].body += ' It saves 40% of your day.';
  const { demo, errors } = readWorkingDemo(draft);
  assert.deepEqual(errors, []);
  const fixed = demo!.screens.flatMap((screen) => screen.blocks).find((block) => block.id === lists[0].id) as any;
  assert.equal(fixed.items[0].details.length, kept);
  assert.equal(fixed.items[0].action, undefined);
  assert.notEqual(fixed.items[0].id, fixed.items[1].id);
  assert.doesNotMatch(demo!.tour[0].body, /40%/);
  assert.deepEqual(readWorkingDemo(demo).demo, demo, 'reading it again changes nothing');
});

test('a list or a tour target called by the wrong name is matched by its words', () => {
  const draft = structuredClone(studioflow) as any;
  const blocks = draft.screens.flatMap((screen: any) => screen.blocks);
  const form = blocks.find((block: any) => block.type === 'form');
  const list = form.action.list;
  form.action.list = 'nothing-like-it';
  const step = draft.tour.find((item: any) => item.target === form.id);
  step.target = 'submit-button';
  const { demo, errors } = readWorkingDemo(draft);
  assert.deepEqual(errors, []);
  assert.equal((demo!.screens.flatMap((screen) => screen.blocks).find((block) => block.id === form.id) as any).action.list, list);
  assert.equal(demo!.tour[draft.tour.indexOf(step)].target, form.id);
  assert.equal(readWorkingDemo(draft, { wording: 'founder' }).demo, null, 'a slip made by hand is still named to the founder');
});
