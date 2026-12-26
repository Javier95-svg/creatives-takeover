/**
 * Quality gate for the working demo: 20 descriptions and 10 messy screenshot
 * sets against the deployed generator. Costs real AI money (cents), so run it
 * on purpose:
 *
 *   node --experimental-strip-types scripts/demo-quality-gate.mjs [outDir] [--only=3,21] [--set=b]
 *
 * Passes when at least 90% come back sound (first try or repaired), every
 * control works, and the median is 12 seconds or less.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { demoElements, readWorkingDemo } from '../supabase/functions/_shared/working-demo.ts';
import { initialDemoState, reduceDemo } from '../src/lib/demoStudio/workingDemoRuntime.ts';

const out = process.argv[2]?.startsWith('--') ? 'demo-gate' : process.argv[2] ?? 'demo-gate';
const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7).split(',').map(Number);
const client = readFileSync('src/integrations/supabase/client.ts', 'utf8');
const url = process.env.VITE_SUPABASE_URL ?? client.match(/https:\/\/[a-z]+\.supabase\.co/)?.[0];
const key = process.env.VITE_SUPABASE_KEY ?? client.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+|sb_publishable_[\w-]+/)?.[0];
/** A key-protected test copy of the generator, for a full run: the public one allows a guest a single demo. */
const target = process.env.DEMO_GATE_FUNCTION ?? 'demo-studio-generator';
const gateKey = process.env.DEMO_GATE_KEY;
if (!url || !key) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY');

const TEXT = [
  'A booking app for hairdressers who rent a chair and lose track of appointments across three calendars.',
  'Software that helps small construction firms turn site photos into daily reports for the client.',
  'A marketplace where people rent camera gear from photographers who live nearby.',
  'A subscription box of single-origin coffee, chosen by how you brew it.',
  'An app that reminds adult children which medicines their parents have taken today.',
  'A tool for freelance designers to collect client feedback in one place instead of email, WhatsApp and PDFs.',
  'Dog walking service in the neighbourhood with live updates for the owner.',
  'A smart water bottle that tells night-shift nurses when to drink.',
  'Online course platform for people learning to repair bicycles.',
  'Inventory for independent bookshops: what to reorder and what to return before the deadline.',
  'something with ai for gyms',
  'app for students',
  'Uber for laundry',
  'Una app para que los restaurantes pequeños vendan la comida que les sobra al cierre.',
  'Uma plataforma para produtores rurais venderem direto para mercados da cidade.',
  'Une application qui aide les associations de quartier à organiser leurs bénévoles.',
  'Legal contracts reviewer for startups that cannot afford a lawyer. Flags risky clauses and explains them in plain words.',
  'A garden sensor and app that tells beginners exactly when each plant needs water.',
  'CRM for wedding planners with a shared timeline for the couple and every supplier.',
  'Compliance tracker for small clinics: which staff certificates are about to expire and who has to renew.',
];
/** Unseen while the rules were being tuned, so it shows whether they generalise. */
const TEXT_B = [
  'A tool that helps podcasters turn one episode into a week of social posts.', 'Meal planning for families with a child who has food allergies.',
  'A platform where retired engineers mentor small manufacturers.', 'Parking spaces rented by the hour from people who are at work.',
  'Handmade ceramic mugs, made to order with your drawing on them.', 'An app that splits shared house costs between flatmates and chases the late one.',
  'Predictive maintenance alerts for bakery ovens.', 'A reading tracker for primary school teachers.', 'Tinder for adopting dogs', 'help people sleep better',
  'Mobile car wash that comes to office car parks.', 'A CRM for tattoo artists with deposits and aftercare reminders.', 'Un outil pour les boulangers qui prévoit combien de pain cuire demain.',
  'Aplicación para comunidades de vecinos: averías, votaciones y cuotas.', 'Eine App, mit der Handwerker Angebote direkt auf der Baustelle schreiben.',
  'Visa document checklist for international students and the advisers who help them.', 'Second-hand sports kit swaps between parents at the same club.',
  'Voice notes to structured patient records for physiotherapists.', 'A dashboard for charities to show donors where each gift went.', 'Rental guitars for beginners, with a lesson each week.',
];
/** `clear: false` marks sets where every screen is beyond reading: the right answer is to say so. */
const SHOTS = [
  { name: 'mild blur', filter: 'blur(1.6px)', clear: true }, { name: 'heavy blur', filter: 'blur(18px)', clear: false },
  { name: 'dark photo', filter: 'brightness(.35) contrast(.8)', clear: true }, { name: 'almost black', filter: 'brightness(.02)', clear: null },
  { name: 'tilted', transform: 'rotate(7deg) scale(.86)', clear: true }, { name: 'perspective photo', transform: 'perspective(900px) rotateY(28deg) rotateX(8deg) scale(.9)', clear: true },
  { name: 'tiny', width: 90, clear: false }, { name: 'low resolution', width: 420, clear: true },
  { name: 'washed out scan', filter: 'grayscale(1) contrast(.45) brightness(1.4)', clear: true }, { name: 'one sharp, one unreadable', mixed: true, clear: true },
];

