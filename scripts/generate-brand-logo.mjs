// The Creatives Takeover logo, drawn as a vector: the trefoil knot as a glass
// tube (picked 2026-12-17: option C). On light backgrounds it gets a thin dark
// rim so the shape reads; on dark ones it has none (the silver rim was dropped). Every logo file in the app and every favicon is
// rendered from here, so they always match.
//
//   node scripts/generate-brand-logo.mjs
//
// The band is built from thin filled slices along the curve. That gives clean
// cuts where the knot crosses itself, soft light from the upper left across
// the tube, and a colour change that only happens while a strand passes
// under a crossing, where it can't be seen.
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const TAU = Math.PI * 2;
const N = 720;     // slices along the knot

const raw = (t) => [Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t)];
const rawD = (t) => [Math.cos(t) + 4 * Math.cos(2 * t), -Math.sin(t) + 4 * Math.sin(2 * t)];
const TOP = 0.92; // nudge down: the drop shadow falls below the knot

// band: width in a 200 x 200 box; gap: space either side of a strand that passes over.
// rim: a thin metallic edge outside the band so the shape reads at a glance
// on light backgrounds (Javier, 2026-12-17). "silver" is kept for reference only:
// he dropped it on dark backgrounds the same day.
const RIMS = {
  silver: { lit: "#f6f8fc", shade: "#8b94a5" },
  dark: { lit: "#46506a", shade: "#0b1222" },
};
function knotSvg({ pad = 10, background = null, band: BAND = 21, gap: GAP = 4.5, rim = null, rimWidth: RIM = 3.2 } = {}) {
  if (!rim) RIM = 0;
  const sample = [];
  for (let i = 0; i <= N; i++) sample.push(raw((i / N) * TAU));
  const xs = sample.map((p) => p[0]), ys = sample.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const edge = BAND / 2 + RIM + pad;
  const scale = Math.min((200 - 2 * edge) / (maxX - minX), (200 - 2 * edge) / (maxY - minY));
  const offX = 100 - ((minX + maxX) / 2) * scale;
  const offY = 100 - ((minY + maxY) / 2) * scale + TOP;
  const P = (t) => { const [x, y] = raw(t); return [x * scale + offX, y * scale + offY]; };
  const Nrm = (t) => { const [dx, dy] = rawD(t); const l = Math.hypot(dx, dy); return [-dy / l, dx / l]; };
  const speed = (t) => Math.hypot(...rawD(t)) * scale;

  // Where the knot crosses itself; passes alternate over and under.
  const segs = [];
  for (let i = 0; i < N; i++) segs.push([P((i / N) * TAU), P(((i + 1) / N) * TAU), ((i + 0.5) / N) * TAU]);
  const hit = (a, b, c, d) => {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return false;
    const u = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
    const v = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1;
  };
  const pairs = [];
  for (let i = 0; i < N; i++) for (let j = i + 5; j < N; j++) {
    if (i === 0 && j === N - 1) continue;
    if (hit(segs[i][0], segs[i][1], segs[j][0], segs[j][1])) pairs.push([segs[i][2], segs[j][2]]);
  }
  const passes = pairs.flat().sort((a, b) => a - b);
  const OVER = passes.filter((_, k) => k % 2 === 0);
  const UNDER = passes.filter((_, k) => k % 2 === 1);
  const wrap = (t) => ((t % TAU) + TAU) % TAU;
  const dist = (a, b) => { const d = Math.abs(wrap(a) - wrap(b)); return Math.min(d, TAU - d); };
  const halfT = OVER.map((c) => ((BAND / 2 + RIM + GAP + 3) / speed(c)) * 1.6);
  const isOver = (t) => OVER.some((c, k) => dist(t, c) < halfT[k] + 0.04);

  // Colour: teal top loop, blue bottom left, red bottom right; each lighter at its tip.
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const toHex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
  const LOBES = [ // tip, light, deep
    [Math.PI / 3, "#ff4b57", "#b3122a"],
    [Math.PI, "#2ee6b8", "#0a7d83"],
    [(5 * Math.PI) / 3, "#3cb8ff", "#1d45d8"],
  ];
  const under = UNDER.map(wrap).sort((a, b) => a - b);
  const inside = (a, b, x) => (a < b ? x >= a && x < b : x >= a || x < b);
  const base = (t) => {
    const tt = wrap(t);
    const lobe = LOBES.find(([tip]) => [0, 1, 2].some((k) => {
      const a = under[k], b = under[(k + 1) % 3];
      return inside(a, b, wrap(tip)) && inside(a, b, tt);
    }));
    const f = Math.max(0, 1 - dist(t, lobe[0]) / (Math.PI / 3));
    return mix(hex(lobe[2]), hex(lobe[1]), f * f * (3 - 2 * f));
  };
  const colour = (t) => {
    const u = UNDER.find((x) => dist(t, x) < 0.07);
    if (u === undefined) return base(t);
    const f = wrap(t - u + 0.07) / 0.14;
    return mix(base(u - 0.07), base(u + 0.07), Math.max(0, Math.min(1, f)));
  };

  // Glass tube lit from the upper left, the same whichever way the band runs:
  // darker towards both edges, one soft highlight on the side facing the light.
  const LIGHT = [-0.55, -0.83];
  const h = BAND / 2;
  const slice = (t0, t1, v0, v1, fill) => {
    const a = P(t0), b = P(t1), na = Nrm(t0), nb = Nrm(t1);
    const pt = (p, n, v) => `${(p[0] + n[0] * v * h).toFixed(2)},${(p[1] + n[1] * v * h).toFixed(2)}`;
    return `<polygon points="${pt(a, na, v0)} ${pt(b, nb, v0)} ${pt(b, nb, v1)} ${pt(a, na, v1)}" fill="${fill}" stroke="${fill}" stroke-width=".3"/>`;
  };
  const step = (t0, t1) => {
    const tm = (t0 + t1) / 2, c = colour(tm), n = Nrm(tm);
    const side = n[0] * LIGHT[0] + n[1] * LIGHT[1];
    const K = 12;
    let s = "";
    for (let k = 0; k < K; k++) {
      const v0 = -1 + (2 * k) / K, v1 = -1 + (2 * (k + 1)) / K, v = (v0 + v1) / 2;
      const round = Math.sqrt(1 - v * v);
      const highlight = Math.exp(-((v - 0.45 * side) ** 2) / 0.045);
      let col = mix(c, [0, 0, 0], 0.42 * (1 - round));
      col = mix(col, [255, 255, 255], 0.34 * highlight);
      s += slice(t0, t1, v0, v1, toHex(col));
    }
    if (rim) {
      // Brushed-metal edge: bright where it faces the light, darker opposite.
      const r = RIM / h;
      for (const sgn of [-1, 1]) {
        const lam = 0.5 + 0.5 * side * sgn;
        const col = mix(hex(RIMS[rim].shade), hex(RIMS[rim].lit), lam);
        s += sgn < 0 ? slice(t0, t1, -1 - r, -1, toHex(col)) : slice(t0, t1, 1, 1 + r, toHex(col));
      }
    }
    return s;
  };
  const draw = (pred) => {
    let s = "";
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * TAU, t1 = ((i + 1) / N) * TAU;
      if (pred((t0 + t1) / 2)) s += step(t0, t1);
    }
    return s;
  };

  // Cut the band under each strand that passes over, then draw that strand again on top.
  const cuts = OVER.map((c, k) => {
    let d = "";
    for (let j = 0; j <= 48; j++) {
      const p = P(c - halfT[k] + (2 * halfT[k] * j) / 48);
      d += (j ? "L" : "M") + p[0].toFixed(2) + " " + p[1].toFixed(2);
    }
    return `<path d="${d}" fill="none" stroke="#000" stroke-width="${BAND + 2 * RIM + 2 * GAP}" stroke-linejoin="round"/>`;
  }).join("");
  const bg = background ? `<rect width="200" height="200" fill="${background}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200"><defs>`
    + `<mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><rect width="200" height="200" fill="#fff"/>${cuts}</mask>`
    + `<filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.6" flood-color="#020617" flood-opacity=".35"/></filter>`
    + `</defs>${bg}<g filter="url(#shadow)"><g mask="url(#cut)">${draw(() => true)}</g><g>${draw(isOver)}</g></g></svg>`;
}

