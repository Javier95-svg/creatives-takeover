import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoDataset } from '../src/features/cohort-analytica/demo/generator.ts';
import {
  benchmarkAt, currentWeek, decisionMix, founderStage, icpBand, milestoneProgress, pmfDecision, signalGrade, signalsFor, verifiedEvidence,
} from '../src/features/cohort-analytica/model/kpis.ts';
import { founderReasons, founderStatus } from '../src/features/cohort-analytica/model/status.ts';

const data = buildDemoDataset();
const cohort = (id: string) => data.cohorts.find((item) => item.id === id)!;
const foundersOf = (id: string) => data.founders.filter((founder) => founder.cohortId === id);
const founder = (id: string) => data.founders.find((item) => item.id === id)!;

test('the demo dataset is deterministic', () => {
  const again = buildDemoDataset();
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(data)));
});

test('three cohorts and 28 founders, all fictional', () => {
  assert.equal(data.cohorts.length, 3);
  assert.equal(data.founders.length, 28);
  assert.deepEqual(data.cohorts.map((item) => item.status).sort(), ['active', 'completed', 'upcoming']);
  assert.equal(data.organization.fictional, true);
  for (const item of data.cohorts) assert.equal(item.founderIds.length, foundersOf(item.id).length);
});

test('Fall 2026 is in week 6 with the scripted status spread', () => {
  const fall = cohort('fall-2026');
  assert.equal(currentWeek(fall), 6);
  const statuses = foundersOf('fall-2026').map((item) => founderStatus(item, fall));
  const count = (status: string) => statuses.filter((value) => value === status).length;
  assert.equal(count('on_track'), 7);
  assert.equal(count('needs_attention'), 3);
  assert.equal(count('at_risk'), 1);
  assert.equal(count('inactive'), 1);
  assert.equal(founderStatus(founder('f04'), fall), 'at_risk');
  assert.equal(founderStatus(founder('f07'), fall), 'inactive');
});

test('the at-risk founder is flagged for explainable reasons', () => {
  const fall = cohort('fall-2026');
  const keys = founderReasons(founder('f04'), fall).map((reason) => reason.key);
  assert.ok(keys.includes('quiet'));
  assert.ok(keys.includes('blocked'));
  assert.ok(keys.includes('milestone'));
  for (const reason of founderReasons(founder('f04'), fall)) {
    assert.ok(reason.data.length > 0 && reason.suggestion.length > 0, reason.key);
  }
});

test('busy but unverified founders are caught, and evidence counts by source', () => {
  const fall = cohort('fall-2026');
  const reasons = founderReasons(founder('f06'), fall);
  assert.deepEqual(reasons.map((reason) => reason.key), ['unverified']);
  assert.equal(verifiedEvidence(founder('f06')).verified, 0);
  assert.ok(verifiedEvidence(founder('f01')).share! > 0.5);
});

test('scores reuse the platform thresholds', () => {
  assert.equal(pmfDecision(78), 'build');
  assert.equal(pmfDecision(71), 'narrow');
  assert.equal(pmfDecision(52), 'pivot');
  assert.equal(pmfDecision(34), 'stop');
  assert.equal(icpBand(84), 'strong');
  assert.equal(icpBand(54), 'promising');
  assert.equal(icpBand(41), 'needs_work');
  assert.equal(signalGrade(25), 'decision_grade');
  assert.equal(signalGrade(4), 'insufficient');
  assert.ok(signalsFor(founder('f01')) >= 25);
});

test('milestones and stages follow the founder’s recorded work', () => {
  const fall = cohort('fall-2026');
  const int8 = fall.milestones.find((item) => item.key === 'int8')!;
  assert.equal(milestoneProgress(founder('f04'), int8, fall).state, 'overdue');
  assert.equal(milestoneProgress(founder('f01'), int8, fall).state, 'met');
  assert.equal(founderStage(founder('f01'), fall), 'validation');
  assert.equal(founderStage(founder('f04'), fall), 'prototype');
});

test('Fall 2026 starts faster than Spring 2026 at week 6', () => {
  const fall = benchmarkAt(cohort('fall-2026'), foundersOf('fall-2026'), 6);
  const spring = benchmarkAt(cohort('spring-2026'), foundersOf('spring-2026'), 6);
  assert.ok(fall.interviewsPerFounder > spring.interviewsPerFounder);
  assert.ok((fall.avgDaysToIcp ?? 99) < (spring.avgDaysToIcp ?? 0));
  const mix = decisionMix(foundersOf('spring-2026'));
  assert.equal(mix.build + mix.narrow + mix.pivot + mix.stop, 10);
});

test('upcoming and completed cohorts never raise alerts', () => {
  for (const id of ['spring-2026', 'winter-2027']) {
    for (const item of foundersOf(id)) assert.equal(founderReasons(item, cohort(id)).length, 0, item.id);
  }
});
