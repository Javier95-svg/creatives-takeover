import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  MVP_FREE_DEFAULT_MODEL,
  MVP_PREMIUM_DEFAULT_MODEL,
  getMVPDefaultModelForPlan,
  getSelectableMVPModelOptions,
  isMVPModelAllowedForPlan,
  sanitizeMVPModelSelection,
} from '../src/data/mvpModels.ts';

const edgeFunctionSource = readFileSync(
  new URL('../supabase/functions/mvp-builder-generate/index.ts', import.meta.url),
  'utf8'
);
const hookSource = readFileSync(
  new URL('../src/hooks/useMVPBuilder.ts', import.meta.url),
  'utf8'
);
const messageItemSource = readFileSync(
  new URL('../src/components/mvp-builder/MVPMessageItem.tsx', import.meta.url),
  'utf8'
);

test('MVP Builder defaults use Gemini for Rookie and Starter, Claude for Rising and Pro', () => {
  assert.equal(getMVPDefaultModelForPlan('rookie'), MVP_FREE_DEFAULT_MODEL);
  assert.equal(getMVPDefaultModelForPlan('starter'), MVP_FREE_DEFAULT_MODEL);
  assert.equal(getMVPDefaultModelForPlan('rising'), MVP_PREMIUM_DEFAULT_MODEL);
  assert.equal(getMVPDefaultModelForPlan('pro'), MVP_PREMIUM_DEFAULT_MODEL);
});

test('Rookie and Starter model sanitization removes Claude selections', () => {
  assert.deepEqual(
    sanitizeMVPModelSelection(['claude-sonnet-4-6', 'gemini-3.5-flash'], 'rookie'),
    ['gemini-3.5-flash']
  );
  assert.deepEqual(
    sanitizeMVPModelSelection(['claude-opus-4-8'], 'starter'),
    [MVP_FREE_DEFAULT_MODEL]
  );
});

test('Rising and Pro can select Claude models', () => {
  assert.deepEqual(
    sanitizeMVPModelSelection(['claude-sonnet-4-6'], 'rising'),
    ['claude-sonnet-4-6']
  );
  assert.deepEqual(
    sanitizeMVPModelSelection(['claude-opus-4-8'], 'pro'),
    ['claude-opus-4-8']
  );
});

test('DeepSeek is gone: no model, provider route or API key (removed 2026-12-16)', () => {
  assert.equal(isMVPModelAllowedForPlan('deepseek-v4-flash', 'rookie'), false);
  assert.doesNotMatch(edgeFunctionSource, /deepseek/i);
  assert.doesNotMatch(readFileSync(new URL('../src/data/mvpModels.ts', import.meta.url), 'utf8'), /deepseek/i);
});

test('MVP Builder tries the lighter Gemini backup before leaving Google', () => {
  assert.match(edgeFunctionSource, /const GEMINI_FALLBACK_MODEL = "gemini-3\.1-flash-lite"/);
  assert.match(
    edgeFunctionSource,
    /const candidates = isGeminiModel\(primaryModel\)[\s\S]*\? \[primaryModel, \.\.\.geminiBackups, getPlanDefaultModel\(plan\)\]/
  );
  assert.match(
    edgeFunctionSource,
    /body\.reasoning_effort = "low";/
  );
  assert.match(edgeFunctionSource, /providerErrors: ModelAttemptFailure\[\]/);
  assert.match(edgeFunctionSource, /All MVP Builder model attempts failed/);
});

test('MVP Builder repair validates each repair candidate before accepting it', () => {
  assert.match(
    edgeFunctionSource,
    /function getRepairCandidates[\s\S]*selectedModel,[\s\S]*GEMINI_EXTRA_FALLBACK_MODEL/
  );
  assert.match(edgeFunctionSource, /async function repairModelOutputWithFallback/);
  assert.match(
    edgeFunctionSource,
    /for \(const candidate of modelCandidates\)[\s\S]*const repaired = await requestModelJson[\s\S]*const validated = validateOutput\(parseAndNormalizeModelOutput\(repaired, currentProject, actionType\)\)[\s\S]*return validated/
  );
  assert.doesNotMatch(edgeFunctionSource, /const repaired = await requestModelJsonWithFallback/);
});

