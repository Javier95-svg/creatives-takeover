import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import cover from '@/assets/reel/founders-compass-cover.webp';
import reel from '@/assets/reel/founders-compass.mp4';
import { useCTAAttribution } from '@/hooks/useCTAAttribution';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { REEL_POPUP_ID } from '@/lib/reelPopup';
import type { ReelPopupDevice } from './ReelPopupHost';
import './reel-popup.css';

interface Props {
  device: ReelPopupDevice;
  page: string;
  onClose: (method: 'button' | 'escape' | 'outside') => void;
  onJoin: (placement: 'button' | 'video') => void;
  onVideo: (event: 'reel_popup_played' | 'reel_popup_completed') => void;
}

/** From here to the end the reel shows its own "Join Today" button. */
const ENDING_STARTS_AT = 28.6;
const SIGNUP_PATH = `/signup?source=${REEL_POPUP_ID}`;

const savesData = () => Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);

/** The cookie strip sits at the bottom of the screen; the card stays above it. */
function useCookieStripHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const measure = () => setHeight(Math.round(document.querySelector('[data-testid="cookie-consent"]')?.getBoundingClientRect().height ?? 0));
    measure();
    const timer = window.setInterval(measure, 500);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
    };
  }, []);
  return height;
}

/**
 * The reel card. Desktop: a vertical card in the middle of a dimmed page,
 * playing with sound. Phone: a small card at the bottom that opens to the same
 * centred card on tap. Clicking outside closes it; the page still scrolls.
 */
export default function ReelPopup({ device, page, onClose, onJoin, onVideo }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const card = useRef<HTMLElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const { set: setAttribution } = useCTAAttribution();
  const [open, setOpen] = useState(device === 'desktop');
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  /** The browser refused sound because nobody has clicked on the page yet. */
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [ending, setEnding] = useState(false);
  const strip = useCookieStripHeight();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="dialog"]:not([data-reel-popup])')) onClose('escape');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The centred card takes focus, so the keyboard reaches its buttons first, and gives it back.
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    card.current?.focus({ preventScroll: true });
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }); };
  }, [open]);

  // Desktop starts by itself, unless the visitor asked for less motion or data.
  // On a phone, opening the card is the request to play.
  useEffect(() => {
    if (!open || (device === 'desktop' && (reducedMotion || savesData()))) return;
    const element = video.current;
    if (!element) return;
    element.play().catch((error: unknown) => {
      if (!(error instanceof DOMException) || error.name !== 'NotAllowedError' || !element.isConnected) return;
      element.muted = true;
      setMuted(true);
      setSoundBlocked(true);
      void element.play().catch(() => { /* The play button stays. */ });
    });
  }, [open, device, reducedMotion]);

  // Then the first click or key press anywhere turns the sound on.
  useEffect(() => {
    if (!soundBlocked) return;
    const allow = (event: Event) => {
      setSoundBlocked(false);
      // The sound button does it itself.
      if (event.target instanceof Element && event.target.closest('[data-reel-sound]')) return;
      if (video.current) video.current.muted = false;
      setMuted(false);
    };
    document.addEventListener('click', allow, true);
    document.addEventListener('keydown', allow, true);
    return () => {
      document.removeEventListener('click', allow, true);
      document.removeEventListener('keydown', allow, true);
    };
  }, [soundBlocked]);

  const join = (placement: 'button' | 'video') => {
    setAttribution(REEL_POPUP_ID, page);
    onJoin(placement);
  };

  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) {
      onVideo('reel_popup_played');
      void element.play().catch(() => { /* The play button stays. */ });
    } else element.pause();
  };

  return (
    <>
    {open && <div className="reel-popup__backdrop" data-testid="reel-popup-backdrop" onClick={() => onClose('outside')} aria-hidden="true" />}
    <aside
      ref={card}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-label="The Founders' Compass, a short video about Creatives Takeover"
      data-reel-popup=""
      data-testid="reel-popup"
      className={`reel-popup ${open ? 'reel-popup--open' : 'reel-popup--small'}`}
      style={{ '--reel-strip': `${strip}px` } as React.CSSProperties}
    >
      <button type="button" className="reel-popup__round reel-popup__close" onClick={() => onClose('button')} aria-label="Close video">
        <X aria-hidden="true" />
      </button>

      {open ? (
        <div className="reel-popup__stage">
          <video
            ref={video}
            src={reel}
            poster={cover}
            muted={muted}
            playsInline
            preload="metadata"
            aria-label="Animated video. Fast is easy. Who is it for? What do they need? The Founders' Compass. Free to start. No equity."
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => onVideo('reel_popup_completed')}
            onTimeUpdate={(event) => setEnding(event.currentTarget.currentTime >= ENDING_STARTS_AT)}
          />
          {ending && <Link to={SIGNUP_PATH} onClick={() => join('video')} className="reel-popup__ending" aria-hidden="true" tabIndex={-1} />}
          <div className="reel-popup__controls">
            <button type="button" className="reel-popup__round" onClick={toggle} aria-label={playing ? 'Pause video' : 'Play video'}>
              {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            </button>
            <button
              type="button"
              data-reel-sound=""
              className="reel-popup__round"
              onClick={() => setMuted((value) => !value)}
              aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
            >
              {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="reel-popup__thumb"
          onClick={() => { onVideo('reel_popup_played'); setOpen(true); }}
          aria-label="Play video"
        >
          <img src={cover} alt="" width="72" height="104" />
          <Play aria-hidden="true" />
        </button>
      )}

      <div className="reel-popup__foot">
        {!open && <p className="reel-popup__title">The Founders&rsquo; Compass</p>}
        <p className="reel-popup__line">Free to start. No equity.</p>
        <Link to={SIGNUP_PATH} onClick={() => join('button')} className="reel-popup__join">Join Today</Link>
      </div>
    </aside>
    </>
  );
}
