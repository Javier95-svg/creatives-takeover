import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { getPmfDecisionAction } from '../src/lib/pmfDecisionAction.ts';

const action = (extra: Partial<Parameters<typeof getPmfDecisionAction>[0]> = {}) => getPmfDecisionAction({ analysisId: 'a-1', decision: 'build', firm: true, ...extra });

test('Build opens the MVP scope, and says when it is provisional', () => {
  assert.equal(action().route, '/mvp-builder?source=pmf-decision&pmf=a-1');
  const provisional = action({ firm: false, nextExperiment: 'Talk to 3 more operators.' });
  assert.equal(provisional.route, '/mvp-builder?source=provisional-pmf&pmf=a-1');
  assert.match(provisional.description, /still provisional\. Talk to 3 more operators/);
});

test('Narrow and Pivot edit the exact ICP while Stop records what was learned', () => {
  const narrow = action({ decision: 'narrow', icpAnalysisId: 'icp-1', validationContextId: 'context-1', focus: 'Dental clinics' });
  assert.equal(narrow.route, '/icp/draft/icp-1?decision=narrow&context=context-1');
  assert.match(narrow.title, /to Dental clinics/);
  assert.equal(action({ decision: 'pivot', icpAnalysisId: 'icp-1' }).route, '/icp/draft/icp-1?decision=pivot');
  const stop = action({ decision: 'stop', validationContextId: 'context-1' });
  assert.equal(stop.route, '/pmf-lab?outcome=a-1&context=context-1');
  assert.equal(stop.ctaLabel, 'Record what I learned');
});

test('decision action migration is owner-scoped, idempotent, and hardens rate-limit storage', () => {
  const migration = readFileSync(
    new URL('../supabase/migrations/20260727120000_pmf_decision_actions_and_rate_limit_rls.sql', import.meta.url),
    'utf8',
  );

  assert.match(migration, /ALTER TABLE public\.api_rate_limits ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON TABLE public\.api_rate_limits FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /assert_rate_limit[\s\S]*SECURITY DEFINER[\s\S]*SET search_path = public/s);
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /pmf_analysis_results[\s\S]*user_id = v_user_id/);
  assert.match(migration, /daily_tasks_pmf_decision_action_unique/);
  assert.match(migration, /ON CONFLICT \(user_id, recommendation_key\)/);
  assert.match(migration, /TO authenticated/);
});

test('MVP Builder only takes over a firm Build verdict that came from the rules', () => {
  const hook = readFileSync(new URL('../src/hooks/usePmfDecision.ts', import.meta.url), 'utf8');
  const mvpEvidence = readFileSync(new URL('../src/lib/mvp-builder/journeyEvidence.ts', import.meta.url), 'utf8');
  assert.match(hook, /entry\.verdict === 'build' && entry\.is_firm && outcomeId && \['ready', 'verified'\]\.includes\(saved\.evaluation\.status\)/);
  assert.match(mvpEvidence, /\['ready', 'verified'\]\.includes\(pmfOutcome\?\.status/);
  assert.match(mvpEvidence, /decision === 'build' && asText\(pmfData\.rulesVersion\)/);
});
