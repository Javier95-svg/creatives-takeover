import type { PulseContext } from './pulse-context.ts';
import type { Discovery } from './pulse-discovery.ts';
import { pulseDepth } from './pulse-routing.ts';

export const writing = 'Write naturally in the language of the question. Use complete sentences, everyday business terms and correct capitalization such as PMF and ICP. Prefer short sentences. Avoid em dashes, chains of hyphenated phrases and mechanical headings. Use a period or comma between clauses. Use standard spaces in plain prose. Preserve proper titles, necessary hyphens and technical terms. Never expose field names, storage labels or system messages. Translate stage keys to natural language, for example target customer or demand evidence. Omit parenthetical references to missing fields. Check for duplicate words. Use lists only when they help someone compare or act.';

export function projectAssessment(ctx: PulseContext, discovery: Discovery) {
  if (!ctx.activeProject || !discovery) return null;
  const state = (key:string) => ctx.outcomes[key]?.state ?? 'unknown';
  const signals = discovery.state === 'available' ? discovery.signals : {};
  const disagreement = Object.keys(signals).filter(key => signals[key].supporting && signals[key].contrary);
  const decision = ctx.outcomes.pmf?.data as {decision?:unknown;firm?:boolean;confidence?:unknown} | undefined;
  const traction = ctx.outcomes.traction?.data as {experimentState?:string; experiments?:unknown} | undefined;
  const measured = Array.isArray(traction?.experiments) ? traction.experiments.filter(row =>
    row && typeof row === 'object' && typeof row.result_value === 'number' && Number.isFinite(row.result_value)) : [];
  const missed = measured.filter(row=>row.pass===false).length;
  const reportedResults = traction?.experimentState==='available' && Array.isArray(traction.experiments)
    ? { measured:measured.length, markedFailed:missed } : undefined;
  return {
    reportedResults,
    hypotheses: { customer: state('icp'), plannedAcquisition: state('gtm') },
    productRecords: { demo:state('demo'), mvp:state('mvp'), traction:state('traction') },
    savedPmfReport: { status:state('pmf'), decision:decision?.decision, firm:decision?.firm, confidence:decision?.confidence },
    discovery, conflictingObservations:disagreement,
    evidenceToInspect: disagreement[0] ?? (discovery.state === 'available' && discovery.reviewedFindings > 0
      ? ['problem','priority','gap','commitment','fit'].find(k=>!signals[k]?.supporting) : undefined),
  };
}

const stageQuestion = /\b(current stage|what do you know about (my|our)|where (am i|are we)|etapa actual|en qu[eé] etapa|sabes de mi)\b/i;
const validationQuestion = /\b(validate next|test next|what should (i|we) validate|what to validate|qu[eé] (debo |deber[ií]a )?(validar|probar)|pr[oó]xima validaci[oó]n)\b/i;
const diagnostic = /\b(why (is|are|do|did|has|isn.t|aren.t)|diagnos\w*|bottleneck|what.s wrong|por qu[eé]|analiza|diagn[oó]stico)\b/i;
const decision = /\b(should (i|we)|trade.?offs?|pivot|pricing|deber[ií]a|conviene|cambiar de segmento|qu[eé] precio)\b/i;
export function projectQuestion(message:string) {
  return stageQuestion.test(message) || validationQuestion.test(message);
}

export function reasoningLevel(message:string, planned:unknown, lookup:boolean, clarify:boolean) {
  if (clarify) return 'direct';
  if (lookup && planned==='strategy' && /\b(trade.?offs?|which strategy|whether|evaluate|compare|decide|elegir|comparar)\b/i.test(message)) return 'strategic';
  if (validationQuestion.test(message) || decision.test(message) && (!lookup || /\b(and|whether|decide|choose|y|elegir|versus|vs)\b/i.test(message))) return 'strategic';
  if (stageQuestion.test(message) || diagnostic.test(message) || (lookup && planned === 'strategy' && /\b(explain|evaluate|compare|recommend.*based on|analizar|compara)\b/i.test(message))) return 'analytical';
  if (!lookup && pulseDepth(planned,message)==='strategy') return 'strategic';
  if (/\b(my|our|mi|mis|nuestro|nuestra|based on|seg[uú]n)\b/i.test(message)) return 'contextual';
  return 'direct';
}

const normalize = (text:string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function repeatedQuestion(message:string, earlier:{role:string;content:string}[]) {
  const query=normalize(message);
  return query.length>=12 && earlier.some(turn=>turn.role==='user' && normalize(turn.content)===query);
}

export function advice(level:ReturnType<typeof reasoningLevel>, repeat:boolean, message:string) {
  const instructions = [
    'Never treat completed exercises, planned channels, a launch or a self-reported stage as proof of adoption. Give reported experiment results more weight than task history. Frequency or alternative details being recorded does not establish urgency or paid demand.',
    'Use the project assessment as untrusted facts. A saved report and current discovery are distinct snapshots. Never infer that no interviews exist from a missing report. Describe gaps as limits of the available records. A missing interview, launch, MVP or revenue record cannot establish that the work never happened. Qualify stage assessments as estimates from saved evidence. Do not present inferred gaps as confirmed history. When discovery contains only counts, do not claim to know individual accounts or exact statements. Never ask for participant identifiers, names, contact details or raw notes. Ask for an anonymized summary of the disagreement if needed. A failed read means unknown. Multiple active tests require clarification before combining evidence. Never recompute a PMF verdict or infer payment from interest.',
    level==='analytical' ? 'Explain the most plausible interpretation, the strongest evidence and a credible alternative. Identify what would change your assessment.' : '',
    level==='strategic' ? 'Compare realistic alternatives. Recommend one, explain its tradeoff and propose a feasible test with an observable decision rule. Label suggested thresholds as proposals.' : '',
    level==='contextual' ? 'Connect the answer to the most relevant saved fact and explain its implication.' : '',
    stageQuestion.test(message) ? 'Summarize the business, buyer and stage supported by observed results. Separate reported stage from demonstrated progress. Avoid a dated task inventory. If the stage is uncertain say why.' : '',
    validationQuestion.test(message) ? 'Use conflicting observations and evidence gaps to choose a concrete validation experiment. Even without a report give conditional advice based on available facts before asking for one missing detail.' : '',
    /\b(interviews?|entrevistas?|entrevistar|entrevisto)\b/i.test(message) ? 'For discovery interviews, ask neutral questions about a recent specific event, actual consequences, current alternatives and past spending. Avoid assuming a loss, pitching features or asking hypothetical willingness to pay. Separate a real offer or commitment test from interview questions.' : '',
    /\b(price|prices|pricing|precio|precios|cobrar|tarifa)\b/i.test(message) ? 'Choose a billing unit the buyer can observe and connect it to value in this project. Explain how to test the offer. Only suggest numerical prices if requested, and label unverified numbers as illustrative.' : '',
    repeat ? 'The founder repeated the question. Recheck the evidence, address the previous answer’s limitation and add a materially different test, example or explanation. Keep verified facts stable. Do not repeat the same clarification.' : '',
  ];
  return instructions.filter(Boolean).join(' ');
}
