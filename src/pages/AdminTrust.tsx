import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, Search } from 'lucide-react';
import { toast } from 'sonner';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import SEO from '@/components/SEO';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useWorkspaceFrame } from '@/contexts/WorkspaceFrameContext';
import {
  actOnTrust, APPEAL_EMAIL, findTrustAccounts, getTrustAccount, listTrustFlags,
  type Restriction, type TrustAccount, type TrustAction, type TrustFlag,
} from '@/lib/trust';

type Tab = 'open' | 'closed' | 'accounts';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'open', label: 'Open reports' },
  { value: 'closed', label: 'Closed' },
  { value: 'accounts', label: 'Accounts' },
];

interface Decision {
  action: TrustAction; title: string; effect: string; confirm: string;
  userId?: string | null; flagId?: string; value?: string; askDays?: boolean; danger?: boolean;
}

const LEVEL = { new: 'New', member: 'Member', trusted: 'Trusted' } as const;
const RESTRICTION: Record<NonNullable<Restriction>, string> = { limited: 'Limited', suspended: 'Suspended', banned: 'Banned' };
const LABEL = { internal: 'Internal', abusive: 'Abusive' } as const;
const ACTION: Record<string, string> = {
  note: 'Note', dismiss: 'Report dismissed', uphold: 'Report upheld', hide: 'Content hidden', restore: 'Content restored', warn: 'Warned',
  limit: 'Limited', suspend: 'Suspended', ban: 'Banned', lift: 'Restriction lifted', set_level: 'Level changed', set_label: 'Label changed',
};
const ACTIVITY: Array<[string, string]> = [
  ['profile_posts', 'Profile posts'], ['rooms_posts', 'Rooms posts'], ['comments', 'Comments'], ['conversations_started', 'Conversations started'],
  ['messages_sent', 'Messages sent'], ['connections_sent', 'Connection requests sent'], ['connections_accepted', 'Of those, accepted'],
  ['connections_declined', 'Of those, declined'], ['public_demos', 'Public demos'], ['launch_pages', 'Launch pages'],
  ['reports_against', 'Reports received'], ['reports_upheld', 'Of those, upheld'], ['reports_made', 'Reports sent'],
];
const HIDEABLE = ['post', 'comment', 'cofounder_listing', 'profile_post', 'demo', 'launch', 'shared'];
const words = (value: string) => { const text = value.replace(/_/g, ' '); return text.charAt(0).toUpperCase() + text.slice(1); };
const day = (value: string | null) => value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';
const errorText = (error: unknown) => (error as { message?: string })?.message || 'Something went wrong. Please try again.';

function State({ query, empty, children }: { query: { isPending: boolean; isError: boolean; refetch: () => unknown }; empty: string | null; children: ReactNode }) {
  if (query.isPending) return <p role="status" className="text-sm text-muted-foreground">Loading...</p>;
  if (query.isError) return <p role="alert" className="text-sm text-destructive">Could not load this. <button className="underline" onClick={() => void query.refetch()}>Retry</button></p>;
  if (empty) return <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{empty}</p>;
  return <>{children}</>;
}

/**
 * One queue for every report, and one view per account. The rules and the
 * permission check are in the database (20261229110000_trust_system.sql);
 * private work is deliberately not shown here.
 */
