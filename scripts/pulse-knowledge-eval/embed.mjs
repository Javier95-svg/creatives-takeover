import {pipeline} from '@huggingface/transformers';
import {codeDocuments, splitDocument,hash} from '../../supabase/functions/_shared/pulse-knowledge-content.ts';
import {readFileSync,existsSync,appendFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const snapshot=JSON.parse(readFileSync(process.env.PULSE_SNAPSHOT,'utf8').replace(/^\uFEFF/,''));
const docs=[...codeDocuments(),...snapshot.articles.map(a=>({...a,kind:'article',body:a.body_content})),...snapshot.podcasts.map(p=>({...p,kind:'podcast',body:p.description||''}))];
export const chunks=await Promise.all(docs.flatMap(d=>splitDocument(d).map(async(c,i)=>({...c,source_id:d.id,source_type:d.kind,chunk_index:i,source_updated_at:d.updated_at,content_hash:await hash(c.input)}))));
const path=join(tmpdir(),'pulse-knowledge-q8-batched.jsonl');
export const cache=new Map((existsSync(path)?readFileSync(path,'utf8').trim().split('\n').filter(Boolean):[]).map(l=>JSON.parse(l)));
export const encoder=await pipeline('feature-extraction','Xenova/gte-small',{dtype:'q8',session_options:{intraOpNumThreads:3,interOpNumThreads:1}});
const pending=Array.from(new Map(chunks.filter(c=>!cache.has(c.content_hash)).map(c=>[c.content_hash,c.input])).entries()).sort((a,b)=>a[1].length-b[1].length);
console.log({documents:docs.length,chunks:chunks.length,pending:pending.length});
for(let i=0;i<pending.length;i+=24){
 const batch=pending.slice(i,i+24);
 const vectors=await encoder(batch.map(x=>x[1]),{pooling:'mean',normalize:true});
 const rows=batch.map(([h],j)=>{const v=Array.from(vectors[j].data,x=>+x.toFixed(7));cache.set(h,v);return JSON.stringify([h,v])});
 appendFileSync(path,rows.join('\n')+'\n');
 if(!(i%240))console.log(i);
}
