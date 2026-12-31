import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCase } from './helpers/pmfVerdictCases.ts';
import { decideVerdict, whatWouldChange } from '../supabase/functions/_shared/pmf-verdict.ts';
import { toVerdictInput, reviewed, contradictions, compareGroups, quoteIsInTranscript, soundsHypothetical, verdictSignature, verdictRecord } from '../supabase/functions/_shared/pmf-findings.ts';
import { mentionsPrice, problemClaimsOpen, questionProblem } from '../supabase/functions/_shared/pmf-claims.ts';
import { pmfPages } from '../supabase/functions/_shared/pmf-pages.ts';
import { rankPeople } from '../src/lib/pmfPeople.ts';

const says = { problem:'+active', priority:'+active', gap:'+active', commitment:'+active', fit:'+active' } as const;
test('a dissenting second channel cannot unlock Build', () => {
  const { people, findings } = buildCase([{ n:12, source:'referral', says }, { n:1, source:'event', says:{problem:'-active'} }]);
  assert.notEqual(decideVerdict(people,findings).verdict,'build');
  // One claim from the same channel never unlocks it. The combined route may, and says it needs another channel.
  assert.ok(whatWouldChange(people, findings,'Main group').every(x => x.claims.length === 1 ? x.source === 'referral' && x.verdict !== 'build' : x.sources.some(s => s !== 'referral')));
});
test('incentives or friends alone never make a firm decision', () => {
  for (const flag of ['friendOrFamily','paidToTalk']) {
    const { people, findings } = buildCase([{ n:24, says, [flag]:true }]);
    assert.equal(decideVerdict(people,findings).firm,false);
  }
});
test('the eleventh customer refreshes the aggregate without a new decision', () => {
  const run = (n:number) => { const {people,findings}=buildCase([{n,says}]); return decideVerdict(people,findings); };
  assert.equal(run(10).firm,true);
  assert.equal(verdictSignature(run(10)),verdictSignature(run(11)));
  assert.equal(verdictRecord(run(11),[],'private','today').evidenceSignalCount,11);
});
test('revisits and off-target participants cannot inflate group claims or conflicts', () => {
  const rows:any[] = ['a','b','c'].map(id => ({ id, segment:'Main',participant_key:id==='c'?'other':'same',target_match:id==='c'?'no':'yes',created_at:id,found_through:'event' }));
  const items:any[] = rows.map(r => ({id:r.id,interview_id:r.id,status:'accepted',claim:'problem',strength:'active',origin:'they_said',supports:r.id !== 'b'}));
  assert.equal(contradictions(items,rows).length,0);
  assert.equal(compareGroups(rows,items,'Main')[0].people,1);
});
test('a reviewed USD 100 test requires the right event, amount, currency and revision', () => {
  const setup:any={revision:2,payment:{amount:100,currency:'USD'}};
  const pass = (o:object,supports=true) => reviewed([{claim:'commitment',supports,status:'accepted',observation:{verified:true,revision:2,event:'paid',amount:100,currency:'USD',...o}} as any],setup).length;
  for (const o of [{revision:1},{amount:99},{currency:'PEN'},{verified:false},{event:'booked'},{event:'intention'},{event:'declined'}]) assert.equal(pass(o),0);
  assert.ok(mentionsPrice('The buyer pays $100 per month'));
  assert.equal(mentionsPrice('They meet for 30 minutes'),false);
  assert.equal(pass({}),1);
  assert.equal(pass({event:'declined'},false),1);
});
test('AI readings, bookings and pilot claims are checked before scoring', () => {
  const row:any = { id:'a',segment:'main',target_match:'yes',source_lead_id:'one' };
  const item:any = { id:'i',interview_id:'a',origin:'ai_reading',claim:'commitment',status:'accepted',strength:'active',supports:true };
  assert.equal(toVerdictInput([row],[item],'main').findings.length,0);
  const setup:any = {requiredEvent:'pilot'};
  const observation = {verified:true,event:'booked'};
  assert.equal(reviewed([{ ...item,observation }],setup).length,0);
  observation.event='pilot';
  assert.equal(reviewed([{ ...item,observation }],setup).length,1);
});
test('materially mixed segment blocks a blanket Build', () => {
  const {people,findings}=buildCase([{n:12,group:'A',says},{n:2,group:'B',says},{n:2,group:'B',says:{problem:'-active',priority:'-active'}}]);
  assert.equal(decideVerdict(people,findings).verdict,'narrow');
});
test('demo and quote guardrails', () => {
  assert.equal(problemClaimsOpen({problem:'mixed',priority:'supported'}),true);
  assert.ok(questionProblem('¿Comprarías este producto?'));
  assert.ok(soundsHypothetical('Yo pagaría por eso'));
  assert.equal(quoteIsInTranscript('we lose two hours','Customer: No, it is false that we lose two hours'),false);
});
test('a challenge prefers an independent reachable prospect while preserving bookings', () => {
  const leads:any[] = [{id:1,source:'network',status:'new',rank_score:98},{id:2,source:'company',status:'new',profile_url:'https://example.org',rank_score:40}];
  assert.equal(rankPeople(leads,[],null,new Date(),true)[0].id,2);
  leads[0].status='interview_scheduled';
  assert.equal(rankPeople(leads,[],null,new Date(),true)[0].id,1);
});
test('paging does not truncate a large evidence set',async () => {
  const data=Array.from({length:2100},(_,i)=>i);
  const page=await pmfPages(()=>({order:()=>({range:(a:number,b:number)=>({data:data.slice(a,b+1)})})}));
  assert.deepEqual(page.data,data);
});
