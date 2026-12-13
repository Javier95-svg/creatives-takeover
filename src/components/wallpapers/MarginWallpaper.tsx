import type { CSSProperties, ReactNode } from "react";
import "./margin-wallpaper.css";

// Shared frame for the "margin" wallpapers (2026-12-13), the pattern Startup
// Pedia's wallpaper started (src/components/startup-pedia/PediaWallpaper.tsx):
// line sketches drawn from the page's own subject sit in the side margins
// outside the 72rem content column, plus one faint texture. Nothing is ever
// drawn behind text: the sketch columns only appear where the margins are wide
// enough to hold them (margin-wallpaper.css), and each texture fades out behind
// the column. Decorative only: hidden from assistive tech and from the crawler
// snapshot. Strokes draw in once on load; reduced motion shows them still.

type SketchProps = {
  viewBox: string;
  delay: number;
  children: ReactNode;
};

/** One sketch. Give drawn elements pathLength={1} so the pen can draw them in. */
export const Sketch = ({ viewBox, delay, children }: SketchProps) => (
  <svg viewBox={viewBox} style={{ ["--mwp-d" as string]: `${delay}ms` } as CSSProperties}>
    {children}
  </svg>
);

type MarginWallpaperProps = {
  /** Page modifier, e.g. "mwp--market": sets the colours and the texture. */
  variant: string;
  left: ReactNode;
  right: ReactNode;
};

const MarginWallpaper = ({ variant, left, right }: MarginWallpaperProps) => (
  <div className={`mwp ${variant}`} aria-hidden="true" data-crawler-skip>
    <div className="mwp-texture" />
    <div className="mwp-col mwp-col--left">{left}</div>
    <div className="mwp-col mwp-col--right">{right}</div>
  </div>
);

export default MarginWallpaper;
