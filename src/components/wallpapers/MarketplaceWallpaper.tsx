import MarginWallpaper, { Sketch } from "./MarginWallpaper";

// Marketplace wallpaper (2026-12-13): blueprint lines of what happens on the
// page, partner companies reviewed by our team whose decks founders read and
// whom they message. A pitch-deck slide, a message, a founder joined to a
// partner, a "reviewed" seal, a partner's card and the work they deliver (a
// site, operations), in the margins only. Frame and rules: MarginWallpaper.tsx.

const Deck = () => (
  <Sketch viewBox="0 0 200 170" delay={150}>
    <path pathLength={1} d="M20 20 L180 20 L180 120 L20 120 Z" />
    <path pathLength={1} d="M36 40 L110 40" />
    <path pathLength={1} d="M36 52 L86 52" />
    <path pathLength={1} d="M48 104 L48 86 M72 104 L72 74 M96 104 L96 80 M120 104 L120 64" />
    <path className="mwp-accent" pathLength={1} d="M144 104 L144 50" />
    <path pathLength={1} d="M38 106 L162 106" />
    <path pathLength={1} d="M100 120 L100 140 M76 152 L100 140 L124 152" />
    <text x="100" y="166">deck</text>
  </Sketch>
);

const Message = () => (
  <Sketch viewBox="0 0 200 160" delay={450}>
    <path pathLength={1} d="M24 40 L176 40 L176 132 L24 132 Z" />
    <path pathLength={1} d="M24 42 L100 96 L176 42" />
    <path pathLength={1} d="M24 132 L80 86 M176 132 L120 86" />
    <path className="mwp-accent" pathLength={1} d="M132 12 L186 12 C192 12 196 16 196 22 L196 38 C196 44 192 48 186 48 L160 48 L150 58 L151 48 L132 48 C126 48 122 44 122 38 L122 22 C122 16 126 12 132 12 Z" />
    <circle className="mwp-fill-accent" cx="146" cy="30" r="2.5" />
    <circle className="mwp-fill-accent" cx="159" cy="30" r="2.5" />
    <circle className="mwp-fill-accent" cx="172" cy="30" r="2.5" />
  </Sketch>
);

const Connection = () => (
  <Sketch viewBox="0 0 200 170" delay={750}>
    <circle pathLength={1} cx="44" cy="60" r="22" />
    <circle pathLength={1} cx="44" cy="54" r="7" />
    <path pathLength={1} d="M30 74 C34 64 54 64 58 74" />
    <path pathLength={1} d="M138 44 L182 44 L182 88 L138 88 Z" />
    <path pathLength={1} d="M148 88 L148 64 L160 64 L160 88 M166 56 L174 56 M166 66 L174 66 M146 54 L154 54" />
    <path className="mwp-accent" pathLength={1} d="M68 62 C92 40 112 40 136 62" />
    <path className="mwp-accent" pathLength={1} d="M127 54 L136 62 L124 65" />
    <text x="44" y="108">founder</text>
    <text x="160" y="108">partner</text>
    <path className="mwp-dash" d="M44 120 C70 150 130 150 160 120" />
  </Sketch>
);

const ReviewedSeal = () => (
  <Sketch viewBox="0 0 200 190" delay={300}>
    <path
      pathLength={1}
      d="M100 18 L112 30 L129 27 L134 43 L150 50 L146 67 L156 81 L144 93 L146 110 L129 115 L121 130 L104 125 L90 135 L79 122 L62 121 L59 104 L45 94 L52 79 L46 63 L61 54 L64 37 L81 36 L90 21 Z"
    />
    <circle pathLength={1} cx="100" cy="76" r="34" />
    <path className="mwp-accent" pathLength={1} d="M84 77 L96 89 L118 64" />
    <path pathLength={1} d="M78 128 L68 172 L86 162 L96 178 L104 132" />
    <path pathLength={1} d="M122 128 L132 172 L114 162 L104 178" />
    <text x="100" y="152">reviewed</text>
  </Sketch>
);

const PartnerCard = () => (
  <Sketch viewBox="0 0 200 150" delay={600}>
    <path pathLength={1} d="M18 24 L182 24 L182 124 L18 124 Z" />
    <circle pathLength={1} cx="52" cy="62" r="18" />
    <path pathLength={1} d="M82 52 L160 52" />
    <path pathLength={1} d="M82 66 L138 66" />
    <path pathLength={1} d="M34 98 L96 98 M34 108 L80 108" />
    <path className="mwp-accent" pathLength={1} d="M120 92 L166 92 L166 112 L120 112 Z" />
    <text className="mwp-accent" x="143" y="106">deck</text>
  </Sketch>
);

const Delivery = () => (
  <Sketch viewBox="0 0 210 180" delay={900}>
    <path pathLength={1} d="M14 22 L150 22 L150 116 L14 116 Z" />
    <path pathLength={1} d="M14 38 L150 38" />
    <circle className="mwp-fill" cx="24" cy="30" r="2.5" />
    <circle className="mwp-fill" cx="33" cy="30" r="2.5" />
    <path pathLength={1} d="M28 54 L92 54 M28 66 L74 66" />
    <path pathLength={1} d="M100 52 L136 52 L136 92 L100 92 Z" />
    <path pathLength={1} d="M28 82 L58 82 L58 100 L28 100 Z" />
    <circle pathLength={1} cx="160" cy="128" r="26" />
    <circle className="mwp-accent" pathLength={1} cx="160" cy="128" r="9" />
    <path pathLength={1} d="M160 96 L160 104 M160 152 L160 160 M128 128 L136 128 M184 128 L192 128 M138 106 L143 111 M177 145 L182 150 M182 106 L177 111 M143 145 L138 150" />
    <text x="82" y="140">build · run</text>
  </Sketch>
);

const MarketplaceWallpaper = () => (
  <MarginWallpaper
    variant="mwp--market"
    left={
      <>
        <Deck />
        <Message />
        <Connection />
      </>
    }
    right={
      <>
        <ReviewedSeal />
        <PartnerCard />
        <Delivery />
      </>
    }
  />
);

export default MarketplaceWallpaper;
