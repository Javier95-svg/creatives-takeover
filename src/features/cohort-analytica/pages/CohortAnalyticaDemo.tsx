import SEO from '@/components/SEO';
import CohortAnalyticaApp from '../CohortAnalyticaApp';

/** /cohort-analytica/demo: the sales demo workspace, full screen, not indexed. */
export default function CohortAnalyticaDemo() {
  return (
    <>
      <SEO title="Cohort Analytica demo | Creatives Takeover" description="Interactive demo of Cohort Analytica on synthetic data." url="/cohort-analytica/demo" noindex />
      <CohortAnalyticaApp homeHref="/cohort-analytica" />
    </>
  );
}
