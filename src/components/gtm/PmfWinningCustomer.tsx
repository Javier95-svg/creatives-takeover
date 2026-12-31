import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { segmentText, type WinningCustomer } from '@/lib/pmfHandover';
import type { PmfSetup } from '../../../supabase/functions/_shared/pmf-claims';

/** The plan starts from the customer the interviews point to, in one click. */
export function PmfWinningCustomer({ customer, setup, contextId, used, onUse }: { customer: WinningCustomer; setup: PmfSetup; contextId: string; used: boolean; onUse: () => void }) {
  return (
    <section aria-labelledby="gtm-pmf-heading" className="space-y-4 rounded-xl border border-primary/40 bg-card p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 id="gtm-pmf-heading" className="font-semibold text-foreground">Your interviews point to {segmentText(customer, setup)}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Based on {customer.people} {customer.people === 1 ? 'person' : 'people'} in PMF Lab. {['build', 'narrow'].includes(customer.verdict) ? (customer.firm ? '' : 'The verdict is still provisional.') : 'The problem is real for them, but the verdict is not Build yet.'}
          </p>
        </div>
        {used ? <p role="status" className="flex min-h-10 shrink-0 items-center gap-2 text-sm font-medium"><CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />Added to your answers</p>
          : <Button type="button" className="shrink-0" onClick={onUse}>Use this customer</Button>}
      </div>
      {customer.quotes.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Their words, for your messages</p>
          <ul className="space-y-1.5">{customer.quotes.map((quote) => <li key={quote} className="break-words">“{quote}”</li>)}</ul>
          <p className="text-sm text-muted-foreground">Quotes stay on this page. Your plan gets the customer segment, problem and participant count.</p>
        </div>
      )}
      <Link to={`/pmf-lab?context=${contextId}`} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4">See the evidence</Link>
    </section>
  );
}
