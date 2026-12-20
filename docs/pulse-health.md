# Pulse health: is it answering, and how fast?

Pulse Home and the Pulse widget save every turn in `chatbot_messages`
(conversations with `purpose = 'pulse_home'`):

- the founder's message is a `user` row with `metadata.homeTurnId`;
- a successful answer is an `assistant` row with the same `homeTurnId`, plus
  `metadata.provider`, `metadata.model` and `metadata.performance`
  (`contextMs`, `firstTokenMs`, `durationMs`, `failedAttempts`);
- since 2026-12-19, a failed turn adds `metadata.failure` to the founder's own row:
  `{ stage, at, durationMs, attempts: [{ provider, model, status }] }`.
  `stage` is `answer` (no provider answered), `stream` (it broke off mid-answer),
  `save` (it answered but the save failed), or an earlier step such as `planner`.

Logs (`pulse_home_operation`, `pulse_llm_attempt_failed`) say the same, but
they expire. The rows don't.

## Success rate and time to first token (last 14 days)

```sql
with turns as (
  select u.created_at, u.metadata->'failure'->>'stage' as failed_stage, a.metadata->'performance' as perf
  from chatbot_messages u
  join chatbot_conversations c on c.id = u.conversation_id and c.purpose = 'pulse_home'
  left join chatbot_messages a on a.conversation_id = u.conversation_id and a.role = 'assistant'
       and a.metadata->>'homeTurnId' = u.metadata->>'homeTurnId'
  where u.role = 'user' and u.created_at > now() - interval '14 days'
)
select count(*) as turns,
  count(*) filter (where perf is not null) as answered,
  count(*) filter (where perf is null and failed_stage is not null) as failed,
  count(*) filter (where perf is null and failed_stage is null) as unanswered_unmarked, -- tab closed, or before 2026-12-19
  count(*) filter (where perf is not null and failed_stage is not null) as failed_then_retried_ok,
  round(100.0 * count(*) filter (where perf is not null) / nullif(count(*), 0), 1) as success_pct,
  percentile_cont(0.5) within group (order by (perf->>'firstTokenMs')::numeric) as first_token_p50_ms,
  percentile_cont(0.95) within group (order by (perf->>'firstTokenMs')::numeric) as first_token_p95_ms
from turns;
```

## Failures by stage and provider

```sql
select u.metadata->'failure'->>'stage' as stage,
  attempt->>'provider' as provider, attempt->>'status' as status, count(*)
from chatbot_messages u
left join lateral jsonb_array_elements(u.metadata->'failure'->'attempts') as attempt on true
where u.role = 'user' and u.metadata ? 'failure' and u.created_at > now() - interval '14 days'
group by 1, 2, 3 order by 4 desc;
```

## Which provider answered

```sql
-- Rows from before 2026-12-19 have no provider (they went through the Lovable gateway).
select coalesce(metadata->>'provider', 'unrecorded') as provider, metadata->>'model' as model, count(*)
from chatbot_messages
where role = 'assistant' and metadata ? 'performance' and created_at > now() - interval '14 days'
group by 1, 2 order by 3 desc;
```

## Targets (Pulse upgrade plan, 2026-12-19)

- success ≥ 99% over two weeks;
- server-side first token p50 ≤ 3 s, p95 ≤ 6 s.

Baseline before the upgrade (last 90 days, 2026-12-19): 19 turns, 16 answered
(84%), first token p50 9.3 s, p95 18.5 s. Unmarked failures before that date
are the six weeks Pulse failed silently.

## Quality: the golden eval

`scripts/pulse-eval.ts` runs the 52 conversations in
`tests/pulse-golden/scenarios.json` through the real pipeline and has a judge
model grade each answer. It reads `GEMINI_API_KEY`, `GROQ_API_KEY` or
`LOVABLE_API_KEY` from the git-ignored `.env.local` and never prints them.

```
node --experimental-strip-types scripts/pulse-eval.ts [scenario-id ...]
```

The report in `reports/pulse-eval-<date>.md` has rubric pass rates per group
(founder, cold, page, guide, next, ...), invented facts, and first-token p50/p95.

## Since Phase D (2026-12-19)

- **Daily alert.** The full daily `ai-provider-health` run counts Pulse user rows with `metadata.failure.at` in the last 24 hours and emails the admins when the count is above 0, broken down by stage. The hourly auth-email run skips it. The JSON response carries `pulseFailures`.
- **Stream first.** The response opens after the cheap checks and sends `{"type":"status"}` events ("Reading your project…", then "Thinking…"). Failures detected after that arrive as `{"type":"error","status":409|503,...}` rather than an HTTP status. `contextMs` therefore no longer shows up as a blank wait for the user, though it still measures the same work.
- **Planner modes.** `performance.plannerMode` can now also be `guide`: a plain how-to question answered by a verified guide, with no planner call. The planner itself gets a slim summary (account, project title, ICP audience and description, outcome states, open page) and the last 4 messages.
- **Server-written rows only.** Migration `20261219120000_pulse_home_server_written_rows.sql` refuses client inserts into `pulse_home` conversations. Check it is applied:

```sql
select policyname from pg_policies
where schemaname = 'public' and tablename = 'chatbot_messages' and policyname = 'pulse_home_server_writes_only';
```
