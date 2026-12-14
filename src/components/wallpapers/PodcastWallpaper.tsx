import "./podcast-wallpaper.css";

// Podcast wallpaper (2026-12-13, "Studio wall", picked by Javier from three
// prototypes): the page becomes the acoustic foam wall of a recording booth,
// lit from above, with a soft red ON AIR glow that comes on at the top. The foam
// fades to a faint trace behind the content column, so text stays clean.

const PodcastWallpaper = () => (
  <div className="pdw" aria-hidden="true" data-crawler-skip>
    <svg className="pdw-foam" width="100%" height="100%" focusable="false">
      <defs>
        <pattern id="pdw-foam" width="56" height="56" patternUnits="userSpaceOnUse">
          {/* One pyramid of foam: lit top face, two side faces, shaded bottom face. */}
          <polygon points="0,0 56,0 28,28" className="pdw-top" />
          <polygon points="56,0 56,56 28,28" className="pdw-right" />
          <polygon points="0,56 56,56 28,28" className="pdw-bottom" />
          <polygon points="0,0 0,56 28,28" className="pdw-left" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#pdw-foam)" />
    </svg>
    <div className="pdw-vignette" />
    <div className="pdw-onair" />
  </div>
);

export default PodcastWallpaper;
