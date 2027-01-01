import { requireAdminOrWorker, serviceClient } from '../_shared/guards.ts';
import { codeDocuments, hash, splitDocument, type Document } from '../_shared/pulse-knowledge-content.ts';
import { embedPulse } from '../_shared/pulse-embedding.ts';

type Db = ReturnType<typeof serviceClient>;
const code=codeDocuments();
const catalog={
  article:['stories_articles','status','published','slug,body_content'],
  podcast:['podcast_episodes','is_published',true,'description']
} as const;
const settings='pulse_knowledge_settings', jobs='pulse_knowledge_jobs', chunks='pulse_knowledge_chunks';
function check<T>({data,error}:{data:T;error:unknown}):T {
  if(error) throw Error('Knowledge storage operation failed');
  return data;
}
const version=(d:Document)=>hash(JSON.stringify([1,d.title,d.slug,d.updated_at,d.body]));
async function scan(db:Db,token:string) {
  const sources=await Promise.all(code.map(async d=>({kind:d.kind,id:d.id,rev:await version(d)})));
  for(const kind of ['article','podcast'] as const){
    const [table,field,value,columns]=catalog[kind];
    // Page through the allowlisted published projection. A failed page aborts the whole inventory.
    let cursor='';
    for(;;){
      let query=db.from(table).select('id,title,updated_at,'+columns).eq(field,value).order('id').limit(20);
      if(cursor)query=query.gt('id',cursor);
      const page=check(await query) as unknown as Record<string,string>[];
      for(const row of page){
        const doc=editorial(kind,row);
        sources.push({kind,id:doc.id,rev:await version(doc)});
        cursor=doc.id;
      }
      if(page.length<20)break;
    }
  }
  check(await db.rpc('pulse_knowledge_inventory',{token,sources}));
}
function editorial(kind:'article'|'podcast',r:Record<string,string>):Document {
  return {kind,id:r.id,title:r.title,updated_at:r.updated_at,slug:r.slug,body:r.body_content??r.description??''};
}
async function load(db:Db,kind:Document['kind'],id:string){
  if(kind==='pedia'||kind==='guide')return code.find(d=>d.kind===kind&&d.id===id);
  const [table,field,value,columns]=catalog[kind];
  const row=check(await db.from(table).select('id,title,updated_at,'+columns).eq('id',id).eq(field,value).maybeSingle());
  return row ? editorial(kind,row as unknown as Record<string,string>) : undefined;
}

Deno.serve(async req=>{
  if(req.method!=='POST')return new Response(null,{status:405});
  const denied=await requireAdminOrWorker(req);
  if(denied)return denied;
  const db=serviceClient(),token=crypto.randomUUID(),start=Date.now();
  let remaining=10, failures=0;
  try{
    const lock=check(await db.from(settings).update({lease:token,lease_until:new Date(start+90000).toISOString()})
      .eq('singleton',true).eq('indexing',true).or('lease_until.is.null,lease_until.lt.'+new Date(start).toISOString()).select('next_scan').maybeSingle());
    if(!lock)return Response.json({state:'disabled_or_busy'});
    if(Date.parse(lock.next_scan)<=start)await scan(db,token);
    const due=check(await db.from(jobs).select('source_type,source_id,revision,active_revision,attempts')
      .eq('available',true).eq('pending',true).lt('attempts',5).lte('due_at',new Date().toISOString()).order('due_at').order('source_type').order('source_id').limit(1000));
    for(const job of due ?? []){
      if(!remaining||Date.now()-start>30000)break;
      const {source_type:kind,source_id:id,revision:rev}=job;
      if(job.active_revision===rev)continue;
      try{
        const doc=await load(db,kind,id);
        if(!doc||await version(doc)!==rev)throw Error('Inventory changed');
        const parts=splitDocument(doc);
        if(doc.body.trim() && !parts.length)throw Error('Unusable source');
        const stored=check(await db.from(chunks).select('chunk_index').eq('source_type',kind).eq('source_id',id).eq('revision',rev));
        const done=new Set((stored ?? []).map(r=>r.chunk_index));
        for(const [i,part] of parts.entries()){
          if(done.has(i))continue;
          if(!remaining||Date.now()-start>30000)break;
          const {input,...fields}=part;
          const content_hash=await hash(input);
          const existing=check(await db.from(chunks).select('embedding').eq('content_hash',content_hash).limit(1).maybeSingle());
          const embedding=existing?.embedding??await embedPulse(input);
          check(await db.from(chunks).upsert({...fields,source_type:kind,source_id:id,revision:rev,source_updated_at:doc.updated_at??null,
            chunk_index:i,content_hash,embedding},{onConflict:'source_type,source_id,revision,chunk_index',ignoreDuplicates:true}));
          remaining--;done.add(i);
        }
        if(done.size===parts.length)check(await db.rpc('pulse_knowledge_activate',{token,kind,source_key:id,rev,expected:parts.length}));
      }catch{
        failures++;
        check(await db.from(jobs).update({attempts:job.attempts+1,due_at:new Date(Date.now()+60000*2**job.attempts).toISOString()})
          .eq('source_type',kind).eq('source_id',id).eq('revision',rev));
      }
    }
    return Response.json({processed:10-remaining,failures});
  }catch{
    failures++;
    return Response.json({error:'Indexing failed'},{status:503});
  }finally{
    await db.from(settings).update({lease:null,lease_until:null,...(failures?{last_failure:new Date().toISOString()}:{})}).eq('lease',token);
  }
});
