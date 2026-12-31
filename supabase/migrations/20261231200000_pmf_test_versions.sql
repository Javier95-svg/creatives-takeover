-- PMF Lab: a clearer sentence is not a new test, and an earlier test can come back.
-- Apply before deploying pmf-lab. The live function keeps working: without
-- "sameTest" a change starts a new test, exactly as before.

create or replace function public.pmf_write_claims(owner_id uuid, context_id uuid, hypotheses jsonb)
returns void language sql security invoker set search_path = public,pg_temp as $$
  insert into public.journey_assumptions(user_id,project_id,validation_context_id,claim_key,statement,disproof,fingerprint,source_artifact_id,latest_source_tool)
  select c.user_id,c.project_id,c.id,h->>'key',h->>'statement',h->>'disproof','pmf:'||c.id||':'||(h->>'key'),coalesce(c.icp_analysis_id,c.id),'pmf_lab'
  from public.prebuild_validation_contexts c, jsonb_array_elements(hypotheses) h
  where c.id=$2 and c.user_id=$1
  on conflict (validation_context_id,claim_key) where claim_key is not null do update
    set statement=excluded.statement,disproof=excluded.disproof
    where (journey_assumptions.statement,journey_assumptions.disproof) is distinct from (excluded.statement,excluded.disproof);
$$;
revoke all on function public.pmf_write_claims(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.pmf_write_claims(uuid,uuid,jsonb) to service_role;

create or replace function public.pmf_save_test(owner_id uuid, context_id uuid, proposed jsonb, expected int)
returns jsonb language plpgsql security invoker set search_path = public,pg_temp as $$
declare
  c public.prebuild_validation_contexts%rowtype;
  prior jsonb;
  rev int;
  also jsonb;
  -- The founder says: the same test in better words.
  same boolean := coalesce(proposed->>'sameTest','false') = 'true';
  ignore_keys text[] := array['bookingUrl','confirmedAt','focus','groups','revision','hypotheses','alsoFrom'];
begin
  proposed := proposed - 'sameTest' - 'alsoFrom';
  select * into strict c from public.prebuild_validation_contexts where id=context_id and user_id=owner_id for update;
  prior := c.pmf_setup;
  rev := coalesce((prior->>'revision')::int,1);
  also := prior->'alsoFrom';
  if rev <> expected then raise exception 'Test changed. Reload before editing.'; end if;
  if prior is not null and not prior ? 'hypotheses' then
    prior := prior || jsonb_build_object('hypotheses',(
      select jsonb_agg(jsonb_build_object('key',claim_key,'statement',statement,'disproof',disproof))
      from public.journey_assumptions where validation_context_id=c.id and user_id=c.user_id and claim_key is not null));
  end if;
  if prior is not null and (prior - ignore_keys is distinct from proposed - ignore_keys
      or (prior->'hypotheses') @> (proposed->'hypotheses') is not true)
    -- New words keep the version. A new price or required event never does.
    and (not same or prior->'payment' is distinct from proposed->'payment'
      or prior->'requiredEvent' is distinct from proposed->'requiredEvent') then
    insert into public.pmf_test_history values(c.id,c.user_id,rev,prior,now())
      on conflict on constraint pmf_test_history_pkey do update set setup=excluded.setup,replaced_at=excluded.replaced_at;
    -- With new terms for the same test, only the commitments must be checked again.
    also := case when same then coalesce(also,'[]'::jsonb) || to_jsonb(rev) end;
    -- Never reuse the number of an earlier test: its findings carry it.
    rev := 1 + greatest(rev,(select max(t.revision) from public.pmf_test_history t where t.context_id=c.id));
  end if;
  perform public.pmf_write_claims(c.user_id,c.id,proposed->'hypotheses');
  proposed := proposed || jsonb_build_object('revision',rev)
    || case when also is null then '{}'::jsonb else jsonb_build_object('alsoFrom',also) end;
  update public.prebuild_validation_contexts set pmf_setup=proposed where id=c.id;
  return proposed;
end $$;
revoke all on function public.pmf_save_test(uuid,uuid,jsonb,int) from public,anon,authenticated;
grant execute on function public.pmf_save_test(uuid,uuid,jsonb,int) to service_role;

-- Back to an earlier test: its wording, its terms and the findings checked for it.
create or replace function public.pmf_restore_test(owner_id uuid, context_id uuid, target int, expected int)
returns jsonb language plpgsql security invoker set search_path = public,pg_temp as $$
declare
  c public.prebuild_validation_contexts%rowtype;
  old jsonb;
  rev int;
begin
  select * into strict c from public.prebuild_validation_contexts where id=context_id and user_id=owner_id for update;
  rev := coalesce((c.pmf_setup->>'revision')::int,1);
  if rev <> expected or target = rev then raise exception 'Test changed. Reload before editing.'; end if;
  select t.setup into old from public.pmf_test_history t where t.context_id=c.id and t.owner_id=c.user_id and t.revision=target;
  if old is null then raise exception 'Test not found.'; end if;
  insert into public.pmf_test_history values(c.id,c.user_id,rev,c.pmf_setup,now())
    on conflict on constraint pmf_test_history_pkey do update set setup=excluded.setup,replaced_at=excluded.replaced_at;
  old := (old - 'bookingUrl') || jsonb_build_object('revision',target)
    || case when c.pmf_setup ? 'bookingUrl' then jsonb_build_object('bookingUrl',c.pmf_setup->'bookingUrl') else '{}'::jsonb end;
  perform public.pmf_write_claims(c.user_id,c.id,old->'hypotheses');
  update public.prebuild_validation_contexts set pmf_setup=old where id=c.id;
  return old;
end $$;
revoke all on function public.pmf_restore_test(uuid,uuid,int,int) from public,anon,authenticated;
grant execute on function public.pmf_restore_test(uuid,uuid,int,int) to service_role;
