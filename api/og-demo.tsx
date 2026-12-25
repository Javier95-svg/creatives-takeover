// Vercel Edge Function: the 1200x630 preview card of a published demo.
//
// Served at /og/demo/:publicId (vercel.json), not under /api/, because robots.txt
// disallows /api/ and LinkedIn and Facebook obey it. The card shows the product
// itself: a small drawing of its first screen, from the same data the demo plays.
// The brand mark follows the demo's own rule (Rising and Pro may remove it).

export const config = { runtime: 'edge' };

import { ImageResponse } from '@vercel/og';
import { loadSafeImageDataUrl, truncate } from './_og-image';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://rcjlaybjnozqbsoxzboa.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' };

const text = (value: unknown, max: number) => (typeof value === 'string' || typeof value === 'number' ? truncate(String(value), max) : '');
const list = (value: unknown): any[] => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);

/** Up to four lines that say what is on the first screen, whatever blocks it uses. */
function firstRows(prototype: any): Array<{ title: string; meta: string; badge: string }> {
  return list(list(prototype?.screens)[0]?.blocks).flatMap((block) => {
    const rows = block.type === 'list' || block.type === 'stats' ? list(block.items)
      : block.type === 'detail' ? list(block.rows)
      : block.type === 'form' ? list(block.fields)
      : block.type === 'board' ? list(block.columns).flatMap((column) => list(column.cards))
      : block.type === 'schedule' ? list(block.days).flatMap((day) => list(day.slots)) : [];
    return rows.map((row) => {
      const badge = text(row.badge?.label ?? (row.title ? row.value : ''), 14);
      // A badge takes about a third of the row.
      return { title: text(row.title ?? row.label, badge ? 20 : 30), meta: text(row.meta ?? row.time ?? (row.title ? '' : row.value), badge ? 26 : 40), badge };
    });
  }).filter((row) => row.title).slice(0, 4);
}

/** Black or white, whichever reads on the brand colour. */
function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111111' : '#ffffff';
}

async function mark(origin: string): Promise<string | null> {
  try {
    const response = await fetch(`${origin}/brand/ct-mark-112.png`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok || !(response.headers.get('content-type') ?? '').startsWith('image/png')) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return `data:image/png;base64,${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;
  } catch { return null; }
}

export default async function handler(request: Request) {
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') ?? '').trim();
  let demo: any = null;
  let showMark = true;
  if (/^[A-Za-z0-9_-]{4,64}$/.test(id) && SUPABASE_KEY) {
    try {
      const [rows, allowed] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/demo_studio_demos?public_id=eq.${encodeURIComponent(id)}&status=eq.published&select=*,demo_studio_demo_steps(asset_url,position)&limit=1`, { headers }).then((response) => (response.ok ? response.json() : [])),
        fetch(`${SUPABASE_URL}/rest/v1/rpc/demo_show_watermark_v1`, { method: 'POST', headers, body: JSON.stringify({ p_public_id: id }) }).then((response) => (response.ok ? response.json() : true)),
      ]);
      demo = Array.isArray(rows) ? rows[0] ?? null : null;
      showMark = allowed !== false;
    } catch { /* The generic card below. */ }
  }

  const prototype = demo?.prototype ?? null;
  const name = text(prototype?.productName ?? demo?.title, 40) || 'Interactive demo';
  const tagline = text(prototype?.tagline, 110) || 'A short demo you can click through.';
  const color = /^#[0-9a-f]{6}$/i.test(prototype?.color ?? '') ? prototype.color : '#32b8c6';
  const night = prototype?.look === 'night';
  const paper = night ? '#1b1e26' : '#ffffff';
  const ink = night ? '#f0f1f4' : '#17191f';
  const quiet = night ? '#a2a8b6' : '#5c6370';
  const rule = night ? '#2d313c' : '#e4e6eb';
  const rows = firstRows(prototype);
  const menu = list(prototype?.screens).slice(0, 5).map((screen) => text(screen.label, 12));
  const firstStep = list(demo?.demo_studio_demo_steps).sort((a, b) => a.position - b.position)[0];
  const [logo, shot] = await Promise.all([showMark ? mark(url.origin) : null, prototype ? null : loadSafeImageDataUrl(firstStep?.asset_url)]);

  return new ImageResponse(
    (
      <div style={{ width: '1200px', height: '630px', display: 'flex', background: '#10141b', position: 'relative', overflow: 'hidden', fontFamily: 'Inter, sans-serif' }}>
        <div style={{ display: 'flex', position: 'absolute', left: 0, top: 0, width: '1200px', height: '12px', background: color }} />
        <div style={{ display: 'flex', flexDirection: 'column', width: '480px', padding: '84px 0 56px 64px', color: '#ffffff' }}>
          <div style={{ display: 'flex', fontSize: name.length > 22 ? '46px' : '58px', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.05 }}>{name}</div>
          <div style={{ display: 'flex', marginTop: '22px', fontSize: '26px', lineHeight: 1.35, color: '#c3c9d4' }}>{tagline}</div>
          <div style={{ display: 'flex', marginTop: '34px' }}>
            <div style={{ display: 'flex', padding: '14px 26px', borderRadius: '12px', background: '#ffffff', color: '#10141b', fontSize: '24px', fontWeight: 600 }}>Click through it</div>
          </div>
          {showMark ? (
            <div style={{ display: 'flex', alignItems: 'center', marginTop: 'auto', fontSize: '20px', color: '#c3c9d4' }}>
              {logo ? <img src={logo} width={34} height={34} style={{ marginRight: '12px' }} /> : null}
              Creatives Takeover
            </div>
          ) : null}
        </div>
        {shot ? (
          <img src={shot} width={680} height={470} style={{ position: 'absolute', left: '600px', top: '84px', borderRadius: '18px', objectFit: 'cover', objectPosition: 'left top' }} />
        ) : (
          <div style={{ display: 'flex', position: 'absolute', left: '570px', top: '84px', width: '590px', height: '600px', borderRadius: '18px', background: paper, color: ink, overflow: 'hidden' }}>
            <div style={{ display: 'flex', flexDirection: 'column', width: '160px', padding: '26px 12px', borderRight: `1px solid ${rule}`, fontSize: '18px', color: quiet }}>
              {menu.map((label, index) => (
                <div key={index} style={{ display: 'flex', padding: '11px 14px', borderRadius: '9px', marginBottom: '4px', ...(index === 0 ? { background: color, color: inkOn(color) } : {}) }}>{label}</div>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', width: '430px', padding: '28px 24px' }}>
              <div style={{ display: 'flex', fontSize: '28px', fontWeight: 700, marginBottom: '14px' }}>{text(list(prototype?.screens)[0]?.title, 24) || name}</div>
              {rows.map((row, index) => (
                <div key={index} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '17px 0', borderTop: `1px solid ${rule}` }}>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', fontSize: '21px', fontWeight: 600 }}>{row.title}</div>
                    {row.meta ? <div style={{ display: 'flex', marginTop: '4px', fontSize: '17px', color: quiet }}>{row.meta}</div> : null}
                  </div>
                  {row.badge ? <div style={{ display: 'flex', flexShrink: 0, whiteSpace: 'nowrap', padding: '6px 13px', borderRadius: '99px', background: rule, fontSize: '16px' }}>{row.badge}</div> : null}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
