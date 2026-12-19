// Pulse quality eval: runs the fixed conversations in tests/pulse-golden through
// the real Pulse pipeline (prompts, routing, memory) with synthetic data, then
// asks a judge model to score each answer against its rubric.
//
// Costs real model calls (a few cents a run), so it is NOT part of `npm test`.
// Run it before and after a Pulse change and compare the reports:
//   put GEMINI_API_KEY=... (and/or GROQ_API_KEY, LOVABLE_API_KEY) in .env.local
//   (git-ignored), or set them in the shell, then
//   node --experimental-strip-types scripts/pulse-eval.ts [scenario-id ...]
// Writes reports/pulse-eval-<date>.md and prints a summary.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { handlePulseHome } from '../supabase/functions/_shared/pulse-home.ts';
import { pulseConfigured, pulseJson } from '../supabase/functions/_shared/pulse-llm.ts';
import { PULSE_STRATEGY_SPEC } from '../supabase/functions/_shared/pulse-routing.ts';
import { PulseDatabase } from '../tests/helpers/pulseDatabase.ts';
import { pulseScope } from '../src/lib/pulseScope.ts';

// pagePath sends the turn from the widget on that page; dashboard is what get_dashboard_snapshot_v4 returns.
type Scenario = { id: string; message: string; strategy: boolean; rubric: string[]; profile?: Record<string, unknown>; tables?: Record<string, Record<string, unknown>[]>;
  projectId?: string; pagePath?: string; toolState?: unknown; dashboard?: unknown };
const file = JSON.parse(readFileSync(new URL('../tests/pulse-golden/scenarios.json', import.meta.url), 'utf8')) as { defaults: { profile: Record<string, unknown> }; scenarios: Scenario[] };

// Only the provider keys are read from .env.local, and their values are never
// printed. A key already set in the shell wins.
const EVAL_KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'LOVABLE_API_KEY'];
const envFile = new URL('../.env.local', import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match || !EVAL_KEYS.includes(match[1]) || process.env[match[1]]) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    if (value) process.env[match[1]] = value;
  }
}
console.log(`Provider keys: ${EVAL_KEYS.map(name => `${name} ${process.env[name] ? 'set' : 'missing'}`).join(', ')}`);

// The pipeline reads its key the way the edge function does; the same provider grades the answers.
const env = (name: string) => process.env[name];
(globalThis as { Deno?: unknown }).Deno = { env: { get: env } };
if (!pulseConfigured()) { console.error('Add GEMINI_API_KEY (the project\'s Google key), GROQ_API_KEY or LOVABLE_API_KEY to .env.local to run the eval.'); process.exit(1); }

const only = process.argv.slice(2);
const scenarios = file.scenarios.filter(scenario => !only.length || only.includes(scenario.id));
const today = new Date().toISOString().slice(0, 10);

