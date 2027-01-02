// Founder memory for Pulse: what is worth suggesting, and the prompts that use
// memory. Validation is shared with the app (src/lib/pulseMemory.ts).
export { parseMemorySuggestions, type MemorySuggestion } from '../../../src/lib/pulseMemory.ts';
export { parseTaskSuggestions, type TaskSuggestion } from '../../../src/lib/pulseActions.ts';

/**
 * Cheap gate before the extraction call: the founder said something that sounds
 * like a decision, belief, plan or commitment ("we decided", "I'll ship by
 * Friday"). Pure questions, including strategy questions, never pay for an
 * extra model call: there is nothing of theirs to remember yet.
 */
export function worthRemembering(message: string): boolean {
  if (message.trim().length < 12) return false;
  // First-person statements and deadlines, not questions about a topic.
  return /\b(i|we)(?:'ll|'ve| will| have| decided| chose| are going to| plan to| think| believe| assume| expect| want to| launched| signed| raised| hired| found| learned)\b|\b(by|before|until|next) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|quarter|\d)/i.test(message)
    // Statements of what the business is: how Pulse learns it when no tool has.
    || /\b(?:i'?m|i am|we'?re|we are) (?:building|making|creating|developing|working on|launching|starting)\b|\bour (?:customers?|users?|clients?|buyers?|audience|market|product|app|platform|service|startup|company|business) (?:are|is|will be)\b|\bmy (?:startup|idea|business|company|product|app|project) (?:is|does|helps|lets)\b|\bwe (?:sell|help|serve|offer|charge|make|build)\b/i.test(message);
}

export const MEMORY_EXTRACTION_PROMPT =
  'From the conversation, extract at most 2 things worth remembering long-term about the founder\'s business. ' +
  'Only include what the USER stated, decided, believes or committed to (or explicitly agreed to after Pulse suggested it). Never include Pulse\'s own advice the user did not accept, generic facts, or anything already in saved memory. ' +
  'kind: "decision" (a choice made), "hypothesis" (a belief not yet proven), "commitment" (something they will do), "fact" (a stable fact about the business). ' +
  'text: one short sentence from the founder\'s point of view, max 200 characters, no quotes, e.g. "Target independent dental clinics first". ' +
  'dueOn: only for commitments with a stated deadline, as YYYY-MM-DD resolved against asOf; otherwise null. ' +
  'When the user describes what their business or product is and who it serves, and saved memory has no such description, suggest it as a "fact" with topic "idea", written as one plain sentence, e.g. "A booking app for independent dental clinics". ' +
  'When the user reports the result of something they did (what happened, how many, what they learned), suggest it as a "fact" for what happened, with their numbers, or a "hypothesis" for what they now believe, in their words; never upgrade a result into proof it does not give. ' +
  'topic: what a decision, hypothesis or fact is about, one of "idea" (what the business is and for whom), "target_customer", "problem", "positioning", "offer", "product_scope", "channel", "pricing", "goal", or null when none fits; always null for commitments. ' +
  'Separately, list at most 2 tasks: concrete next actions that Pulse proposed in its latest answer, or that the user said they will do, as short imperative sentences (max 120 characters) a founder could put on a task list, e.g. "Interview five dental clinic owners". ' +
  'A task needs a clear, doable action; never vague advice ("think about pricing"), questions, or anything already done. dueOn as YYYY-MM-DD when a deadline was stated, else null. ' +
  'Return JSON only: {"memories":[{"kind":"decision","text":"...","dueOn":null,"topic":"target_customer"}],"tasks":[{"title":"...","dueOn":null}]}. Return empty arrays when nothing qualifies, which is the usual case for memories.';

/** For a founder whose business Pulse does not know yet (no idea summary, ICP or saved description). */
export const COLD_START_RULE =
  'Nothing saved yet says what this founder is building or for whom. Answer their message fully first, without inventing details about their business. ' +
  'Then, only when knowing the business would change the advice, end with one short question about what they are building and who it is for. Ask at most one question; never a questionnaire, and never instead of answering.';

export const MEMORY_RULE =
  'Saved memory (memory.items) is the project\'s decision history: decisions, hypotheses, commitments and facts. Each item has a source: "pulse", "onboarding" or "founder" items are the founder\'s own words; ' +
  'items from a tool (icp_builder, pmf_lab, demo_studio, mvp_builder, gtm_strategist, traction_engine) were recorded when the founder saved that result. evidence says how far it is proven: ' +
  '"assumption" is untested, "founder_reported" is what the founder logged, "verified" was measured by the platform. Use it: refer to it naturally ("You decided to…", "Your ICP targets…"), keep advice consistent with it, ' +
  'and if new evidence or their latest message contradicts an item, say so plainly and suggest updating it. Hypotheses and assumptions are unproven until evidence supports them. ' +
  'memory.pendingReview lists entries where a tool result disagrees with the founder\'s own call; mention it when relevant and ask which one stands, never pick for them. ' +
  'memory.assumptions are tool-recorded assumptions scoped to the selected project, or to the account if none is selected. Never claim to remember anything that is not in memory or this conversation.';

/** The follow-up question for a commitment that came due. */
export function commitmentFollowUpRule(commitment: { text: string; dueOn: string | null }): string {
  return `A commitment the founder saved is due${commitment.dueOn ? ` (${commitment.dueOn})` : ''}: "${commitment.text}". ` +
    'Open your answer with one short sentence asking whether it happened and what they learned, then answer their message. Do not repeat the question later in the answer.';
}
