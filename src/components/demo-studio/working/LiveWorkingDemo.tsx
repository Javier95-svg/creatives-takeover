import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import DemoEndActions from '@/components/demo-studio/player/DemoEndActions';
import { trackDemoEvent } from '@/lib/demoStudio/events';
import { inkOn } from '@/lib/demoStudio/workingDemoRuntime';
import type { DemoTheme } from '@/lib/demoStudio/types';
import { normalizePostUrl } from '@/lib/postLinks';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import WorkingDemoPlayer, { type DemoView } from './WorkingDemoPlayer';

interface LiveWorkingDemoProps {
  demo: WorkingDemoV1;
  theme?: DemoTheme;
  /** 'live' counts viewers and accepts emails; 'preview' does neither. */
  mode?: 'preview' | 'live';
  embedded?: boolean;
  projectId?: string | null;
  demoId?: string | null;
  showWatermark?: boolean;
  view?: DemoView;
  className?: string;
  onComplete?: () => void;
}

/** A working demo as its viewers get it: counted, and with a way to answer at the end. */
export default function LiveWorkingDemo({ demo, theme, mode = 'preview', embedded = false, projectId = null, demoId = null, showWatermark = true, view, className, onComplete }: LiveWorkingDemoProps) {
  const live = mode === 'live' && Boolean(demoId);
  const total = demo.tour.length;
  const href = theme?.endCtaHref?.startsWith('/') && !theme.endCtaHref.startsWith('//') ? theme.endCtaHref : theme?.endCtaHref ? normalizePostUrl(theme.endCtaHref) : null;

  useEffect(() => {
    if (!live) return;
    void trackDemoEvent('demo_view', { projectId, demoId, dedupeKey: `view_${demoId}`, meta: { total_steps: total, kind: 'working_demo' } });
    void trackDemoEvent('demo_start', { projectId, demoId, dedupeKey: `start_${demoId}`, meta: { total_steps: total, kind: 'working_demo' } });
  }, [live, projectId, demoId, total]);

  return (
    <WorkingDemoPlayer
      demo={demo} view={view} showWatermark={showWatermark} className={className}
      onStep={(index) => { if (live) void trackDemoEvent('demo_step', { projectId, demoId, meta: { step_index: index } }); }}
      onComplete={() => {
        if (live) void trackDemoEvent('demo_complete', { projectId, demoId, dedupeKey: `complete_${demoId}`, meta: { total_steps: total, kind: 'working_demo' } });
        onComplete?.();
      }}
      endSlot={(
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
