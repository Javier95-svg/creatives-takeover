import assert from 'node:assert/strict';
import {db,articles} from './baseline.mjs';
import {PulseDatabase} from '../../tests/helpers/pulseDatabase.ts';
import {catalogQuery,searchPulseCatalog} from '../../supabase/functions/_shared/pulse-catalog.ts';
import {readingTopics,personalizedReading} from '../../supabase/functions/_shared/pulse-reading.ts';
const local = new PulseDatabase();
local.tables.stories_articles=articles.map(row=>({...row,status:'published'}));
local.rpc=async (_,args)=>({data:(await db.query('select * from search_pulse_catalog($1,$2,$3)',[args.p_query,args.p_kinds,args.p_limit])).rows});
const question='Recommend three Creatives Takeover articles relevant to my current challenges.';
const query=catalogQuery(question);
const assessment={hypotheses:{customer:'missing',plannedAcquisition:'available'},savedPmfReport:{status:'missing'},productRecords:{}};
try {
 const [before]=await searchPulseCatalog(local,['article'],query);
 const topics=readingTopics(question,query,assessment);
 const after=await personalizedReading(local,topics);
 console.log({baselineWithoutPlanner:before.state,topics,articles:after.actions.map(a=>a.title)});
 assert.equal(new Set(after.actions.map(a=>a.id)).size,3);
 assert.ok(after.actions.every(a=>a.kind==='article' && articles.some(row=>row.id===a.id && a.route==='/newspaper/'+row.slug)));
}finally{await db.close()}
