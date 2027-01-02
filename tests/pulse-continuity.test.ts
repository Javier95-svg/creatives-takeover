import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { conversationSignal, prioritizeMemory } from '../supabase/functions/_shared/pulse-continuity.ts';
import { projectPedia, withIndexedMatches, personalizedReading } from '../supabase/functions/_shared/pulse-reading.ts';
import { loadPulseMemory } from '../supabase/functions/_shared/pulse-context.ts';
import { PulseDatabase } from './helpers/pulseDatabase.ts';

const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
test('follow-ups and corrections require prior conversation and support both languages',()=>{
  const history=[{role:'assistant',content:'Try interviews or a pilot.'}];
  for(const [message,signal] of [
    ['The second one','followup'],['¿Y si no funciona?','followup'],
    ['This is too generic','reconsider'],['Sé más concreto','reconsider'],
    ['That is wrong','correction'],['No entendiste','correction'],
    ['How do I open the GTM tool?','new'],
  ]){
    assert.equal(conversationSignal(message,history,false),signal);
    assert.equal(conversationSignal(message,[],false),'new');
  }
  assert.equal(conversationSignal('What should I do?',history,true),'reconsider');
});

test('edited decisions are ordered by project and relevance without losing unresolved disagreements',async()=>{
  const db=new PulseDatabase();
  const base={user_id:'owner',project_id:id,topic:'pricing',kind:'decision',status:'active',created_at:'2026-01-01'};
  db.tables.pulse_memories=[
    {...base,id:'1',text:'Free pilot',updated_at:'2026-01-02'},
    {...base,id:'2',text:'Paid pilot',updated_at:'2026-03-03'},
    {...base,id:'3',text:'Focus on education',topic:'buyer',updated_at:'2026-04-04'},
    {...base,id:'4',text:'Account pricing',project_id:null,updated_at:'2026-05-05'},
    {...base,id:'5',text:'Unrelated',project_id:'another'},
    {...base,id:'6',text:'Private',source_tool:'pmf_lab'},
  ];
  const memory=await loadPulseMemory(db as never,'owner',id);
  const ranked=prioritizeMemory({memory} as never,'What about pricing?')!;
  assert.deepEqual(ranked.items.map(x=>x.id),['2','1','3','4']);
  assert.deepEqual(ranked.topicsToCheck,['pricing']);
  assert.equal(db.tables.pulse_memories[0].text,'Free pilot');
});

test('indexed fallback rejects forged routes, duplicate articles and wrong source types',()=>{
  const empty={kind:'article' as const,state:'no_match' as const,evidence:[],actions:[]};
  const row={source_type:'article',title:'Pricing',route:'/newspaper/pricing',source_id:id,content:'Evidence'};
  const result=withIndexedMatches(empty,[row,row,{...row,source_type:'guide'}] as never);
  assert.equal(result.actions.length,1);
  assert.equal(result.actions[0].route,row.route);
  assert.equal(withIndexedMatches(empty,[{...row,route:'https://example.com'}] as never),empty);
  assert.equal(withIndexedMatches(empty,[{...row,source_type:'podcast'}] as never),empty);
});

test('personalized Pedia and podcast results stay unique and use existing routes',async()=>{
  const pedia=projectPedia(['customer discovery','customer discovery','pricing']);
  assert.equal(pedia.actions.length,3);
  assert.equal(new Set(pedia.actions.map(x=>x.id)).size,3);
  assert.deepEqual(pedia.actions.map(x=>x.id),pedia.evidence.map(x=>x.id));
  const db=new PulseDatabase();
  db.rpcs.search_pulse_catalog=[{id,kind:'podcast',title:'Pricing'}];
  const result=await personalizedReading(db as never,['pricing','validation'],'podcast');
  assert.deepEqual(result.actions.map(x=>x.route),['/podcast?episode='+id]);
  assert.ok(!db.reads.includes('stories_articles'));
});

test('quality review has 100 unique prompts with fixture instructions',()=>{
  const groups=JSON.parse(readFileSync('scripts/pulse-knowledge-eval/review.json','utf8'));
  assert.equal(groups.length,10);
  assert.ok(groups.every((g:any)=>g.prompts.length===10 && g.fixture.length>30));
  assert.equal(new Set(groups.flatMap((g:any)=>g.prompts)).size,100);
});
