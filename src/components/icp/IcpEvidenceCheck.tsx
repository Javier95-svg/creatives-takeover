import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, CircleDashed, ScanSearch, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

// ICP evidence ledger v1: shows how the founder's real downstream evidence
// (PMF interviews + score, live demo behavior, waitlist signups) confirms or
// contradicts this ICP — the start of the "evidence-updating ICP" instead of a
// static generated document. Read-only aggregation; no LLM call.

interface EvidenceState {
  pmf: { verdict: string | null; firm: boolean; people: number; verdictLabel: string | null; contradictions: string[] } | null;
  demo: { uniqueViewers: number; completions: number; signups: number } | null;
  waitlistSignups: number;
  traction: { channel: string; signal: string; recommendation: string } | null;
}

interface IcpEvidenceCheckProps {
  userId: string;
  /** The draft on screen: evidence is read for it and its project only. */
  icpAnalysisId: string;
}

const PMF_SELECT = 'verdict, is_firm, analysis_data';

/**
 * Evidence for this draft, never another startup's: the PMF result scored
 * against this draft (else its project's current one), and signups on this
 * project's demo pages, and this project's latest traction week. MVP
 * visitors are not stored per project yet, so they are shown only when the
 * account has one project.
 */
async function loadScopedEvidence(userId: string, icpAnalysisId: string) {
  const { data: draft } = await supabase
    .from('icp_analysis_results' as never)
    .select('project_id')
    .eq('id', icpAnalysisId)
    .maybeSingle();
  const projectId = (draft as { project_id?: string | null } | null)?.project_id ?? null;

  const [byDraft, projectsRes] = await Promise.all([
    supabase
      .from('pmf_analysis_results' as never)
      .select(PMF_SELECT)
      .eq('user_id', userId)
      .eq('icp_analysis_id', icpAnalysisId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from('projects' as never).select('id').eq('user_id', userId).is('archived_at', null),
  ]);
  const singleProject = (projectsRes.data as unknown[] | null)?.length === 1 || !projectId;

  let pmfRes = byDraft;
  if (!byDraft.data && projectId) {
    pmfRes = await supabase
      .from('pmf_analysis_results' as never)
      .select(PMF_SELECT)
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .is('superseded_at', null)
      .maybeSingle();
  }

  let signupCount = 0;
  if (projectId) {
    const { data: demoProjects } = await supabase
      .from('demo_studio_projects' as never)
      .select('id')
      .eq('project_id', projectId);
    const demoIds = ((demoProjects as Array<{ id: string }> | null) ?? []).map((row) => row.id);
    if (demoIds.length) {
      const { count } = await supabase
        .from('demo_studio_signups' as never)
        .select('id', { count: 'exact', head: true })
        .in('project_id', demoIds);
      signupCount = count ?? 0;
    }
  } else {
    const { count } = await supabase.from('demo_studio_signups' as never).select('id', { count: 'exact', head: true });
    signupCount = count ?? 0;
  }

  // Weekly logs carry their project (20261123180000), so traction is read
  // from this ICP's startup. The MVP retention snapshot is still account-wide.
  let tractionQuery = supabase
    .from('traction_engine_weekly_logs' as never)
    .select('primary_acquisition_channel,channel_quality_signal,prioritized_recommendation')
    .eq('user_id', userId);
  if (projectId) tractionQuery = tractionQuery.eq('project_id', projectId);
  const [demoRes, tractionRes] = await Promise.all([
    singleProject ? supabase.rpc('get_mvp_retention_snapshot' as never) : Promise.resolve({ data: null }),
    tractionQuery.order('week_start_date', { ascending: false }).limit(1).maybeSingle(),
  ]);

  return { pmfRes, demoRes, waitlistRes: { count: signupCount }, tractionRes };
}

type Tone = 'confirm' | 'contradict' | 'pending';

function toneIcon(tone: Tone) {
  if (tone === 'confirm') return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />;
  if (tone === 'contradict') return <XCircle className="h-4 w-4 shrink-0 text-warning" />;
  return <CircleDashed className="h-4 w-4 shrink-0 text-muted-foreground" />;
}

export default function IcpEvidenceCheck({ userId, icpAnalysisId }: IcpEvidenceCheckProps) {
  const [evidence, setEvidence] = useState<EvidenceState | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { pmfRes, demoRes, waitlistRes, tractionRes } = await loadScopedEvidence(userId, icpAnalysisId);
        if (!active) return;

        const pmfRow = pmfRes.data as { verdict: string | null; is_firm: boolean | null; analysis_data: Record<string, unknown> } | null;
        const pmfData = (pmfRow?.analysis_data ?? {}) as {
          verdictLabel?: string;
          commonObjections?: string[];
          evidenceSignalCount?: number;
          demoEvidence?: { uniqueViewers?: number; completions?: number; signups?: number };
        };
        const demoRow = (Array.isArray(demoRes.data) ? demoRes.data[0] : demoRes.data) as
          | { seven_day_active: number | null; total_visitors: number | null }
          | null;

        setEvidence({
          pmf: pmfRow
            ? {
                verdict: pmfRow.verdict && pmfRow.verdict !== 'none' ? pmfRow.verdict : null,
                firm: pmfRow.is_firm === true,
                verdictLabel: pmfData.verdictLabel ?? null,
                people: Number(pmfData.evidenceSignalCount ?? 0),
                contradictions: Array.isArray(pmfData.commonObjections) ? pmfData.commonObjections.slice(0, 2) : [],
              }
            : null,
          demo: pmfData.demoEvidence
            ? {
                uniqueViewers: pmfData.demoEvidence.uniqueViewers ?? 0,
                completions: pmfData.demoEvidence.completions ?? 0,
                signups: pmfData.demoEvidence.signups ?? 0,
              }
            : demoRow?.total_visitors
              ? { uniqueViewers: demoRow.total_visitors ?? 0, completions: 0, signups: 0 }
              : null,
          waitlistSignups: waitlistRes.count ?? 0,
          traction: tractionRes.data
            ? {
                channel: String((tractionRes.data as { primary_acquisition_channel?: string }).primary_acquisition_channel ?? ''),
                signal: String((tractionRes.data as { channel_quality_signal?: string }).channel_quality_signal ?? ''),
                recommendation: String((tractionRes.data as { prioritized_recommendation?: string }).prioritized_recommendation ?? ''),
              }
            : null,
        });
      } catch {
        if (active) setEvidence(null);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId, icpAnalysisId]);

  if (!evidence) return null;

  const rows: Array<{ tone: Tone; text: string }> = [];

  if (evidence.pmf) {
    const { verdict, firm, people } = evidence.pmf;
    rows.push({
      tone: verdict === 'build' ? 'confirm' : verdict === 'pivot' || verdict === 'stop' ? 'contradict' : 'pending',
      text: `PMF Lab verdict: ${evidence.pmf.verdictLabel ?? 'No verdict yet'}${verdict ? `, ${firm ? 'firm' : 'provisional'}` : ''}, from ${people} target customer${people === 1 ? '' : 's'}.`,
    });
    evidence.pmf.contradictions.forEach((contradiction) => {
      rows.push({ tone: 'contradict', text: contradiction });
    });
  } else {
    rows.push({
      tone: 'pending',
      text: 'No customer conversations in PMF Lab yet, so this profile is still a guess.',
    });
  }

  if (evidence.demo) {
    rows.push({
      tone: evidence.demo.signups > 0 || evidence.demo.completions > 0 ? 'confirm' : 'pending',
      text: `Live behavior: ${evidence.demo.uniqueViewers} unique viewers, ${evidence.demo.completions} demo completions, ${evidence.demo.signups} leads captured.`,
    });
  }

  if (evidence.waitlistSignups > 0) {
    rows.push({
      tone: 'confirm',
      text: `${evidence.waitlistSignups} waitlist/launch-page signup${evidence.waitlistSignups === 1 ? '' : 's'} collected.`,
    });
  }

  if (evidence.traction) {
    const contradictsAudience = /wrong audience|churn quickly|audience fit/i.test(evidence.traction.signal);
    rows.push({
      tone: contradictsAudience ? 'contradict' : 'confirm',
      text: `Traction feedback from ${evidence.traction.channel || 'the primary channel'}: ${evidence.traction.signal} ${evidence.traction.recommendation}`,
    });
  }

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5">
      <div className="flex items-center gap-2">
        <ScanSearch className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Evidence check — is this ICP holding up?
        </h2>
      </div>
      <ul className="mt-3 space-y-2">
        {rows.map((row, index) => (
          <li key={index} className="flex items-start gap-2 text-sm leading-relaxed">
            {toneIcon(row.tone)}
            <span className={row.tone === 'contradict' ? 'text-warning' : 'text-foreground'}>{row.text}</span>
          </li>
        ))}
      </ul>
      {!evidence.pmf && (
        <Link
          to="/pmf-lab"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          Test it in PMF Lab <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </section>
  );
}
