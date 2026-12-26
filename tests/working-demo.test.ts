import test from 'node:test';
import assert from 'node:assert/strict';
import { demoElements, demoWording, readWorkingDemo, type WorkingDemoV1 } from '../supabase/functions/_shared/working-demo.ts';
import { generateWorkingDemo, WorkingDemoError, workingDemoPrompt } from '../supabase/functions/_shared/working-demo-generation.ts';
import { initialDemoState, inkOn, reduceDemo, type DemoState } from '../src/lib/demoStudio/workingDemoRuntime.ts';
import { bookly, mercado } from './fixtures/working-demos.ts';

type Draft = typeof bookly;
const read = (value: unknown): WorkingDemoV1 => {
  const { demo, errors } = readWorkingDemo(value);
  assert.ok(demo, errors.join('\n'));
  return demo;
};
const broken = (change: (draft: any) => void): string[] => {
  const draft: Draft = structuredClone(bookly);
  change(draft);
  const { demo, errors } = readWorkingDemo(draft);
  assert.equal(demo, null);
  return errors;
};

for (const [name, source] of [['work tool', bookly], ['phone app in Spanish', mercado]] as const) {
  test(`${name}: every control does something`, () => {
    const demo = read(source);
    demoElements(demo).forEach((element, id) => {
      if (!element.interactive) return;
      const before: DemoState = { ...initialDemoState(demo), tour: null, screen: element.screen };
      if (element.block?.type === 'list' && element.block.id === id && element.block.style !== 'checklist') return; // filter chips, below
      const after = reduceDemo(demo, before, { type: element.block?.type === 'board' && element.block.id !== id ? 'move' : 'press', id });
      assert.notDeepEqual(after, before, `${id} does nothing`);
    });
  });

  test(`${name}: Next alone plays the whole tour, and doing each step does too`, () => {
    const demo = read(source);
    for (const mode of ['next', 'do'] as const) {
      let state = initialDemoState(demo);
      demo.tour.forEach((step, index) => {
        assert.equal(state.tour, index);
        assert.equal(state.screen, demoElements(demo).get(step.target)?.screen, `step ${index + 1} is on its screen`);
        const element = demoElements(demo).get(step.target)!;
        const press = mode === 'do' && element.interactive && !(element.block?.type === 'list' && element.block.id === step.target);
        state = reduceDemo(demo, state, press ? { type: 'press', id: step.target } : { type: 'next' });
      });
      assert.equal(state.finished, true);
    }
  });

  test(`${name}: reading a saved demo again changes nothing`, () => {
    const demo = read(source);
    assert.deepEqual(read(JSON.parse(JSON.stringify(demo))), demo);
  });
}

test('a submitted form shows what the viewer typed, at the top, even under a filter', () => {
  const demo = read(bookly);
  let state = reduceDemo(demo, { ...initialDemoState(demo), tour: null }, { type: 'filter', list: 'bookings', filter: 'Colour' });
  state = reduceDemo(demo, state, { type: 'submit', id: 'book-form', values: { who: 'Mina', what: 'Blow-dry', when: '' } });
  assert.equal(state.screen, 'today');
  assert.equal(state.added.bookings[0].title, 'Mina');
  assert.equal(state.added.bookings[0].meta, 'Blow-dry · Tuesday 14:15');
  assert.equal(state.filters.bookings, undefined);
});

test('a confirmation does not follow the viewer into the next step', () => {
  const demo = read(bookly);
  let state = initialDemoState(demo);
  for (let i = 0; i < 3; i += 1) state = reduceDemo(demo, state, { type: 'next' });
  assert.match(state.toast?.text ?? '', /Booked/);
  assert.equal(reduceDemo(demo, state, { type: 'next' }).toast, null);
});

