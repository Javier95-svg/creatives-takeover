-- Apply before deploying pmf-lab and the web client.
alter table public.pmf_evidence_items add column if not exists observation jsonb not null default '{}'
  check (jsonb_typeof(observation) = 'object' and octet_length(observation::text) <= 8192);

create table if not exists public.pmf_test_history (
  context_id uuid references public.prebuild_validation_contexts(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision int not null, setup jsonb not null, replaced_at timestamptz not null default now(),
  primary key(context_id,revision)
);
alter table public.pmf_test_history enable row level security;
revoke all on public.pmf_test_history from public,anon,authenticated;
grant select on public.pmf_test_history to authenticated;
grant all on public.pmf_test_history to service_role;
drop policy if exists read_own_tests on public.pmf_test_history;
create policy read_own_tests on public.pmf_test_history for select using (owner_id = auth.uid());

create or replace function public.pmf_save_test(owner_id uuid, context_id uuid, proposed jsonb, expected int)
returns jsonb language plpgsql security invoker set search_path = public,pg_temp as $$
declare
  c public.prebuild_validation_contexts%rowtype;
  prior jsonb;
  rev int;
  h jsonb;
  ignore_keys text[] := array['bookingUrl','confirmedAt','focus','groups','revision','hypotheses'];
begin
  select * into strict c from public.prebuild_validation_contexts where id=context_id and user_id=owner_id for update;
  prior := c.pmf_setup;
  rev := coalesce((prior->>'revision')::int,1);
  if rev <> expected then raise exception 'Test changed. Reload before editing.'; end if;
  if prior is not null and not prior ? 'hypotheses' then
    prior := prior || jsonb_build_object('hypotheses',(
      select jsonb_agg(jsonb_build_object('key',claim_key,'statement',statement,'disproof',disproof))
      from public.journey_assumptions where validation_context_id=c.id and user_id=c.user_id and claim_key is not null));
  end if;
  if prior is not null and (prior - ignore_keys is distinct from proposed - ignore_keys
      or (prior->'hypotheses') @> (proposed->'hypotheses') is not true) then
    insert into public.pmf_test_history values(c.id,c.user_id,rev,prior,now());
    rev := rev+1;
  end if;
  for h in select value from jsonb_array_elements(proposed->'hypotheses') loop
    insert into public.journey_assumptions(user_id,project_id,validation_context_id,claim_key,statement,disproof,fingerprint,source_artifact_id,latest_source_tool)
    values(c.user_id,c.project_id,c.id,h->>'key',h->>'statement',h->>'disproof','pmf:'||c.id||':'||(h->>'key'),coalesce(c.icp_analysis_id,c.id),'pmf_lab')
    on conflict (validation_context_id,claim_key) where claim_key is not null do update
      set statement=excluded.statement,disproof=excluded.disproof
      where (journey_assumptions.statement,journey_assumptions.disproof) is distinct from (excluded.statement,excluded.disproof);
  end loop;
  proposed := proposed || jsonb_build_object('revision',rev);
  update public.prebuild_validation_contexts set pmf_setup=proposed where id=c.id;
  return proposed;
end $$;
revoke all on function public.pmf_save_test(uuid,uuid,jsonb,int) from public,anon,authenticated;
grant execute on function public.pmf_save_test(uuid,uuid,jsonb,int) to service_role;

create or replace function public.pmf_review_findings(owner_id uuid, edits jsonb)
returns setof public.pmf_evidence_items language plpgsql security invoker set search_path = public,pg_temp as $$
declare n int;
begin
  return query
  update public.pmf_evidence_items e set
    claim=coalesce(p->>'claim',e.claim), supports=coalesce((p->>'supports')::boolean,e.supports),
    strength=coalesce(p->>'strength',e.strength), status=p->>'status',
    theme=case when p ? 'theme' then nullif(trim(p->>'theme'),'') else e.theme end,
    observation=coalesce(p->'observation',e.observation)
  from jsonb_array_elements(edits) p
  where e.id=(p->>'id')::uuid and e.user_id=owner_id and owner_id=auth.uid()
    and (p->>'status'='rejected' or exists (select 1 from public.prebuild_validation_contexts c
      where c.id=e.validation_context_id and c.user_id=e.user_id
      and coalesce((c.pmf_setup->>'revision')::int,1)=coalesce((p->'observation'->>'revision')::int,(e.observation->>'revision')::int,1)))
  returning e.*;
  get diagnostics n=row_count;
  if n <> jsonb_array_length(edits) then raise exception 'Review changed. Reload and retry.'; end if;
end $$;
revoke all on function public.pmf_review_findings(uuid,jsonb) from public,anon;
grant execute on function public.pmf_review_findings(uuid,jsonb) to authenticated;

-- Retire open work for superseded decisions. Preserve completed actions and consumed handoffs.
create or replace function public.pmf_retire_actions() returns trigger language plpgsql security definer
set search_path = public,pg_temp as $$
declare previous_ids text[];
begin
  select array_agg(id::text) into previous_ids from public.pmf_analysis_results
    where user_id=new.user_id and validation_context_id=new.validation_context_id and id<>new.id
      and rules_version is not null and created_at<=new.created_at;
  update public.daily_tasks set recommendation_status='dismissed'
    where user_id=new.user_id and not is_completed and recommendation_key in
      (select 'pmf:decision:'||x from unnest(previous_ids) x);
  update public.journey_handoffs set status='failed',failure_reason='Superseded by a newer PMF decision'
    where user_id=new.user_id and status='pending' and source_outcome_id in
    (select id from public.journey_outcomes where user_id=new.user_id and tool='pmf_lab' and artifact_id=any(previous_ids));
  update public.journey_outcomes set status='draft',completion_score=0,completed_at=null
    where user_id=new.user_id and tool='pmf_lab' and artifact_id=any(previous_ids) and status='ready';
  return new;
end $$;
revoke all on function public.pmf_retire_actions() from public,anon,authenticated;
drop trigger if exists pmf_retire_actions on public.pmf_analysis_results;
create trigger pmf_retire_actions after insert on public.pmf_analysis_results for each row
  when (new.rules_version is not null) execute function public.pmf_retire_actions();

CREATE OR REPLACE VIEW public.pmf_real_invitations WITH (security_invoker = true) AS
  SELECT l.user_id, l.source, l.customer_kind,
    l.source IN ('network','referral','demo') OR COALESCE(l.relationship IN ('introduced','friend_family'), false) AS warm,
    l.replied_at between l.contacted_at and l.contacted_at + interval '14 days' AS replied,
    (l.interview_scheduled_at between l.contacted_at and l.contacted_at + interval '14 days' or l.interviewed_at between l.contacted_at and l.contacted_at + interval '14 days') AS agreed,
    l.interviewed_at IS NOT NULL OR l.status = 'interviewed' AS interviewed
  FROM public.pmf_discovery_leads l JOIN auth.users u ON u.id = l.user_id
  WHERE l.contacted_at <= now() - interval '14 days'
    AND COALESCE(u.email, '') NOT ILIKE '%@creatives-takeover.com'
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = l.user_id AND r.role::text = 'admin');

