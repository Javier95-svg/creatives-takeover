import type { CSSProperties } from "react";
import "./marketplace-wallpaper.css";

// Marketplace wallpaper (2026-12-13, "The right fit", picked by Javier from three
// prototypes): a jigsaw tessellation pressed blind into the page like an embossed
// letterhead, and in the side margins a few pieces inked founder blue and partner
// amber, locked together. The marketplace is about finding the partner that fits.
// The relief fades to a faint trace behind the content column, so text stays clean.

const S = 104; // one piece
const W = 32 * S; // board wider than any screen, centred on the viewport
const H = 22 * S;

const hEdge = (x: number, y: number, s: number, d: number) => {
  const t = s * 0.2 * d;
  return `M${x},${y} L${x + s * 0.37},${y} C${x + s * 0.4},${y} ${x + s * 0.42},${y + t * 0.3} ${x + s * 0.38},${y + t * 0.6} C${x + s * 0.33},${y + t * 1.1} ${x + s * 0.4},${y + t * 1.3} ${x + s * 0.5},${y + t * 1.3} C${x + s * 0.6},${y + t * 1.3} ${x + s * 0.67},${y + t * 1.1} ${x + s * 0.62},${y + t * 0.6} C${x + s * 0.58},${y + t * 0.3} ${x + s * 0.6},${y} ${x + s * 0.63},${y} L${x + s},${y}`;
};
const vEdge = (x: number, y: number, s: number, d: number) => {
  const t = s * 0.2 * d;
  return `M${x},${y} L${x},${y + s * 0.37} C${x},${y + s * 0.4} ${x + t * 0.3},${y + s * 0.42} ${x + t * 0.6},${y + s * 0.38} C${x + t * 1.1},${y + s * 0.33} ${x + t * 1.3},${y + s * 0.4} ${x + t * 1.3},${y + s * 0.5} C${x + t * 1.3},${y + s * 0.6} ${x + t * 1.1},${y + s * 0.67} ${x + t * 0.6},${y + s * 0.62} C${x + t * 0.3},${y + s * 0.58} ${x},${y + s * 0.6} ${x},${y + s * 0.63} L${x},${y + s}`;
};
// Tabs alternate in a checkerboard, so the board repeats every 2 x 2 pieces.
const dir = (i: number, j: number) => ((i + j) % 2 === 0 ? 1 : -1);

// One 2 x 2 tile. Edges on the far borders are repeated so tabs that cross a
// tile border are drawn from both sides.
const TILE = (() => {
  const parts: string[] = [];
  for (let j = 0; j <= 2; j++) for (let i = 0; i < 2; i++) parts.push(hEdge(i * S, j * S, S, dir(i, j)));
  for (let i = 0; i <= 2; i++) for (let j = 0; j < 2; j++) parts.push(vEdge(i * S, j * S, S, dir(i, j)));
  return parts.join(" ");
})();

const tail = (edge: string) => edge.replace(/^M\S+ /, "");
const piece = (i: number, j: number) => {
  const x = i * S;
  const y = j * S;
  return [
    `M${x},${y}`,
    tail(hEdge(x, y, S, dir(i, j))),
    tail(vEdge(x + S, y, S, dir(i + 1, j))),
    tail(hEdge(x + S, y + S, -S, -dir(i, j + 1))),
    tail(vEdge(x, y + S, -S, -dir(i, j))),
    "Z",
  ].join(" ");
};

// Board column 16 sits on the viewport centre, so columns 8-9 and 22-23 land in
// the side margins on laptop and desktop widths.
const PIECES: { i: number; j: number; tone: "blue" | "amber"; delay: number }[] = [
  { i: 9, j: 2, tone: "blue", delay: 200 },
  { i: 9, j: 3, tone: "amber", delay: 420 },
  { i: 22, j: 1, tone: "amber", delay: 320 },
  { i: 23, j: 1, tone: "blue", delay: 540 },
  { i: 8, j: 7, tone: "amber", delay: 660 },
  { i: 22, j: 6, tone: "blue", delay: 760 },
  { i: 22, j: 7, tone: "amber", delay: 980 },
];

const MarketplaceWallpaper = () => (
  <div className="mkw" aria-hidden="true" data-crawler-skip>
    <svg className="mkw-board" width={W} height={H} viewBox={`0 0 ${W} ${H}`} focusable="false">
      <defs>
        <pattern id="mkw-tile" width={2 * S} height={2 * S} patternUnits="userSpaceOnUse">
          <path d={TILE} className="mkw-hi" transform="translate(1 1)" />
          <path d={TILE} className="mkw-sh" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#mkw-tile)" />
      <g className="mkw-pieces">
        {PIECES.map((p) => (
          <path
            key={`${p.i}-${p.j}`}
            d={piece(p.i, p.j)}
            className={`mkw-piece mkw-piece--${p.tone}`}
            style={{ ["--mkw-d" as string]: `${p.delay}ms` } as CSSProperties}
          />
        ))}
      </g>
    </svg>
  </div>
);

export default MarketplaceWallpaper;
