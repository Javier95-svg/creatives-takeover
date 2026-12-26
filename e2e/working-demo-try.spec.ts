import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import * as fixtures from '../tests/fixtures/working-demos';

const { bookly } = fixtures;

const json = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
const sse = { ...json, 'content-type': 'text/event-stream' };
const lines = (...events: unknown[]) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');

/** Answers for our own functions; everything else on the network is refused. */
async function serve(page: Page, generator: (body: any) => string) {
  const calls: Array<{ name: string; body: any }> = [];
  await page.route(/supabase\.co/, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: json });
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    const body = request.postDataJSON?.() ?? null;
    calls.push({ name, body });
    if (name === 'demo-studio-generator') return route.fulfill({ status: 200, headers: sse, body: generator(body) });
    if (name === 'guest-activation-artifacts' && body.operation === 'create_demo') return route.fulfill({ status: 200, headers: json, body: JSON.stringify({ success: true, artifactId: 'a1', resumeToken: 'r'.repeat(43), expiresAt: '2027-01-01' }) });
    if (name === 'guest-activation-artifacts') return route.fulfill({ status: 200, headers: json, body: JSON.stringify({ success: true, draft: { kind: 'working_demo', description: 'A booking app', demo: { ...bookly, productName: 'Resumed' } } }) });
    return route.fulfill({ status: 200, headers: json, body: '[]' });
  });
  return calls;
}
const meta = { repaired: false, ms: 9000, inputTokens: 1, outputTokens: 1 };
const works = () => lines({ stage: 'designing' }, { stage: 'checking' }, { success: true, demo: bookly, meta });
const make = async (page: Page) => {
  await page.goto('/e2e/harness/working-demo.html?try=1');
  await page.getByLabel('Describe your product').fill('A booking app for hairdressers');
  await page.getByRole('button', { name: 'Make my demo' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bookly' })).toBeVisible();
};

test('a sentence is enough: describe, play, edit, undo, then the account question', async ({ page }) => {
  const errors: string[] = [];
  // The reload cancels calls to the stand-in server; WebKit reports those as errors.
  page.on('pageerror', (error) => { if (!/access control checks/.test(error.message)) errors.push(error.message); });
  const calls = await serve(page, works);
  await make(page);
  expect(calls.find((call) => call.name === 'demo-studio-generator')?.body).toMatchObject({ mode: 'working_demo', stream: true, description: 'A booking app for hairdressers' });

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.wd').getByText('Sam Okoye').click();
  await expect(page.getByLabel('Selected text')).toBeFocused();
  await page.getByLabel('Selected text').fill('Ana Ruiz');
  await expect(page.locator('.wd')).toContainText('Ana Ruiz');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.wd')).toContainText('Sam Okoye');
  await page.getByRole('button', { name: 'Redo' }).click();
  await page.getByRole('button', { name: 'Notebook' }).click();
  await expect(page.locator('.wd')).toHaveAttribute('data-design', 'notebook');
  // Pressing a button in the product while editing picks its words; it does not run it.
  await page.locator('.wd').getByRole('button', { name: 'New booking' }).click();
  await expect(page.getByLabel('Selected text')).toHaveValue('New booking');

  await page.reload();
  await expect(page.locator('.wd')).toContainText('Ana Ruiz');
  await page.getByRole('button', { name: 'Save and share' }).click();
  await expect(page.getByText('Get your share link')).toBeVisible();
  const stored = calls.find((call) => call.body?.operation === 'create_demo')?.body.draft;
  expect(JSON.stringify(stored)).toContain('Ana Ruiz');
  expect(errors).toEqual([]);
});

test('asking for a change sends the demo and the words, and undo brings the old one back', async ({ page }) => {
  const calls = await serve(page, (body) => body.change ? lines({ stage: 'designing' }, { success: true, demo: { ...bookly, productName: 'Dently' }, meta }) : works());
  await make(page);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Or ask for a change').fill('make it for dentists');
  await page.getByRole('button', { name: 'Change it' }).click();
  await expect(page.locator('.wd-brand')).toHaveText('Dently');
  expect(calls.at(-1)?.body.change ?? calls.find((call) => call.body?.change)?.body.change).toBe('make it for dentists');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.wd-brand')).toHaveText('Bookly');
});

test('when it does not work the visitor is told, and keeps their words', async ({ page }) => {
  await serve(page, () => lines({ stage: 'designing' }, { success: false, error: 'Your demo did not finish. Your description is kept; please try again.', errorCode: 'GENERATION_FAILED' }));
  await page.goto('/e2e/harness/working-demo.html?try=1');
  await page.getByLabel('Describe your product').fill('A booking app for hairdressers');
  await page.getByRole('button', { name: 'Make my demo' }).click();
  await expect(page.getByRole('alert')).toContainText('did not finish');
  await expect(page.getByLabel('Describe your product')).toHaveValue('A booking app for hairdressers');
});

test('a design that fails our checks is tried once more, without bothering the visitor', async ({ page }) => {
  let tries = 0;
  await serve(page, () => (tries += 1) === 1 ? lines({ stage: 'designing' }, { success: false, error: 'No.', errorCode: 'GENERATION_FAILED' }) : works());
  await make(page);
  expect(tries).toBe(2);
});

test('a guest link opens the same demo on another device', async ({ page }) => {
  await serve(page, works);
  await page.goto(`/e2e/harness/working-demo.html?try=1&to=${encodeURIComponent(`?guest=${'r'.repeat(43)}`)}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Resumed' })).toBeVisible();
});

test('a draft from the older screenshot page opens there, not as an expired link', async ({ page }) => {
  await serve(page, works);
  await page.route('**/functions/v1/guest-activation-artifacts', (route) => route.fulfill({ status: 200, headers: json, body: JSON.stringify({ success: true, draft: { kind: 'demo_story', productName: 'Old one' } }) }));
  await page.goto(`/e2e/harness/working-demo.html?try=1&to=${encodeURIComponent(`?guest=${'r'.repeat(43)}`)}`);
  await expect(page.getByRole('heading', { name: /Create an interactive product demo/i })).toBeVisible();
});

const PNG = readFileSync('public/brand/ct-mark-112.png');
const shot = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

test('screenshots are shown beside their screens: one is right, one gets fixed', async ({ page }) => {
  const last = bookly.screens.at(-1)!;
  const seen = { ...bookly, screenshots: [{ index: 0, legible: true, note: `${last.label} ${last.title}` }, { index: 1, legible: false, note: 'too dark' }, { index: 2, legible: true, note: bookly.screens[0].title }] };
  const calls = await serve(page, (body) => lines({ stage: 'designing' }, { success: true, demo: body.change ? { ...body.demo, productName: 'Fixed' } : seen, meta }));
  await page.goto('/e2e/harness/working-demo.html?try=1');
  await page.getByLabel('Describe your product').fill('A booking app for hairdressers');
  await page.locator('input[type=file]').setInputFiles([shot('a.png'), shot('b.png'), shot('c.png')]);
  await page.getByRole('button', { name: 'Make my demo' }).click();

  const check = page.getByRole('region', { name: 'Does it match your screenshots?' });
  await expect(check.getByRole('button', { name: 'Screenshot 1' })).toBeVisible();
  await expect(check.getByRole('button', { name: 'Screenshot 2' })).toHaveCount(0); // It could not be read, so it was not rebuilt.
  await expect(check.locator('.wd-head h2')).toHaveText(last.title);
  expect(await check.getByAltText('Your screenshot 1').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await check.getByRole('button', { name: 'Looks right' }).click();

  await expect(check.getByAltText('Your screenshot 3')).toBeVisible();
  await check.getByRole('button', { name: 'Something is off' }).click();
  await check.getByRole('textbox', { name: /What should change/ }).fill('The price is missing');
  await check.getByRole('button', { name: 'Change it' }).click();
  await expect(page.locator('.wd-brand').first()).toHaveText('Fixed');
  expect(calls.find((call) => call.body?.change)?.body.change).toContain('The price is missing');
  await check.getByRole('button', { name: 'Looks right' }).click();
  await expect(page.getByText('You checked this demo against your screenshots.')).toBeVisible();
});

test('without screenshots there is nothing to compare', async ({ page }) => {
  await serve(page, works);
  await make(page);
  await expect(page.getByText(/Does it match/)).toHaveCount(0);
});

test('a guest can email the demo to themselves, and is told when it fails', async ({ page }) => {
  const calls = await serve(page, works);
  let ok = false;
  await page.route('**/functions/v1/demo-try-resume-email', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: json });
    calls.push({ name: 'email', body: route.request().postDataJSON() });
    return route.fulfill({ status: ok ? 200 : 502, headers: json, body: JSON.stringify(ok ? { success: true } : { success: false, error: 'We could not send the email. Please try again in a moment.' }) });
  });
  await make(page);
  await page.getByLabel(/Email yourself a link/).fill('founder@example.com');
  await page.getByRole('button', { name: 'Email me the link' }).click();
  await expect(page.getByRole('alert')).toContainText('could not send');
  ok = true;
  await page.getByRole('button', { name: 'Email me the link' }).click();
  await expect(page.getByText('Sent to founder@example.com')).toBeVisible();
  expect(calls.findLast((call) => call.name === 'email')?.body).toMatchObject({ email: 'founder@example.com', draft: { kind: 'working_demo', demo: { productName: 'Bookly' } } });
});

test('the emailed link opens the demo, and a reload keeps later changes', async ({ page }) => {
  await serve(page, works);
  await page.route('**/functions/v1/load-demo-try-draft', (route) => route.fulfill({ status: 200, headers: json, body: JSON.stringify({ success: true, artifact: { kind: 'working_demo', description: 'A booking app', demo: { ...bookly, productName: 'From email' } } }) }));
  await page.goto(`/e2e/harness/working-demo.html?try=1&to=${encodeURIComponent('?resume=abc')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'From email' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ct_working_demo_draft') ?? '')).toContain('From email');
});

test('an expired emailed link says so and still lets the visitor start', async ({ page }) => {
  await serve(page, works);
  await page.route('**/functions/v1/load-demo-try-draft', (route) => route.fulfill({ status: route.request().method() === 'OPTIONS' ? 200 : 410, headers: json, body: JSON.stringify({ success: false, error: 'This demo link has expired' }) }));
  await page.goto(`/e2e/harness/working-demo.html?try=1&to=${encodeURIComponent('?resume=abc')}`);
  await expect(page.getByRole('alert')).toContainText('expired');
  await expect(page.getByLabel('Describe your product')).toBeEditable();
});

for (const name of ['bookly', 'mercado']) {
  test(`the tour of ${name} works from start to end, and nothing spills on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await page.goto(`/e2e/harness/working-demo.html#${name}`);
    const demo = fixtures[name as 'bookly' | 'mercado'];
    for (let step = 0; step < demo.tour.length - 1; step += 1) await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByText(demo.end.headline)).toBeVisible();
    await expect(page.locator('[data-demo-watermark]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the pointer card stays inside the frame and off its target when there is room', async ({ page }) => {
  await page.goto('/e2e/harness/working-demo.html#bookly');
  // Seen from the very first step: a test can press a button nobody can see.
  await expect(page.getByRole('group', { name: 'Tour' })).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: 'Next' }).click();
  const card = (await page.getByRole('group', { name: 'Tour' }).boundingBox())!;
  const target = (await page.locator('[data-spot]').boundingBox())!;
  const frame = (await page.locator('.wd').boundingBox())!;
  expect(card.x >= frame.x && card.y >= frame.y && card.x + card.width <= frame.x + frame.width && card.y + card.height <= frame.y + frame.height).toBe(true);
  const apart = card.x >= target.x + target.width || card.x + card.width <= target.x || card.y >= target.y + target.height || card.y + card.height <= target.y;
  expect(apart).toBe(true);
});

test('the tour downloads as a GIF and a video', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  await page.goto('/e2e/harness/working-demo.html?export=1#bookly');
  // The Windows build of WebKit has no video encoder; Safari itself does.
  for (const format of browserName === 'webkit' ? ['gif'] : ['gif', 'mp4']) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: format }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^bookly\.(gif|mp4|webm)$/);
    if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/${file.suggestedFilename()}`);
  }
});

test('the guide says what to do now, and follows the demo', async ({ page }) => {
  await serve(page, works);
  await make(page);
  const guide = page.getByRole('list', { name: 'What to do with your demo' });
  const now = guide.locator('[aria-current=step]');
  await expect(now).toContainText('Try it');
  await expect(now).toContainText(/Next/);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(now).toContainText('Change it');
  await page.getByRole('button', { name: 'Play it' }).click();
  for (let i = 0; i < 5; i += 1) await page.getByRole('button', { name: /^(Next|Finish)$/ }).click();
  await expect(now).toContainText('Share it');
});

test('a second demo asks a guest for an account, keeps the idea, and the first demo is still there', async ({ page }) => {
  await serve(page, works);
  await make(page);
  await page.route(/demo-studio-generator/, (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 200, headers: json })
    : route.fulfill({ status: 403, headers: json, body: JSON.stringify({ success: false, errorCode: 'SIGNUP_REQUIRED', error: 'You have made your free demo. Create a free account to make another.' }) }));
  await page.getByRole('button', { name: 'Make another demo' }).click();
  await page.getByLabel('Describe your product').fill('A second idea');
  await page.getByRole('button', { name: 'Make my demo' }).click();
  await expect(page.getByText('Create a free account to make another', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Describe your product')).toHaveValue('A second idea');
  await page.getByRole('button', { name: 'Back to Bookly' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bookly' })).toBeVisible();
});
