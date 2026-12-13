// Startup Pedia's own wallpaper (2026-12-13): the notebook's margins. Faint
// fountain-pen sketches of the frameworks the entries explain (a funnel, a 2x2,
// TAM/SAM/SOM, a growth curve, the Build / Narrow / Pivot / Stop fork, interview
// tallies) sit in the side margins, plus a dot grid on the paper.
//
// Readability is the rule: the sketches only exist in the margins outside the
// 72rem content column (startup-pedia.css hides them where those margins are too
// narrow), and the dot grid fades behind the column, so no text ever sits on a
// drawing. Decorative only: hidden from assistive tech and from the crawler
// snapshot. The strokes draw in once on load; reduced motion shows them still.

import type { CSSProperties } from "react";

type SketchProps = { delay: number };

const d = (delay: number) => ({ ["--spw-d" as string]: `${delay}ms` }) as CSSProperties;

function Funnel({ delay }: SketchProps) {
  return (
    <svg viewBox="0 0 200 220" style={d(delay)}>
      <path pathLength={1} d="M28 42 C70 39 130 41 172 38" />
      <path pathLength={1} d="M28 42 L80 120 L80 184" />
      <path pathLength={1} d="M172 38 L121 119 L121 172 L80 184" />
      <path pathLength={1} d="M45 67 C80 65 120 68 155 65" />
      <path pathLength={1} d="M62 93 C88 91 112 94 138 92" />
      <path pathLength={1} d="M100 192 L100 210 M93 203 L100 211 L107 203" />
      <text x="100" y="59">reach</text>
      <text x="100" y="85">talk</text>
      <text x="100" y="111">pay</text>
    </svg>
  );
}

function Matrix({ delay }: SketchProps) {
  return (
    <svg viewBox="0 0 200 200" style={d(delay)}>
      <path pathLength={1} d="M30 170 L30 25 M24 34 L30 24 L36 34" />
      <path pathLength={1} d="M30 170 L180 170 M171 164 L181 170 L171 176" />
      <path className="spw-dash" d="M105 32 L105 166" />
      <path className="spw-dash" d="M34 98 L176 98" />
      <path pathLength={1} d="M66 48 L70 58 L81 59 L72 66 L75 77 L66 71 L57 77 L60 66 L51 59 L62 58 Z" />
      <path className="spw-red" pathLength={1} d="M42 62 C42 38 92 36 91 62 C90 86 44 88 42 60" />
      <text x="18" y="100" transform="rotate(-90 18 100)">impact</text>
      <text x="150" y="190">effort</text>
    </svg>
  );
}

function MarketCircles({ delay }: SketchProps) {
  return (
    <svg viewBox="0 0 200 200" style={d(delay)}>
      <circle pathLength={1} cx="100" cy="104" r="80" />
      <circle pathLength={1} cx="100" cy="116" r="54" />
      <circle className="spw-red" pathLength={1} cx="100" cy="132" r="26" />
      <text x="100" y="45">TAM</text>
      <text x="100" y="82">SAM</text>
      <text x="100" y="136">SOM</text>
    </svg>
  );
}

function GrowthCurve({ delay }: SketchProps) {
  return (
    <svg viewBox="0 0 200 190" style={d(delay)}>
      <path pathLength={1} d="M28 160 L28 24 M22 33 L28 23 L34 33" />
      <path pathLength={1} d="M28 160 L182 160 M173 154 L183 160 L173 166" />
      <path pathLength={1} d="M34 150 C70 148 100 145 120 130 C140 115 152 80 168 34" />
      <path className="spw-red" pathLength={1} d="M118 92 C134 90 160 92 176 90" />
      <text x="147" y="84">PMF?</text>
      <text x="160" y="180">time</text>
    </svg>
  );
}

function DecisionFork({ delay }: SketchProps) {
  return (
    <svg viewBox="0 0 220 200" style={d(delay)}>
      <path pathLength={1} d="M78 22 L142 20 L143 52 L77 53 Z" />
      <text x="110" y="42">evidence</text>
      <path pathLength={1} d="M100 56 L44 116 M44 105 L43 117 L55 114" />
      <path pathLength={1} d="M106 56 L88 126 M83 116 L88 127 L95 118" />
      <path pathLength={1} d="M114 56 L132 126 M125 118 L132 127 L137 116" />
      <path pathLength={1} d="M120 56 L176 116 M165 114 L177 117 L176 105" />
      <text x="38" y="138">Build</text>
      <text x="86" y="148">Narrow</text>
      <text x="136" y="148">Pivot</text>
      <text x="184" y="138">Stop</text>
      <path className="spw-red" pathLength={1} d="M18 146 C30 144 46 147 58 145" />
    </svg>
  );
}

function Interviews({ delay }: SketchProps) {
  return (
    <svg viewBox="0 0 200 180" style={d(delay)}>
      <path
        pathLength={1}
        d="M30 32 C30 21 39 15 50 15 L150 15 C162 15 170 22 170 32 L170 80 C170 90 162 96 150 96 L82 96 L58 118 L63 96 L50 96 C39 96 30 90 30 80 Z"
      />
      <text className="spw-big" x="100" y="72">?</text>
      <path pathLength={1} d="M48 138 L48 170 M60 138 L60 170 M72 138 L72 170 M84 138 L84 170 M42 164 L92 143" />
      <path className="spw-red" pathLength={1} d="M110 138 L110 170 M122 138 L122 170" />
      <text x="160" y="160">talk to 5</text>
    </svg>
  );
}

const PediaWallpaper = () => (
  <div className="spw" aria-hidden="true" data-crawler-skip>
    <div className="spw-dots" />
    <div className="spw-col spw-col--left">
      <Funnel delay={150} />
      <Matrix delay={450} />
      <Interviews delay={750} />
    </div>
    <div className="spw-col spw-col--right">
      <MarketCircles delay={300} />
      <GrowthCurve delay={600} />
      <DecisionFork delay={900} />
    </div>
  </div>
);

export default PediaWallpaper;
