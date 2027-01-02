import test from 'node:test';
import assert from 'node:assert/strict';
import {questions,weights,summarize,pairWarnings} from '../scripts/pulse-knowledge-eval/score.mjs';

test('comparison flags confounders and distinguishes a search miss from a model change',()=>{
 const ok={model:'a',timing:{plannerMode:'model'},search:{status:'matched'}};
 assert.deepEqual(pairWarnings(ok,ok),[]);
 assert.deepEqual(pairWarnings(ok,{...ok,model:'b',timing:{plannerMode:'fallback'}}),['different answer models','planner fallback']);
 assert.deepEqual(pairWarnings(ok,{...ok,search:{status:'empty'}}),['no retrieved passage']);
 assert.deepEqual(pairWarnings(ok,{...ok,cutShort:true}),['incomplete answer']);
});
test('quality review rejects duplicates, incomplete ratings and dry runs',()=>{
 const sample={question:questions[0],response:{provider:'groq',answer:'Fixture for scoring logic'},scores:weights,issues:[]};
 assert.equal(summarize([sample]).qualityPassed,false);
 assert.throws(()=>summarize([{...sample,response:{...sample.response,cutShort:true}}]),/Real Groq/);
 assert.throws(()=>summarize([sample,sample]),/duplicate/);
 assert.throws(()=>summarize([{...sample,scores:null}]),/score/);
 assert.throws(()=>summarize([{...sample,issues:null}]),/issue review/);
 assert.throws(()=>summarize([{...sample,response:{provider:'groq',answer:'Test.'}}]),/Real Groq/);
});
test('quality gate requires all questions, at least 85 points and no blocking issue',()=>{
 const records=questions.map(question=>({question,response:{provider:'groq',answer:'Scoring test fixture'},scores:{...weights,context:5},issues:[]}));
 assert.equal(summarize(records).qualityPassed,true);
 records[0].scores.context=4;
 assert.equal(summarize(records).qualityPassed,false);
 records[0].scores.context=20;
 records[0].issues=['fabrication'];
 assert.equal(summarize(records).qualityPassed,false);
});
