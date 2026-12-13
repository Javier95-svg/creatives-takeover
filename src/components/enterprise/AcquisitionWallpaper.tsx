import { useEffect, useRef } from "react";

/**
 * The /enterprise/applicant-acquisition wallpaper (Javier, 2026-12-13: "swimming
 * dots"): small dots drifting left to right with a slow wave, the page's
 * channel-to-application direction. A few are orange and leave a short trail.
 *
 * Cheap on purpose (perf audits, Oct 2026): one fixed canvas the size of the
 * viewport, a capped dot count, paused while the tab is hidden, and a single
 * still frame for visitors who prefer reduced motion. Colours come from the
 * page's CSS variables, so it follows light and dark mode.
 */

type Dot = { x: number; baseY: number; y: number; r: number; speed: number; amp: number; freq: number; phase: number; accent: boolean };

const DENSITY = 11000; // px² of viewport per dot
const MAX_DOTS = 130;

const makeDots = (width: number, height: number): Dot[] => {
  const count = Math.min(MAX_DOTS, Math.round((width * height) / DENSITY));
  return Array.from({ length: count }, (_, index) => {
    const accent = index % 9 === 0;
    const baseY = Math.random() * height;
    return {
      x: Math.random() * width,
      baseY,
      y: baseY,
      r: accent ? 2.4 + Math.random() * 1.2 : 1 + Math.random() * 1.3,
      speed: (accent ? 0.32 : 0.12) + Math.random() * 0.3,
      amp: 6 + Math.random() * 18,
      freq: 0.0006 + Math.random() * 0.0012,
      phase: Math.random() * Math.PI * 2,
      accent,
    };
  });
};

const AcquisitionWallpaper = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let dots: Dot[] = [];
    let ink = "#0a0a0a";
    let accent = "#ff5a1f";
    let inkAlpha = 0.16;
    let frame = 0;
    let last = 0;

    const readColours = () => {
      const styles = getComputedStyle(canvas);
      ink = styles.getPropertyValue("--acq-fg").trim() || ink;
      accent = styles.getPropertyValue("--acq-accent").trim() || accent;
      inkAlpha = document.documentElement.classList.contains("dark") ? 0.22 : 0.16;
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const widthChanged = window.innerWidth !== width;
      const previousHeight = height;
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      // Phones resize the height as the address bar slides: stretch, don't reshuffle.
      if (widthChanged || !dots.length) dots = makeDots(width, height);
      else if (previousHeight) for (const dot of dots) dot.baseY *= height / previousHeight;
    };

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height);
      for (const dot of dots) {
        dot.y = dot.baseY + Math.sin(time * dot.freq + dot.phase) * dot.amp;
        if (dot.accent) {
          // A short fading trail behind each orange dot.
          const trail = context.createLinearGradient(dot.x - 28, dot.y, dot.x, dot.y);
          trail.addColorStop(0, "transparent");
          trail.addColorStop(1, accent);
          context.globalAlpha = 0.45;
          context.strokeStyle = trail;
          context.lineWidth = dot.r;
          context.beginPath();
          context.moveTo(dot.x - 28, dot.baseY + Math.sin((time - 900) * dot.freq + dot.phase) * dot.amp);
          context.lineTo(dot.x, dot.y);
          context.stroke();
          context.globalAlpha = 0.85;
          context.fillStyle = accent;
        } else {
          context.globalAlpha = inkAlpha;
          context.fillStyle = ink;
        }
        context.beginPath();
        context.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    };

    const tick = (time: number) => {
      const step = last ? Math.min((time - last) / 16.7, 3) : 1;
      last = time;
      for (const dot of dots) {
        dot.x += dot.speed * step;
        if (dot.x - dot.r > width + 30) {
          dot.x = -30;
          dot.baseY = Math.random() * height;
        }
      }
      draw(time);
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (reduceMotion.matches || document.hidden) {
        draw(0);
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    readColours();
    resize();
    start();

    const onResize = () => {
      resize();
      if (reduceMotion.matches) draw(0);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(frame) : start());
    const themeObserver = new MutationObserver(() => {
      readColours();
      if (reduceMotion.matches) draw(0);
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    reduceMotion.addEventListener("change", start);

    return () => {
      cancelAnimationFrame(frame);
      themeObserver.disconnect();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      reduceMotion.removeEventListener("change", start);
    };
  }, []);

  return <canvas ref={canvasRef} className="acq-wallpaper" aria-hidden="true" />;
};

export default AcquisitionWallpaper;
