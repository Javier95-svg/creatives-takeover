import './demo-studio-wallpaper.css';

// Demo Studio wallpaper (2026-12-26, "Sketch to product", picked by Javier from
// three prototypes): the page's own promise. A rough idea on squared paper becomes
// a working product as a line passes over it, then goes back to being an idea.

interface BoxProps { x: number; y: number; w: number; h: number; r: number; as: string }
const Box = ({ x, y, w, h, r, as }: BoxProps) => <rect x={x} y={y} width={w} height={h} rx={r} className={as} />;

const COLOURS = ['teal', 'amber', 'blue'];

/** Drawn twice from the same measurements: as a sketch, and finished. */
const pick = (real: boolean) => (finished: string) => (real ? finished : 'sketch');

const Rows = ({ x, y, count, real }: { x: number; y: number; count: number; real: boolean }) => (
  <>
    {Array.from({ length: count }, (_, row) => (
      <g key={row}>
        <circle cx={x + 14} cy={y + row * 44 + 14} r={11} className={pick(real)(COLOURS[row])} />
        <Box x={x + 36} y={y + row * 44 + 5} w={[104, 82, 118][row]} h={7} r={3} as={pick(real)('soft')} />
        <Box x={x + 36} y={y + row * 44 + 18} w={[62, 74, 50][row]} h={6} r={3} as={pick(real)('soft')} />
      </g>
    ))}
  </>
);

const LeftScreens = ({ real }: { real: boolean }) => {
  const as = pick(real);
  return (
    <>
      <Box x={46} y={130} w={250} h={300} r={18} as={as('panel')} />
      <Box x={64} y={150} w={28} h={28} r={8} as={as('blue')} />
      <Box x={104} y={158} w={96} h={10} r={5} as={as('soft')} />
      <Box x={64} y={194} w={100} h={58} r={10} as={as('teal')} />
      <Box x={174} y={194} w={100} h={58} r={10} as={as('amber')} />
      <Rows x={64} y={272} count={3} real={real} />
      <g transform="translate(-52 0)">
        <Box x={28} y={470} w={206} h={250} r={18} as={as('panel')} />
        <Box x={46} y={490} w={96} h={10} r={5} as={as('soft')} />
        {[70, 104, 56, 126, 88].map((height, bar) => <Box key={bar} x={48 + bar * 36} y={664 - height} w={24} h={height} r={5} as={as(['blue', 'blue', 'teal', 'red', 'blue'][bar])} />)}
        <Box x={46} y={682} w={168} h={20} r={8} as={as('blue')} />
      </g>
    </>
  );
};

const RightScreens = ({ real }: { real: boolean }) => {
  const as = pick(real);
  return (
    <>
      <Box x={120} y={120} w={190} h={330} r={30} as={as('panel')} />
      <Box x={184} y={136} w={62} h={8} r={4} as={as('soft')} />
      <Box x={138} y={164} w={154} h={96} r={14} as={as('red')} />
      <Rows x={138} y={280} count={2} real={real} />
      <Box x={138} y={384} w={154} h={38} r={12} as={as('teal')} />
      <g transform="translate(92 0)">
        <Box x={74} y={496} w={250} h={220} r={18} as={as('panel')} />
        <Box x={92} y={516} w={110} h={10} r={5} as={as('soft')} />
        {['amber', 'blue', 'teal', 'red'].map((colour, tile) => <Box key={colour} x={92 + (tile % 2) * 110} y={544 + Math.floor(tile / 2) * 78} w={100} h={66} r={10} as={as(colour)} />)}
      </g>
    </>
  );
};

const Side = ({ side, Screens }: { side: 'left' | 'right'; Screens: typeof LeftScreens }) => (
  <svg className={`dsw-${side}`} viewBox="0 0 360 900" focusable="false">
    <defs>
      {/* Makes the sketch's straight lines look drawn by hand. */}
      <filter id={`dsw-hand-${side}`}><feTurbulence baseFrequency="0.025" numOctaves="2" seed="4" /><feDisplacementMap in="SourceGraphic" scale="5" /></filter>
      <linearGradient id={`dsw-glow-${side}`} x1="0" y1="1" x2="0" y2="0"><stop className="dsw-glow" stopOpacity="0.22" /><stop offset="1" className="dsw-glow" stopOpacity="0" /></linearGradient>
    </defs>
    <g filter={`url(#dsw-hand-${side})`}><Screens real={false} /></g>
    <g className="dsw-real"><Screens real /></g>
    <g className="dsw-scan">
      <path d="M8 100h344" stroke="var(--dsw-teal)" strokeWidth="2" />
      <path d="M8 100h344v-44h-344z" fill={`url(#dsw-glow-${side})`} />
    </g>
  </svg>
);

/**
 * `quiet` once a demo is open: the page then runs edge to edge.
 * `inPage` fills the page's own section instead of the window, so it starts beside the workspace menu.
 */
const DemoStudioWallpaper = ({ quiet = false, inPage = false }: { quiet?: boolean; inPage?: boolean }) => (
  <div className={inPage ? 'dsw dsw-in-page' : 'dsw'} aria-hidden="true" data-crawler-skip data-quiet={quiet ? '' : undefined}>
    <Side side="left" Screens={LeftScreens} />
    <Side side="right" Screens={RightScreens} />
  </div>
);

export default DemoStudioWallpaper;