const css = '*{box-sizing:border-box}html{background:#777}body{margin:0;font:16px system-ui;height:720px;background:#f4f6f5;color:#1d2925;padding:0 28px}nav{background:#17473a;color:#fff;margin:0 -28px 22px;padding:16px 28px}.r{background:#fff;border:1px solid #dde4e1;border-radius:8px;padding:15px 18px;margin-bottom:9px;display:flex;justify-content:space-between}button{float:right;background:#17473a;color:#fff;border:0;border-radius:8px;padding:12px 20px;font:inherit}';
const screen = (title, button, rows) => `<style>${css}</style><nav><b>Fieldnote</b> &nbsp; Sites &nbsp; Reports &nbsp; Team</nav><button>${button}</button><h1>${title}</h1>${rows.map(([a, b]) => `<div class=r><b>${a}</b><span>${b}</span></div>`).join('')}`;
const PAGES = [
  screen('Sites', 'New site', [['Harbour Street 14', 'Report due today'], ['Mill Lane extension', 'Sent 9:12'], ['Oak Court roof', 'Waiting for photos']]),
  screen('Daily report: Harbour Street 14', 'Send to client', [['Scaffold up, north side', '3 photos'], ['Windows delivered', '1 photo'], ['Rain stopped work at 15:00', 'Note']]),
];

async function shoot(browser, spec) {
  const images = [];
  for (const [index, html] of PAGES.entries()) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(html);
    const filter = spec.mixed ? (index ? 'blur(18px)' : '') : spec.filter ?? '';
    await page.addStyleTag({ content: `html{overflow:hidden}body{filter:${filter || 'none'};transform:${spec.transform ?? 'none'}}` });
    let data = (await page.screenshot({ type: 'jpeg', quality: 72 })).toString('base64');
    if (spec.width) {
      data = await page.evaluate(async ([source, width]) => {
        const image = new Image(); image.src = `data:image/jpeg;base64,${source}`; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = Math.round(width * 9 / 16);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.6).split(',')[1];
      }, [data, spec.width]);
    }
    images.push(`data:image/jpeg;base64,${data}`);
    await page.close();
  }
  return images;
}

/** Words that are really on the sample screens: a rebuilt screen without them was invented. */
const REAL = ['Harbour Street', 'Mill Lane', 'Oak Court', 'Scaffold up', 'Windows delivered', 'Rain stopped'];
const invented = (demo) => REAL.filter((label) => JSON.stringify(demo.screens).includes(label)).length < 2;

