import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import type { PmfDecision } from '@/hooks/usePmfDecision';
import { getPmfDecisionAction } from '@/lib/pmfDecisionAction';
import { cn } from '@/lib/utils';
import { CLAIM_TITLE, type PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';
import { explainVerdict, verdictWord, type EvidenceItem } from '../../../../supabase/functions/_shared/pmf-findings';
import { CLAIMS, STRENGTH, type ClaimKey, type VerdictResult, type WhatIf } from '../../../../supabase/functions/_shared/pmf-verdict';
import { Card, Finding, Heading, STATE_LABEL } from './shared';

const CHECK: Record<keyof NonNullable<VerdictResult['checks']>, string> = {
  people: 'number of customers', quotes: 'quotes checked against transcripts', sources: 'different places you found people', agreement: 'how much people agree',
};

const headline = (result: VerdictResult) => result.verdict === 'narrow' && result.focus ? `Narrow to ${result.focus}` : verdictWord(result.verdict);

function Claim({ claimKey, statement, disproof, items, result, names }: {
  claimKey: ClaimKey; statement: string; disproof: string; items: EvidenceItem[]; result: VerdictResult; names: Map<string, string>;
}) {
  const [all, setAll] = useState(false);
  const own = items.filter((item) => item.claim === claimKey && item.status === 'accepted').sort((a, b) => STRENGTH[b.strength] - STRENGTH[a.strength]);
  const sides = [own.filter((item) => item.supports), own.filter((item) => !item.supports)];
  const state = result.claims[claimKey].state;
  return (
    <details className="group border-t border-border/70">
      <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
        <span className="flex items-center gap-2 text-foreground"><ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />{CLAIM_TITLE[claimKey]}</span>
        <strong className={cn('pl-6 font-semibold sm:pl-0', state === 'supported' ? 'text-primary' : state === 'rejected' ? 'text-[#8f4a05] dark:text-[#f0a860]' : 'text-muted-foreground')}>{STATE_LABEL[state]}</strong>
      </summary>
      <div className="space-y-5 pb-6 sm:pl-6">
        <p className="text-muted-foreground"><span className="text-foreground">{statement}</span> Proved wrong if: {disproof}</p>
        <div className="grid gap-6 md:grid-cols-2">
          {sides.map((side, index) => (
            <div key={index} className="space-y-4">
              <h4 className="text-sm font-semibold text-foreground">{index ? 'Against' : 'For'} ({side.length})</h4>
              {side.slice(0, all ? undefined : 2).map((item) => <div key={item.id}><Finding item={item} name={names.get(item.interview_id)} />
                <small>{result.decidingFindingIds.includes(item.id) ? 'Used in the verdict' : result.claims[claimKey].findingIds.includes(item.id) ? 'Claim evidence' : 'Outside this decision or too weak'}
                  {item.observation?.event && <> · {item.observation.event} {['paid','declined'].includes(item.observation.event) && [item.observation.currency,item.observation.amount].join(' ')}</>}
                </small></div>)}
              {!side.length && <p className="text-muted-foreground">{index ? own.length ? 'Nothing against it so far. Ask a question that could prove it wrong.' : 'Nothing yet.' : claimKey === 'fit' ? 'Not tested. Show your demo once the first claims hold.' : 'Nobody has said so yet.'}</p>}
            </div>
          ))}
        </div>
        {!all && sides.some((side) => side.length > 2) && <Button type="button" variant="link" className="h-11 px-0" onClick={() => setAll(true)}>Show all {own.length}</Button>}
      </div>
    </details>
  );
}

const whatIfText = (change: WhatIf, several: boolean) => {
  const who = several ? change.group : 'customers';
  return `${change.people} additional ${who} via ${change.source} give strong, quoted evidence ${change.answer === 'yes' ? 'for' : 'against'} ${change.claim} alone`;
};

/** The verdict, why, and what would change it. All of it follows from the saved findings. */
export function Standing({ lab, setup, contextId, icpAnalysisId, onRecordOutcome }: {
  lab: PmfDecision; setup: PmfSetup; contextId: string; icpAnalysisId: string | null; onRecordOutcome: (analysisId: string) => void;
}) {
  const { result, changes } = lab.view;
  const [focusing, setFocusing] = useState(false);
  const names = useMemo(() => new Map(lab.conversations.map((row) => [row.id, row.interviewee_name])), [lab.conversations]);
  const latest = lab.history[0]?.verdict === result.verdict ? lab.history[0] : null;
  const action = result.verdict !== 'none' && latest ? getPmfDecisionAction({
    analysisId: latest.id, decision: result.verdict, firm: result.firm, focus: result.focus, nextExperiment: result.missing[0], validationContextId: contextId, icpAnalysisId,
  }) : null;
  const weakest = result.checks ? (Object.keys(CHECK) as Array<keyof typeof CHECK>).filter((key) => result.checks![key] === result.confidence) : [];
  const status = result.verdict === 'none' ? `${lab.conversations.length} ${lab.conversations.length === 1 ? 'conversation' : 'conversations'}`
    : `${result.firm ? 'Firm' : 'Provisional'} · ${result.confidence![0].toUpperCase()}${result.confidence!.slice(1)} confidence`;
  const groups = [...new Set(changes.map((change) => change.group))];

  return (
    <>
      <Card id="pmf-standing">
        <p className="text-muted-foreground">Where you stand · {status}</p>
        <h2 className="mt-2 break-words font-space-grotesk text-3xl font-semibold tracking-tight text-primary sm:text-4xl">{headline(result)}</h2>
        {setup.payment && <p className="mt-2">Price test · {setup.payment.currency} {setup.payment.amount} minimum · {result.claims.commitment.findingIds.length ? STATE_LABEL[result.claims.commitment.state] : 'Untested'}</p>}
        <p className="mt-3 text-foreground">{explainVerdict(result, setup.customer)}</p>
        {result.confidence && result.confidence !== 'high' && <p className="mt-2 text-sm text-muted-foreground">Confidence is {result.confidence} because of the {weakest.map((key) => CHECK[key]).join(' and the ')}.</p>}
        {(action || (result.verdict === 'narrow' && result.focus)) && (
          <div className="mt-5 flex flex-wrap gap-3">
            {result.verdict === 'narrow' && result.focus && <Button type="button" disabled={focusing} onClick={() => {
              setFocusing(true);
              lab.focusOn(result.focus!).then(() => toast.success(`You are now testing only ${result.focus}. The other conversations stay in your history.`))
                .catch((error) => toast.error(error instanceof Error ? error.message : 'Could not narrow. Try again.')).finally(() => setFocusing(false));
            }}>{focusing && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Test only {result.focus} from now on</Button>}
            {action && (result.verdict === 'stop'
              ? <Button type="button" onClick={() => onRecordOutcome(latest!.id)}>{action.ctaLabel}</Button>
              : <Button asChild variant={result.verdict === 'narrow' ? 'outline' : 'default'}><Link to={action.route}>{action.ctaLabel}<ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></Link></Button>)}
          </div>
        )}
        <div className="mt-6">
          {CLAIMS.map((key) => {
            const claim = lab.claims.find((item) => item.key === key);
            return <Claim key={key} claimKey={key} statement={claim?.statement ?? ''} disproof={claim?.disproof ?? ''} items={lab.eligible} result={result} names={names} />;
          })}
        </div>
      </Card>
      <Card>
        <Heading>{result.verdict === 'none' ? 'What is missing' : 'What could change the verdict'}</Heading>
        {result.missing.length > 0 && <ul className="mt-4 list-disc space-y-2 pl-5 text-foreground">{result.missing.map((item) => <li key={item}>{item}</li>)}</ul>}
        {lab.conversations.length > 0 && changes.length > 0 && (
          <dl className="mt-5 divide-y divide-border/70 border-t border-border/70">
            {changes.slice(0, 4).map((change) => (
              <div key={`${change.group}-${change.claim}-${change.answer}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                <dt className="text-muted-foreground">{whatIfText(change, groups.length > 1)}</dt>
                <dd className="font-semibold text-foreground">{change.verdict === 'narrow' && change.focus ? `Narrow to ${change.focus}` : verdictWord(change.verdict)} {change.firm ? '(firm)' : '(provisional)'}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>
    </>
  );
}
