import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessPmfEvidence, countDemoAnswers } from '../supabase/functions/_shared/pmf-evidence.ts';
import { countPmfSignals } from '../src/lib/pmfConfidence.ts';
import { draftPayload, readDraftPayload } from '../src/lib/demoStudio/workingDemoDraft.ts';
import { bookly } from './fixtures/working-demos.ts';

const answer = (viewer_hash: string, response: string, objection: string | null = null) => ({ viewer_hash, response, objection });
const demoOnly = (verifiedDemoBehaviors: number, demoEmails = 0) =>
  assessPmfEvidence({ interviews: [], surveyResponses: 0, researchSources: 0, verifiedDemoBehaviors, demoEmails }).weightedSignals;

test('a demo answer counts once per person, and only when it says something', () => {
  assert.equal(countDemoAnswers([answer('a', 'book_call'), answer('a', 'interested', 'Saves me an hour')]), 1);
  assert.equal(countDemoAnswers([answer('a', 'not_for_me', 'We already use Fresha'), answer('b', 'book_call')]), 2);
  // A bare "interested" costs nothing, a click was once saved as a "commitment", and a blank reason is no reason.
  assert.equal(countDemoAnswers([answer('a', 'interested'), answer('b', 'commitment'), answer('c', 'not_for_me', '  ')]), 0);
});

test('emails weigh little, and the page and the scorer agree', () => {
  assert.equal(demoOnly(0, 4), 1);
  assert.equal(demoOnly(0, 400), 2);
  for (const [answers, emails] of [[0, 0], [1, 1], [3, 8], [50, 50]]) {
    assert.equal(demoOnly(answers, emails), countPmfSignals({ interviews: 0, surveyResponses: 0, demoBehaviors: answers, demoEmails: emails }));
  }
});

test('the scorer leaves out the owner, and never counts finishing or clicking', () => {
  const scorer = readFileSync(new URL('../supabase/functions/pmf-evidence-scorer/index.ts', import.meta.url), 'utf8');
  assert.equal(scorer.match(/\.eq\('owner_view', false\)/g)?.length, 3);
  assert.match(scorer, /demoBehaviorSignalCount = Math\.min\(10, demoEvidence\?\.answers \?\? 0\)/);
  for (const page of ['../src/pages/PMFLabPage.tsx', '../src/components/pmf/PMFReadinessReport.tsx']) {
    assert.doesNotMatch(readFileSync(new URL(page, import.meta.url), 'utf8'), /Math\.max\(analysis\.demoEvidence\.completions/);
  }
});

test('a demo remembers the ICP it was made from', () => {
  const draft = { description: 'A booking app', demo: bookly, icpAnalysisId: 'icp-1' };
  assert.equal(readDraftPayload(JSON.parse(JSON.stringify(draftPayload(draft))))?.icpAnalysisId, 'icp-1');
  assert.equal(readDraftPayload(draftPayload({ description: '', demo: bookly }))?.icpAnalysisId, undefined);
});
