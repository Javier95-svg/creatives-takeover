import assert from 'node:assert/strict';
import test from 'node:test';
import { PulseDatabase } from './helpers/pulseDatabase.ts';
import { loadDiscovery } from '../supabase/functions/_shared/pulse-discovery.ts';
import { resolvePulseContext } from '../supabase/functions/_shared/pulse-context.ts';
import { handlePulseHome } from '../supabase/functions/_shared/pulse-home.ts';
import { reasoningLevel, projectAssessment } from '../supabase/functions/_shared/pulse-judgment.ts';
import { readingTopics } from '../supabase/functions/_shared/pulse-reading.ts';

const projectId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const pmf='Based on my PMF Lab findings, what should I validate next?';
const stage='What do you know about my startup and its current stage?';
const question='Recommend three Creatives Takeover articles relevant to my current challenges.';
function fixture(){
  const db=new PulseDatabase();
  db.tables.projects=[{id:projectId,user_id:'owner',title:'Fictional',idea_summary:'Dental reminders'}];
  db.tables.chatbot_conversations[0].business_context.pulseScope.projectId=projectId;
  const ctx={id:'test',project_id:projectId,user_id:'owner',status:'active',pmf_setup:{revision:2,customer:'PRIVATE'}};
  db.tables.prebuild_validation_contexts=[ctx,{...ctx,id:'private',user_id:'other'},{...ctx,id:'old',status:'archived'},{...ctx,id:'else',project_id:'other'}];
  const base={user_id:'owner',validation_context_id:'test'};
  db.tables.pmf_interviews=['a','b'].map(id=>({...base,id,participant_key:'PRIVATE'}));
  const item={...base,interview_id:'a',claim:'problem',supports:true,status:'accepted',strength:'active',
    origin:'ai_reading',observation:{revision:2,verified:true,alternative:'PRIVATE'},quote:'PRIVATE',statement:'PRIVATE'};
  db.tables.pmf_evidence_items=[item,{...item,supports:false},{...item,interview_id:'foreign'},
    {...item,validation_context_id:'else'},{...item,user_id:'other'},{...item,status:'suggested'},
    {...item,observation:{revision:1,verified:true}},{...item,observation:{revision:2,verified:false}},
    {...item,claim:'commitment',observation:{revision:2,verified:true,event:'intention'}}];
  return db;
}
test('current discovery is aggregate only, scoped, revision aware and independent of the final report',async()=>{
  const db=fixture();
  const ctx=await resolvePulseContext(db as never,'owner',projectId,true);
  const load=()=>loadDiscovery(db as never,'owner',ctx);
  const data=await load();
  assert.ok(data?.state==='available');
  assert.equal(data.interviewsInContext,2);
  assert.equal(data.distinctLinkedParticipants,1);
  assert.equal(data.reviewedFindings,2);
  assert.deepEqual(data.signals,{problem:{supporting:1,contrary:1}});
  const assessment=projectAssessment(ctx,data)!;
  assert.equal(assessment.savedPmfReport.status,'missing');
  assert.deepEqual(assessment.conflictingObservations,['problem']);
  assert.doesNotMatch(JSON.stringify(assessment),/PRIVATE/);
  assert.ok(readingTopics(question,'',assessment).includes('customer discovery'));
  assert.deepEqual(readingTopics('Articles about pricing for my current challenges','pricing',assessment),[]);
  db.tables.pmf_evidence_items=Array.from({length:251},()=>db.tables.pmf_evidence_items[0]);
  assert.equal((await load())?.reviewedFindings,251);
  db.failures.add('pmf_interviews');
  assert.equal((await load())?.state,'unavailable');
  db.tables.prebuild_validation_contexts.push({...db.tables.prebuild_validation_contexts[0],id:'second'});
  assert.equal((await load())?.state,'multiple_tests');
  db.tables.prebuild_validation_contexts=[];
  assert.equal((await load())?.state,'no_active_test');
  ctx.account.userType='mentor';
  assert.equal(await load(),null);
});

test('decisions with resources retain depth, plain lookups stay fast',()=>{
  assert.equal(reasoningLevel(stage,'quick',false,false),'analytical');
  assert.equal(reasoningLevel(pmf,'quick',false,false),'strategic');
  assert.equal(reasoningLevel('¿Qué debería validar ahora?',null,false,false),'strategic');
  assert.equal(reasoningLevel('Should I pivot and which articles support that decision?','quick',true,false),'strategic');
  assert.equal(reasoningLevel(question,'quick',true,false),'contextual');
  assert.equal(reasoningLevel('Find articles on pricing','quick',true,false),'direct');
  assert.equal(reasoningLevel('Which incubators should I apply to?','quick',true,false),'direct');
});

test('real handler uses partial findings, distinguishes new turns from retries and supplies verified reading cards',async t=>{
  const db=fixture(), original=globalThis.fetch;
  (globalThis as any).Deno={env:{get:(name:string)=>name==='GEMINI_API_KEY'?'test':undefined}};
  t.after(()=>{globalThis.fetch=original;delete (globalThis as any).Deno});
  const prompts:string[]=[];
  globalThis.fetch=async(_,opts)=>{
    const body=JSON.parse(String(opts?.body));
    assert.doesNotMatch(JSON.stringify(body.messages),/PRIVATE/);
    if(!body.stream)return Response.json({choices:[{message:{content:JSON.stringify({depth:'quick',clarify:'Paste your results.'})}}]});
    prompts.push(body.messages.map((m:{content:string})=>m.content).join('\n'));
    return new Response('data: {"choices":[{"delta":{"content":"Example."},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  };
  async function ask(message:string, turnId=crypto.randomUUID()){
    const input={projectId,message,turnId,sessionId:db.tables.chatbot_conversations[0].session_id};
    const response=await handlePulseHome(db as never,'owner',input,db as never);
    const text=await response.text();
    const answer=db.tables.chatbot_messages.find(m=>m.role==='assistant'&&m.metadata.homeTurnId===turnId);
    assert.ok(answer,text.slice(-250));
    return answer.metadata;
  }
  const summary=await ask(stage);
  assert.equal(summary.performance.reasoningLevel,'analytical');
  assert.match(prompts[0],/Avoid a dated task inventory/);
  const id=crypto.randomUUID();
  const first=await ask(pmf,id);
  assert.equal(first.depth,'strategy');
  assert.ok(first.contextSources.some((s:any)=>s.stage==='pmfDiscovery'&&s.state==='available'));
  assert.ok(first.contextSources.some((s:any)=>s.stage==='pmf'&&s.state==='missing'));
  assert.match(prompts[1],/"reviewedFindings":2/);
  assert.doesNotMatch(prompts[1],/Paste your results/);
  await ask(pmf,id);
  assert.equal(prompts.length,2);
  const again=await ask(pmf);
  assert.equal(again.performance.repeatedQuestion,true);
  assert.match(prompts[2],/materially different/);
  db.rpcs.search_pulse_catalog=[{kind:'article',id:projectId,title:'Customer discovery',slug:'customer-discovery'}];
  const reading=await ask(question);
  assert.equal(reading.homeActions.filter((a:{kind:string})=>a.kind==='article').length,1);
  assert.ok(db.rpcCalls.some(c=>c.args?.p_query==='customer discovery'));
});