test('the checker names each kind of fault', () => {
  const cases: Array<[RegExp, (draft: any) => void]> = [
    [/not a screen/, (d) => { d.screens[0].blocks[2].items[0].action.screen = 'nowhere'; }],
    [/every button needs a label and an action/, (d) => { d.screens[0].blocks[2].items[0].action = {}; }],
    [/action that does nothing/, (d) => { d.screens[0].blocks[1].items[2].action = { type: 'explode' }; }],
    [/already on/, (d) => { d.screens[0].blocks[2].items[0].action.screen = 'today'; }],
    [/not a list block/, (d) => { d.screens[1].blocks[1].action.list = 'nothing'; }],
    [/target "ghost" does not exist/, (d) => { d.tour[1].target = 'ghost'; }],
    [/used twice/, (d) => { d.screens[2].blocks[1].items[0].id = 'sam'; }],
    [/claim nobody has proven \("40%"\)/, (d) => { d.tagline = 'Cut no-shows by 40%'; }],
    [/claim nobody has proven/, (d) => { d.tour[0].body = 'Trusted by salons everywhere.'; }],
    [/is filler/, (d) => { d.screens[0].blocks[1].items[0].title = 'Client 1'; }],
    [/is filler/, (d) => { d.tour[0].body = 'Hello [your name], welcome.'; }],
    [/web address/, (d) => { d.screens[0].subtitle = 'See https://evil.example'; }],
    [/remove the word "seamless"/, (d) => { d.end.headline = 'A seamless day'; }],
    [/needs a realistic example value/, (d) => { d.screens[1].blocks[1].fields[0].value = ''; }],
    [/needs 3 to 5/, (d) => { d.screens = d.screens.slice(0, 2); }],
    [/needs 4 to 6 steps/, (d) => { d.tour = d.tour.slice(0, 3); }],
    [/must visit at least 2 screens/, (d) => { d.tour.forEach((s: any) => { s.target = 'new-booking'; }); }],
    [/at least 2 steps must point/, (d) => { d.tour.forEach((s: any, i: number) => { s.target = i ? 'today-stats' : 'week'; }); }],
    [/must point at "bookings" to show the result/, (d) => { d.tour.splice(3, 1); }],
    [/not a known block/, (d) => { d.screens[0].blocks[0] = { type: 'html', body: '<script>alert(1)</script>' }; }],
  ];
  // A slip our code repairs is only a fault when a founder makes it by hand, so both readings count.
  const mended = /ghost|used twice|example value|to show the result/;
  for (const [pattern, change] of cases) {
    const draft = structuredClone(bookly) as any;
    change(draft);
    const [asked, byHand] = [readWorkingDemo(draft), readWorkingDemo(draft, { wording: 'founder' })];
    assert.ok([...asked.errors, ...byHand.errors].some((error) => pattern.test(error)), String(pattern));
    if (mended.test(pattern.source)) assert.ok(asked.demo, `${pattern} should be repaired: ${asked.errors}`);
  }
  for (const junk of [null, 'x', [], {}, { screens: 'no' }]) assert.equal(readWorkingDemo(junk).demo, null);
});

test('ordinary sample numbers are not mistaken for claims or filler', () => {
  const draft = structuredClone(bookly) as any;
  draft.screens[0].blocks[1].items[0].meta = 'Card 4242, 20% deposit paid';
  draft.screens[0].blocks[0].items[1].value = '62%';
  read(draft);
});

test('two steps on one form: the first shows it, the second fills it, once', () => {
  const draft = structuredClone(bookly) as any;
  draft.tour.splice(2, 0, { screen: 'book', target: 'book-form', title: 'The booking form', body: 'Everything you need is on one form.' });
  const demo = read(draft);
  assert.equal(demo.tour[2].look, true);
  let state = initialDemoState(demo);
  for (let i = 0; i < 4; i += 1) state = reduceDemo(demo, state, { type: 'next' });
  assert.equal(state.added.bookings.length, 1);
  let early = { ...initialDemoState(demo), tour: 2, screen: 'book' };
  early = reduceDemo(demo, early, { type: 'submit', id: 'book-form', values: {} });
  assert.equal(early.tour, 4, 'filling it early skips the step that asks for it');
});

test('naming a row or a screen instead of its list is understood', () => {
  for (const name of ['sam', 'today']) {
    const draft = structuredClone(bookly) as any;
    draft.screens[1].blocks[1].action.list = name;
    draft.screens[0].blocks[0].items[0].countOf = name;
    const form = read(draft).screens[1].blocks[1];
    assert.ok(form.type === 'form' && form.action.type === 'add' && form.action.list === 'bookings');
  }
});

test('harmless slips are tidied instead of rejected', () => {
  const draft = structuredClone(bookly) as any;
  draft.tour[2].target = 'who';
  draft.screens[0].blocks[1].items[0].value = 'confirmed';
  const demo = read(draft);
  assert.equal(demo.tour[2].target, 'book-form');
  const list = demo.screens[0].blocks[1];
  assert.ok(list.type === 'list' && list.items[0].value === undefined);
});

