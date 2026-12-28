import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { captureEvent as sendEvent } from '@/lib/analytics';
import { getAnalyticsConsent } from '@/lib/consent';
import {
  hasShownInterest,
  hideReelPopup,
  isReelPopupPage,
  mayShowReelPopup,
  recordReelPopupShown,
  REEL_POPUP_ID,
  reelPopupGroup,
} from '@/lib/reelPopup';

const ReelPopup = lazy(() => import('./ReelPopup'));

export type ReelPopupDevice = 'phone' | 'desktop';

const TYPING_PAUSE_MS = 15_000;
const deviceNow = (): ReelPopupDevice => (window.matchMedia('(max-width: 767px)').matches ? 'phone' : 'desktop');

const isEditing = () => {
  const element = document.activeElement;
  return element instanceof HTMLElement && (element.isContentEditable || element.matches('input, textarea, select'));
};

const inView = (selector: string) => [...document.querySelectorAll(selector)].some((element) => {
  const box = element.getBoundingClientRect();
  return box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;
});

/** A dialog or another signup invitation is on screen, or the homepage is showing a free result (which has its own). */
const isBusyScreen = () => Boolean(document.getElementById('starting-result')) || inView('[role="dialog"], [role="alertdialog"], [data-signup-prompt]');

/**
 * Watches a signed-out visit and decides when to show the reel (rules in
 * src/lib/reelPopup.ts). Mounted by App.tsx for signed-out visitors only, so
 * signing in removes it at once. `preview` shows it straight away, with no
 * events and nothing remembered.
 */
export default function ReelPopupHost({ preview = false }: { preview?: boolean }) {
  const { pathname } = useLocation();
  const allowed = isReelPopupPage(pathname);
  const [device, setDevice] = useState<ReelPopupDevice | null>(() => (preview ? deviceNow() : null));
  const visit = useRef({ seconds: 0, scroll: 0, pages: new Set<string>(), typedAt: -Infinity, decided: false });
  const shownAt = useRef(0);

  useEffect(() => {
    visit.current.pages.add(pathname);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      if (room > 200) visit.current.scroll = Math.max(visit.current.scroll, window.scrollY / room);
    };
    const onInput = () => { visit.current.typedAt = performance.now(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('input', onInput, true);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('input', onInput, true);
    };
  }, []);

  useEffect(() => {
    if (preview) return;
    const tick = () => {
      const now = visit.current;
      if (document.visibilityState !== 'visible') return;
      now.seconds += 1;
      if (now.decided || !allowed) return;
      if (!hasShownInterest({ seconds: now.seconds, scroll: now.scroll, pages: now.pages.size })) return;
      if (isEditing() || performance.now() - now.typedAt < TYPING_PAUSE_MS || isBusyScreen()) return;
      const nextDevice = deviceNow();
      // On a phone the cookie strip already takes the bottom of the screen.
      if (nextDevice === 'phone' && getAnalyticsConsent() === 'unknown') return;

      now.decided = true;
      if (!mayShowReelPopup()) return;
      const group = reelPopupGroup();
      const properties = { group, device: nextDevice, page: pathname, seconds: now.seconds, pages: now.pages.size, scroll: Math.round(now.scroll * 100) };
      sendEvent('reel_popup_eligible', properties);
      if (group !== 'popup') return;
      const showing = recordReelPopupShown();
      shownAt.current = performance.now();
      sendEvent('reel_popup_shown', { ...properties, showing });
      sendEvent('signup_prompt_shown', { placement: REEL_POPUP_ID, page: pathname });
      setDevice(nextDevice);
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [allowed, pathname, preview]);

  // Leaving for signup or a page it does not belong on puts it away for this visit.
  useEffect(() => {
    if (!allowed) setDevice(null);
  }, [allowed]);

  const track = useCallback((event: string, properties: Record<string, string | number> = {}) => {
    if (!preview) sendEvent(event, { ...properties, device: device ?? 'desktop', page: pathname, seconds_visible: Math.round((performance.now() - shownAt.current) / 1000) });
  }, [device, pathname, preview]);

  const close = useCallback((method: 'button' | 'escape' | 'outside') => {
    if (!preview) hideReelPopup('closed');
    track('reel_popup_dismissed', { method });
    setDevice(null);
  }, [preview, track]);

  const join = useCallback((placement: 'button' | 'video') => {
    if (!preview) hideReelPopup('clicked');
    track('reel_popup_cta_clicked', { placement });
    if (!preview) sendEvent('conversion_cta_clicked', { cta: REEL_POPUP_ID, page: pathname });
    setDevice(null);
  }, [pathname, preview, track]);

  if (!device || !allowed) return null;
  return (
    <Suspense fallback={null}>
      <ReelPopup device={device} page={pathname} onClose={close} onJoin={join} onVideo={track} />
    </Suspense>
  );
}
