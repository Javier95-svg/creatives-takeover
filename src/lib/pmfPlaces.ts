/** Asking a place where customers meet: the drafts, and what came of it. Pure, so node tests load it. */
export type AskedFor = 'introduction' | 'question';
export type AskOutcome = 'waiting' | 'introduced' | 'answered' | 'no';
export interface PlaceAsk { id: string; place_name: string; place_url: string; asked_for: AskedFor; outcome: AskOutcome; created_at: string }

export const OUTCOME_LABEL: Record<AskOutcome, string> = { waiting: 'Waiting for an answer', introduced: 'They introduced you', answered: 'They answered', no: 'They said no' };

/** Organisers can be asked for an introduction; a search page has no organiser. */
export const canIntroduce = (type?: string) => type !== 'search';

export function draftAsk(input: { askedFor: AskedFor; place: string; customer: string; topic: string }): string {
  const { askedFor, place, customer, topic } = input;
  if (askedFor === 'introduction') {
    return [
      'Hello,',
      `I am learning how ${customer} deal with ${topic}, and ${place} knows them better than anyone.`,
      'Could you introduce me to one person who has dealt with it recently? I would ask about the last time it happened. It takes 20 minutes and I have nothing to sell.',
      'If it helps, I will send you a short summary of what I learn, without names.',
      'Thank you',
    ].join('\n\n');
  }
  return [
    `A question for ${customer}: when did you last have to deal with ${topic}, and what did you do about it?`,
    'I am trying to understand the problem properly. I have nothing to sell and no link to share.',
    'If you would rather tell me in a 20-minute call, send me a message.',
  ].join('\n\n');
}

export const yesRates = { warm: 30, cold: 10 };
/** How many to invite for the interviews still missing. Our estimate until 100 real invitations measured it. */
export function invitationsNeeded(missing: number, measured?: { warm: number | null; cold: number | null } | null): { warm: number; cold: number; measured: boolean } {
  const rate = (side: 'warm' | 'cold') => Math.max(1, measured?.[side] ?? yesRates[side]);
  return { warm: Math.ceil((missing * 100) / rate('warm')), cold: Math.ceil((missing * 100) / rate('cold')), measured: Boolean(measured?.warm && measured?.cold) };
}
