import MarginWallpaper, { Sketch } from "./MarginWallpaper";

// Podcast wallpaper (2026-12-13): the recording studio, in line drawings. A
// microphone, headphones, a waveform, an "ON AIR" sign, a VU meter and a mixer's
// faders sit in the margins, with sound rings spreading in from both edges and
// fading out before the content column. It replaced a full-page "broadcast
// studio" (glows, rings, an equalizer and a perspective grid) that ran behind
// the episode list. Frame and rules: MarginWallpaper.tsx.

const Microphone = () => (
  <Sketch viewBox="0 0 200 220" delay={150}>
    <path pathLength={1} d="M78 30 C78 14 122 14 122 30 L122 92 C122 108 78 108 78 92 Z" />
    <path pathLength={1} d="M84 42 L116 42 M84 54 L116 54 M84 66 L116 66 M84 78 L116 78" />
    <path pathLength={1} d="M64 80 C64 128 136 128 136 80" />
    <path pathLength={1} d="M100 120 L100 170 M70 172 L130 172" />
    <path className="mwp-accent" pathLength={1} d="M150 34 C160 44 160 62 150 72 M160 24 C176 40 176 66 160 82" />
    <path className="mwp-accent" pathLength={1} d="M50 34 C40 44 40 62 50 72 M40 24 C24 40 24 66 40 82" />
  </Sketch>
);

const Headphones = () => (
  <Sketch viewBox="0 0 200 180" delay={450}>
    <path pathLength={1} d="M40 110 L40 90 C40 40 160 40 160 90 L160 110" />
    <path pathLength={1} d="M28 104 L52 104 L52 152 L28 152 C22 152 20 148 20 142 L20 114 C20 108 22 104 28 104 Z" />
    <path pathLength={1} d="M148 104 L172 104 C178 104 180 108 180 114 L180 142 C180 148 178 152 172 152 L148 152 Z" />
    <path className="mwp-accent" pathLength={1} d="M64 128 L72 128 L78 116 L86 140 L94 108 L102 148 L110 120 L118 134 L126 128 L136 128" />
  </Sketch>
);

// A waveform caught mid-sentence: deterministic heights so it never shifts.
const WAVE = Array.from({ length: 19 }, (_, i) => 8 + Math.abs(Math.sin(i * 0.9) * 26 + Math.sin(i * 0.37) * 14));

const Waveform = () => (
  <Sketch viewBox="0 0 200 150" delay={750}>
    {WAVE.map((h, i) => (
      <path key={i} className={i === 9 ? "mwp-accent" : undefined} pathLength={1} d={`M${19 + i * 9} ${70 - h} L${19 + i * 9} ${70 + h}`} />
    ))}
    <path pathLength={1} d="M14 128 L186 128" />
    <circle pathLength={1} cx="100" cy="128" r="6" />
    <text x="100" y="148">listen</text>
  </Sketch>
);

const OnAir = () => (
  <Sketch viewBox="0 0 200 150" delay={300}>
    <path pathLength={1} d="M30 44 C30 36 36 30 44 30 L156 30 C164 30 170 36 170 44 L170 96 C170 104 164 110 156 110 L44 110 C36 110 30 104 30 96 Z" />
    <circle className="mwp-fill-accent" cx="58" cy="70" r="7" />
    <text className="mwp-accent" x="112" y="76">ON AIR</text>
    <path pathLength={1} d="M70 110 L60 136 M130 110 L140 136" />
  </Sketch>
);

const VuMeter = () => (
  <Sketch viewBox="0 0 200 170" delay={600}>
    <path pathLength={1} d="M24 24 L176 24 L176 146 L24 146 Z" />
    <path pathLength={1} d="M44 112 C60 60 140 60 156 112" />
    <path pathLength={1} d="M52 96 L60 100 M70 78 L76 84 M100 68 L100 76 M130 78 L124 84" />
    <path className="mwp-accent" pathLength={1} d="M134 88 C140 92 146 100 148 104 M148 96 L156 100" />
    <path pathLength={1} d="M100 128 L126 82" />
    <circle className="mwp-fill" cx="100" cy="128" r="4" />
    <text x="100" y="164">level</text>
  </Sketch>
);

// Mixer faders, each knob at its own level.
const FADERS = [52, 88, 40, 70, 104];

const Faders = () => (
  <Sketch viewBox="0 0 200 190" delay={900}>
    <path pathLength={1} d="M20 18 L180 18 L180 162 L20 162 Z" />
    {FADERS.map((y, i) => (
      <g key={i}>
        <path pathLength={1} d={`M${48 + i * 26} 36 L${48 + i * 26} 146`} />
        <path className={i === 1 ? "mwp-accent" : undefined} pathLength={1} d={`M${40 + i * 26} ${y} L${56 + i * 26} ${y} L${56 + i * 26} ${y + 12} L${40 + i * 26} ${y + 12} Z`} />
      </g>
    ))}
    <text x="100" y="184">mix</text>
  </Sketch>
);

const PodcastWallpaper = () => (
  <MarginWallpaper
    variant="mwp--pod"
    left={
      <>
        <Microphone />
        <Headphones />
        <Waveform />
      </>
    }
    right={
      <>
        <OnAir />
        <VuMeter />
        <Faders />
      </>
    }
  />
);

export default PodcastWallpaper;
