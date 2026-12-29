import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAnalyticsConsent } from '@/hooks/useAnalyticsConsent';
import { getConsentDecision, onCookieSettingsRequest, setAnalyticsConsent } from '@/lib/consent';
import { captureEvent } from '@/lib/analytics';

/**
 * Cookie consent strip, also opened from Cookie settings (footer and account
 * settings) to change the choice at any time. Non-modal by design — a
 * focus-trapping dialog would make the site unusable until the visitor decides,
 * which is both hostile and, for a "Reject All" that must be as easy as
 * accepting, legally weaker. Both buttons carry the same weight for the same
 * reason.
 *
 * Deliberately not built on ui/bottom-sheet.tsx: that is a Radix Dialog which
 * traps focus and collapses to a centered modal on desktop.
 */
export function CookieConsentBanner() {
  const status = useAnalyticsConsent();
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Hold the first paint back so the strip never competes with LCP or lands on
  // top of the hero while the page is still settling.
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 600);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => onCookieSettingsRequest(() => setSettingsOpen(true)), []);

  if (!settingsOpen && (status !== 'unknown' || !ready)) return null;

  // A stored decision while the status reads unknown means it was made under an
  // older policy or more than 12 months ago, so we are asking again.
  const previous = getConsentDecision();
  const askingAgain = status === 'unknown' && previous !== null;

  const accept = () => {
    setSettingsOpen(false);
    if (status === 'granted') return;
    setAnalyticsConsent('granted');
    // Only the accept path is measurable: a *_rejected or *_shown event would be
    // dropped by the gate this very click installs, producing a metric that is
    // permanently zero and quietly misleading.
    captureEvent('cookie_consent_accepted', { surface: settingsOpen ? 'cookie_settings' : 'global_banner' });
  };

  const reject = () => {
    setSettingsOpen(false);
    if (status === 'denied') return;
    setAnalyticsConsent('denied');
  };

  return (
    <div
      role="region"
      aria-label="Cookie consent"
      data-testid="cookie-consent"
      className="fixed inset-x-0 bottom-0 z-[70] border-t border-border bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pt-4 sm:pb-[calc(1rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md shadow-[0_-12px_32px_-24px_rgba(15,23,42,0.45)] animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:pr-8">
        <div className={`text-[13px] leading-snug text-muted-foreground sm:pr-0 sm:text-sm sm:leading-relaxed${settingsOpen ? ' pr-8' : ''}`}>
          <p>
            {askingAgain && <span className="font-medium text-foreground">Our cookie policy has changed. </span>}
            {settingsOpen && status !== 'unknown' && (
              <span className="font-medium text-foreground">Current choice: {status === 'granted' ? 'accepted' : 'rejected'}. </span>
            )}
            We use cookies to improve performance, see how our features are used and find what to improve.{' '}
            <Link
              to="/privacy-policy"
              className="no-touch-target !min-h-0 font-medium text-foreground underline underline-offset-2 hover:text-primary"
            >
              Privacy Policy
            </Link>
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex sm:shrink-0 sm:items-center sm:gap-2">
          <Button
            variant="outline"
            onClick={reject}
            className="min-h-11 w-full rounded-full sm:w-auto"
          >
            Reject All
          </Button>
          <Button
            variant="outline"
            onClick={accept}
            className="min-h-11 w-full rounded-full sm:w-auto"
          >
            Accept All
          </Button>
        </div>
      </div>
      {settingsOpen && status !== 'unknown' && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSettingsOpen(false)}
          aria-label="Close cookie settings"
          className="absolute right-2 top-2 h-8 w-8"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

export default CookieConsentBanner;