const render = (svg, px) => sharp(Buffer.from(svg), { density: Math.max(72, (px / 200) * 72 * 4) }).resize(px, px);

// An .ico that holds PNG images (supported by every current browser).
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

const mark = knotSvg();                                  // in-app logo on dark backgrounds, no rim
const markLight = knotSvg({ rim: "dark", gap: 1.2 });    // in-app logo on light backgrounds
const tight = knotSvg({ pad: 3, band: 30, gap: 6 });     // favicons: heavier band, no rim (too small for one)
const tile = knotSvg({ pad: 26, background: "#0b1020" }); // home-screen icons: OSes crop the corners

await render(mark, 512).png({ compressionLevel: 9 }).toFile("src/assets/ct-logo-polished-borders.png");
await render(mark, 512).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile("src/assets/ct-logo-polished-borders.webp");
for (const px of [44, 88, 132]) {
  await render(mark, px).webp({ quality: 92, alphaQuality: 100 }).toFile(`src/assets/ct-logo-small-${px}.webp`);
  await render(markLight, px).webp({ quality: 92, alphaQuality: 100 }).toFile(`src/assets/ct-logo-small-${px}-light.webp`);
}
const small = {};
for (const px of [16, 32, 48]) {
  small[px] = await render(tight, px).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(`public/favicon-${px}x${px}.png`, small[px]);
}
writeFileSync("public/favicon.ico", ico([16, 32, 48].map((size) => ({ size, data: small[size] }))));
await render(tight, 1024).png({ compressionLevel: 9 }).toFile("public/favicon-source.png");
await render(tile, 192).png({ compressionLevel: 9 }).toFile("public/favicon-192x192.png");
await render(tile, 512).png({ compressionLevel: 9 }).toFile("public/favicon.png");
await render(tile, 180).png({ compressionLevel: 9 }).toFile("public/apple-touch-icon.png");
console.log("Brand logo: 8 app images (dark + light), 4 favicons + .ico, 3 home-screen icons.");
