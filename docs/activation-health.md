# Activation health by account type

Two kinds of account start in the workspace, and they should not be measured
as one group:

- **Founder** (`profiles.user_type = 'founder'`): signed up with a project that
  already exists. First value usually comes from bringing it in (Project Setup)
  or finishing a stage with what they already know.
- **Builder** (`profiles.user_type = 'builder'`): starting from an idea. First
  value is a step on the Builder path: choose an idea (Decision Sprint), then a
  ready ICP Builder brief, then a ready PMF Lab result.

The queries below run in the Supabase SQL Editor and count everyone. The
PostHog dashboard **Activation by account type** (id 2536388) shows the same
journey from events, but only for people who accepted analytics, so its
counts are lower. Use it for the steps the database does not keep (cards
shown, prompts opened).

At current volumes (tens of accounts per type per quarter), read **counts**,
not percentages. A rate on fewer than 30 accounts is a direction, not a
result, and none of these numbers shows cause and effect.

## Shared definitions

Every query starts from the same accounts: founders and builders who signed
up in the window, without admin accounts.

```sql
-- accounts: change the interval to move the window
with accounts as (
  select p.id, p.user_type, p.created_at as signup_at, p.onboarding_completed,
    p.user_preferences as prefs, p.quiz_answers_v2
  from profiles p
  where p.user_type in ('founder', 'builder')
    and p.created_at >= now() - interval '180 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
)
```

- **Completed stage**: a `journey_outcomes` row with status `ready`,
  `verified` or `reviewed`, dated by `coalesce(reviewed_at, verified_at,
  completed_at, updated_at)`. Drafts never count, the same as
  `deriveFounderProgress()`.
- **Active day**: the founder sent Pulse a message (`chatbot_messages`, role
  `user`), completed a stage, completed a task (`daily_tasks.completed_at`,
  set only when the founder marks it done), or published a Founder ID update.
  Page visits are not in the database; the PostHog tile counts returns to
  the workspace instead.
- **Founder ID updates**: `profile_posts` keeps only each person's newest 5
  posts. For anyone at that cap, the first post and the number of weeks they
  posted are undercounted. The query in section 7 reports how many people
  are at the cap.

Each query below repeats the `accounts` block so that it can be pasted alone.

## 1. Time to first value

First value is the earlier of: Project Setup saved
(`user_preferences.project_import_completed_at`) or the first completed
stage. A Builder's idea choice has no timestamp, so it is counted in
section 4, not here.

```sql
with accounts as (
  select p.id, p.user_type, p.created_at as signup_at, p.user_preferences as prefs
  from profiles p
  where p.user_type in ('founder', 'builder')
    and p.created_at >= now() - interval '180 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
),
first_value as (
  select a.id, a.user_type, a.signup_at,
    least(
      case when a.prefs->>'project_import_completed_at' ~ '^\d{4}-\d{2}-\d{2}'
        then (a.prefs->>'project_import_completed_at')::timestamptz end,
      (select min(coalesce(o.reviewed_at, o.verified_at, o.completed_at, o.updated_at)) from journey_outcomes o
        where o.user_id = a.id and o.status in ('ready', 'verified', 'reviewed'))
    ) as first_value_at
  from accounts a
)
select user_type, count(*) as accounts,
  count(first_value_at) as reached_value,
  count(*) filter (where first_value_at < signup_at + interval '7 days') as within_7d,
  round(100.0 * count(*) filter (where first_value_at < signup_at + interval '7 days') / nullif(count(*), 0), 1) as within_7d_pct,
  round((percentile_cont(0.5) within group (order by extract(epoch from first_value_at - signup_at) / 3600))::numeric, 1) as median_hours
from first_value group by user_type order by user_type;
```

## 2. Context completion

Pulse answers from four kinds of saved context. This counts how many each
account has: onboarding answers, imported project details, at least one
completed tool result, and at least one active Pulse memory.

