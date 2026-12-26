import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import BetAnswer from '@/components/demo-studio/test/BetAnswer';
import DemoEndActions from '@/components/demo-studio/player/DemoEndActions';
import { trackDemoEvent } from '@/lib/demoStudio/events';
import { visitInvite, type InviteView } from '@/lib/demoStudio/demandTestApi';
import { inkOn } from '@/lib/demoStudio/workingDemoRuntime';
import type { DemoTheme } from '@/lib/demoStudio/types';
import { normalizePostUrl } from '@/lib/postLinks';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import WorkingDemoPlayer from './WorkingDemoPlayer';

interface LiveWorkingDemoProps {
  demo: WorkingDemoV1;
  theme?: DemoTheme;
  /** 'live' counts viewers and accepts emails; 'preview' does neither. */
  mode?: 'preview' | 'live';
  embedded?: boolean;
  projectId?: string | null;
  demoId?: string | null;
  showWatermark?: boolean;
  className?: string;
  onComplete?: () => void;
  /** The viewer's own link to a demand test. */
  invite?: string | null;
}

/** A working demo as its viewers get it: counted, and with a way to answer at the end. */
export default function LiveWorkingDemo({ demo, theme, mode = 'preview', embedded = false, projectId = null, demoId = null, showWatermark = true, className, onComplete, invite = null }: LiveWorkingDemoProps) {
  const live = mode === 'live' && Boolean(demoId);
  const total = demo.tour.length;
  const href = theme?.endCtaHref?.startsWith('/') && !theme.endCtaHref.startsWith('//') ? theme.endCtaHref : theme?.endCtaHref ? normalizePostUrl(theme.endCtaHref) : null;

  const [asked, setAsked] = useState<InviteView | null>(null);
  useEffect(() => {
    if (!live || !demoId || !invite) return;
    let active = true;
    // An old or mistyped invitation still plays the demo, with the usual last screen.
    visitInvite(demoId, invite, 'open').then((view) => { if (active) setAsked(view); }).catch(() => {});
    return () => { active = false; };
  }, [live, demoId, invite]);

  useEffect(() => {
    if (!live) return;
    void trackDemoEvent('demo_view', { projectId, demoId, dedupeKey: `view_${demoId}`, meta: { total_steps: total, kind: 'working_demo' } });
    void trackDemoEvent('demo_start', { projectId, demoId, dedupeKey: `start_${demoId}`, meta: { total_steps: total, kind: 'working_demo' } });
  }, [live, projectId, demoId, total]);

  return (
    <WorkingDemoPlayer
      demo={demo} showWatermark={showWatermark} className={className}
      onStep={(index) => { if (live) void trackDemoEvent('demo_step', { projectId, demoId, meta: { step_index: index } }); }}
      onComplete={() => {
        if (live) void trackDemoEvent('demo_complete', { projectId, demoId, dedupeKey: `complete_${demoId}`, meta: { total_steps: total, kind: 'working_demo' } });
        if (live && demoId && invite && asked && !asked.ended) void visitInvite(demoId, invite, 'finish').catch(() => {});
        onComplete?.();
      }}
      endSlot={asked && demoId && invite ? (
        <BetAnswer demoId={demoId} invite={invite} product={demo.productName} view={asked} onView={setAsked} />
      ) : (
        <>
          <DemoEndActions theme={theme} mode={mode} projectId={projectId} demoId={demoId} color={demo.color} sendLabel={demo.end.cta} />
          {href ? (
            <Button asChild style={{ backgroundColor: demo.color, color: inkOn(demo.color) }}>
              {/* Inside someone else's page, the link opens its own tab instead of replacing the frame. */}
              <a href={href} {...(embedded ? { target: '_blank', rel: 'noopener noreferrer' } : {})} onClick={() => { if (live) void trackDemoEvent('cta_click', { projectId, demoId, meta: { placement: 'demo_complete', embedded } }); }}>
                {theme?.endCtaLabel || demo.end.cta}
              </a>
            </Button>
          ) : null}
        </>
      )}
    />
  );
}