CREATE OR REPLACE FUNCTION public.admin_pmf_success_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  WITH accounts AS (
    SELECT u.id FROM auth.users u
    WHERE COALESCE(u.email, '') NOT ILIKE '%@creatives-takeover.com'
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role::text = 'admin')
  ), ideas AS (
    SELECT c.id, c.user_id, (c.pmf_setup ->> 'confirmedAt')::timestamptz AS confirmed_at
    FROM public.prebuild_validation_contexts c JOIN accounts a ON a.id = c.user_id WHERE c.pmf_setup IS NOT NULL
  ), icp AS (
    SELECT DISTINCT x.user_id FROM public.icp_analysis_results x JOIN accounts a ON a.id = x.user_id
  ), people AS (
    select warm,agreed from public.pmf_real_invitations
  ), talks AS (
    SELECT i.user_id, i.validation_context_id, i.created_at,
      COALESCE(i.source_lead_id::text, NULLIF(i.participant_key, ''), NULLIF(lower(btrim(i.interviewee_name)), ''), i.id::text) AS person
    FROM public.pmf_interviews i JOIN ideas d ON d.id = i.validation_context_id WHERE i.target_match = 'yes'
  ), per_idea AS (
    SELECT user_id, validation_context_id, count(DISTINCT person) AS n FROM talks GROUP BY 1, 2
  ), verdicts AS (
    SELECT v.id, v.user_id, v.validation_context_id, v.created_at,
      (SELECT count(DISTINCT t.person) FROM talks t WHERE t.validation_context_id = v.validation_context_id AND t.created_at <= v.created_at) AS heard,
      EXISTS (SELECT 1 FROM public.daily_tasks k WHERE k.user_id = v.user_id AND k.recommendation_key = 'pmf:decision:' || v.id
        AND k.is_completed AND k.completed_at <= v.created_at + interval '14 days') AS acted
    FROM public.pmf_analysis_results v JOIN ideas d ON d.id = v.validation_context_id
    WHERE v.rules_version IS NOT NULL AND v.verdict <> 'none'
  ), first_verdict AS (
    SELECT DISTINCT ON (d.id) d.id, extract(epoch FROM v.created_at - d.confirmed_at) / 86400 AS days
    FROM ideas d JOIN verdicts v ON v.validation_context_id = d.id WHERE d.confirmed_at IS NOT NULL ORDER BY d.id, v.created_at
  ), findings AS (
    SELECT e.origin FROM public.pmf_evidence_items e JOIN ideas d ON d.id = e.validation_context_id WHERE e.status = 'accepted'
  )
  SELECT jsonb_build_object(
    'generatedAt', now(),
    'outcomes', (select jsonb_build_object('eligible',count(*),
      'reported',count(*) filter(where a.actual_outcome in ('launched','in_progress','pivoted','funded','abandoned')),
      'launched',count(*) filter(where a.actual_outcome='launched'),
      'pivoted',count(*) filter(where a.actual_outcome='pivoted'),
      'abandoned',count(*) filter(where a.actual_outcome='abandoned'))
      from verdicts v join public.pmf_analysis_results a on a.id=v.id
      where v.created_at <= now() - interval '30 days'),
    'decided', (SELECT count(DISTINCT user_id) FROM verdicts WHERE heard >= 5),
    'confirmed', jsonb_build_object('done', (SELECT count(*) FROM icp WHERE user_id IN (SELECT user_id FROM ideas)), 'of', (SELECT count(*) FROM icp)),
    'agreed', jsonb_build_object('done', (SELECT count(*) FROM people WHERE agreed), 'of', (SELECT count(*) FROM people)),
    'agreedWarm', jsonb_build_object('done', (SELECT count(*) FROM people WHERE agreed AND warm), 'of', (SELECT count(*) FROM people WHERE warm)),
    'agreedCold', jsonb_build_object('done', (SELECT count(*) FROM people WHERE agreed AND NOT warm), 'of', (SELECT count(*) FROM people WHERE NOT warm)),
    'fiveTalks', jsonb_build_object('done', (SELECT count(DISTINCT user_id) FROM per_idea WHERE n >= 5), 'of', (SELECT count(DISTINCT user_id) FROM per_idea)),
    'verdict', jsonb_build_object('done', (SELECT count(DISTINCT validation_context_id) FROM verdicts), 'of', (SELECT count(*) FROM ideas)),
    'medianDays', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY days))::numeric, 1) FROM first_verdict),
    'quoted', jsonb_build_object('done', (SELECT count(*) FROM findings WHERE origin = 'they_said'), 'of', (SELECT count(*) FROM findings)),
    -- Include only fully observed decisions.
    'acted', jsonb_build_object('done', (SELECT count(DISTINCT user_id) FROM verdicts WHERE acted AND created_at <= now() - interval '14 days'),
      'of', (SELECT count(DISTINCT user_id) FROM verdicts WHERE created_at <= now() - interval '14 days'))
  ) INTO v_result;
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.admin_pmf_discovery_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  WITH accounts AS (
    SELECT u.id FROM auth.users u WHERE COALESCE(u.email, '') NOT ILIKE '%@creatives-takeover.com'
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role::text = 'admin')
  ), runs AS (
    SELECT d.* FROM public.pmf_customer_discovery d JOIN accounts a ON a.id = d.user_id WHERE d.engine = 2 AND d.status <> 'running'
  ), searched as (
    select user_id,validation_context_id,min(created_at) as first_at from runs
    where validation_context_id is not null group by 1,2
    having min(created_at) <= now() - interval '21 days'
  ), linked as (
    select l.user_id,l.validation_context_id,l.source,l.customer_kind,l.id,
      coalesce(nullif(l.person_key,''),l.id::text) as identity_key,
      l.status <> 'dismissed' or l.contacted_at is not null as kept,
      l.contacted_at between r.created_at and s.first_at + interval '21 days' as wrote,
      l.interview_scheduled_at between r.created_at and s.first_at + interval '21 days' as booked,
      exists (
        select 1 from public.pmf_interviews i where i.source_lead_id=l.id and i.user_id=l.user_id
          and i.validation_context_id=l.validation_context_id and i.target_match='yes'
          and i.talked_on >= r.created_at::date and i.talked_on < s.first_at::date + 21
          and exists (select 1 from public.pmf_evidence_items e where e.interview_id=i.id
            and e.validation_context_id=i.validation_context_id and e.user_id=i.user_id and e.status='accepted')
      ) as held
    from public.pmf_discovery_leads l join runs r on r.id=l.first_discovery_id
      and r.user_id=l.user_id and r.validation_context_id=l.validation_context_id
    join searched s on s.user_id=l.user_id and s.validation_context_id=l.validation_context_id
    where r.created_at < s.first_at + interval '21 days' and l.score_version is not null
  ), found as (
    select distinct on (user_id,validation_context_id,identity_key) *, booked or held as agreed
    from linked order by user_id,validation_context_id,identity_key,held desc,booked desc nulls last,wrote desc nulls last,id
  ), held as (
    select s.user_id,count(f.id) filter(where f.held) as n from searched s
    left join found f using(user_id,validation_context_id) group by s.user_id
  )
  SELECT jsonb_build_object(
    'founders', (SELECT count(*) FROM held),
    'interviewsPerFounder', (SELECT round(avg(n), 1) FROM held),
    'enough', jsonb_build_object('done', (SELECT count(*) FROM runs WHERE suggested_count >= 5), 'of', (SELECT count(*) FROM runs)),
    'kept', jsonb_build_object('done', (SELECT count(*) FROM found WHERE kept), 'of', (SELECT count(*) FROM found)),
    'contacted', jsonb_build_object('done', (SELECT count(*) FROM found WHERE wrote), 'of', (SELECT count(*) FROM found WHERE kept)),
    'agreed', jsonb_build_object('done', (SELECT count(*) FROM found WHERE agreed AND wrote), 'of', (SELECT count(*) FROM found WHERE wrote)),
    'held', jsonb_build_object('done', (SELECT count(*) FROM found WHERE held AND booked), 'of', (SELECT count(*) FROM found WHERE booked)),
    'introductions', jsonb_build_object('done', (SELECT count(*) FROM public.pmf_place_asks p JOIN accounts a ON a.id = p.user_id WHERE p.outcome = 'introduced'),
      'of', (SELECT count(*) FROM public.pmf_place_asks p JOIN accounts a ON a.id = p.user_id WHERE p.asked_for = 'introduction')),
    'spentUsd', (SELECT COALESCE(round(sum(est_cost_usd), 2), 0) FROM public.provider_spend_ledger s WHERE s.feature = 'PMF_DISCOVERY'),
    'bySource', COALESCE((SELECT jsonb_agg(t ORDER BY t.suggested DESC) FROM (
      SELECT source, customer_kind AS kind, count(*) AS suggested, count(*) FILTER (WHERE kept) AS kept, count(*) FILTER (WHERE wrote) AS contacted,
        count(*) FILTER (WHERE agreed) AS agreed, count(*) FILTER (WHERE held) AS held FROM found GROUP BY 1, 2) t), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;