export default function AdminTrust() {
  const inWorkspace = useWorkspaceFrame();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('open');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);

  return <>
    <SEO title="Trust and reports | Admin" description="Review reports and accounts." url="/admin/trust" noindex />
    <div className="min-h-screen bg-background">
      {!inWorkspace && <Navigation />}
      <main className="container mx-auto px-4 pt-header-offset nav-offset-roomy pb-16">
        <header className="mb-8">
          <h1 className="text-headline-lg font-semibold">Trust and reports</h1>
          <p className="mt-2 text-body text-muted-foreground">Every report arrives here. Software can hide one item while it waits. Only you can restrict an account, and you can lift any restriction.</p>
        </header>

        {accountId ? <AccountView id={accountId} onBack={() => setAccountId(null)} onDecide={setDecision} /> : <>
          <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="View">
            {TABS.map((entry) => <Button key={entry.value} size="sm" variant={tab === entry.value ? 'default' : 'outline'} aria-pressed={tab === entry.value} onClick={() => setTab(entry.value)}>{entry.label}</Button>)}
          </div>
          {tab === 'accounts' ? <AccountSearch onOpen={setAccountId} /> : <Queue status={tab} onOpen={setAccountId} onDecide={setDecision} />}
        </>}
      </main>
      {!inWorkspace && <Footer />}
    </div>
    {decision && <DecisionDialog decision={decision} onClose={() => setDecision(null)} onDone={() => {
      setDecision(null);
      void queryClient.invalidateQueries({ queryKey: ['trust'] });
    }} />}
  </>;
}

function Queue({ status, onOpen, onDecide }: { status: 'open' | 'closed'; onOpen: (id: string) => void; onDecide: (decision: Decision) => void }) {
  const flags = useQuery({ queryKey: ['trust', 'flags', status], queryFn: () => listTrustFlags(status) });
  const rows = flags.data ?? [];
  return <State query={flags} empty={rows.length ? null : status === 'open' ? 'Nothing to review.' : 'No closed reports yet.'}>
    <div className="space-y-4">{rows.map((flag) => <FlagCard key={flag.id} flag={flag} onOpen={onOpen} onDecide={onDecide} />)}</div>
  </State>;
}

function FlagCard({ flag, onOpen, onDecide }: { flag: TrustFlag; onOpen: (id: string) => void; onDecide: (decision: Decision) => void }) {
  const name = flag.subject_name || flag.subject_username || 'Unknown account';
  const thing = words(flag.target_type).toLowerCase();
  const base = { flagId: flag.id, userId: flag.subject_user_id };
  return <Card>
    <CardHeader>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="break-words text-lg">{words(flag.category)}: {thing} by {name}</CardTitle>
          <CardDescription>Reported {day(flag.created_at)} by {flag.reporter_name || 'a member'} ({LEVEL[flag.reporter_level]}){flag.open_reports > 1 ? ` · ${flag.open_reports} open reports about it` : ''}</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          {flag.severity === 3 && <Badge variant="destructive">Urgent</Badge>}
          {flag.hidden && <Badge variant="secondary">Hidden</Badge>}
          {flag.subject_restriction && <Badge variant="outline">{RESTRICTION[flag.subject_restriction]}</Badge>}
          {flag.status !== 'open' && <Badge variant="outline">{flag.status === 'dismissed' ? 'Dismissed' : 'Upheld'} {day(flag.resolved_at)}</Badge>}
        </div>
      </div>
    </CardHeader>
    <CardContent className="space-y-4">
      {(flag.snapshot.title || flag.snapshot.text) && <blockquote className="border-l-2 border-border pl-4 text-sm">
        {flag.snapshot.title && <p className="font-medium">{flag.snapshot.title}</p>}
        {flag.snapshot.text && <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{flag.snapshot.text}</p>}
      </blockquote>}
      {!!flag.snapshot.around?.length && <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Messages just before and after</summary>
        <ul className="mt-2 space-y-1">{flag.snapshot.around.map((message, index) => <li key={index} className="break-words"><span className="text-muted-foreground">{message.from_reported ? name : 'Other person'}:</span> {message.text}</li>)}</ul>
      </details>}
      <p className="text-sm text-muted-foreground">{flag.details ? <>Reporter’s note: <span className="text-foreground">{flag.details}</span></> : 'The reporter left no note.'}</p>
      <div className="flex flex-wrap gap-2">
        {flag.status === 'open' && <>
          <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'dismiss', title: 'Dismiss this report', effect: 'Closes the report. If the item was hidden automatically, it becomes visible again. Nobody is notified.', confirm: 'Dismiss' })}>Dismiss</Button>
          <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'uphold', title: 'Uphold without a restriction', effect: 'Records that the report was right and closes it. The account goes back to New limits for 90 days. Nobody is notified.', confirm: 'Uphold' })}>Uphold</Button>
          {HIDEABLE.includes(flag.target_type) && <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'hide', title: `${flag.hidden ? 'Keep this ' : 'Hide this '}${thing}${flag.hidden ? ' hidden' : ''}`, effect: 'Only its author and you can see it. The author gets your reason and how to appeal.', confirm: flag.hidden ? 'Keep hidden' : 'Hide' })}>{flag.hidden ? 'Keep hidden' : 'Hide'}</Button>}
          {flag.subject_user_id && <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'warn', title: `Warn ${name}`, effect: 'They get your reason as a notification. Nothing else changes.', confirm: 'Send warning' })}>Warn</Button>}
        </>}
        {flag.status !== 'open' && flag.hidden && <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'restore', title: `Restore this ${thing}`, effect: 'Everyone can see it again and the author is told.', confirm: 'Restore' })}>Restore</Button>}
        {flag.subject_user_id && <Button size="sm" onClick={() => onOpen(flag.subject_user_id!)}>Open account</Button>}
        {flag.target_path && <Button size="sm" variant="ghost" asChild><a href={flag.target_path} target="_blank" rel="noopener noreferrer">View page<ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" /></a></Button>}
      </div>
    </CardContent>
  </Card>;
}