test('one repair, told exactly what broke, then an honest error', async () => {
  const bad = structuredClone(bookly) as any;
  bad.tagline = 'Cut no-shows by 40%';
  const prompts: string[] = [];
  const answers = [bad, bookly];
  const result = await generateWorkingDemo({ description: 'A booking app' }, async ({ prompt }) => { prompts.push(prompt); return { text: JSON.stringify(answers.shift()), inputTokens: 10, outputTokens: 20 }; });
  assert.equal(result.repaired, true);
  assert.deepEqual([result.inputTokens, result.outputTokens], [20, 40]);
  assert.match(prompts[1], /claim nobody has proven/);
  assert.match(result.faults?.[0] ?? '', /claim nobody has proven/);

  let calls = 0;
  await assert.rejects(
    generateWorkingDemo({ description: 'A booking app' }, async () => { calls += 1; return { text: 'not json' }; }),
    (error: unknown) => error instanceof WorkingDemoError && error.faults[0] === 'the answer was not valid JSON',
  );
  assert.equal(calls, 3);
});

test('screenshots nobody can read end in a question, never a guess', async () => {
  const guessed = { ...bookly, tour: [], screenshots: [{ index: 0, legible: false, note: 'Too blurry' }] };
  let calls = 0;
  await assert.rejects(
    generateWorkingDemo({ description: 'A booking app', screenshots: ['data:image/png;base64,AA=='] }, async () => { calls += 1; return { text: JSON.stringify(guessed) }; }),
    (error: unknown) => error instanceof WorkingDemoError && error.screenshots?.[0].note === 'Too blurry',
  );
  assert.equal(calls, 1);
  assert.match(workingDemoPrompt({ description: 'x', screenshots: ['a'] }), /never rebuild or guess/);
  assert.doesNotMatch(workingDemoPrompt({ description: 'x' }), /SCREENSHOTS/);
});

test('button text stays readable on any brand colour', () => {
  assert.equal(inkOn('#f2c230'), '#111111');
  assert.equal(inkOn('#8a3f72'), '#ffffff');
});

// ---------------------------------------------------------------------------
// Phase 3: changing, keeping and handing over a demo.

const sound = () => readWorkingDemo(bookly).demo!;

test('hand edits: a text changes where it was clicked, and nothing else does', async () => {
  const { readText, setText } = await import('../src/lib/demoStudio/workingDemoEdit.ts');
  const before = sound();
  const path = 'screens.0.blocks.1.items.0.title';
  const after = setText(before, path, '  Ana Ruiz ')!;
  assert.equal(readText(after, path), 'Ana Ruiz');
  assert.equal(readText(before, path), 'Sam Okoye', 'the original is untouched, so undo works');
  assert.deepEqual({ ...after, screens: [] }, { ...before, screens: [] });
  assert.equal(setText(before, path, '   '), null, 'an empty text is refused');
  assert.equal(setText(before, 'screens.9.title', 'x'), null);
  assert.equal(setText(before, 'screens', 'x'), null, 'only texts can be set');
});

test('renaming a filter keeps the rows it finds', async () => {
  const { setText } = await import('../src/lib/demoStudio/workingDemoEdit.ts');
  const list = setText(sound(), 'screens.0.blocks.1.filters.0', 'Trim')!.screens[0].blocks[1];
  assert.ok(list.type === 'list');
  assert.deepEqual(list.filters, ['Trim', 'Colour']);
  assert.equal(list.items.filter((row) => row.tag === 'Trim').length, 2);
});

test('the founder may say what they can prove; the AI may not', async () => {
  const { setText } = await import('../src/lib/demoStudio/workingDemoEdit.ts');
  const claimed = setText(sound(), 'tagline', 'Trusted by 40 salons, 30% fewer no-shows')!;
  assert.ok(claimed);
  assert.equal(readWorkingDemo(claimed).demo, null, 'the same words from the AI are refused');
  assert.ok(readWorkingDemo(claimed, { known: demoWording(claimed) }).demo, 'and kept when the AI later changes something else');
});

test('tour steps move and go, unless the story would break', async () => {
  const { moveStep, removeStep } = await import('../src/lib/demoStudio/workingDemoEdit.ts');
  const demo = sound();
  assert.equal(moveStep(demo, 0, -1), null);
  assert.equal(moveStep(demo, 2, 1), null, 'the form must be followed by the list it adds to');
  assert.equal(removeStep(demo, 0)!.tour.length, demo.tour.length - 1);
  assert.equal(removeStep(removeStep(demo, 0)!, 0), null, 'never fewer than four steps');
});

