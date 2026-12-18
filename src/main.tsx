import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import App from './App.tsx'
import './index.css'
import './styles/responsive-overrides.css'
import { ThemeProvider } from './contexts/ThemeContext'
import { reportAppError } from './lib/errorReporting'
import { isBrowserExtensionError } from './lib/extensionErrors'
import { reloadForStaleChunk } from './lib/staleChunkReload'
import { bootstrapPosthog, captureUtmSuperProperties, isLikelyBot } from './lib/analytics'
import { captureFirstTouch } from './lib/attribution'
import { hasAnalyticsConsent, onConsentChange } from './lib/consent'
import { watchHeadTags } from './lib/dedupeHeadTags'
import { captureSeoFallback, removeSeoFallback } from './lib/seoFallback'

function AnalyticsBootstrap() {
  useEffect(() => {
    if (isLikelyBot()) return;

    // First-touch attribution writes to storage, so it waits for consent.
    const start = () => {
      captureFirstTouch();
      captureUtmSuperProperties();
      bootstrapPosthog();
    };

    if (hasAnalyticsConsent()) start();
    else {
      // Everyone else is still counted: PostHog runs cookieless until they
      // accept (see applyPosthogConsent in analytics.ts), and the landing
      // page's referrer and UTMs are held in memory for sign-up attribution.
      captureFirstTouch();
      bootstrapPosthog();
    }

    // Accepting from the banner must take effect immediately — without this the
    // visitor's whole first session would go unrecorded until they reloaded.
    return onConsentChange((status) => {
      if (status === 'granted') start();
    });
  }, []);
  return null;
}

const helmetContext = {};

// Prevent FOUC by setting theme before render
const getInitialTheme = (): 'light' | 'dark' => {
  const stored = localStorage.getItem('theme-preference') as 'light' | 'dark' | null;
  if (stored === 'light' || stored === 'dark') {
    return stored;
  }
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  // Default to dark mode
  return 'dark';
};

// Set initial theme class immediately to prevent FOUC
const initialTheme = getInitialTheme();
if (initialTheme === 'dark') {
  document.documentElement.classList.add('dark');
} else {
  document.documentElement.classList.remove('dark');
}

// Vite fires this when a page file fails to load, usually a tab running an older
// build after a deploy. Reload once into the current build instead of crashing.
window.addEventListener('vite:preloadError', (event) => {
  const reloading = reloadForStaleChunk((event as Event & { payload?: unknown }).payload ?? new Error('Failed to fetch dynamically imported module'));
  if (reloading) event.preventDefault();
});

// Global error handlers for unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  // A browser extension's failure, not ours: don't log or store it as an app error.
  if (isBrowserExtensionError(event.reason)) {
    event.preventDefault();
    return;
  }
  reportAppError(
    event.reason,
    'unhandled_rejection',
    {
      type: 'unhandled_rejection',
      promise: event.promise?.toString(),
    }
  );
  // Prevent default browser console error (we've already logged it)
  // event.preventDefault();
});

window.addEventListener('error', (event) => {
  if (isBrowserExtensionError(event.error, event.filename)) return;
  reportAppError(
    event.error || event.message,
    'window_error',
    {
      type: 'global_error',
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    }
  );
});

// Helmet adds its own SEO head tags next to the prerendered ones; drop the
// static copies so the rendered page has one canonical and one of each meta.
watchHeadTags()

// Keep the crawler copy of this page for the error screens (see lib/seoFallback.ts).
captureSeoFallback()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AnalyticsBootstrap />
    <ThemeProvider>
      <HelmetProvider context={helmetContext}>
        <App />
      </HelmetProvider>
    </ThemeProvider>
  </StrictMode>
);

// #seo-fallback is the crawler copy of the page for clients without JavaScript.
// It is hidden once JS runs, but left in the DOM it gave the rendered page a
// second H1 and a second copy of every heading, so remove it after first paint.
requestAnimationFrame(() => removeSeoFallback())