```sql
with accounts as (
  select p.id, p.user_type, p.quiz_answers_v2
  from profiles p
  where p.user_type in ('founder', 'builder')
    and p.created_at >= now() - interval '180 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
),
ctx as (
  select a.user_type,
    (a.quiz_answers_v2 is not null or exists (select 1 from projects pr where pr.user_id = a.id
      and jsonb_typeof(pr.context->'answers') = 'object' and pr.context->'answers' <> '{}'::jsonb)) as has_answers,
    exists (select 1 from projects pr where pr.user_id = a.id and pr.context ? 'import') as has_import,
    exists (select 1 from journey_outcomes o where o.user_id = a.id and o.status in ('ready', 'verified', 'reviewed')) as has_result,
    exists (select 1 from pulse_memories m where m.user_id = a.id and m.status = 'active') as has_memory
  from accounts a
)
select user_type, count(*) as accounts,
  round(100.0 * avg(has_answers::int), 1) as answers_pct,
  round(100.0 * avg(has_import::int), 1) as import_pct,
  round(100.0 * avg(has_result::int), 1) as tool_result_pct,
  round(100.0 * avg(has_memory::int), 1) as memory_pct,
  round(avg(has_answers::int + has_import::int + has_result::int + has_memory::int), 2) as avg_sources_of_4,
  count(*) filter (where has_answers::int + has_import::int + has_result::int + has_memory::int >= 2) as two_plus_sources
from ctx group by user_type order by user_type;
```

## 3. Import activation (founders)

Of the founders who finished onboarding, how many saved their project in
Project Setup, skipped it, or have not decided.

```sql
with accounts as (
  select p.id, p.user_type, p.onboarding_completed, p.user_preferences as prefs
  from profiles p
  where p.user_type = 'founder'
    and p.created_at >= now() - interval '180 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
)
select count(*) as founders_onboarded,
  count(*) filter (where prefs ? 'project_import_completed_at') as imported,
  count(*) filter (where prefs ? 'project_import_dismissed_at' and not prefs ? 'project_import_completed_at') as skipped,
  count(*) filter (where not prefs ? 'project_import_completed_at' and not prefs ? 'project_import_dismissed_at') as not_started,
  round(100.0 * count(*) filter (where prefs ? 'project_import_completed_at') / nullif(count(*), 0), 1) as import_pct
from accounts where onboarding_completed;
```

The other import routes (PMF notes, GTM pipeline CSV, GTM evidence files)
are opened from Pulse's next action card. Count them in PostHog:
`pulse_next_action_opened_tool` where `tool` is one of `project_setup`,
`pmf_notes`, `gtm_pipeline_csv` or `gtm_evidence_files`.

## 4. Builder path: first milestone

The three Builder steps, using the same rules as `builderPath()`.
`stage_within_14d` is a completed ICP or PMF stage within 14 days of signup.

```sql
with accounts as (
  select p.id, p.created_at as signup_at, p.user_preferences as prefs
  from profiles p
  where p.user_type = 'builder'
    and p.created_at >= now() - interval '180 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
),
steps as (
  select a.signup_at,
    coalesce(a.prefs->'validationDraft'->>'chosenIdeaId', '') <> '' as chose_idea,
    (select min(coalesce(o.reviewed_at, o.verified_at, o.completed_at, o.updated_at)) from journey_outcomes o
      where o.user_id = a.id and o.tool = 'icp_builder' and o.status in ('ready', 'verified', 'reviewed')) as icp_at,
    (select min(coalesce(o.reviewed_at, o.verified_at, o.completed_at, o.updated_at)) from journey_outcomes o
      where o.user_id = a.id and o.tool = 'pmf_lab' and o.status in ('ready', 'verified', 'reviewed')) as pmf_at
  from accounts a
)
select count(*) as builders,
  count(*) filter (where chose_idea) as step1_chose_idea,
  count(icp_at) as step2_icp_ready,
  count(pmf_at) as step3_pmf_ready,
  count(*) filter (where chose_idea or icp_at is not null or pmf_at is not null) as first_milestone,
  count(*) filter (where icp_at < signup_at + interval '14 days' or pmf_at < signup_at + interval '14 days') as stage_within_14d,
  count(*) filter (where chose_idea and icp_at is not null and pmf_at is not null) as path_complete
from steps;
```

