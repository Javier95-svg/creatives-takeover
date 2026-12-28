// Test page: the share window on a finished score, without generating one. Not part of the build.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { IcpScoreShareModal } from '../../src/components/icp/IcpScoreShareModal';

function Harness() {
  const [made, setMade] = useState(0);
  return (
    <>
      <output data-testid="links-made">{made}</output>
      <IcpScoreShareModal
        autoOpenKey="harness"
        card={{
          version: 1, displayScore: 51, rawScore: 5.1, band: 'promising', verdict: 'narrow', verdictLabel: 'Narrow it first',
          summary: 'Validate demand', ungrounded: false, idea: 'Sell leftover café food to neighbours before closing.',
          personaName: 'Café owner', roleLine: 'Owner of a small café', painLine: 'Food waste', category: null, whoBuysToday: null,
          competitorNames: [], topRisk: 'Weak demand', headline: null, generatedAt: '2026-10-13T00:00:00Z',
        }}
        onResolveUrl={async () => { setMade((count) => count + 1); return `${location.origin}/idea/harness`; }}
      />
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Harness />);
