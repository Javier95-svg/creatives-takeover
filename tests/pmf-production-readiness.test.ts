import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('pmf lab shows one of three steps at a time and keeps the others loaded', () => {
  const page = read('src/pages/PMFLabPage.tsx');

  assert.match(page, /<ToolStepper[\s\S]*hidden=\{shown !== 'find'\}[\s\S]*<FindPeople[\s\S]*hidden=\{shown !== 'talk'\}[\s\S]*<FindingsReview[\s\S]*<NextConversation[\s\S]*hidden=\{shown !== 'verdict'\}[\s\S]*<Standing[\s\S]*<Learned[\s\S]*<Patterns[\s\S]*<VerdictHistory/);
  // Answers nobody checked come first, then the verdict, then people waiting, then finding them.
  assert.match(page, /waiting \|\| reviewed \? 'talk' : view\.result\.verdict !== 'none' \? 'verdict' : active\.length \? 'talk' : 'find'/);
  // The survey is for products that already have users, so it is folded away.
  assert.match(page, /title="I already have users"[\s\S]*<PMFSurveyStep/);
});

test('pmf funnel analytics events are wired on client actions', () => {
  const page = read('src/pages/PMFLabPage.tsx');
  const labHook = read('src/hooks/usePmfDecision.ts');
  const surveyHook = read('src/hooks/usePMFSurvey.ts');
  const surveyResponseEdge = read('supabase/functions/pmf-survey-respond/index.ts');
  const discoveryEdge = read('supabase/functions/pmf-customer-discovery/index.ts') + read('supabase/functions/pmf-discovery-worker/index.ts');

  for (const event of [
    'pmf_lab_viewed',
    'pmf_evidence_hub_viewed',
  ]) {
    assert.match(page, new RegExp(event));
  }

  for (const event of [
    'pmf_claims_confirmed',
    'pmf_conversation_added',
    'pmf_findings_reviewed',
    'pmf_verdict_changed',
  ]) {
    assert.match(labHook, new RegExp(event));
  }

  assert.match(surveyHook, /pmf_survey_created/);
  assert.match(surveyResponseEdge, /pmf_survey_response_received/);
  assert.match(discoveryEdge, /pmf_customer_discovery_started/);
  assert.match(discoveryEdge, /pmf_customer_discovery_completed/);
  assert.match(discoveryEdge, /pmf_customer_discovery_failed/);
  assert.match(discoveryEdge, /pmf_customer_discovery_degraded/);
  assert.match(discoveryEdge, /pmf_customer_discovery_health_checked/);
});

test('pmf evidence persistence is context-scoped and server authoritative', () => {
  const lab = read('supabase/functions/pmf-lab/index.ts');
  const surveyRespond = read('supabase/functions/pmf-survey-respond/index.ts');
  const surveyHook = read('src/hooks/usePMFSurvey.ts');

  // The server loads the findings itself: the browser can never send a verdict.
  assert.match(lab, /decideVerdict\(/);
  assert.match(lab, /validation_context_id: context\.id/);
  assert.doesNotMatch(lab, /body\.(verdict|result|findings|items)\b/);
  assert.match(lab, /fallbacksOnly: true/, 'transcripts never go to the free Google key');
  assert.match(surveyRespond, /PMF_REQUIRED_SIGNALS\s*=\s*8/);
  assert.match(surveyRespond, /from\("pmf_context_evidence"\)/);
  assert.match(surveyRespond, /verified:\s*true/);
  assert.match(surveyRespond, /survey_results_count:\s*total/);
  assert.match(surveyHook, /from\('pmf_context_evidence' as never\)/);
});

test('pmf required signal migration normalizes old rows to 25', () => {
  const migration = read('supabase/migrations/20260630100000_normalize_pmf_required_signals.sql');

  assert.match(migration, /ALTER COLUMN required_signals SET DEFAULT 25/);
  assert.match(migration, /WHERE required_signals < 25/);
});
