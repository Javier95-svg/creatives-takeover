import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {vector} from '@electric-sql/pglite-pgvector';
import {catalogQuery} from '../../supabase/functions/_shared/pulse-catalog.ts';
import {searchPulsePedia} from '../../src/lib/pulsePedia.ts';
import {PEDIA_ENTRIES} from '../../src/data/startupPedia/index.ts';

export const read = path => readFileSync(new URL(path,import.meta.url),'utf8').replace(/^\uFEFF/,'');
export const {questions,project}=JSON.parse(read('questions.json'));
export const {articles,podcasts}=JSON.parse(readFileSync(process.env.PULSE_SNAPSHOT,'utf8').replace(/^\uFEFF/,''));
export const db=await PGlite.create({extensions:{vector}});
await db.exec(`create extension vector; create role anon; create role authenticated; create role service_role bypassrls;
create table fixture(payload jsonb);
create materialized view stories_articles as select a.*, 'published'::text status from fixture, jsonb_to_recordset(payload->'articles') a(id uuid,title text,slug text,excerpt text,hashtags text[],published_at timestamptz,updated_at timestamptz,created_at timestamptz,body_content text);
create materialized view podcast_episodes as select p.*, true is_published from fixture,jsonb_to_recordset(payload->'podcasts') p(id uuid,title text,description text,guest_name text,hashtags text[],updated_at timestamptz,created_at timestamptz);
create view services as select null::uuid id,null::text name,null::text slug,null::text description,null::text category,now() updated_at,now() created_at,null::text delivered_by_name,false is_active;
`);
await db.query('insert into fixture values($1)',[JSON.stringify({articles,podcasts})]);
await db.exec('refresh materialized view stories_articles; refresh materialized view podcast_episodes;');
await db.exec(read('../../supabase/migrations/20260926121000_pulse_content_search.sql'));
export function report(rows){
 const percentile=(key,p)=>rows.filter(x=>x.stage!=='project').map(x=>x[key]).sort((a,b)=>a-b)[Math.ceil(35*p)-1];
 console.log(JSON.stringify({hits:rows.filter(x=>x.hit).length,first:rows.filter(x=>x.hit===1).length,spanish:rows.filter(x=>x.hit&&x.stage==='es').length,falseSources:rows.filter(x=>x.stage==='none'&&x.sources.length).map(x=>x.id),misses:rows.filter(x=>x.expected&&!x.hit).map(x=>x.id),median:percentile('ms',.5),p95:percentile('ms',.95)}));
}
export async function baseline(){
 const rows=[];
 for(const item of questions){
   const query=catalogQuery(item.question);
   const start=performance.now();
   const found=item.stage==='project'?[]:(await db.query("select * from search_pulse_catalog($1,array['article','podcast'],5)",[query])).rows;
   const pedia=item.stage==='project'?[]:searchPulsePedia(item.question).actions;
   const sources=[...pedia.map(x=>'pedia:'+x.id),...found.map(x=>x.kind+':'+(x.slug||x.id))].slice(0,5);
   const ms=+(performance.now()-start).toFixed(2);
   if(item.expected && ![...articles,...PEDIA_ENTRIES].some(x=>item.expected.endsWith(':'+x.slug)))throw Error(item.expected);
   rows.push({...item,sources,ms,hit:sources.indexOf(item.expected)+1});
 }
 report(rows);
 return rows;
}
if(process.argv[1].endsWith('baseline.mjs')){const rows=await baseline();console.log(rows.map(x=>x.hit).join(','));await db.close()}
