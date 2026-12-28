import { lazy, Suspense, useState } from 'react';
import { Flag } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { reportMailto, type ReportedPage } from '@/lib/trust';

const ReportDialog = lazy(() => import('@/components/launchpad/ReportDialog').then((module) => ({ default: module.ReportDialog })));

/** A quiet way to report a public page. Without an account it opens an email instead. */
export function ReportLink({ page, noun, className = 'text-muted-foreground' }: { page: ReportedPage; noun: string; className?: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const style = `inline-flex min-h-9 items-center gap-1.5 text-xs underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`;
  const label = <><Flag className="h-3.5 w-3.5" aria-hidden="true" />Report this {noun}</>;

  if (!user) return <a className={style} href={reportMailto(window.location.href)}>{label}</a>;
  return <>
    <button type="button" className={style} onClick={() => setOpen(true)}>{label}</button>
    {open && <Suspense fallback={null}><ReportDialog target={{ page, noun }} onClose={() => setOpen(false)} /></Suspense>}
  </>;
}
