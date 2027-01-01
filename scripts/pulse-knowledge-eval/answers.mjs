// Run from this directory. Never reads live accounts or writes to Supabase.
import {existsSync} from 'node:fs';
import {PulseDatabase} from '../../tests/helpers/pulseDatabase.ts';
import {handlePulseHome} from '../../supabase/functions/_shared/pulse-home.ts';
import {withUnknownRegion} from '../../supabase/functions/_shared/visitor-region.ts';

if(existsSync('../../.env.local'))process.loadEnvFile('../../.env.local');
if(!process.env.GROQ_API_KEY)throw Error('Missing local GROQ_API_KEY for paired answer evaluation');
globalThis.Deno={env:{get:key=>key==='GROQ_API_KEY'?process.env[key]:undefined}};
const {db,articles,questions,project}=await import('./baseline.mjs');
const {encode}=await import('./compare.mjs');
const {search}=await import('./schema.mjs');
globalThis.Supabase={ai:{Session:class {run(text){return encode(text)}}}};
const projectId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
async function answer(message,mode){
 const local=new PulseDatabase();
 local.tables.projects=[{id:projectId,user_id:'owner',title:project.name,idea_summary:JSON.stringify(project),archived_at:null}];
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
 const saved=local.tables.chatbot_messages.find(m=>m.role==='assistant');
 if(!saved || (mode==='all'&&!saved.metadata.knowledgeRetrieval))throw Error('Incomplete answer evaluation');
 return {answer:saved.content,sources:saved.metadata.retrievalSources,search:saved.metadata.knowledgeRetrieval};
}
try {
 for(const id of [18,10,26,36,31]){
  const {question}=questions.find(q=>q.id===id);
  const run=withUnknownRegion(answer);
  console.log(JSON.stringify({id,question,before:await run(question,'off'),after:await run(question,'all')}));
 }
}finally{await db.close()}