test('MVP Builder applies simple text edits before using a model', () => {
  assert.match(edgeFunctionSource, /function applySimpleTextEditToCurrentProject/);
  assert.match(edgeFunctionSource, /function getSimpleTextEditKind/);
  assert.ok(edgeFunctionSource.includes('"hero_title"'));
  assert.ok(edgeFunctionSource.includes('"subheadline"'));
  assert.ok(edgeFunctionSource.includes('"button_text"'));
  assert.match(edgeFunctionSource, /replace\(DASH_TEXT_PATTERN, " "\)/);
  assert.match(edgeFunctionSource, /copy-pasting|DASH_TEXT_PATTERN/);
  assert.match(edgeFunctionSource, /function selectDeterministicEditTarget/);
  assert.ok(edgeFunctionSource.includes('file.path === "index.html"'));
  assert.ok(edgeFunctionSource.includes('file.path === "src/App.tsx"'));
  assert.match(edgeFunctionSource, /if \(deterministicEdit\)[\s\S]*deterministic_edit_accepted/);
  assert.match(edgeFunctionSource, /NO_MATERIAL_CHANGE/);
});

test('MVP Builder parser recovery accepts wrapped JSON, bare HTML, patches, and changed-file merges', () => {
  assert.ok(edgeFunctionSource.includes('<project-output>'));
  assert.match(edgeFunctionSource, /function extractBalancedJsonObject/);
  assert.match(edgeFunctionSource, /function extractHtmlDocument/);
  assert.match(edgeFunctionSource, /project_type: "html_single"/);
  assert.match(edgeFunctionSource, /function normalizeReplaceFilePatch[\s\S]*operation !== "replace_file"/);
  assert.match(edgeFunctionSource, /const rawPath = typeof item\.path === "string" \? item\.path : item\.filename/);
  assert.match(edgeFunctionSource, /return mergeOutputWithCurrentProject\(candidate, currentProject, actionType\)/);
});

test('MVP Builder emits conversational statuses and human error messages', () => {
  assert.match(edgeFunctionSource, /type: "status"/);
  assert.match(edgeFunctionSource, /reserved: "Credits are held while I work\."/);
  assert.match(edgeFunctionSource, /deterministic_edit: "This is a simple text change\. I can apply it directly\."/);
  assert.match(edgeFunctionSource, /model_repair: "The output needs repair\. I am fixing it before applying\."/);
  assert.match(hookSource, /statusText\?: string/);
  assert.match(hookSource, /event\.type === 'status'/);
  assert.match(hookSource, /MVP_BUILDER_HUMAN_ERROR_MESSAGES/);
  assert.match(hookSource, /VALIDATION_FAILED: 'I understood the request, but the code output was malformed\./);
  assert.match(messageItemSource, /const statusText = message\.statusText\?\.trim\(\)/);
});

test('MVP Builder reliability telemetry does not include file contents', () => {
  assert.match(edgeFunctionSource, /mvp_builder_local_repair_used/);
  assert.match(edgeFunctionSource, /mvp_builder_model_repair_used/);
  assert.match(edgeFunctionSource, /mvp_builder_deterministic_edit_used/);
  assert.match(edgeFunctionSource, /mvp_builder_validation_failed_after_all_repair/);
  assert.match(edgeFunctionSource, /function logMVPBuilderFailedAttempt/);
  assert.doesNotMatch(edgeFunctionSource, /emitMVPBuilderTelemetry\([\s\S]{0,400}content/);
});

test('MVP Builder has a backup outside Google, never offered in the picker', () => {
  assert.match(edgeFunctionSource, /\.\.\.models\.slice\(0, 2\),\s*LOVABLE_BACKUP_MODEL/);
  for (const id of ['lovable/gemini-2.5-flash', 'groq/chat']) {
    assert.ok(edgeFunctionSource.includes(`"${id}"`));
    assert.equal(isMVPModelAllowedForPlan(id, 'pro'), false);
    assert.ok(getSelectableMVPModelOptions('pro').every((model) => model.id !== id));
  }
});

test('while Claude is paused a build is not charged at the Claude rate', () => {
  assert.match(edgeFunctionSource, /if \(isClaudeModel\(model\) && providerPaused\("anthropic"\)\) return false;/);
});
