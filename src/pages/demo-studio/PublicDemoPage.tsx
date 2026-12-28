import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import SEO from '@/components/SEO';
import { ReportLink } from '@/components/ReportLink';
import DemoPlayer from '@/components/demo-studio/player/DemoPlayer';
import { getPublicDemo } from '@/lib/demoStudio/api';
import type { PublicDemo } from '@/lib/demoStudio/types';
import { buildArtifactReferralPath, trackArtifactReferralClicked, trackArtifactViewed } from '@/lib/artifactReferral';

export default function PublicDemoPage() {
  const { publicId } = useParams<{ publicId: string }>();
  const invite = useSearchParams()[0].get('for');
  const [data, setData] = useState<PublicDemo | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    if (!publicId) return;
    let active = true;
    void (async () => {
      try {
        const result = await getPublicDemo(publicId);
        if (!active) return;
        if (!result) {
          setState('missing');
          return;
        }
        setData(result);
        setState('ready');
        trackArtifactViewed('demo');
      } catch {
        if (active) setState('missing');
      }
    })();
    return () => {
      active = false;
    };
  }, [publicId]);

  if (state === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-6 w-6 animate-spin text-white/60" />
      </div>
    );
  }

  if (state === 'missing' || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 px-6 text-center text-white">
        <SEO title="Demo not found — Demo Studio" description="This demo is unavailable." noindex />
        <h1 className="text-2xl font-semibold">Demo not found</h1>
        <p className="text-white/60">This demo may have been unpublished or the link is incorrect.</p>
        <Link
          to={buildArtifactReferralPath('demo')}
          className="mt-2 text-sm text-primary underline-offset-4 hover:underline"
          onClick={() => trackArtifactReferralClicked('demo', 'missing_state')}
        >
          Build yours free
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 to-slate-900 py-8">
      <SEO
        title={`${data.demo.title} — Interactive demo`}
        description={data.demo.prototype?.tagline || `Take an interactive walkthrough of ${data.demo.title}.`}
        type="product"
        noindex
      />
      <div className={data.demo.prototype ? 'mx-auto w-full max-w-6xl px-4' : 'mx-auto w-full max-w-4xl px-4'}>
        <DemoPlayer
          steps={data.steps}
          prototype={data.demo.prototype}
          theme={data.demo.theme}
          mode="live"
          invite={invite}
          projectId={data.demo.project_id}
          demoId={data.demo.id}
          showWatermark={data.showWatermark}
          allowExport
        />
        <footer className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-sm sm:flex-row">
          <div className="flex flex-wrap items-center justify-center gap-x-5">
            <span className="text-white/60">Built with Creatives Takeover</span>
            <ReportLink page={{ type: 'demo', id: publicId! }} noun="demo" className="text-white/60" />
          </div>
          <Link
            to={buildArtifactReferralPath('demo')}
            className="rounded-full bg-white px-5 py-2.5 font-semibold text-slate-950 transition-opacity hover:opacity-90"
            onClick={() => trackArtifactReferralClicked('demo', 'footer')}
          >
            Build yours free
          </Link>
        </footer>
      </div>
    </div>
  );
}