function AccountSearch({ onOpen }: { onOpen: (id: string) => void }) {
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const accounts = useQuery({ queryKey: ['trust', 'accounts', term], queryFn: () => findTrustAccounts(term) });
  const rows = accounts.data ?? [];
  return <>
    <form className="mb-5 flex gap-2" onSubmit={(event) => { event.preventDefault(); setTerm(text.trim()); }}>
      <Input aria-label="Search accounts by name, username or email" placeholder="Name, username or email" value={text} onChange={(event) => setText(event.target.value)} />
      <Button type="submit"><Search className="mr-2 h-4 w-4" aria-hidden="true" />Search</Button>
    </form>
    <h2 className="mb-3 text-sm font-semibold">{term ? `Results for “${term}”` : 'Restricted accounts'}</h2>
    <State query={accounts} empty={rows.length ? null : term ? 'No account matches. Use at least two characters.' : 'No restricted accounts.'}>
      <ul className="divide-y rounded-lg border">{rows.map((row) => <li key={row.id}>
        <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onOpen(row.id)}>
          <span className="min-w-0"><span className="block font-medium">{row.full_name || row.username || 'No name'}</span><span className="block break-all text-sm text-muted-foreground">{row.email} · joined {day(row.created_at)}</span></span>
          <span className="flex gap-2"><Badge variant="outline">{LEVEL[row.level]}</Badge>{row.restriction && <Badge variant="destructive">{RESTRICTION[row.restriction]}</Badge>}</span>
        </button>
      </li>)}</ul>
    </State>
  </>;
}

function AccountView({ id, onBack, onDecide }: { id: string; onBack: () => void; onDecide: (decision: Decision) => void }) {
  const query = useQuery({ queryKey: ['trust', 'account', id], queryFn: () => getTrustAccount(id) });
  const account = query.data;
  return <>
    <Button variant="ghost" size="sm" className="mb-4 -ml-2" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />Back</Button>
    <State query={query} empty={account ? null : 'This account no longer exists.'}>{account && <AccountDetail account={account} onDecide={onDecide} />}</State>
  </>;
}

/** Suspended and banned members cannot open the bell, so the reason goes by email. */
function noticeMailto(account: TrustAccount) {
  const until = account.restricted_until ? ` until ${day(account.restricted_until)}` : '';
  const body = `Hello ${account.full_name || ''},\n\nYour Creatives Takeover account is suspended${until}.\n\nReason: ${account.restriction_reason ?? ''}\n\nIf you think this is a mistake, reply to this email. We answer appeals within 7 days.\n\nThe Creatives Takeover team\n${APPEAL_EMAIL}`;
  return `mailto:${account.email ?? ''}?subject=${encodeURIComponent('Your Creatives Takeover account')}&body=${encodeURIComponent(body)}`;
}

