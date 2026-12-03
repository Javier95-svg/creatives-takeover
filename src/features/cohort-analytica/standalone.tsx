/**
 * Standalone entry for the Cohort Analytica sales demo (vite.cohort-demo.config.ts).
 * No router, auth, analytics or Supabase: only the demo app on synthetic data,
 * so the bundle can be shared as a self-contained preview.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import CohortAnalyticaApp from './CohortAnalyticaApp';

function initialTheme(): 'light' | 'dark' {
  try {
    const stored = window.localStorage.getItem('theme-preference');
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* storage unavailable: use the default */
  }
  return 'light';
}

const theme = initialTheme();
document.documentElement.classList.toggle('dark', theme === 'dark');
document.documentElement.classList.toggle('light', theme === 'light');
if (!window.location.hash) window.location.hash = '/overview?c=fall-2026';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CohortAnalyticaApp homeHref="https://creatives-takeover.com/enterprise" />
  </StrictMode>,
);