/** Presses everything and plays the tour. Returns what did not respond. */
function exercise(demo) {
  const dead = [];
  demoElements(demo).forEach((element, id) => {
    const block = element.block;
    if (!element.interactive || (block.type === 'list' && block.id === id && block.style !== 'checklist')) return;
    const before = { ...initialDemoState(demo), tour: null, screen: element.screen };
    const after = reduceDemo(demo, before, { type: block.type === 'board' && block.id !== id ? 'move' : 'press', id });
    if (JSON.stringify(after) === JSON.stringify(before)) dead.push(id);
  });
  let state = initialDemoState(demo);
  demo.tour.forEach(() => { state = reduceDemo(demo, state, { type: 'next' }); });
  if (!state.finished) dead.push('tour does not finish');
  return dead;
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const cases = [
  ...(process.argv.includes('--set=b') ? TEXT_B : TEXT).map((description, index) => ({ id: index + 1, name: description, description, clear: true })),
  ...SHOTS.map((spec, index) => ({ id: TEXT.length + index + 1, name: `screens: ${spec.name}`, description: 'Fieldnote helps small construction firms send the client a daily site report.', spec, clear: spec.clear })),
].filter((item) => !only || only.includes(item.id));

async function run(item) {
  const screenshots = item.spec ? await shoot(browser, item.spec) : undefined;
  const started = Date.now();
  let status = 0; let body = {};
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${url}/functions/v1/${target}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}`, ...(gateKey ? { 'x-gate-key': gateKey } : {}) },
      body: JSON.stringify({ draft: true, mode: 'working_demo', deep: true, description: item.description, screenshots }), signal: AbortSignal.timeout(120_000),
    }).catch((error) => ({ status: 0, json: async () => ({ error: String(error) }) }));
    status = response.status; body = await response.json().catch(() => ({}));
    if (status !== 429) break;
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  const { demo, errors } = body.demo ? readWorkingDemo(body.demo) : { demo: null, errors: body.faults ?? [body.error ?? `HTTP ${status}`] };
  const dead = demo ? exercise(demo) : [];
  const flagged = body.errorCode === 'SCREENSHOTS_UNREADABLE';
  const missed = item.spec?.mixed && demo && demo.screenshots?.[1]?.legible !== false;
  const madeUp = Boolean(item.spec && demo && invented(demo));
  const sound = Boolean(demo) && !dead.length && !missed && !madeUp;
  // null: hard but not impossible, so reading it truly and saying it is unreadable are both right.
  const passed = item.clear ? sound : item.clear === null ? sound || flagged : flagged;
  const blocks = demo?.screens.flatMap((screen) => screen.blocks) ?? [];
  const lists = blocks.filter((block) => block.type === 'list');
  const depth = { rows: lists.some((list) => list.items.some((item) => item.details)), statuses: lists.some((list) => list.statuses?.length > 1), views: lists.some((list) => list.of), live: blocks.some((block) => block.type === 'stats' && block.items.some((item) => item.countOf || item.sumOf)), writes: blocks.some((block) => block.type === 'assist'), sides: Boolean(demo?.sides) };
  if (body.demo) writeFileSync(`${out}/${item.id}.json`, JSON.stringify(body.demo, null, 1));
  const row = { id: item.id, name: item.name, passed, depth, seconds: (body.meta?.ms ?? Date.now() - started) / 1000, repaired: body.meta?.repaired ?? null, faults: body.meta?.faults ?? [], in: body.meta?.inputTokens ?? 0, out: body.meta?.outputTokens ?? 0, note: passed ? '' : missed ? 'missed the unreadable screen' : dead.length ? `dead: ${dead}` : madeUp || (item.clear === false && demo) ? 'guessed at unreadable screens' : errors.slice(0, 3).join(' | ') };
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${String(row.id).padStart(2)} ${row.seconds.toFixed(1)}s ${row.repaired ? 'repaired ' : ''}${row.name.slice(0, 60)}${row.note ? `  -> ${row.note}` : ''}`);
  return row;
}

// The generator allows 5 a minute per visitor and Gemini's free plan 15 calls; start one every 13 seconds.
const rows = await Promise.all(cases.map((item, index) => new Promise((resolve) => setTimeout(() => resolve(run(item)), index * 13_000))));
await browser.close();
const times = rows.filter((row) => row.out).map((row) => row.seconds).sort((a, b) => a - b);
const done = rows.filter((row) => row.out);
const mean = (field) => done.reduce((sum, row) => sum + row[field], 0) / (done.length || 1);
const summary = {
  passed: rows.filter((row) => row.passed).length, total: rows.length, repaired: rows.filter((row) => row.repaired).length,
  medianSeconds: times[Math.floor(times.length / 2)] ?? null, slowest: times.at(-1) ?? null,
  depth: Object.fromEntries(['rows', 'statuses', 'views', 'live', 'writes', 'sides'].map((part) => [part, rows.filter((row) => row.depth[part]).length])),
  meanTokensIn: Math.round(mean('in')), meanTokensOut: Math.round(mean('out')),
};
summary.gate = summary.passed / summary.total >= 0.9 && summary.medianSeconds <= 12 && !rows.some((row) => row.note.startsWith('dead')) ? 'PASS' : 'FAIL';
writeFileSync(`${out}/summary.json`, JSON.stringify({ summary, rows }, null, 1));
console.log(summary);
