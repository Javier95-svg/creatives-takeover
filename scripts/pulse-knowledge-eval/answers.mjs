// Run from this directory. Never reads live accounts or writes to Supabase.
import {pairWarnings} from './score.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existsSync,readFileSync,appendFileSync} from 'node:fs';
import {PulseDatabase} from '../../tests/helpers/pulseDatabase.ts';
import {handlePulseHome} from '../../supabase/functions/_shared/pulse-home.ts';
import {withUnknownRegion} from '../../supabase/functions/_shared/visitor-region.ts';

if(existsSync('../../.env.local'))process.loadEnvFile('../../.env.local');
const dry=process.argv.includes('--dry-run');
if(!dry&&!process.env.GROQ_API_KEY)throw Error('Missing local GROQ_API_KEY for paired answer evaluation');
globalThis.Deno={env:{get:key=>key==='GROQ_API_KEY'?(dry?'test-only':process.env[key]):undefined}};
const {db,articles,questions,project}=await import('./baseline.mjs');
const {encode}=await import('./compare.mjs');
const {search}=await import('./schema.mjs');
globalThis.Supabase={ai:{Session:class {run(text){return encode(text)}}}};
// Exercise the full harness offline before using real model quota. No synthetic answers are reported.
if(dry)globalThis.fetch=async(_url,opts)=>{
 const body=JSON.parse(String(opts.body));
 if(body.stream)return new Response('data: {"choices":[{"delta":{"content":"Test."},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
 return Response.json({choices:[{message:{content:JSON.stringify({depth:'quick',knowledgeIntent:'startup',knowledgeQuery:'customer interviews'})},finish_reason:'stop'}]});
};
const selected='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const interval=Number(process.env.PULSE_EVAL_INTERVAL_MS||0);
if(!Number.isSafeInteger(interval)||interval<0||interval>3600000)throw Error('Invalid evaluation interval');
let last=0;
async function answer(message,mode,scenario){
 for(let attempt=0;;attempt++){
  if(interval>0)await new Promise(resolve=>setTimeout(resolve,Math.max(0,last+interval-Date.now())));
  last=Date.now();
  try{
   const result=await evaluate(message,mode,scenario);
   if(!dry&&(result.provider!=='groq'||!result.answer?.trim()||result.cutShort))throw Error('Incomplete answer evaluation');
   return result;
  }catch(error){
   if(!interval||dry||attempt>=2||error.message!=='Incomplete answer evaluation')throw error;
  }
 }
}
async function evaluate(message,mode,scenario='Provisional verdict'){
 const projectId=scenario==='No project'?null:selected;
 const local=new PulseDatabase();
 local.tables.projects=[{id:projectId,user_id:'owner',title:project.name,idea_summary:'Appointment reminders for small dental practices',archived_at:null}];
 local.tables.pmf_analysis_results=[{id:projectId,user_id:'owner',project_id:projectId,analysis_data:{decision:'narrow',firm:false,confidence:'low',focus:project.icp,diagnosis:'Eight interviews. Clinics reported no-shows. No paid pilot yet.'}}];
 if(!projectId)local.tables.projects=[];
 if(!['Provisional verdict','Spanish','Changed evidence'].includes(scenario))local.tables.pmf_analysis_results=[];
 const scoped={user_id:'owner',project_id:projectId,id:selected};
 if(['Saved work','Resources'].includes(scenario)){
   local.tables.icp_analysis_results=[{...scoped,target_audience:project.icp,business_description:'Appointment reminders for dental practices'}];
   local.tables.gtm_plans=[{...scoped,plan_title:'Clinic outreach',plan_content:{primary_channel:'Cold email'}}];
 }
 if(['Discovery','Provisional verdict','Spanish','Changed evidence'].includes(scenario)){
   local.tables.prebuild_validation_contexts=[{...scoped,status:'active',pmf_setup:{revision:1}}];
   const scope={user_id:'owner',validation_context_id:selected};
   local.tables.pmf_interviews=Array.from({length:scenario==='Discovery'?2:8},(_,i)=>({...scope,id:String(i),participant_key:'person'+i}));
   local.tables.pmf_evidence_items=[true,false].map((supports,i)=>({...scope,claim:'problem',strength:'example',status:'accepted',supports,origin:'you_reported',interview_id:String(i)}));
 }
 if(scenario==='Changed evidence'){
   local.tables.pulse_memories=[{...scoped,topic:'target_customer',kind:'decision',text:'Expand to all clinics',status:'active',created_at:'2026-01-01'}];
   local.tables.pmf_analysis_results[0].updated_at='2026-12-12';
 }
 if(['Correction','Follow-up'].includes(scenario)){
   local.tables.chatbot_messages=['How do I test demand?',scenario==='Correction'?'Try a pricing experiment.':'First, interview clinic managers. Second, offer a paid pilot.'].map((content,i)=>({
     conversation_id:'conv',content,role:i?'assistant':'user',metadata:{},created_at:i,
   }));
 }
 local.tables.chatbot_conversations[0].business_context.pulseScope.projectId=projectId;
 local.tables.pulse_knowledge_settings=[{singleton:true,mode}];
 local.tables.stories_articles=articles.map(a=>({...a,status:'published'}));
 const fallback=local.rpc.bind(local);
 local.rpc=(name,args)=>{
  if(name==='search_pulse_knowledge')return {abortSignal:async()=>({data:await search(args.q,args.query_embedding)})};
  if(name==='search_pulse_catalog')return db.query('select * from search_pulse_catalog($1,$2,$3)',[args.p_query,args.p_kinds,args.p_limit]).then(({rows})=>({data:rows}));
  return fallback(name,args);
 };
 const turn={sessionId:local.tables.chatbot_conversations[0].session_id,turnId:crypto.randomUUID(),message,projectId};
 await (await handlePulseHome(local,'owner',turn,local)).text();
 const saved=local.tables.chatbot_messages.find(m=>m.role==='assistant' && m.metadata.homeTurnId===turn.turnId);
 if(!saved || (mode==='all'&&!saved.metadata.knowledgeRetrieval))throw Error('Incomplete answer evaluation');
 return {nextAction:saved.metadata.nextAction??null,cutShort:Boolean(saved.metadata.cutShort),provider:saved.metadata.provider,model:saved.metadata.model,timing:saved.metadata.performance,answer:saved.content,sources:saved.metadata.retrievalSources,search:saved.metadata.knowledgeRetrieval};
}
const review=process.argv.includes('--review');
const label=process.env.PULSE_EVAL_RUN;
if(label&&!/^[a-z0-9_-]{1,50}$/i.test(label))throw Error('Invalid run name');
const output=!dry&&label?join(tmpdir(),'pulse-'+label+(review?'-review':'-pairs')+'.jsonl'):null;
const completed=new Set(output&&existsSync(output)?readFileSync(output,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line).question):[]);
function record(row){
 if(output)appendFileSync(output,JSON.stringify(row)+'\n',{mode:0o600});
 else console.log(JSON.stringify(row));
}
try {
 if(review){
   const groups=JSON.parse(readFileSync(new URL('./review.json',import.meta.url),'utf8'));
   for(const {name,prompts} of groups){
     for(const question of prompts){
       if(completed.has(question))continue;
       const response=await withUnknownRegion(answer)(question,'all',name);
       if(!dry)record({name,question,response,scores:null,issues:null});
     }
     console.log('Completed',name,prompts.length,dry?'simulated turns':'model turns');
   }
 }else for(const id of [18,9,26,'pmf',31]){
  const question=id==='pmf'?'Based on my saved PMF findings, what should I validate before widening the segment?':questions.find(q=>q.id===id).question;
  if(completed.has(question))continue;
  const run=withUnknownRegion(answer);
  const before=await run(question,'off'),after=await run(question,'all');
  if(dry)console.log('Harness only',id,after.search.status);
  else {
   const warnings=pairWarnings(before,after);
   if(warnings.length)console.warn('Comparison',id,warnings.join(', '));
   record({id,question,before,after,warnings});
  }
 }
}finally{await db.close()}
