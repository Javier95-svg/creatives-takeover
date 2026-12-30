import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import type { ProspectRow } from '@/hooks/useGtmResearch';
import { loadActiveProjectId } from '@/lib/activeProject';
import { addPeople } from '@/lib/pmfDiscoveryLeads';
import { ensurePrebuildContext, listPrebuildContexts } from '@/lib/prebuildContext';

/** A prospect is also someone to learn from: puts the named person on the PMF Lab interview list. */
export function InterviewProspectButton({ prospect }: { prospect: ProspectRow }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [working, setWorking] = useState(false);
  const named = prospect.people[0];
  const name = prospect.contact?.full_name ?? (named ? `${named.firstName} ${named.lastName}` : null);
  if (!user) return null;

  const interview = async () => {
    setWorking(true);
    try {
      const projectId = await loadActiveProjectId(user.id);
      const [current] = await listPrebuildContexts(user.id, projectId);
      const context = current ?? await ensurePrebuildContext({ userId: user.id, explicitlyUnscoped: true, sourceTool: 'pmf_lab', projectId });
      const title = prospect.contact?.role ?? named?.title;
      const [lead] = await addPeople(user.id, context.id, [{
        name: name ?? `Someone at ${prospect.name}`, role: [title, prospect.name].filter(Boolean).join(', '),
        source: 'gtm', relationship: 'stranger', link: named?.sourceUrl ?? `https://${prospect.domain}`,
      }]);
      navigate(`/pmf-lab?context=${context.id}${context.icp_analysis_id ? `&icp=${context.icp_analysis_id}` : ''}&lead=${lead.id}`);
    } catch (error) {
      console.error(error);
      toast.error('Could not add this person to PMF Lab. Try again.');
    } finally { setWorking(false); }
  };
  return (
    <Button type="button" size="sm" variant="outline" disabled={working} onClick={() => void interview()}>
      {working ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <MessageCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
      Interview {name ? name.split(' ')[0] : 'someone here'}
    </Button>
  );
}
