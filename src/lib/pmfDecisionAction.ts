/** Where a verdict sends the founder next. One place, used by the page and the daily task. */
export type PmfVerdictWord = 'build' | 'narrow' | 'pivot' | 'stop';

export interface PmfDecisionActionInput {
  analysisId: string;
  decision: PmfVerdictWord;
  /** Enough stable, quoted evidence. Otherwise the verdict is provisional. */
  firm: boolean;
  /** The customer group for Narrow, the other problem for some Pivots. */
  focus?: string | null;
  nextExperiment?: string | null;
  validationContextId?: string | null;
  icpAnalysisId?: string | null;
}

export interface PmfDecisionAction {
  title: string;
  description: string;
  route: string;
  ctaLabel: string;
  destination: 'mvp_builder' | 'pmf_discovery';
}

const clampText = (value: string, maxLength: number) => {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
};

export function getPmfDecisionAction(input: PmfDecisionActionInput): PmfDecisionAction {
  const context = input.validationContextId ? `&context=${encodeURIComponent(input.validationContextId)}` : '';
  const id = encodeURIComponent(input.analysisId);
  const next = input.nextExperiment ? clampText(input.nextExperiment, 180) : '';

  if (input.decision === 'build') {
    return {
      title: input.firm ? 'Plan your first version' : 'Plan a provisional first version',
      description: input.firm
        ? 'Your customer evidence supports building. Keep the first version to what people told you is missing today.'
        : `The evidence supports building, but it is still provisional. ${next || 'Keep talking to customers while you plan.'}`,
      route: `/mvp-builder?source=${input.firm ? 'pmf-decision' : 'provisional-pmf'}&pmf=${id}${context}`,
      ctaLabel: input.firm ? 'Plan my first version' : 'Plan a provisional version',
      destination: 'mvp_builder',
    };
  }
  if (input.decision === 'stop') {
    return {
      title: 'Record what you learned and choose what to test next',
      description: next || 'Most target customers do not have this problem, or do not act on it. Write down why before you start something else.',
      route: `/pmf-lab?outcome=${id}${context}`,
      ctaLabel: 'Record what I learned',
      destination: 'pmf_discovery',
    };
  }
  const narrow = input.decision === 'narrow';
  return {
    title: narrow ? `Narrow your customer${input.focus ? ` to ${clampText(input.focus, 60)}` : ''}` : 'Change the problem or the customer you test',
    description: next || (narrow ? 'The evidence is strong for one group. Update your ICP and keep testing with that group.' : 'The evidence points somewhere else. Update your ICP before you talk to more people.'),
    route: input.icpAnalysisId ? `/icp/draft/${encodeURIComponent(input.icpAnalysisId)}?decision=${input.decision}${context}` : `/icp-builder?decision=${input.decision}${context}`,
    ctaLabel: narrow ? 'Update my ICP' : 'Change my ICP',
    destination: 'pmf_discovery',
  };
}
