import { PEDIA_ENTRIES, entryPlainText } from '../../../src/data/startupPedia/index.ts';
import { PULSE_GUIDES } from '../../../src/lib/pulseGuides.ts';
import { knowledgeRoute } from '../../../src/lib/pulseKnowledgeRoutes.ts';

export interface Document {
  kind:'article'|'podcast'|'pedia'|'guide';
  id:string;
  title:string;
  slug?:string;
  updated_at?:string|null;
  body:string;
}

export function codeDocuments():Document[] {
  return [
    ...PEDIA_ENTRIES.map(p => ({
      kind:'pedia' as const,id:p.slug,title:p.title,updated_at:p.modifiedAt,
      body:[entryPlainText({...p, sections:[], faqs:[], steps:[]}),
        ...(p.steps ?? []).map(s=>'## '+s.title+'\n'+s.body),
        ...p.sections.map(s=>'## '+s.heading+'\n'+s.body),...p.faqs.map(f=>'## '+f.question+'\n'+f.answer)].join('\n\n')
    })),
    ...PULSE_GUIDES.map(g => ({kind:'guide' as const,id:g.id,title:g.title,body:g.steps.join('\n\n')})),
  ];
}

export function cleanText(raw:string) {
  return raw.replace(/<(script|style|svg|iframe|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<h[1-6]\b[^>]*>/gi,'\n## ').replace(/<\/(?:h[1-6]|p|li|div)>|<br\s*\/?>/gi,'\n')
    .replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)/g,' ').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/&(?:nbsp|amp|quot|lt|gt|#39);/gi,x=>({'&amp;':'&','&quot;':'"','&#39;':"'" } as Record<string,string>)[x.toLowerCase()] ?? ' ')
    .replace(/(?:https?:\/\/|data:image\/)\S+|[\w.+%-]+@[\w.-]+\.\w+/gi,' ')
    .replace(/[*_]{2}/g,'').replace(/[^\S\n]+/g,' ').trim();
}

export async function hash(text:string) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}

export function splitDocument(doc:Document) {
  const route=knowledgeRoute(doc.kind,doc.id,doc.slug);
  const title=cleanText(doc.title).slice(0,160);
  if(!route || !title) return [];
  let heading='', body='';
  const chunks:Array<{title:string;section_heading:string;content:string;route:string;input:string}>=[];
  const prefix=()=>[title,heading].filter(Boolean).join('\n')+'\n';
  // Conservative WordPiece upper bound: even a sequence of one-character tokens fits.
  const flush=()=>{
    if(body.trim()) chunks.push({title,section_heading:heading,content:body.trim(),route,input:prefix()+body.trim()});
    body='';
  };
  for(const line of cleanText(doc.body).split(/\n+/).map(s=>s.trim()).filter(Boolean)){
    if(/^#{1,6}\s/.test(line)){flush();heading=line.replace(/^#+\s+/,'').slice(0,96);continue}
    const limit=500-prefix().length;
    if(body && body.length+line.length+1>limit)flush();
    let rest=line;
    while(rest.length>limit){
      let split=rest.lastIndexOf(' ',limit);
      if(split<limit/2) split=limit;
      body=rest.slice(0,split);flush();rest=rest.slice(split).trimStart();
    }
    body=body?body+'\n'+rest:rest;
  }
  flush();
  return chunks;
}