async function runScenario(scenario: Scenario, index: number) {
  const db = new PulseDatabase();
  db.tables.profiles[0] = { ...file.defaults.profile, ...(scenario.profile ?? {}) };
  // Tables retrieval may read that the unit-test fake leaves out on purpose.
  db.tables.angel_investors ??= [];
  const projectId = scenario.projectId ?? null;
  const widget = typeof scenario.pagePath === 'string';
  db.tables.chatbot_conversations[0].business_context.pulseScope = { ...pulseScope(db.tables.profiles[0].user_type, projectId), ...(widget ? { channel: 'widget' } : {}) };
  for (const [table, rows] of Object.entries(scenario.tables ?? {})) {
    db.tables[table] = rows.map((row, rowIndex) => ({
      id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index * 100 + rowIndex).padStart(12, '0')}`, user_id: 'owner', owner_id: 'owner', project_id: projectId,
      status: 'active', due_on: null, last_asked_on: null, created_at: `${today}T08:00:00Z`, updated_at: `${today}T08:00:00Z`,
      ...(table === 'chatbot_messages' ? { conversation_id: 'conv' } : {}), ...row,
    }));
  }
  // The user-scoped client: the same fake, with the RPCs the scenario supplies.
  if (scenario.dashboard) db.rpcs.get_dashboard_snapshot_v4 = scenario.dashboard;
  const turnId = crypto.randomUUID();
  const response = await handlePulseHome(db as never, 'owner', { message: scenario.message, sessionId: '11111111-1111-4111-8111-111111111111', turnId, projectId,
    ...(widget ? { surface: 'pulse_widget', pagePath: scenario.pagePath, toolState: scenario.toolState } : {}) }, db as never);
  const stream = await response.text();
  const saved = db.tables.chatbot_messages.find(row => row.role === 'assistant' && row.metadata?.homeTurnId === turnId)
    ?? db.tables.chatbot_messages.filter(row => row.role === 'assistant').at(-1);
  const fresh = saved && !(scenario.tables?.chatbot_messages ?? []).some(row => row.content === saved.content);
  if (!saved || !fresh) return { scenario, answer: '', model: 'none', depth: 'none', scores: [], failed: stream.match(/"error":"([^"]+)"/)?.[1] ?? `no answer (HTTP ${response.status})` };
  const judge = await pulseJson('pulse-eval-judge', [PULSE_STRATEGY_SPEC], [
    { role: 'system', content: 'You grade an AI co-founder\'s answer inside the Creatives Takeover founder platform. For each rubric line, give pass true/false and a short reason. Also check "invented": true if the answer states any specific fact, number, customer or result about the founder\'s business that is not in the provided context (facts about the platform\'s own tools, plans and screens come from built-in guides and do not count). Return JSON: {"rubric":[{"line":"...","pass":true,"reason":"..."}],"invented":false,"inventedReason":""}.' },
    { role: 'user', content: JSON.stringify({ context: { profile: db.tables.profiles[0], savedData: scenario.tables ?? {}, openPage: scenario.pagePath ?? null, toolState: scenario.toolState ?? null, dashboard: scenario.dashboard ?? null },
      userMessage: scenario.message, answer: saved.content, uiSuggestions: { memory: saved.metadata.memorySuggestions ?? [], tasks: saved.metadata.taskSuggestions ?? [] }, rubric: scenario.rubric }) },
  ], { maxTokens: 4096, timeoutMs: 60000, totalMs: 90000, temperature: 0 });
  const verdict = judge.data as { rubric?: { line: string; pass: boolean; reason: string }[]; invented?: boolean; inventedReason?: string };
  const performance = (saved.metadata.performance ?? {}) as { firstTokenMs?: number; durationMs?: number };
  return { scenario, answer: saved.content as string, model: saved.metadata.model as string, depth: saved.metadata.depth as string,
    provider: (saved.metadata.provider as string) ?? 'gemini', firstTokenMs: performance.firstTokenMs ?? null, durationMs: performance.durationMs ?? null,
    memorySuggestions: saved.metadata.memorySuggestions ?? [], scores: verdict.rubric ?? [], invented: Boolean(verdict.invented), inventedReason: verdict.inventedReason ?? '' };
}

const results = [];
for (const [index, scenario] of scenarios.entries()) {
  process.stdout.write(`${scenario.id} … `);
  try { const result = await runScenario(scenario, index); results.push(result); console.log(result.failed ? `FAILED (${result.failed})` : `${result.scores.filter(s => s.pass).length}/${result.scores.length}${result.invented ? ' INVENTED' : ''}`); }
  catch (error) { console.log(`ERROR ${(error as Error).message}`); results.push({ scenario, answer: '', model: 'none', depth: 'none', scores: [], failed: (error as Error).message }); }
}

const graded = results.filter(result => !result.failed);
const passed = graded.reduce((sum, result) => sum + result.scores.filter(score => score.pass).length, 0);
const total = graded.reduce((sum, result) => sum + result.scores.length, 0);
const invented = graded.filter(result => result.invented).length;
const routing = graded.filter(result => (result.depth === 'strategy') === result.scenario.strategy).length;
const summary = `Rubric ${passed}/${total} (${total ? Math.round(passed / total * 100) : 0}%) · invented facts in ${invented}/${graded.length} answers · depth routing ${routing}/${graded.length} · failures ${results.length - graded.length}`;
// Time to first token (server side, as saved on the answer) and pass rate per
// scenario group (the id prefix: guide, page, founder, ...), for the scoreboard.
const firstTokens = graded.map(result => result.firstTokenMs).filter((ms): ms is number => typeof ms === 'number').sort((a, b) => a - b);
const percentile = (q: number) => firstTokens.length ? firstTokens[Math.min(firstTokens.length - 1, Math.floor(q * firstTokens.length))] : '?';
const groups = new Map<string, { passed: number; total: number; failed: number }>();
for (const result of results) {
  const group = groups.get(result.scenario.id.split('-')[0]) ?? { passed: 0, total: 0, failed: 0 };
  group.passed += result.scores.filter(score => score.pass).length; group.total += result.scores.length; if (result.failed) group.failed += 1;
  groups.set(result.scenario.id.split('-')[0], group);
}
const groupLines = ['| Group | Rubric pass | Failed runs |', '|---|---|---|',
  ...[...groups].map(([name, group]) => `| ${name} | ${group.passed}/${group.total} (${group.total ? Math.round(group.passed / group.total * 100) : 0}%) | ${group.failed} |`)];
const report = [`# Pulse eval ${today}`, '', summary, '', `First token (server): p50 ${percentile(0.5)} ms · p95 ${percentile(0.95)} ms`, '', ...groupLines, '',
  ...results.flatMap(result => [`## ${result.scenario.id}`, '', `**Message:** ${result.scenario.message}`, '',
    result.failed ? `**Failed:** ${result.failed}` : `**Model:** ${result.model} (${result.provider}) · **first token:** ${result.firstTokenMs ?? '?'} ms · **total:** ${result.durationMs ?? '?'} ms · **depth:** ${result.depth} (expected ${result.scenario.strategy ? 'strategy' : 'quick'})${result.invented ? ` · **Invented:** ${result.inventedReason}` : ''}`, '',
    ...result.scores.map(score => `- ${score.pass ? '✅' : '❌'} ${score.line}: ${score.reason}`), '',
    result.answer ? `<details><summary>Answer</summary>\n\n${result.answer}\n\n</details>` : '', ''])].join('\n');
mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../reports/pulse-eval-${today}.md`, import.meta.url), report);
console.log(`\n${summary}\nReport: reports/pulse-eval-${today}.md`);

// A scheduled run fails below the bar, so a regression shows up as a red run
// rather than as a line in a report nobody opened.
const minimumPass = Number(process.env.PULSE_EVAL_MIN_PASS ?? '0.8');
const passRate = total ? passed / total : 0;
if (results.length !== graded.length || passRate < minimumPass) {
  console.error(`Pulse eval below the bar: ${Math.round(passRate * 100)}% rubric pass (minimum ${Math.round(minimumPass * 100)}%), ${results.length - graded.length} scenario failures.`);
  process.exit(1);
}
