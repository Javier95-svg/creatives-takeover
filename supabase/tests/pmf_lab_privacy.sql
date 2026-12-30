-- Privacy tests for PMF Lab transcripts and findings (16 checks). Run inside a
-- transaction after 20261230120000_pmf_lab_decisions.sql; it ends with ROLLBACK.
BEGIN;
-- Two throwaway accounts inside the same rolled-back transaction.
CREATE TEMP TABLE t_out(n int, name text, ok boolean) ON COMMIT DROP;
GRANT ALL ON t_out TO authenticated, anon;
DO $t$
DECLARE a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); ca uuid; cb uuid; ia uuid := gen_random_uuid(); ib uuid := gen_random_uuid(); src uuid; f uuid; n int; r record;
BEGIN
  INSERT INTO auth.users(id, instance_id, aud, role, email) VALUES
    (a,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','pmf-rehearsal-a@example.invalid'),
    (b,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','pmf-rehearsal-b@example.invalid');
  INSERT INTO prebuild_validation_contexts(user_id,is_explicitly_unscoped,label) VALUES (a,true,'A') RETURNING id INTO ca;
  INSERT INTO prebuild_validation_contexts(user_id,is_explicitly_unscoped,label) VALUES (b,true,'B') RETURNING id INTO cb;
  INSERT INTO pmf_interviews(id,user_id,validation_context_id,interviewee_name,incentivized) VALUES (ia,a,ca,'Ana',true),(ib,b,cb,'Bo',false);
  INSERT INTO pmf_interview_sources(user_id,validation_context_id,interview_id,kind,body) VALUES (a,ca,ia,'transcript','private words') RETURNING id INTO src;
  INSERT INTO pmf_evidence_items(user_id,validation_context_id,interview_id,source_id,claim,supports,strength,statement,quote,origin)
    VALUES (a,ca,ia,src,'problem',true,'example','Lost two slots last week','two slots last week','they_said') RETURNING id INTO f;
  INSERT INTO journey_assumptions(user_id,validation_context_id,claim_key,statement,disproof,fingerprint,source_artifact_id,latest_source_tool)
    VALUES (a,ca,'problem','A testable claim','Proof against','pmf:x:problem','x','pmf_lab');

  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM pmf_interview_sources; INSERT INTO t_out VALUES (1,'other founder sees no transcripts', n=0);
  SELECT count(*) INTO n FROM pmf_evidence_items; INSERT INTO t_out VALUES (2,'other founder sees no findings', n=0);
  UPDATE pmf_evidence_items SET statement='hacked' WHERE id=f; GET DIAGNOSTICS n = ROW_COUNT; INSERT INTO t_out VALUES (3,'other founder cannot edit', n=0);
  DELETE FROM pmf_interview_sources WHERE id=src; GET DIAGNOSTICS n = ROW_COUNT; INSERT INTO t_out VALUES (4,'other founder cannot delete', n=0);
  BEGIN INSERT INTO pmf_evidence_items(user_id,validation_context_id,interview_id,claim,supports,strength,statement) VALUES (b,ca,ia,'gap',true,'active','into someone else');
    INSERT INTO t_out VALUES (5,'cannot attach to another founder''s interview', false);
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO t_out VALUES (5,'cannot attach to another founder''s interview', true); END;
  BEGIN INSERT INTO pmf_interview_sources(user_id,validation_context_id,interview_id,kind,body) VALUES (b,cb,ib,'transcript','fake');
    INSERT INTO t_out VALUES (6,'browser cannot write a transcript', false);
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO t_out VALUES (6,'browser cannot write a transcript', true); END;

  PERFORM set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  SELECT count(*) INTO n FROM pmf_interview_sources; INSERT INTO t_out VALUES (7,'owner reads own transcript', n=1);
  INSERT INTO pmf_evidence_items(user_id,validation_context_id,interview_id,claim,supports,strength,statement,quote,origin,status)
    VALUES (a,ca,ia,'priority',true,'active','Forged quote','never said','they_said','accepted') RETURNING * INTO r;
  INSERT INTO t_out VALUES (8,'forged quote becomes You reported it', r.origin='you_reported' AND r.quote IS NULL);
  UPDATE pmf_evidence_items SET status='accepted', strength='active', quote='changed', origin='you_reported' WHERE id=f RETURNING * INTO r;
  INSERT INTO t_out VALUES (9,'owner corrects strength, quote and label stay', r.strength='active' AND r.quote='two slots last week' AND r.origin='they_said');
  UPDATE pmf_interviews SET incentivized=false, target_match='no' WHERE id=ia RETURNING * INTO r;
  INSERT INTO t_out VALUES (10,'paid flag cannot be cleared from the browser', r.incentivized AND r.target_match='no');
  INSERT INTO pmf_discovery_leads(user_id,validation_context_id,source,normalized_username,username,status,customer_group,relationship) VALUES (a,ca,'referral','mia','Mia','new','salons','introduced');
  UPDATE pmf_discovery_leads SET status='replied', replied_at=now() WHERE username='Mia' AND user_id=a;
  RESET ROLE;
  SELECT count(*) INTO n FROM founder_customer_contacts WHERE user_id=a AND stage='replied' AND source='imported'; INSERT INTO t_out VALUES (11,'replied reaches the customer list', n=1);
  SET LOCAL ROLE anon;
  BEGIN PERFORM 1 FROM pmf_evidence_items; INSERT INTO t_out VALUES (12,'signed out has no access', false);
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO t_out VALUES (12,'signed out has no access', true); END;
  RESET ROLE;
  INSERT INTO pmf_analysis_results(user_id,validation_context_id,verdict,confidence_level,is_firm,rules_version,cause_interview_id,analysis_data) VALUES (a,ca,'build','low',false,'t',ia,'{"decision":"build","summaryInsight":"x"}');
  INSERT INTO pmf_discovery_leads(user_id,validation_context_id,source,normalized_username,username) VALUES (a,ca,'web','old','Old');
  ALTER TABLE pmf_discovery_leads DISABLE TRIGGER USER;
  UPDATE pmf_discovery_leads SET updated_at=now()-interval '91 days' WHERE user_id=a;
  ALTER TABLE pmf_discovery_leads ENABLE TRIGGER USER;
  PERFORM prune_unanswered_pmf_people();
  SELECT count(*) INTO n FROM pmf_discovery_leads WHERE user_id=a; INSERT INTO t_out VALUES (13,'old silent person deleted, one who replied stays', n=1);
  SELECT count(*) INTO n FROM founder_customer_contacts WHERE user_id=a; INSERT INTO t_out VALUES (14,'their copy in the customer list goes too', n=1);
  DELETE FROM auth.users WHERE id=a;
  SELECT (SELECT count(*) FROM pmf_interview_sources WHERE user_id=a)+(SELECT count(*) FROM pmf_evidence_items WHERE user_id=a)+(SELECT count(*) FROM pmf_interviews WHERE user_id=a)+(SELECT count(*) FROM pmf_analysis_results WHERE user_id=a) INTO n;
  INSERT INTO t_out VALUES (15,'deleting the account removes everything', n=0);
END $t$;
INSERT INTO t_out SELECT 16,'admin founder path counts verdicts', position('x.rules_version IS NOT NULL' in pg_get_functiondef(p.oid))>0 FROM pg_proc p WHERE proname='admin_founder_path_v1';
SELECT jsonb_agg(jsonb_build_object('n',n,'check',name,'ok',ok) ORDER BY n) AS results FROM t_out;
ROLLBACK;
