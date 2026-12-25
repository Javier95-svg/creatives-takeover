import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { sanitizeDraftSteps } from '../supabase/functions/_shared/demo-draft-storyboard.ts';
import { normalizeStoryboard } from '../src/lib/demoStudio/brief.ts';
import { captionsFromDraft } from '../src/lib/demoStudio/captionDraft.ts';
import { buildTryPreviewSteps, getUsableTryStoryboard } from '../src/lib/demoStudio/tryPreview.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const template = [1, 2, 3].map((n) => ({
  title: `Template ${n}`, caption: `This screen makes the result clear ${n}.`, speaker_notes: 'Say this.',
  hotspot_label: 'Continue', suggested_action: 'next',
}));
const ai = (over: Record<string, unknown> = {}) => ({
  title: 'Survey results', caption: '274 people started the survey.', speaker_notes: 'Point at the count.',
  hotspot_label: 'Open results', suggested_action: 'next', ...over,
});
const shots = [{ url: 'a' }, { url: 'b' }, { url: 'c' }];

/** The whole path a draft takes: server cleanup, client cleanup, player steps. */
function throughPipeline(raw: unknown[]) {
  const storyboard = getUsableTryStoryboard(normalizeStoryboard(sanitizeDraftSteps(raw, template)), { productName: 'Acme', stepCount: 3 });
  return { storyboard, built: buildTryPreviewSteps({ shots, storyboard }) };
}

test('screen order and click positions survive from the model to the player', () => {
  const box = { x: 0.1, y: 0.2, w: 0.2, h: 0.05 };
  const { built } = throughPipeline([
    ai({ screenshot_index: 2, hotspot: box }), ai({ screenshot_index: 0 }), ai({ screenshot_index: 1 }),
  ]);
  assert.deepEqual(built.map((step) => step.asset_url), ['c', 'a', 'b']);
  const { x, y, w, h } = built[0].hotspots[0];
  assert.deepEqual({ x, y, w, h }, box);
});

test('an unreadable screen is a gap, not a guess', () => {
  const { storyboard, built } = throughPipeline([
    ai(), ai({ legible: false, caption: 'A dashboard with strong growth.', hotspot: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 } }), ai(),
  ]);
  assert.deepEqual(storyboard.map((step) => Boolean(step.isFallback)), [false, true, false]);
  assert.equal(built[1].caption, '');
  assert.equal(built[1].title, 'Screen 2');
  assert.equal(built[0].caption, '274 people started the survey.');
});

test('template text never reaches the player, even when the AI returns nothing', () => {
  const { built } = throughPipeline([]);
  assert.equal(built.length, 3);
  assert.ok(built.every((step) => step.caption === '' && step.speaker_notes === ''));
});

test('generic wording is replaced without losing which screen it was', () => {
  const { built } = throughPipeline([
    ai({ title: 'Key feature', screenshot_index: 1 }), ai({ screenshot_index: 0 }), ai({ screenshot_index: 2 }),
  ]);
  assert.deepEqual(built.map((step) => step.asset_url), ['b', 'a', 'c']);
});

test('off-frame positions and out-of-range screens are dropped on the server', () => {
  const [step] = sanitizeDraftSteps([ai({ screenshot_index: 7, hotspot: { x: 0.9, y: 0.1, w: 0.4, h: 0.1 } })], template);
  assert.equal(step.hotspot, undefined);
  assert.equal(step.screenshot_index, undefined);
});

test('the editor never fills a caption from template text or an unreadable screen', () => {
  const steps = normalizeStoryboard(sanitizeDraftSteps([ai({ screenshot_index: 1 }), ai({ legible: false, screenshot_index: 0 })], template));
  assert.deepEqual(
    captionsFromDraft([{ id: 'one' }, { id: 'two' }, { id: 'three' }], { steps, fallbackReason: null }).map((c) => c.stepId),
    ['two'],
  );
});

test('saving matches images by url and keeps the click position', () => {
  const page = read('src/pages/demo-studio/TryPage.tsx');
  assert.match(page, /shot\.url === built\[i\]\.asset_url/);
  assert.match(page, /shot\.url === step\.asset_url/);
  assert.match(page, /step\.hotspot \?\? DEMO_STUDIO_TRY_HOTSPOT/);
});

test('public surfaces take the watermark decision from the database', () => {
  for (const name of ['PublicDemoPage', 'EmbedDemoPage', 'PublicLaunchPage']) {
    const page = read(`src/pages/demo-studio/${name}.tsx`);
    assert.doesNotMatch(page, /ownerPlan/, name);
    assert.match(page, /showWatermark=\{data(\.demo)?\.showWatermark\}/, name);
  }
  assert.match(read('src/lib/demoStudio/api.ts'), /markError \? true/, 'a failed check must show the mark');
  assert.match(read('src/lib/demoStudio/demoExport.ts'), /ct-mark-112\.png/, 'exports carry the logo too');
});
