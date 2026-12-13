import MarginWallpaper, { Sketch } from "./MarginWallpaper";

// Newspaper wallpaper (2026-12-13): the print room, in ink and the editor's red
// pencil. A front page, proof marks, a pull quote, a printer's registration
// mark, a rolled paper and a halftone patch sit in the margins, with column
// rules that fade out before the content column. It replaced a full-page
// version (column rules, print lines, colour strips and "FOUNDER EDITION" /
// "TREND DESK" tags) that ran behind the text. Frame and rules: MarginWallpaper.tsx.

const FrontPage = () => (
  <Sketch viewBox="0 0 190 220" delay={150}>
    <path pathLength={1} d="M20 14 L170 14 L170 206 L20 206 Z" />
    <path pathLength={1} d="M34 32 L156 32" />
    <path pathLength={1} d="M34 42 L156 42 M34 46 L156 46" />
    <path className="mwp-accent" pathLength={1} d="M34 62 L140 62" />
    <path pathLength={1} d="M34 74 L118 74" />
    <path pathLength={1} d="M34 92 L96 92 L96 140 L34 140 Z M34 92 L96 140 M96 92 L34 140" />
    <path pathLength={1} d="M106 92 L156 92 M106 102 L156 102 M106 112 L150 112 M106 122 L156 122 M106 132 L144 132" />
    <path pathLength={1} d="M34 156 L84 156 M34 166 L80 166 M34 176 L84 176 M34 186 L70 186" />
    <path pathLength={1} d="M100 154 L100 190" />
    <path pathLength={1} d="M108 156 L156 156 M108 166 L152 166 M108 176 L156 176 M108 186 L138 186" />
  </Sketch>
);

const ProofMarks = () => (
  <Sketch viewBox="0 0 200 170" delay={450}>
    <path pathLength={1} d="M22 40 L178 40 M22 76 L178 76 M22 112 L150 112" />
    <path className="mwp-accent" pathLength={1} d="M70 46 L80 30 L90 46" />
    <path className="mwp-accent" pathLength={1} d="M118 70 C130 62 146 62 154 70 C160 76 152 84 146 80" />
    <path className="mwp-accent" pathLength={1} d="M36 120 C52 104 70 104 84 120" />
    <text className="mwp-accent" x="168" y="114">¶</text>
    <circle className="mwp-accent" pathLength={1} cx="100" cy="146" r="18" />
    <text className="mwp-accent" x="100" y="150">stet</text>
  </Sketch>
);

const PullQuote = () => (
  <Sketch viewBox="0 0 200 160" delay={750}>
    <path pathLength={1} d="M40 52 C24 56 22 78 36 80 C48 82 50 66 40 64 C40 58 44 54 50 52" />
    <path pathLength={1} d="M76 52 C60 56 58 78 72 80 C84 82 86 66 76 64 C76 58 80 54 86 52" />
    <path pathLength={1} d="M100 62 L176 62 M100 76 L168 76 M28 98 L176 98 M28 112 L150 112" />
    <path className="mwp-accent" pathLength={1} d="M28 130 L60 130" />
    <text x="110" y="134">quote</text>
  </Sketch>
);

const Registration = () => (
  <Sketch viewBox="0 0 200 180" delay={300}>
    <circle pathLength={1} cx="100" cy="78" r="44" />
    <circle pathLength={1} cx="100" cy="78" r="22" />
    <path pathLength={1} d="M100 18 L100 138 M40 78 L160 78" />
    <circle className="mwp-accent" pathLength={1} cx="58" cy="162" r="7" />
    <circle pathLength={1} cx="86" cy="162" r="7" />
    <circle pathLength={1} cx="114" cy="162" r="7" />
    <circle className="mwp-fill" cx="142" cy="162" r="7" />
  </Sketch>
);

const RolledPaper = () => (
  <Sketch viewBox="0 0 200 170" delay={600}>
    <path pathLength={1} d="M30 60 C30 46 50 40 60 50 L170 50 C182 50 182 70 170 70 L60 70 C50 80 30 74 30 60 Z" />
    <path pathLength={1} d="M30 60 L30 112 C30 126 50 130 60 120 L170 120 L170 70" />
    <path pathLength={1} d="M60 70 L60 120" />
    <path className="mwp-accent" pathLength={1} d="M108 50 L108 120 M122 50 L122 120" />
    <path pathLength={1} d="M70 86 L100 86 M70 96 L96 96 M130 86 L160 86 M130 96 L156 96 M130 106 L160 106" />
    <text x="115" y="152">this week</text>
  </Sketch>
);

// Newsprint halftone: dots that shrink across the patch, as on a printed photo.
const HALFTONE = Array.from({ length: 7 }, (_, row) =>
  Array.from({ length: 7 }, (_, col) => ({ x: 46 + col * 18, y: 32 + row * 18, r: Math.max(0.8, 7 - (col + row) * 0.55) })),
).flat();

const Halftone = () => (
  <Sketch viewBox="0 0 200 190" delay={900}>
    <path pathLength={1} d="M30 16 L170 16 L170 156 L30 156 Z" />
    {HALFTONE.map((dot) => (
      <circle key={`${dot.x}-${dot.y}`} className="mwp-fill" cx={dot.x} cy={dot.y} r={dot.r} />
    ))}
    <text x="100" y="180">fig. 1</text>
  </Sketch>
);

const NewspaperWallpaper = () => (
  <MarginWallpaper
    variant="mwp--news"
    left={
      <>
        <FrontPage />
        <ProofMarks />
        <PullQuote />
      </>
    }
    right={
      <>
        <Registration />
        <RolledPaper />
        <Halftone />
      </>
    }
  />
);

export default NewspaperWallpaper;
