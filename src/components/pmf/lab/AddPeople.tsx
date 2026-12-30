import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { captureEvent } from '@/lib/analytics';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { addPeople, type AddedPerson, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import type { PmfSetup } from '../../../../supabase/functions/_shared/pmf-claims';
import { Card, Heading, selectClass } from './shared';

const ROUTES: Array<{ value: AddedPerson['source']; label: string }> = [
  { value: 'network', label: 'I know them' }, { value: 'referral', label: 'Someone can introduce us' }, { value: 'event', label: 'I met them at an event' },
  { value: 'linkedin', label: 'I found them on LinkedIn' }, { value: 'web', label: 'I found them online' },
];

/** Paid panels for live interviews (checked 2026-12-30). The founder's own account and money. */
const PANELS = [['Respondent', 'https://www.respondent.io'], ['User Interviews', 'https://www.userinterviews.com/recruit']] as const;

/** Ready-made searches the founder opens in their own account. Nothing is collected from these sites. */
const searchLinks = (setup: PmfSetup) => {
  const who = setup.groups[0] ?? setup.customer;
  const query = (text: string) => encodeURIComponent(text);
  return [
    ['LinkedIn people', `https://www.linkedin.com/search/results/people/?keywords=${query(who)}`],
    ['Reddit posts', `https://www.reddit.com/search/?q=${query(`${who} ${setup.topic}`)}`],
    ['Facebook groups', `https://www.facebook.com/search/groups/?q=${query(who)}`],
    ['Meetup events', `https://www.meetup.com/find/?keywords=${query(who)}`],
    ['Online communities', `https://www.google.com/search?q=${query(`${who} community OR forum OR association`)}`],
  ] as const;
};

/** The free routes first: people the founder knows, introductions, and people who answered a demo. */
export function AddPeople({ contextId, setup, leads, demoProjectId, lastPerson, onAdded }: {
  contextId: string; setup: PmfSetup; leads: PMFDiscoveryLead[]; demoProjectId: string | null; lastPerson: string | null; onAdded: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [group, setGroup] = useState(setup.groups[0]);
  const [source, setSource] = useState<AddedPerson['source']>('network');
  const [referredBy, setReferredBy] = useState('');
  const [close, setClose] = useState(false);
  const [link, setLink] = useState('');
  const [saving, setSaving] = useState(false);
  const [demoEmails, setDemoEmails] = useState<string[]>([]);
  const [reactions, setReactions] = useState<Array<{ response: string; objection: string | null }>>([]);

  useEffect(() => {
    setDemoEmails([]); setReactions([]);
    if (!user || !demoProjectId) return;
    let active = true;
    void (supabase as any).from('demo_studio_signups').select('email').eq('project_id', demoProjectId).eq('owner_view', false).order('created_at', { ascending: false }).limit(50)
      .then(({ data }: { data: Array<{ email: string | null }> | null }) => { if (active) setDemoEmails([...new Set((data ?? []).map((row) => row.email?.trim().toLowerCase()).filter((email): email is string => Boolean(email)))]); });
    void (supabase as any).from('demo_studio_responses').select('response, objection').eq('project_id', demoProjectId).eq('owner_view', false).order('created_at', { ascending: false }).limit(200)
      .then(({ data }: { data: Array<{ response: string; objection: string | null }> | null }) => { if (active) setReactions(data ?? []); });
    return () => { active = false; };
  }, [demoProjectId, user]);
  const objections = [...new Set(reactions.map((row) => row.objection?.trim()).filter((text): text is string => Boolean(text)))].slice(0, 3);
  const turnedDown = reactions.filter((row) => row.response === 'not_for_me').length;
  const known = new Set(leads.map((lead) => lead.username.toLowerCase()));
  const newFromDemo = demoEmails.filter((email) => !known.has(email));

  const save = async (people: AddedPerson[]) => {
    if (!user) return false;
    setSaving(true);
    try {
      const saved = await addPeople(user.id, contextId, people);
      await onAdded();
      toast.success(saved.length === 1 ? `${saved[0].display_name ?? saved[0].username} is on your list.` : `${saved.length} people are on your list.`);
      return true;
    } catch (error) {
      console.error(error);
      toast.error('Could not add them. Try again.');
      return false;
    } finally { setSaving(false); }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    if (await save([{ name, role, group, source, link, referredBy: source === 'referral' ? referredBy : undefined,
      relationship: source === 'referral' ? 'introduced' : source === 'network' && close ? 'friend_family' : 'stranger' }])) {
      setName(''); setRole(''); setLink('');
    }
  };

  return (
    <Card id="pmf-add-people" className="space-y-6">
      <div className="space-y-2">
        <Heading>Who do you know who deals with {setup.topic}?</Heading>
        <p className="text-muted-foreground">Start with people you know, then ask each one for an introduction. {lastPerson ? `Did ${lastPerson} name anyone? Add them here.` : 'A name is enough for now.'}</p>
      </div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5"><Label htmlFor="pmf-person-name">Name</Label><Input id="pmf-person-name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="pmf-person-role">What they do</Label><Input id="pmf-person-role" maxLength={200} value={role} onChange={(event) => setRole(event.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="pmf-person-source">How can you reach them?</Label>
          <select id="pmf-person-source" className={selectClass} value={source} onChange={(event) => setSource(event.target.value as AddedPerson['source'])}>{ROUTES.map((route) => <option key={route.value} value={route.value}>{route.label}</option>)}</select></div>
        {setup.groups.length > 1 && <div className="space-y-1.5"><Label htmlFor="pmf-person-group">Kind of customer</Label>
          <select id="pmf-person-group" className={selectClass} value={group} onChange={(event) => setGroup(event.target.value)}>{setup.groups.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>}
        {source === 'referral' && <div className="space-y-1.5"><Label htmlFor="pmf-person-by">Who introduces you?</Label><Input id="pmf-person-by" maxLength={80} value={referredBy} onChange={(event) => setReferredBy(event.target.value)} /></div>}
        {source !== 'network' && source !== 'referral' && <div className="space-y-1.5"><Label htmlFor="pmf-person-link">Public page or profile (optional)</Label><Input id="pmf-person-link" value={link} maxLength={500} onChange={(event) => setLink(event.target.value)} /></div>}
        {source === 'network' && <label className="flex min-h-11 cursor-pointer items-center gap-3 self-end text-sm"><input type="checkbox" checked={close} onChange={(event) => setClose(event.target.checked)} className="h-5 w-5 accent-[#6d36b8]" />Friend or family</label>}
        <div className="sm:col-span-2 lg:col-span-4"><Button type="submit" disabled={saving || !name.trim()}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Add to my list</Button></div>
      </form>
      {newFromDemo.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-5">
          <p>{newFromDemo.length} {newFromDemo.length === 1 ? 'person' : 'people'} left an email on your demo. They already know what you do.</p>
          <Button type="button" variant="outline" disabled={saving} onClick={() => void save(newFromDemo.map((email) => ({ name: email, source: 'demo', group: setup.groups[0], link: `mailto:${email}` })))}>Add them</Button>
        </div>
      )}
      {reactions.length > 0 && (
        <div className="space-y-2 border-t border-border/70 pt-5">
          <p><span className="font-medium">{reactions.length} {reactions.length === 1 ? 'person' : 'people'} reacted to your demo</span>{turnedDown > 0 ? `, and ${turnedDown} said it is not for them` : ''}. We don't know who they are, so this does not count towards the verdict. Ask about it in your next conversation.</p>
          {objections.length > 0 && <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{objections.map((text) => <li key={text}>{text}</li>)}</ul>}
        </div>
      )}
      <div className="border-t border-border/70 pt-5">
        <p className="font-medium">Look for more, in your own account</p>
        <ul className="mt-2 flex flex-wrap gap-x-6">{searchLinks(setup).map(([label, href]) => <li key={label}><a href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">{label}</a></li>)}</ul>
      </div>
      <div className="space-y-2 border-t border-border/70 pt-5">
        <p className="font-medium">Pay to reach people you cannot find</p>
        <p className="text-muted-foreground">These services find people and pay them for their time. You pay the service directly; we earn nothing. When you add the conversation, tick “I paid or rewarded them”: it counts for half, because paid people are kinder.</p>
        <ul className="flex flex-wrap gap-x-6">{PANELS.map(([label, href]) => <li key={label}><a href={href} target="_blank" rel="noreferrer" onClick={() => captureEvent('pmf_paid_panel_opened', { panel: label })} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">{label}</a></li>)}</ul>
      </div>
    </Card>
  );
}
