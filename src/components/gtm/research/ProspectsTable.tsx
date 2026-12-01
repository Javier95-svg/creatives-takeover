import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Lock, Mail, Phone, Search, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { captureEvent } from '@/lib/analytics';
import { exportLeadFrom, leadQuality, prospectsToCsv, readyToSendCsv } from '@/lib/gtmResearch';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ProspectRow } from '@/hooks/useGtmResearch';
import { cn } from '@/lib/utils';
import { availableText, FitBadge, TIER_TEXT } from './ProspectSheet';

const STATUS_TEXT: Record<ProspectRow['status'], string> = { new: 'New', shortlisted: 'Shortlisted', dismissed: 'Dismissed', in_pipeline: 'In pipeline', contacted: 'Contacted' };

/** The strongest confirmed reason, for the table's "Why it fits" column. */
export function topReason(prospect: ProspectRow): string {
  const met = prospect.criteria.filter((item) => item.verdict === 'met');
  if (!met.length) return prospect.blocked ? 'Their site blocks automated reading' : 'Not confirmed on their site';
  return `${met[0].criterion}${met.length > 1 ? ` · +${met.length - 1} more` : ''}`;
}

/** The best email and phone when the plan includes this lead; otherwise a lock with what's waiting. */
function ContactCell({ prospect }: { prospect: ProspectRow }) {
  const stop = (event: React.MouseEvent) => event.stopPropagation();
  if (!prospect.contact_unlocked) {
    const waiting = availableText(prospect.contact_available);
    return (
      <a href="/pricing" onClick={(event) => { stop(event); captureEvent('gtm_contact_upgrade_clicked', { where: 'table' }); }}
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground" title="Emails and phone numbers are on Rising and Pro">
        <Lock className="h-3 w-3 text-primary" aria-hidden="true" />{waiting ?? 'Contact'} · Rising
      </a>
    );
  }
  const email = prospect.contact?.email ?? prospect.contact_details?.emails[0]?.value ?? null;
  const phone = prospect.contact_details?.phones[0]?.value ?? null;
  const person = prospect.contact?.full_name ?? (prospect.people[0] ? `${prospect.people[0].firstName} ${prospect.people[0].lastName}` : null);
  if (!email && !phone) return <span className="text-xs text-muted-foreground">{person ?? 'Not published'}</span>;
  return (
    <span className="block space-y-0.5 text-xs">
      {person ? <span className="block truncate font-medium text-foreground">{person}</span> : null}
      {email ? <a href={`mailto:${email}`} onClick={stop} className="flex items-center gap-1.5 truncate text-foreground underline-offset-4 hover:underline"><Mail className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate">{email}</span></a> : null}
      {phone ? <a href={`tel:${phone}`} onClick={stop} className="flex items-center gap-1.5 text-foreground underline-offset-4 hover:underline"><Phone className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />{phone}</a> : null}
    </span>
  );
}

/** The founder's already-contacted list: hidden until the server has it. */
export interface ContactedListControls {
  available: boolean;
  count: number;
  onImport: (text: string) => Promise<{ domains: number; emails: number; marked: number }>;
  onClear: () => Promise<void>;
}

/** Upload an export of people and companies already contacted, so research never proposes them again. */
function ContactedListButton({ list }: { list: ContactedListControls }) {
  const input = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  if (!list.available) return null;
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5_000_000) { toast.error('That file is over 5 MB. Export only the email and website columns.'); return; }
    setWorking(true);
    try {
      const result = await list.onImport(await file.text());
      toast.success(result.domains || result.emails
        ? `Added ${result.domains} ${result.domains === 1 ? 'organisation' : 'organisations'} and ${result.emails} ${result.emails === 1 ? 'address' : 'addresses'}. Research won't propose them again${result.marked ? `, and ${result.marked} ${result.marked === 1 ? 'lead is' : 'leads are'} now marked contacted` : ''}.`
        : 'No email addresses or websites found in that file.');
    } catch {
      toast.error('Could not add that list. Nothing was changed.');
    } finally {
      setWorking(false);
      if (input.current) input.current.value = '';
    }
  };
  const clear = async () => {
    if (!window.confirm(`Remove all ${list.count} entries from your already-contacted list?`)) return;
    try { await list.onClear(); toast.success('Your already-contacted list is empty.'); } catch { toast.error('Could not clear the list.'); }
  };
  return (
    <>
      <input ref={input} type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(event) => void upload(event.target.files?.[0])} />
      <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" disabled={working} title="Upload a CSV of people and companies you have already contacted (for example an Instantly or CRM export). Research won't propose them again."
        onClick={() => input.current?.click()}>
        <Upload className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Already contacted{list.count ? ` (${list.count.toLocaleString()})` : ''}
      </Button>
      {list.count ? <Button type="button" variant="ghost" size="sm" className="w-full sm:w-auto" onClick={() => void clear()}>Clear list</Button> : null}
    </>
  );
}

