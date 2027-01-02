import { searchPulseCatalog, type CatalogResult } from './pulse-catalog.ts';
import { searchPulsePedia } from '../../../src/lib/pulsePedia.ts';
import { validateHomeActions } from '../../../src/lib/pulseHome.ts';
import type { Passage } from './pulse-knowledge.ts';
import type { projectAssessment } from './pulse-judgment.ts';

type Assessment = NonNullable<ReturnType<typeof projectAssessment>>;
export function readingTopics(message:string, query:string, assessment:Assessment) {
  // Explicit subject requests should never be broadened into generic suggestions.
  if (!/\b(my|our|mi|mis|nuestro|nuestros)\b/i.test(message) ||
      !/\b(challenges?|situation|current stage|next steps|retos|desafíos|situación|etapa actual)\b/i.test(message) ||
      /\b(about|on the topic of|sobre|acerca de)\b/i.test(message)) return [];
  const topics:string[]=[];
  const terms=query.split(' ').filter(t=>! /^(one|two|three|relevant|current|our|stage|situation|challenges?|artículos?|retos|mis|para|tres|actuales|relevantes)$/.test(t));
  if (terms.length && terms.length<=3 && terms.every(t=>/^[a-z]+$/.test(t))) topics.push(terms.join(' '));
  const gap=assessment.evidenceToInspect;
  if (gap==='commitment') topics.push('pricing');
  if (gap==='gap') topics.push('competition');
  if (gap==='fit') topics.push('target market');
  if (assessment.savedPmfReport.status==='missing' || gap==='problem' || gap==='priority') topics.push('customer discovery','product market fit');
  if (assessment.hypotheses.plannedAcquisition==='available') topics.push('customer acquisition');
  if (assessment.productRecords.traction==='available') topics.push('retention');
  if (assessment.hypotheses.customer==='missing') topics.push('target market');
  return [...new Set(topics)].slice(0,3);
}

export async function personalizedReading(db:Parameters<typeof searchPulseCatalog>[0],topics:string[],kind:'article'|'podcast'='article'):Promise<CatalogResult> {
  const results=await Promise.all(topics.slice(0,3).map(async topic=>(await searchPulseCatalog(db,[kind],topic))[0]));
  const result:CatalogResult={kind,state:'available',actions:[],evidence:[]};
  // Give each topic a chance before selecting another match from the same topic.
  for (let rank=0;rank<3;rank++) for (const group of results) {
    const card=group.actions[rank];
    if (card?.kind!==kind || result.actions.some(a=>a.id===card.id || a.route===card.route)) continue;
    const evidence=group.evidence.find(record=>record.id===card.id);
    if (!evidence) continue;
    result.actions.push(card);
    result.evidence.push(evidence);
    if (result.actions.length===3) return result;
  }
  return result.actions.length ? result : results.find(group=>group.state==='unavailable') ?? results[0];
}

export function projectPedia(topics:string[]) {
  const results=topics.map(topic=>searchPulsePedia(topic));
  const selected:ReturnType<typeof searchPulsePedia>={actions:[],evidence:[]};
  for(let rank=0;rank<3;rank++) for(const result of results){
    const card=result.actions[rank];
    if(!card || selected.actions.some(a=>a.id===card.id)) continue;
    selected.actions.push(card);
    selected.evidence.push(result.evidence[rank]);
    if(selected.actions.length===3) return selected;
  }
  return selected;
}

// Replace an empty browse card only with a verified route of the requested kind.
// Passage text stays in the evidence block so citation tracking sees it.
export function withIndexedMatches(result:CatalogResult, rows:Passage[]):CatalogResult {
  if(result.kind==='service'||result.actions.filter(a=>a.kind===result.kind).length>=3)return result;
  const actions=result.actions.filter(a=>a.kind===result.kind);
  for(const row of rows){
    if(row.source_type!==result.kind || !row.content.trim() || !row.title.trim() ||
       actions.some(a=>a.id===row.source_id || a.route===row.route))continue;
    const [card]=validateHomeActions([{kind:result.kind,id:row.source_id,title:row.title,
      slug:result.kind==='article'?row.route.slice('/newspaper/'.length):undefined,
      reason:'Relevant to your question based on a published passage.',route:''}]);
    if(card && card.route===row.route)actions.push(card);
    if(actions.length===3)break;
  }
  return actions.length ? {...result,state:'available',actions} : result;
}
