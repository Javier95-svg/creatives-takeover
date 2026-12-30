import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { draftPayload, readDraftPayload } from '../src/lib/demoStudio/workingDemoDraft.ts';
import { bookly } from './fixtures/working-demos.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('anonymous demo reactions are shown but never count towards the verdict', () => {
  const people = read('src/components/pmf/lab/AddPeople.tsx');
  assert.equal(people.match(/\.eq\('owner_view', false\)/g)?.length, 2, 'the founder is left out of both lists');
  assert.match(people, /does not count towards the verdict/);
  assert.doesNotMatch(read('supabase/functions/pmf-lab/index.ts'), /demo_studio_(responses|signups|events)/);
});

test('a demo remembers the ICP it was made from', () => {
  const draft = { description: 'A booking app', demo: bookly, icpAnalysisId: 'icp-1' };
  assert.equal(readDraftPayload(JSON.parse(JSON.stringify(draftPayload(draft))))?.icpAnalysisId, 'icp-1');
  assert.equal(readDraftPayload(draftPayload({ description: '', demo: bookly }))?.icpAnalysisId, undefined);
});