## 5. Next action conversion

A next action is saved on Pulse's answer (`chatbot_messages.metadata.nextAction`).
Adding it to the plan creates a `daily_tasks` row with `source_tool = 'pulse'`
and a `recommendation_key` that starts with `pulse:next:`.

```sql
with accounts as (
  select p.id, p.user_type from profiles p
  where p.user_type in ('founder', 'builder')
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
),
shown as (
  select c.user_id, m.id from chatbot_messages m join chatbot_conversations c on c.id = m.conversation_id
  where m.role = 'assistant' and jsonb_typeof(m.metadata->'nextAction') = 'object' and m.created_at > now() - interval '30 days'
),
added as (
  select user_id, is_completed from daily_tasks
  where source_tool = 'pulse' and recommendation_key like 'pulse:next:%' and created_at > now() - interval '30 days'
)
select a.user_type,
  (select count(*) from shown s join accounts x on x.id = s.user_id where x.user_type = a.user_type) as next_actions_shown,
  (select count(distinct s.user_id) from shown s join accounts x on x.id = s.user_id where x.user_type = a.user_type) as accounts_shown,
  (select count(*) from added t join accounts x on x.id = t.user_id where x.user_type = a.user_type) as added_to_plan,
  (select count(*) from added t join accounts x on x.id = t.user_id where x.user_type = a.user_type and t.is_completed) as completed
from (select distinct user_type from accounts) a order by 1;
```

Opening the action's tool is only in PostHog (`pulse_next_action_opened_tool`).

## 6 and 7. Founder ID: 7-day activation and continued publishing

`posted_within_7d` is the Founder ID activation rate: a first update within 7
days of signup. `posted_in_2plus_weeks` and `posted_last_30d` show whether
people keep publishing. Scheduled posts count from their publish time.

```sql
with accounts as (
  select p.id, p.user_type, p.created_at as signup_at from profiles p
  where p.user_type in ('founder', 'builder')
    and p.created_at >= now() - interval '180 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
),
posts as (
  select a.id, a.user_type, a.signup_at, min(pp.publish_at) as first_post_at, max(pp.publish_at) as last_post_at,
    count(pp.id) as kept_posts, count(distinct date_trunc('week', pp.publish_at)) as post_weeks
  from accounts a left join profile_posts pp on pp.user_id = a.id and pp.publish_at <= now()
  group by a.id, a.user_type, a.signup_at
)
select user_type, count(*) as accounts,
  count(*) filter (where signup_at <= now() - interval '7 days') as eligible_7d,
  count(*) filter (where signup_at <= now() - interval '7 days' and first_post_at < signup_at + interval '7 days') as posted_within_7d,
  count(first_post_at) as ever_posted,
  count(*) filter (where post_weeks >= 2) as posted_in_2plus_weeks,
  count(*) filter (where last_post_at > now() - interval '30 days') as posted_last_30d,
  count(*) filter (where kept_posts >= 5) as at_5_post_cap
from posts group by user_type order by user_type;
```

Since 2026-12-21 a post prepared from the Founder ID card or a milestone
prompt records what it is about: `profile_posts.milestone_key` (`intro`, or a
BizMap stage) and, for the intro, `project_id`. To see which prompts lead to
posts:

```sql
select coalesce(milestone_key, 'written from scratch') as started_from, count(*) as posts,
  count(project_id) as linked_to_project
from profile_posts where publish_at <= now() and created_at >= '2026-12-21'
group by 1 order by 2 desc;
```

## 8. D7 and D30 retention

D7 = at least one active day on days 7–13 after signup. D30 = at least one
active day on days 30–59. Only accounts old enough for the whole window are
counted (`*_eligible`).