test('jumping to a step plays everything before it', () => {
  const demo = sound();
  const state = reduceDemo(demo, initialDemoState(demo), { type: 'jump', step: 3 });
  assert.equal(state.tour, 3);
  assert.equal(state.added.bookings.length, 1, 'the booking made in step 3 is there');
  assert.equal(state.toast, null);
  assert.equal(reduceDemo(demo, state, { type: 'jump', step: 99 }).tour, demo.tour.length - 1);
});

test('a guest draft survives the round trip, and other drafts are not mistaken for one', async () => {
  const { draftPayload, readDraftPayload } = await import('../src/lib/demoStudio/workingDemoDraft.ts');
  const draft = { description: 'A booking app', demo: sound() };
  assert.deepEqual(readDraftPayload(JSON.parse(JSON.stringify(draftPayload(draft)))), draft);
  assert.equal(readDraftPayload({ v: 2, steps: [] }), null);
  assert.equal(readDraftPayload({ kind: 'working_demo', demo: { screens: [] } }), null);
  assert.equal(readDraftPayload(null), null);
});

test('changing a demo in words: the model gets the demo and the request, and stages are real', async () => {
  const stages: string[] = [];
  const prompts: string[] = [];
  const answers = ['{}', JSON.stringify({ ...sound(), productName: 'Dently' })];
  const result = await generateWorkingDemo({ description: 'A booking app', revise: { demo: sound(), request: 'make it for dentists' } },
    async ({ prompt }) => { prompts.push(prompt); return { text: answers.shift()! }; }, (stage) => stages.push(stage.stage));
  assert.equal(result.demo.productName, 'Dently');
  assert.match(prompts[0], /make it for dentists/);
  assert.match(prompts[0], /"id":"new-booking"/);
  assert.deepEqual(stages, ['designing', 'checking', 'fixing', 'checking']);
});

test('the examples are sound demos, and the build hand-off carries their story', async () => {
  const { exampleDemos } = await import('../src/data/exampleDemos.ts');
  const { buildPromptFromDemo } = await import('../src/lib/demoStudio/buildHandoff.ts');
  assert.equal(exampleDemos.length, 3);
  for (const { demo } of exampleDemos) {
    assert.deepEqual(readWorkingDemo(demo).errors, []);
    const prompt = buildPromptFromDemo(demo);
    demo.tour.forEach((step) => assert.ok(prompt.includes(step.title)));
  }
});

test('designs: old demos keep theirs, new ones get a fitting one that differs from the last', async () => {
  const { pickDesign, productKind, withDesign } = await import('../src/lib/demoStudio/demoDesign.ts');
  const { setDesign } = await import('../src/lib/demoStudio/workingDemoEdit.ts');
  const { DESIGNS } = await import('../supabase/functions/_shared/working-demo.ts');
  assert.equal('design' in sound(), false, 'a demo without a design is left as it was');
  assert.equal(readWorkingDemo({ ...sound(), design: 'pop' }).demo?.design, 'pop');
  assert.equal(readWorkingDemo({ ...sound(), design: '<script>' }).demo?.design, undefined);
  assert.equal(productKind({ icon: 'wallet', layout: 'sidebar' }), 'money');
  assert.equal(productKind({ icon: 'zap', layout: 'phone' }), 'consumer');
  const got = new Set<string>();
  for (const icon of ['wallet', 'bag', 'heart', 'zap'] as const) for (const layout of ['sidebar', 'topbar', 'phone'] as const) for (const last of [null, ...DESIGNS]) for (const roll of [0, 0.4, 0.999]) {
    const design = pickDesign({ icon, layout }, last, () => roll);
    assert.ok(DESIGNS.includes(design) && design !== last);
    if (['bag'].includes(icon)) assert.notEqual(design, 'console', 'a shop never gets the dense office design');
    got.add(design);
  }
  assert.equal(got.size, DESIGNS.length, 'every design is used');
  assert.equal(withDesign({ ...sound(), screenshots: [{ index: 0, legible: true }] }).design, undefined);
  assert.equal(setDesign(sound(), 'studio')?.design, 'studio');
});
