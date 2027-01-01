import {db,questions,articles,report,baseline,read} from './baseline.mjs';
import {insert,inventory,search} from './schema.mjs';
import {chunks,encoder,cache} from './embed.mjs';
import {writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {topic} from '../../supabase/functions/_shared/pulse-knowledge.ts';

const sources=new Map(chunks.map(c=>[c.source_type+':'+c.source_id,{kind:c.source_type,id:c.source_id,rev:'1'}]));
await inventory([...sources.values()]);
for(let i=0;i<chunks.length;i+=120){
 const entries=chunks.slice(i,i+120).map(c=>({...c,revision:'1',embedding:JSON.stringify(cache.get(c.content_hash))}));
 await insert(entries);
}
await db.exec('update pulse_knowledge_jobs set active_revision=revision; update pulse_knowledge_chunks set active=true; analyze pulse_knowledge_chunks;');
export const encode=async text=>Array.from((await encoder(text,{pooling:'mean',normalize:true})).data);
const slug=new Map(articles.map(a=>[a.id,a.slug]));
if(process.argv[1].endsWith('compare.mjs')){
 // Calibration inspects candidates only in this ephemeral database. The production function always has a cutoff.
 const ddl=read('../../supabase/migrations/20270101200000_pulse_knowledge.sql');
 const fn=ddl.slice(ddl.indexOf('create function public.search_pulse_knowledge'),ddl.indexOf('revoke all on function public.search_pulse_knowledge')).replace('create function','create or replace function');
 const gate=Number(fn.match(/sim>=([\d.]+)/)[1]);
 const sample=async()=>{
   const rows=[];
   for(const item of questions){
     const query=topic({knowledgeIntent:item.stage==='project'?'project_only':'startup',knowledgeQuery:item.query},item.question);
     const start=performance.now();
     const results=query?await search(query,await encode(query)):[];
     const ms=+(performance.now()-start).toFixed(2);
     const keys=[...new Set(results.map(c=>c.source_type+':'+(slug.get(c.source_id)??c.source_id)))].slice(0,5);
     rows.push({...item,ms,sources:keys,hit:keys.indexOf(item.expected)+1,sim:results.map(c=>+c.similarity.toFixed(4))});
   }
   return rows;
 };
 // Record a first lookup before calibration warms the model or database.
 // Index construction and loading model weights are excluded from lookup timings.
 const initialBefore=await baseline();
 const initialAfter=await sample();
 const firstLookup={before:initialBefore[0].ms,after:initialAfter[0].ms};
 console.log('First lookup (prepared runtime)',firstLookup);
 await db.exec(fn.replace('sim>='+gate,'sim>=0'));
 const candidates=await sample();
 const cutoff=Math.ceil((Math.max(...candidates.filter(x=>x.stage==='none').flatMap(x=>x.sim))+.005)*1000)/1000;
 console.log('Negative control cutoff',cutoff);
 console.log(candidates.map(c=>[c.id,c.hit,Math.max(...c.sim),c.sources[0]].join(' ')).join('\n'));
 await db.exec(fn);
 const runs=[];
 for(let n=0;n<3;n++){
   const before=await baseline(),after=await sample();
   report(after);runs.push({before,after});
 }
 const output={firstLookup,gate,cutoff,documents:sources.size,chunks:chunks.length,runs};
 for(const variant of ['before','after']){
   const rows=runs.flatMap(run=>run[variant]);
   const warm=rows.filter(r=>r.stage!=='project').map(r=>r.ms).sort((a,b)=>a-b);
   console.log(variant,{median:warm[Math.ceil(warm.length*.5)-1],p95:warm[Math.ceil(warm.length*.95)-1]});
 }
 writeFileSync(join(tmpdir(),'ct-pulse-measured.json'),JSON.stringify(output,null,2));
 await db.close();
}
