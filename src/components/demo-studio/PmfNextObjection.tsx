import { Link } from 'react-router-dom';
import { usePmfHandover } from '@/hooks/usePmfHandover';
import { nextObjection } from '@/lib/pmfHandover';

/** What the next version of the demo has to answer, from real interviews. Hidden until someone objected. */
export function PmfNextObjection({ contextId, projectId, editTo }: { contextId: string | null | undefined; projectId: string | null | undefined; editTo: string | null }) {
  const evidence = usePmfHandover({ contextId, projectId, enabled: Boolean(contextId || projectId) });
  const objection = evidence ? nextObjection(evidence) : null;
  if (!evidence || !objection) return null;
  return (
    <section aria-labelledby="demo-objection-heading" className="space-y-3 rounded-xl border border-border/60 bg-card p-4 sm:p-5">
      <h2 id="demo-objection-heading" className="text-base font-semibold text-foreground">Answer this in your demo next</h2>
      <p className="text-foreground">{objection.advice}</p>
      <p className="text-sm text-muted-foreground">{objection.people} {objection.people === 1 ? 'person' : 'people'} you interviewed told you:</p>
      <ul className="space-y-1.5">{objection.heard.map((item) => <li key={item.text} className="break-words">{item.quoted ? `“${item.text}”` : item.text}</li>)}</ul>
      <p className="flex flex-wrap gap-x-6">
        {editTo && <Link to={editTo} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">Change the demo</Link>}
        <Link to={`/pmf-lab?context=${evidence.contextId}`} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">See the evidence</Link>
      </p>
    </section>
  );
}
