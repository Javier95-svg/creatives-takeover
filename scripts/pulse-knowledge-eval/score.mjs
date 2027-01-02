// Usage: node score.mjs <reviewed-jsonl>. Only aggregate scores are printed.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
export const weights={context:20,judgment:20,accuracy:15,personalization:15,actionability:10,sources:10,writing:5,continuity:5};
const groups=JSON.parse(readFileSync(new URL('./review.json',import.meta.url),'utf8'));
export const questions=groups.flatMap(group=>group.prompts);
export function pairWarnings(before,after){
 const flags=[];
 if(before.model!==after.model)flags.push('different answer models');
 if([before,after].some(turn=>turn.timing?.plannerMode==='fallback'))flags.push('planner fallback');
 if([before,after].some(turn=>turn.cutShort))flags.push('incomplete answer');
 if(after.search?.status!=='matched')flags.push('no retrieved passage');
 return flags;
}
export function summarize(records){
 const seen=new Set(), totals=new Map(), times=[];
 let blocked=0;
 for(const record of records){
  const {question,response,scores,issues}=record;
  const group=groups.find(g=>g.prompts.includes(question));
  assert.ok(group && !seen.has(question),'Unknown or duplicate scenario');
  seen.add(question);
  assert.ok(response?.provider==='groq' && !response.cutShort && response.answer?.trim() && response.answer!=='Test.','Real Groq responses required');
  assert.ok(Array.isArray(issues),'Explicit issue review required');
  const points=Object.entries(weights).reduce((total,[key,max])=>{
   const n=scores?.[key];
   assert.ok(Number.isInteger(n)&&n>=0&&n<=max,'Missing or invalid score for '+key);
   return total+n;
  },0);
  if(issues.length)blocked++;
  const section=totals.get(group.name)??[];
  section.push(points);totals.set(group.name,section);
  if(response.search?.status!=='skipped'&&Number.isFinite(response.search?.durationMs))times.push(response.search.durationMs);
 }
 const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
 const overall=seen.size?mean([...totals.values()].flat()):null;
 times.sort((a,b)=>a-b);
 const latency=times.length?{median:times[Math.ceil(times.length*.5)-1],p95:times[Math.ceil(times.length*.95)-1]}:null;
 return {reviewed:seen.size,remaining:questions.length-seen.size,overall,blocked,latency,
   sections:Object.fromEntries([...totals].map(([name,values])=>[name,mean(values)])),
   qualityPassed:seen.size===questions.length&&blocked===0&&overall>=85};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const lines=readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean);
 const result=summarize(lines.map(line=>JSON.parse(line)));
 console.log(JSON.stringify(result,null,2));
 if(!result.qualityPassed)process.exitCode=1;
}
