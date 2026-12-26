/**
 * Video and GIF of a working demo's tour. Each step is the real product, drawn
 * off screen with everything before it already done, then handed to the same
 * encoder the screenshot demos use (which stamps the watermark).
 */
import { createRoot } from 'react-dom/client';
import css from '@/components/demo-studio/working/working-demo.css?inline';
import designs from '@/components/demo-studio/working/working-demo-designs.css?inline';
import WorkingDemoApp from '@/components/demo-studio/working/WorkingDemoApp';
import { downloadBlob, exportDemoGif, exportDemoVideo, type DemoExportOptions, type ExportStep } from '@/lib/demoStudio/demoExport';
import { initialDemoState, reduceDemo } from '@/lib/demoStudio/workingDemoRuntime';
import type { Design, WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo';

const FRAME = { width: 1280, height: 720 };
/** The encoder writes the caption bottom left; the product keeps clear of it. */
const DESKTOP = { width: 1440, height: 580, box: { x: 0, y: 6, w: 1280, h: 516 } };
const PHONE = { width: 400, height: 760, box: { x: 868, y: 24, w: 354, h: 672 } };

/** What the site's base styles normally do for these elements; the picture stands alone. */
const BASE = '*,*::before,*::after{box-sizing:border-box;border:0 solid;margin:0;padding:0}svg{display:block;flex:none}button,input,select,textarea{background:none}dl,ol,ul{list-style:none}.wd *{animation:none!important;transition:none!important}';

const FONTS: Partial<Record<Design, [family: string, file: string]>> = {
  studio: ['Space Grotesk', 'space-grotesk-latin'], pop: ['Space Grotesk', 'space-grotesk-latin'], notebook: ['Playfair Display', 'playfair-display-latin'],
};

/** A picture cannot fetch a font, so the design's own is written into it. Without it the system font is used. */
async function fontCss(design: Design): Promise<string> {
  const font = FONTS[design];
  if (!font) return '';
  try {
    const response = await fetch(`/fonts/${font[1]}.woff2`);
    if (!response.ok) return '';
    const file = await response.blob();
    const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
    return `@font-face{font-family:'${font[0]}';font-weight:400 900;src:url(${data}) format('woff2')}`;
  } catch { return ''; }
}

/** A picture of the product as it stands, drawn by the browser itself from its own markup and styles. */
async function picture(host: HTMLElement, width: number, height: number, font: string): Promise<HTMLImageElement> {
  const copy = host.firstElementChild?.cloneNode(true) as HTMLElement | undefined;
  if (!copy) throw new Error('This demo could not be drawn.');
  // Markup does not carry what was typed or how far a pane was scrolled, so both are written in.
  const typed = host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
  copy.querySelectorAll('input, textarea, select').forEach((field, index) => {
    if (field instanceof HTMLInputElement) field.setAttribute('value', typed[index].value);
    else if (field instanceof HTMLTextAreaElement) field.textContent = typed[index].value;
    else [...field.querySelectorAll('option')].forEach((option) => option.toggleAttribute('selected', option.value === typed[index].value));
  });
  const pane = copy.querySelector<HTMLElement>('.wd-main');
  const scrolled = host.querySelector('.wd-main')?.scrollTop ?? 0;
  if (pane) { pane.style.overflow = 'hidden'; (pane.firstElementChild as HTMLElement | null)?.style.setProperty('margin-top', `${-scrolled}px`); }
  copy.style.width = `${width}px`;
  copy.style.height = `${height}px`;

  const markup = new XMLSerializer().serializeToString(copy);
  const styles = `${BASE}${font}${css}${designs.replace(/@font-face\s*\{[^}]*\}/g, '')}`.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px"><style>${styles}</style>${markup}</div></foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  return image;
}

const settled = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

async function drawSteps(demo: WorkingDemoV1): Promise<ExportStep[]> {
  const size = demo.layout === 'phone' ? PHONE : DESKTOP;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, { position: 'fixed', left: '-10000px', top: '0', width: `${size.width}px`, height: `${size.height}px`, pointerEvents: 'none' });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    await document.fonts?.ready;
    const font = await fontCss(demo.design ?? 'classic');
    const steps: ExportStep[] = [];
    for (let index = 0; index < demo.tour.length; index += 1) {
      const state = reduceDemo(demo, initialDemoState(demo), { type: 'jump', step: index });
      const step = demo.tour[index];
      root.render(<WorkingDemoApp key={index} demo={demo} state={{ ...state, fresh: null }} send={() => {}} spotlight={step.target} />);
      await settled();
      const drawn = await picture(host, size.width, size.height, font);

      const canvas = document.createElement('canvas');
      Object.assign(canvas, FRAME);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('This browser cannot draw the video.');
      ctx.fillStyle = '#0f1218';
      ctx.fillRect(0, 0, FRAME.width, FRAME.height);
      const { x, y, w, h } = size.box;
      ctx.drawImage(drawn, x, y, w, h);
      steps.push({ asset_url: canvas.toDataURL('image/png'), title: step.title, caption: step.body });
    }
    return steps;
  } finally {
    root.unmount();
    host.remove();
  }
}

export async function downloadWorkingDemo(demo: WorkingDemoV1, format: 'mp4' | 'gif', options: Pick<DemoExportOptions, 'showWatermark'>): Promise<void> {
  const steps = await drawSteps(demo);
  const settings = { ...options, primaryColor: demo.color, perStepMs: 3500 };
  const name = demo.productName.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'demo';
  if (format === 'gif') { downloadBlob(await exportDemoGif(steps, settings), `${name}.gif`); return; }
  const { blob, ext } = await exportDemoVideo(steps, settings);
  downloadBlob(blob, `${name}.${ext}`);
}