```sql
with accounts as (
  select p.id, p.user_type, p.created_at as signup_at from profiles p
  where p.user_type in ('founder', 'builder')
    and p.created_at >= now() - interval '180 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
),
activity as (
  select c.user_id, m.created_at as at from chatbot_messages m join chatbot_conversations c on c.id = m.conversation_id where m.role = 'user'
  union all select user_id, coalesce(reviewed_at, verified_at, completed_at, updated_at) from journey_outcomes where status in ('ready', 'verified', 'reviewed')
  union all select user_id, completed_at from daily_tasks where is_completed and completed_at is not null
  union all select user_id, publish_at from profile_posts where publish_at <= now()
),
flags as (
  select a.user_type, a.signup_at,
    exists (select 1 from activity x where x.user_id = a.id and x.at >= a.signup_at + interval '7 days' and x.at < a.signup_at + interval '14 days') as d7,
    exists (select 1 from activity x where x.user_id = a.id and x.at >= a.signup_at + interval '30 days' and x.at < a.signup_at + interval '60 days') as d30
  from accounts a
)
select user_type,
  count(*) filter (where signup_at <= now() - interval '14 days') as d7_eligible,
  count(*) filter (where signup_at <= now() - interval '14 days' and d7) as d7_retained,
  round(100.0 * count(*) filter (where signup_at <= now() - interval '14 days' and d7) / nullif(count(*) filter (where signup_at <= now() - interval '14 days'), 0), 1) as d7_pct,
  count(*) filter (where signup_at <= now() - interval '60 days') as d30_eligible,
  count(*) filter (where signup_at <= now() - interval '60 days' and d30) as d30_retained,
  round(100.0 * count(*) filter (where signup_at <= now() - interval '60 days' and d30) / nullif(count(*) filter (where signup_at <= now() - interval '60 days'), 0), 1) as d30_pct
from flags group by user_type order by user_type;
```

## 9. Action and post vs neither

Do people who act on a next step **and** publish an update in their first 30
days come back in days 30–59 more often than those who do neither? "Action"
is a completed Pulse next action or a completed stage. This only compares
groups; it cannot show that acting or posting causes people to return.

```sql
with accounts as (
  select p.id, p.user_type, p.created_at as signup_at from profiles p
  where p.user_type in ('founder', 'builder')
    and p.created_at >= now() - interval '180 days'
    and p.created_at <= now() - interval '60 days'
    and not exists (select 1 from user_roles r where r.user_id = p.id and r.role::text = 'admin')
),
activity as (
  select c.user_id, m.created_at as at from chatbot_messages m join chatbot_conversations c on c.id = m.conversation_id where m.role = 'user'
  union all select user_id, coalesce(reviewed_at, verified_at, completed_at, updated_at) from journey_outcomes where status in ('ready', 'verified', 'reviewed')
  union all select user_id, completed_at from daily_tasks where is_completed and completed_at is not null
  union all select user_id, publish_at from profile_posts where publish_at <= now()
),
groups as (
  select a.user_type,
    (exists (select 1 from daily_tasks t where t.user_id = a.id and t.source_tool = 'pulse' and t.recommendation_key like 'pulse:next:%'
        and t.is_completed and t.completed_at < a.signup_at + interval '30 days')
     or exists (select 1 from journey_outcomes o where o.user_id = a.id and o.status in ('ready', 'verified', 'reviewed')
        and coalesce(o.reviewed_at, o.verified_at, o.completed_at, o.updated_at) < a.signup_at + interval '30 days')) as did_action,
    exists (select 1 from profile_posts pp where pp.user_id = a.id and pp.publish_at < a.signup_at + interval '30 days') as posted,
    exists (select 1 from activity x where x.user_id = a.id and x.at >= a.signup_at + interval '30 days' and x.at < a.signup_at + interval '60 days') as d30
  from accounts a
)
select user_type,
  case when did_action and posted then 'action + post' when did_action then 'action only'
       when posted then 'post only' else 'neither' end as cohort,
  count(*) as accounts, count(*) filter (where d30) as d30_retained,
  round(100.0 * count(*) filter (where d30) / nullif(count(*), 0), 1) as d30_pct
from groups group by 1, 2 order by 1, 2;
```

## When to read these

Every two weeks, keeping the same 180-day window. The first reading worth
comparing is about 8–12 weeks after 2026-12-21, when the Founder ID card,
milestone prompts and next action card have been live long enough for
section 9 to have accounts in more than one group.
