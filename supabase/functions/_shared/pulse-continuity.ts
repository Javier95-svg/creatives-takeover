import type { PulseContext, PulseMemoryItem } from './pulse-context.ts';

type Turn = {role:string;content:string};
const words = (text:string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function conversationSignal(message:string, history:Turn[], repeated:boolean) {
  if (!history.some(t=>t.role==='assistant')) return 'new';
  const q=words(message);
  if (/\b(that s wrong|that is wrong|not what i (asked|meant)|i was asking|that misses|missed (my|the) point|you misunderstood|no entendiste|eso no|te equivocas|i meant|quise decir|we no longer|actually we|ya no)\b/.test(q)) return 'correction';
  if (repeated || /\b(too (generic|vague|shallow)|be more specific|try again|more concrete|go deeper|not helpful|not useful|no me sirve|demasiado generic[oa]|mas concreto|mas especific[oa]|profundiza|otra vez)\b/.test(q)) return 'reconsider';
  if (/^(why|how so|how would that|what about|and the|show me the (first|second|third)|which one|the (first|second|third)|show me more|tell me more|and if|what if|por que|y si|cual|el segundo|la segunda|dame mas)\b/.test(q)
    || /\b(that approach|your suggestion|those options|that recommendation|esa idea|tu propuesta)\b/.test(q)) return 'followup';
  return 'new';
}

export function continuityRule(signal:ReturnType<typeof conversationSignal>) {
  switch(signal) {
    case 'correction': return 'The founder is correcting a premise. Identify what changed, revisit the recommendation and explain the consequence. Treat the correction as reported information. Never claim a memory was edited.';
    case 'reconsider': return 'Reassess the previous answer. Replace generic advice with one project-specific example, a concrete decision rule and the evidence that would change it. Do not ask for the same context again.';
    case 'followup': return 'Resolve references using the preceding conversation. Keep the original goal and constraints unless changed. Answer the new point directly without restarting an overview. If two interpretations remain plausible, ask one targeted question.';
    default: return '';
  }
}

const topicTerms = (item:PulseMemoryItem) => new Set(words((item.topic??'')+' '+item.text).split(' ').filter(w=>w.length>3));
export function prioritizeMemory(ctx:PulseContext, message:string) {
  const memory=ctx.memory;
  if (!memory) return null;
  const query=new Set(words(message).split(' '));
  const timestamp=(item:PulseMemoryItem)=>item.updatedOn??item.savedOn??'';
  const priority=(item:PulseMemoryItem)=>[...topicTerms(item)].filter(term=>query.has(term)).length;
  const items=[...memory.items].sort((a,b)=>
    Number(b.scope==='project')-Number(a.scope==='project') ||
    priority(b)-priority(a) || timestamp(b).localeCompare(timestamp(a)));
  const review = new Set(memory.pendingReview?.map(item=>item.topic).filter(Boolean));
  // Compare only same-project entries on the same subject. Different text
  // is a reason to check context, never proof that one item is obsolete.
  const compared = new Map<string,PulseMemoryItem>();
  const changes = new Set<string>();
  for (const item of items) {
    if (!item.topic || item.scope!=='project' || item.kind==='commitment') continue;
    const other=compared.get(item.topic);
    if (other && words(other.text)!==words(item.text)) changes.add(item.topic);
    else compared.set(item.topic,item);
  }
  return {...memory,items,topicsToCheck:[...new Set([...review,...changes])].slice(0,5)};
}
