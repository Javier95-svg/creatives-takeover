import "./newspaper-wallpaper.css";

// Newspaper wallpaper (2026-12-13, "Newsprint", picked by Javier from three
// prototypes): the page becomes warm newsprint with paper grain and fibres, and
// slightly misregistered cyan, magenta and yellow halftone dots bleed in from the
// top-left and bottom-right corners, as on a real press sheet. The paper tone and
// grain are all that sit behind the text; the halftone stays in the side margins.

const svgUri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

// Fine paper grain and long horizontal fibres, rasterised once as tiles.
const GRAIN = svgUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .40  0 0 0 0 .32  0 0 0 .55 0"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>`,
);
const FIBRES = svgUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><filter id="f"><feTurbulence type="fractalNoise" baseFrequency=".004 .35" numOctaves="2" seed="9" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .45  0 0 0 0 .38  0 0 0 .35 0"/></filter><rect width="100%" height="100%" filter="url(#f)"/></svg>`,
);

// Three process-colour screens at their classic angles, each nudged off register.
const Halftone = ({ id }: { id: string }) => (
  <svg width="100%" height="100%" focusable="false">
    <defs>
      <pattern id={`${id}-y`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(0) translate(1 1)">
        <circle cx="4.5" cy="4.5" r="2.1" fill="#f4c400" />
      </pattern>
      <pattern id={`${id}-c`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
        <circle cx="4.5" cy="4.5" r="2.1" fill="#0aa3d8" />
      </pattern>
      <pattern id={`${id}-m`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(75) translate(2 2)">
        <circle cx="4.5" cy="4.5" r="2.1" fill="#e2187f" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id}-y)`} />
    <rect width="100%" height="100%" fill={`url(#${id}-c)`} transform="translate(3 1)" />
    <rect width="100%" height="100%" fill={`url(#${id}-m)`} transform="translate(-2 2)" />
  </svg>
);

const NewspaperWallpaper = () => (
  <div className="npw" aria-hidden="true" data-crawler-skip>
    <div className="npw-grain" style={{ backgroundImage: `${GRAIN}, ${FIBRES}` }} />
    <div className="npw-corners">
      <div className="npw-ht npw-ht--tl">
        <Halftone id="npw-tl" />
      </div>
      <div className="npw-ht npw-ht--br">
        <Halftone id="npw-br" />
      </div>
    </div>
  </div>
);

export default NewspaperWallpaper;