function AccountDetail({ account, onDecide }: { account: TrustAccount; onDecide: (decision: Decision) => void }) {
  const name = account.full_name || account.username || 'this account';
  const base = { userId: account.id };
  const facts: Array<[string, string]> = [
    ['Email', `${account.email ?? 'None'}${account.email_confirmed ? '' : ' (not confirmed)'}`],
    ['Signs in with', words(account.provider)],
    ['Account type', words(account.user_type || 'Not chosen')],
    ['Joined', day(account.created_at)],
    ['Last sign-in', day(account.last_sign_in_at)],
    ['Visits', account.came_back ? 'Came back after the first day' : 'One visit so far, which is normal'],
    ['Level', `${LEVEL[account.level]}${account.level_source === 'admin' ? ' (set by you)' : ''}`],
  ];
  return <div className="space-y-6">
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><CardTitle className="break-words">{account.full_name || 'No name'}</CardTitle>
            <CardDescription>{account.username ? <a className="underline underline-offset-4" href={`/profile/${encodeURIComponent(account.username)}`} target="_blank" rel="noopener noreferrer">@{account.username}</a> : 'No username'}</CardDescription></div>
          <div className="flex flex-wrap gap-2">
            {account.is_admin && <Badge>Admin</Badge>}
            {account.label && <Badge variant="secondary">{LABEL[account.label]}</Badge>}
            {account.restriction && <Badge variant="destructive">{RESTRICTION[account.restriction]}</Badge>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {account.restriction && <div className="rounded-lg border border-destructive/40 p-4 text-sm">
          <p><strong>{RESTRICTION[account.restriction]}</strong>{account.restricted_until ? ` until ${day(account.restricted_until)}` : ', with no end date'}. Reason: {account.restriction_reason || 'none written'}</p>
          {account.restriction !== 'limited' && <a className="mt-2 inline-block underline underline-offset-4" href={noticeMailto(account)}>Write the email that tells them why</a>}
        </div>}
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">{facts.map(([label, value]) => <div key={label} className="flex justify-between gap-4 border-b border-border/60 pb-2"><dt className="text-muted-foreground">{label}</dt><dd className="break-all text-right">{value}</dd></div>)}</dl>

        {account.is_admin ? <p className="text-sm text-muted-foreground">An admin account cannot be restricted.</p> : <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'note', title: 'Add a private note', effect: 'Only admins see it, in the history below.', confirm: 'Save note' })}>Add note</Button>
          <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'warn', title: `Warn ${name}`, effect: 'They get your reason as a notification. Nothing else changes.', confirm: 'Send warning' })}>Warn</Button>
          {account.restriction ? <Button size="sm" onClick={() => onDecide({ ...base, action: 'lift', title: `Lift the restriction on ${name}`, effect: 'They can sign in and take part again, and their public pages return.', confirm: 'Lift restriction' })}>Lift restriction</Button> : <>
            <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'limit', title: `Limit ${name}`, effect: 'They can keep building, but cannot post, comment, connect, message or publish. They are told why.', confirm: 'Limit' })}>Limit</Button>
            <Button size="sm" variant="outline" onClick={() => onDecide({ ...base, action: 'suspend', title: `Suspend ${name}`, effect: 'Signs them out and hides their public pages until the date you choose.', confirm: 'Suspend', askDays: true, danger: true })}>Suspend</Button>
            <Button size="sm" variant="destructive" onClick={() => onDecide({ ...base, action: 'ban', title: `Ban ${name}`, effect: 'Signs them out, hides their public pages and refuses their email address at signup. You can lift it later.', confirm: 'Ban', danger: true })}>Ban</Button>
          </>}
        </div>}
        <div className="flex flex-wrap items-end gap-4 text-sm">
          <Picker label="Level" value={account.level_source === 'auto' ? 'auto' : account.level} options={[['auto', `Automatic${account.level_source === 'auto' ? ` (${LEVEL[account.level]})` : ''}`], ['new', 'New'], ['member', 'Member'], ['trusted', 'Trusted']]}
            onPick={(value) => onDecide({ ...base, action: 'set_level', value, title: 'Change the level', effect: value === 'auto' ? 'The level follows the normal rules again.' : `Sets the level to ${LEVEL[value as keyof typeof LEVEL]} until you change it.`, confirm: 'Change level' })} />
          <Picker label="Label" value={account.label ?? ''} options={[['', 'None'], ['internal', 'Internal'], ['abusive', 'Abusive']]}
            onPick={(value) => onDecide({ ...base, action: 'set_label', value, title: 'Change the label', effect: value === 'internal' ? 'For your own accounts. Hides the account from public pages and member emails.' : value ? 'A private marker for you. It restricts nothing.' : 'Removes the label.', confirm: 'Change label' })} />
        </div>
      </CardContent>
    </Card>

    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardHeader><CardTitle className="text-lg">Activity</CardTitle><CardDescription>Counts only. Private work is not shown.</CardDescription></CardHeader><CardContent>
        <dl className="space-y-2 text-sm">{ACTIVITY.map(([key, label]) => <div key={key} className="flex justify-between gap-4"><dt className="text-muted-foreground">{label}</dt><dd className="tabular-nums">{account.activity[key] ?? 0}</dd></div>)}</dl>
      </CardContent></Card>
      <div className="space-y-6">
        <Card><CardHeader><CardTitle className="text-lg">Recent posts</CardTitle></CardHeader><CardContent>
          {account.recent_public.length === 0 ? <p className="text-sm text-muted-foreground">No posts.</p> : <ul className="space-y-3 text-sm">{account.recent_public.map((item, index) => <li key={index}><p className="text-xs text-muted-foreground">{item.kind} · {day(item.at)}</p><p className="break-words [overflow-wrap:anywhere]">{item.text || 'Image only'}</p></li>)}</ul>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="text-lg">History</CardTitle></CardHeader><CardContent>
          {account.history.length === 0 ? <p className="text-sm text-muted-foreground">No decisions about this account.</p> : <ul className="space-y-3 text-sm">{account.history.map((item, index) => <li key={index}><p className="font-medium">{ACTION[item.action] ?? words(item.action)}{item.details.days ? ` for ${String(item.details.days)} days` : ''}</p><p className="break-words">{item.reason}</p><p className="text-xs text-muted-foreground">{day(item.created_at)}{item.actor ? ` · ${item.actor}` : ''}</p></li>)}</ul>}
        </CardContent></Card>
      </div>
    </div>
  </div>;
}

