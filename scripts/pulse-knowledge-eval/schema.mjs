import {db,read} from './baseline.mjs';
import assert from 'node:assert/strict';
const sql=read('../../supabase/migrations/20270101200000_pulse_knowledge.sql');
await db.exec(sql.split('-- Hosted scheduler.')[0]+'\ncommit;');
export const token='a3d73695-d8c4-40b7-87ac-d607a7d6bdf8';
await db.exec(`update pulse_knowledge_settings set indexing=true,lease='${token}',lease_until=now()+interval '1 hour'`);
export const inventory=async docs=>db.query('select pulse_knowledge_inventory($1,$2)',[token,JSON.stringify(docs)]);
export const activate=async (kind,id,rev,n)=>db.query('select pulse_knowledge_activate($1,$2,$3,$4,$5)',[token,kind,id,rev,n]);
export async function insert(chunks){
 await db.query(`insert into pulse_knowledge_chunks(source_type,source_id,revision,title,section_heading,route,content,content_hash,source_updated_at,chunk_index,embedding)
 select source_type,source_id,revision,title,section_heading,route,content,content_hash,source_updated_at,chunk_index,embedding::vector
 from jsonb_to_recordset($1) x(source_type text,source_id text,revision text,title text,section_heading text,route text,content text,content_hash text,source_updated_at timestamptz,chunk_index integer,embedding text)`,[JSON.stringify(chunks)]);
}
export const search=async (query,vec)=>(await db.query('select * from search_pulse_knowledge($1,$2)',[query,JSON.stringify(vec)])).rows;
if(process.argv[1].endsWith('schema.mjs')){
 for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  for(const table of ['settings','jobs','chunks'])await assert.rejects(db.query('select * from pulse_knowledge_'+table),/permission denied/);
  await assert.rejects(db.query("select * from search_pulse_knowledge('a',null)"),/permission denied/);
  await db.exec('reset role');
 }
 const id='c82194c9-3435-47c3-9d44-ec96fa3c0cd4';
 const v=Array(384).fill(.04);
 await inventory([{kind:'article',id,rev:'1'},{kind:'pedia',id:'term',rev:'1'}]);
 await insert(['article','pedia'].map((kind,i)=>({source_id:i?'term':id,source_type:kind,title:'Customer pricing',section_heading:'',route:i?'/startup-pedia/term':'/newspaper/removed',content:'customer pricing',embedding:JSON.stringify(v),chunk_index:0,content_hash:'abc',revision:'1'})));
 await assert.rejects(activate('article',id,'1',2),/incomplete/);
 await activate('article',id,'1',1);
 await activate('pedia','term','1',1);
 assert.deepEqual((await search('pricing or a nonexistentword',v)).map(x=>x.source_id),['term']);
 await inventory([{kind:'guide',id:'guide',rev:'1'}]);
 assert.equal((await search('pricing',v)).length,0);
 await db.exec('update pulse_knowledge_settings set cleanup=true');
 await inventory([{kind:'guide',id:'guide',rev:'1'}]);
 assert.equal((await db.query('select * from pulse_knowledge_chunks')).rows.length,0);
 console.log('PASS: private roles, atomic activation, unpublished source exclusion, gated stale cleanup');
 await db.close();
}