export function ProspectsTable({ prospects, onOpen, contactedList }: { prospects: readonly ProspectRow[]; onOpen: (prospect: ProspectRow) => void; contactedList?: ContactedListControls }) {
  const [query, setQuery] = useState('');
  const [tier, setTier] = useState<'all' | 'A' | 'B' | 'C'>('all');
  const [status, setStatus] = useState<'active' | ProspectRow['status'] | 'all'>('active');
  const [showPossible, setShowPossible] = useState(false);

  const visible = useMemo(() => prospects.filter((prospect) => {
    if (tier !== 'all' ? prospect.fit_tier !== tier : prospect.fit_tier === 'C' && !showPossible) return false;
    if (status === 'active' ? prospect.status === 'dismissed' : status !== 'all' && prospect.status !== status) return false;
    const text = `${prospect.name} ${prospect.domain} ${prospect.location ?? ''} ${prospect.description ?? ''}`.toLowerCase();
    return !query.trim() || text.includes(query.trim().toLowerCase());
  }), [prospects, query, tier, status, showPossible]);
  const possibleCount = prospects.filter((prospect) => prospect.fit_tier === 'C' && prospect.status !== 'dismissed').length;

  const leads = useMemo(() => visible.map((prospect) => exportLeadFrom(prospect, STATUS_TEXT[prospect.status])), [visible]);
  const readyCount = leads.filter((lead) => lead.contactStatus === 'ready').length;
  // How usable the whole list is, measured the way the 2026-11-30 audit did; sent once per list state.
  const quality = useMemo(() => leadQuality(prospects.filter((prospect) => prospect.fit_tier !== 'C' && prospect.status !== 'dismissed')
    .map((prospect) => exportLeadFrom(prospect, STATUS_TEXT[prospect.status]))), [prospects]);
  const qualityKey = `${prospects[0]?.run_id ?? ''}:${quality.total}:${quality.named}:${quality.ready}`;
  const sentQuality = useRef('');
  useEffect(() => {
    if (!quality.total || sentQuality.current === qualityKey) return;
    sentQuality.current = qualityKey;
    captureEvent('gtm_lead_quality', { ...quality, namedShare: Math.round((quality.named / quality.total) * 100), readyShare: Math.round((quality.ready / quality.total) * 100) });
  }, [quality, qualityKey]);
  const download = (csv: string, filename: string) => {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.click();
    URL.revokeObjectURL(url);
  };
  // Every organisation, or only named people with a deliverable email (Instantly and Clay columns).
  const exportCsv = (kind: 'companies' | 'ready') => {
    download(kind === 'ready' ? readyToSendCsv(leads) : prospectsToCsv(leads), kind === 'ready' ? 'ready-to-send.csv' : 'customer-research.csv');
    captureEvent('gtm_prospects_exported', { count: kind === 'ready' ? readyCount : leads.length, kind, ready: readyCount });
  };

  return (
    <section aria-label="Companies found" className="rounded-2xl border border-border/60 bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 p-4">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search companies" aria-label="Search companies" className="pl-9" />
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <Select value={tier} onValueChange={(value) => setTier(value as typeof tier)}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-36 sm:flex-none" aria-label="Filter by fit"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All fits</SelectItem>
            <SelectItem value="A">{TIER_TEXT.A}</SelectItem>
            <SelectItem value="B">{TIER_TEXT.B}</SelectItem>
            <SelectItem value="C">{TIER_TEXT.C}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-36 sm:flex-none" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="shortlisted">Shortlisted</SelectItem>
            <SelectItem value="in_pipeline">In pipeline</SelectItem>
            <SelectItem value="contacted">Contacted</SelectItem>
            <SelectItem value="dismissed">Dismissed</SelectItem>
            <SelectItem value="all">All</SelectItem>
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" disabled={!visible.length}><Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Export CSV</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuItem onSelect={() => exportCsv('companies')} className="flex-col items-start gap-0.5">
              <span className="font-medium">All companies ({leads.length})</span>
              <span className="text-xs text-muted-foreground">One row each, with whoever is named so far</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportCsv('ready')} disabled={!readyCount} className="flex-col items-start gap-0.5">
              <span className="font-medium">Ready to send ({readyCount})</span>
              <span className="text-xs text-muted-foreground">{readyCount ? 'Named people with a deliverable email, for Instantly or Clay' : 'Use "Find the right person" to get named contacts first'}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {contactedList ? <ContactedListButton list={contactedList} /> : null}
        </div>
      </div>
      {quality.total ? (
        <p className="border-b border-border/60 px-4 py-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{quality.named} of {quality.total}</span> with a named person ·{' '}
          <span className="font-medium text-foreground">{quality.ready}</span> ready to send
          {quality.total - quality.named ? ` · ${quality.total - quality.named} still need a contact` : ''}
        </p>
      ) : null}

      {visible.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b border-border/60">
                <th scope="col" className="px-4 py-3 font-medium">Company</th>
                <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">Why it fits</th>
                <th scope="col" className="px-4 py-3 font-medium">Fit</th>
                <th scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">Contact</th>
                <th scope="col" className="hidden px-4 py-3 font-medium lg:table-cell">Location</th>
                <th scope="col" className="hidden px-4 py-3 font-medium xl:table-cell">Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((prospect) => (
                <tr key={prospect.id} className="cursor-pointer border-b border-border/40 last:border-0 hover:bg-muted/40" onClick={() => onOpen(prospect)}>
                  <td className="px-4 py-3">
                    <button type="button" className="text-left" onClick={(event) => { event.stopPropagation(); onOpen(prospect); }}>
                      <span className="block font-medium text-foreground">{prospect.name}</span>
                      <span className="block text-xs text-muted-foreground">{prospect.domain}</span>
                      {prospect.contact ? <span className="block text-xs text-foreground">{prospect.contact.full_name}{prospect.contact.role ? ` · ${prospect.contact.role}` : ''}</span> : null}
                    </button>
                    <div className="mt-1 sm:hidden"><ContactCell prospect={prospect} /></div>
                  </td>
                  <td className="hidden max-w-xs px-4 py-3 text-muted-foreground md:table-cell">{topReason(prospect)}</td>
                  <td className="px-4 py-3"><FitBadge tier={prospect.fit_tier} /></td>
                  <td className="hidden max-w-[16rem] px-4 py-3 sm:table-cell"><ContactCell prospect={prospect} /></td>
                  <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{prospect.location ?? '—'}</td>
                  <td className={cn('hidden px-4 py-3 xl:table-cell', prospect.status === 'new' ? 'text-muted-foreground' : 'text-foreground')}>{STATUS_TEXT[prospect.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="p-6 text-center text-sm text-muted-foreground">No companies match these filters.</p>}

      {tier === 'all' && possibleCount ? (
        <div className="border-t border-border/60 p-3 text-center">
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowPossible((show) => !show)}>
            {showPossible ? 'Hide possible fits' : `Show ${possibleCount} possible fit${possibleCount === 1 ? '' : 's'} with less evidence`}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