function Picker({ label, value, options, onPick }: { label: string; value: string; options: Array<[string, string]>; onPick: (value: string) => void }) {
  return <label className="grid gap-1 font-medium">{label}
    <select className="h-10 rounded-md border border-input bg-background px-3 font-normal" value={value} onChange={(event) => onPick(event.target.value)}>
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
}

function DecisionDialog({ decision, onClose, onDone }: { decision: Decision; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(7);
  const act = useMutation({
    mutationFn: () => actOnTrust({ action: decision.action, reason, userId: decision.userId, flagId: decision.flagId, days: decision.askDays ? days : null, value: decision.value }),
    onSuccess: () => { toast.success('Done. The decision is in the history.'); onDone(); },
    onError: (error) => toast.error(errorText(error)),
  });
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-md">
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); act.mutate(); }}>
        <DialogHeader><DialogTitle>{decision.title}</DialogTitle><DialogDescription>{decision.effect}</DialogDescription></DialogHeader>
        {decision.askDays && <div><Label htmlFor="trust-days">Number of days</Label><Input id="trust-days" className="mt-2" type="number" min={1} max={365} required value={days} onChange={(event) => setDays(Number(event.target.value))} /></div>}
        <div><Label htmlFor="trust-reason">Reason</Label><Textarea id="trust-reason" className="mt-2" rows={3} maxLength={500} required minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={decision.danger ? 'destructive' : 'default'} disabled={act.isPending || reason.trim().length < 3}>{act.isPending ? 'Saving...' : decision.confirm}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
