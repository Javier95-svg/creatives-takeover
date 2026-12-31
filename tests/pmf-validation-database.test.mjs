import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('atomic tests, reviews, withdrawn decisions and mature project attribution', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  const id=n=>"'00000000-0000-4000-8000-"+String(n).padStart(12,'0')+"'";
  const u=id(1), c=id(2), other=id(3);
  const single=async sql=>(await db.query(sql)).rows[0];
  await db.exec(`
    create schema auth;
    create role anon; create role authenticated; create role service_role;
    create table auth.users(id uuid primary key,email text);
    insert into auth.users values(${u},'test@example.org');
    create function auth.uid() returns uuid language sql as $$ select ${u}::uuid $$;
    create function is_admin_user() returns boolean language sql as $$ select true $$;
    create table user_roles(user_id uuid,role text);
    create table prebuild_validation_contexts(id uuid primary key,user_id uuid,project_id uuid,icp_analysis_id uuid,pmf_setup jsonb);
    insert into prebuild_validation_contexts(id,user_id) values(${c},${u}),(${other},${u});
    create table journey_assumptions(user_id uuid,project_id uuid,validation_context_id uuid,claim_key text,statement text,disproof text,fingerprint text,source_artifact_id text,latest_source_tool text,unique(validation_context_id,claim_key));
    create table pmf_evidence_items(id uuid,user_id uuid,validation_context_id uuid,interview_id uuid,status text,origin text,claim text,supports boolean,strength text,theme text);
    create table pmf_analysis_results(id uuid,user_id uuid,validation_context_id uuid,created_at timestamptz,verdict text,rules_version text,actual_outcome text);
    create table daily_tasks(user_id uuid,is_completed boolean,completed_at timestamptz,recommendation_key text,recommendation_status text);
    create table journey_outcomes(id uuid,user_id uuid,tool text,artifact_id text,status text,completion_score int,completed_at timestamptz);
    create table journey_handoffs(user_id uuid,source_outcome_id uuid,status text,failure_reason text);
    create table pmf_discovery_leads(id uuid,user_id uuid,validation_context_id uuid,source text,customer_kind text,relationship text,replied_at timestamptz,contacted_at timestamptz,interview_scheduled_at timestamptz,interviewed_at timestamptz,status text,person_key text,first_discovery_id uuid,score_version int);
    create table pmf_customer_discovery(id uuid,user_id uuid,validation_context_id uuid,created_at timestamptz,engine int,status text,suggested_count int);
    create table pmf_interviews(id uuid,user_id uuid,validation_context_id uuid,source_lead_id uuid,talked_on date,target_match text,created_at timestamptz,participant_key text,interviewee_name text);
    create table pmf_place_asks(user_id uuid,outcome text,asked_for text);
    create table provider_spend_ledger(est_cost_usd numeric,feature text);
    create table icp_analysis_results(user_id uuid);
  `);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261231180000_pmf_validation.sql',import.meta.url),'utf8'));
  const save=async (n,rev)=>single(`select pmf_save_test(${u},${c},'{"hypotheses":[{"key":"commitment","statement":"Pay ${n}","disproof":"Explicit refusal"}]}',${rev})->>'revision' as rev`);
  assert.equal((await save(100,1)).rev,'1');
  assert.equal((await save(100,1)).rev,'1');
  assert.equal((await save(200,1)).rev,'2');
  await assert.rejects(save(300,1),/Test changed/);
  await db.exec(`
    insert into pmf_analysis_results values(${id(4)},${u},${c},now()-interval '1 day','build', 'v',null);
    insert into daily_tasks values(${u},false,null,'pmf:decision:'||${id(4)},'accepted');
    insert into journey_outcomes values(${id(5)},${u},'pmf_lab',${id(4)},'ready',100,now());
    insert into journey_handoffs values(${u},${id(5)},'pending',null);
    insert into pmf_analysis_results values(${id(6)},${u},${c},now(),'none', 'v',null);
    insert into pmf_customer_discovery values(${id(7)},${u},${c},now()-interval '30 days',2,'done',6),(${id(8)},${u},${other},now(),2,'done',5);
    insert into pmf_discovery_leads(id,user_id,validation_context_id,source,person_key,first_discovery_id,score_version,contacted_at,interview_scheduled_at,status) values
      ${[9,10,11,12].map(n=>`(${id(n)},${u},${n===12?other:c},'company','${n===10?9:n}',${id(n===12?8:7)},2,now()-interval '${n===12?1:29} days',now()-interval '25 days','interview_scheduled')`).join(',')};
    insert into pmf_interviews values(${id(15)},${u},${c},${id(9)},current_date-24,'yes',now(),null,null),
      (${id(16)},${u},${other},${id(11)},current_date-24,'yes',now(),null,null);
    insert into pmf_evidence_items(id,user_id,validation_context_id,interview_id,status) values
      (${id(17)},${u},${c},${id(15)},'suggested'),(${id(18)},${u},${other},${id(16)},'accepted');
  `);
  const review=ids=>db.query('select * from pmf_review_findings($1,$2)',[u.slice(1,-1),JSON.stringify(ids.map(n=>({id:id(n).slice(1,-1),status:'accepted',observation:{revision:2,verified:true}})))]);
  await assert.rejects(review([17,999]),/Review changed/);
  assert.equal((await single("select status from pmf_evidence_items where id="+id(17))).status,'suggested');
  await review([17]);
  assert.equal((await single('select recommendation_status from daily_tasks')).recommendation_status,'dismissed');
  assert.equal((await single('select status from journey_handoffs')).status,'failed');
  const {report}=await single('select admin_pmf_discovery_v1() report');
  assert.equal(report.interviewsPerFounder,1);
  assert.deepEqual(report.held,{done:1,of:2});
  assert.equal(report.bySource[0].suggested,2);
  const metrics=(await single('select admin_pmf_success_v1() report')).report;
  assert.equal(metrics.acted.of,0);
  assert.equal(metrics.outcomes.eligible,0);
});
