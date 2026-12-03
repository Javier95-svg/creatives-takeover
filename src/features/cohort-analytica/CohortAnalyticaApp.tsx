import { useState } from 'react';
import { DemoProvider, useDemo } from './state/DemoStore';
import { Shell } from './ui/Shell';
import { Tour } from './ui/Tour';
import { Overview } from './modules/Overview';
import { Founders } from './modules/Founders';
import { FounderProfile } from './modules/FounderProfile';
import { Validation } from './modules/Validation';
import { Alerts } from './modules/Alerts';
import { Reports } from './modules/Reports';
import { Benchmarking } from './modules/Benchmarking';
import { Settings } from './modules/Settings';
import './ui/cohort-analytica.css';

function Workspace({ homeHref }: { homeHref: string }) {
  const { route } = useDemo();
  const [tour, setTour] = useState(false);
  const page = (() => {
    switch (route.module) {
      case 'founders': return route.founderId ? <FounderProfile key={route.founderId} founderId={route.founderId} /> : <Founders />;
      case 'validation': return <Validation />;
      case 'alerts': return <Alerts />;
      case 'reports': return <Reports />;
      case 'benchmarking': return <Benchmarking />;
      case 'settings': return <Settings />;
      default: return <Overview />;
    }
  })();
  return (
    <Shell homeHref={homeHref} onTour={() => setTour(true)}>
      {page}
      <Tour open={tour} onClose={() => setTour(false)} />
    </Shell>
  );
}

/**
 * Cohort Analytica, demo workspace. Runs on synthetic data with no network
 * calls, both inside the site (/cohort-analytica/demo) and as the standalone
 * bundle (cohort-analytica-demo.html).
 */
export default function CohortAnalyticaApp({ homeHref = '/enterprise' }: { homeHref?: string }) {
  return (
    <DemoProvider>
      <Workspace homeHref={homeHref} />
    </DemoProvider>
  );
}
