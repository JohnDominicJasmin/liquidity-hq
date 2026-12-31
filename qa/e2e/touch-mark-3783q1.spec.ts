import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const RW_TEXT = new RegExp(`${EN.CHART_RW_BEARISH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${EN.CHART_RW_BULLISH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

type Ov = { id: string; name: string; extendData?: { dir?: string; price?: number | null; hovered?: boolean }; points?: Array<{ timestamp?: number }>; pixels: Array<{ x: number | null; y: number | null }> };
type Snap = { strategy: string | null; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;
type Pt = { x: number; y: number };
/** a marker's touch centre in the window: a reversal marker is 24 px above (bearish) or below (bullish) its anchor; a Buy or Sell marker's arrow box is x - 50 to x - 10, y - 9 to y + 9 */
type Mk = Pt & { kind: 'rev' | 'mark'; dir: string; id: string; px: Pt };

async function open(browser: Parameters<typeof signedInContext>[0], w: number, h: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  return { ctx, page };
}
async function chartBox(page: Page) {
  const el = page.locator('.klc-canvas').first(); await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
  return (await el.boundingBox())!;
}
/** every marker of the chart now, in window coordinates (the page is scrolled to the chart first) */
async function markers(page: Page): Promise<Mk[]> {
  const box = await chartBox(page); const s = (await snap(page))!; const out: Mk[] = [];
  for (const o of s.overlays) {
    const p = o.pixels[0]; if (!p || p.x == null || p.y == null || p.x < 0 || p.y < 0) continue;
    if (o.name === 'reversalWarning' && (o.extendData?.dir === 'bearish' || o.extendData?.dir === 'bullish')) out.push({ kind: 'rev', dir: o.extendData.dir, id: o.id, px: { x: p.x, y: p.y }, x: box.x + p.x, y: box.y + p.y + (o.extendData.dir === 'bearish' ? -24 : 24) });
    if (o.name === 'emaSignal' && (o.extendData?.dir === 'long' || o.extendData?.dir === 'short') && typeof o.extendData.price === 'number') out.push({ kind: 'mark', dir: o.extendData.dir, id: o.id, px: { x: p.x, y: p.y }, x: box.x + p.x - 30, y: box.y + p.y });
  }
  return out;
}
const inView = (m: Pt, w: number, h: number) => m.x > 14 && m.x < w - 14 && m.y > 14 && m.y < h - 14;
const CANDIDATES: Array<[string, string]> = [['btc', '15m'], ['btc', '1h'], ['btc', '4h'], ['eth', '1h'], ['eth', '15m'], ['sol', '1h'], ['sol', '15m'], ['btc', '1d']];
/** opens candidates in turn until one has a marker of this kind in the window at 390 x 844; returns what it tried */
async function findChart(page: Page, kind: 'rev' | 'mark', w: number, h: number) {
  const tried: string[] = [];
  for (const [coin, tf] of CANDIDATES) {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(9000);
    await pickStrategy(page, 'auto').catch(() => undefined); await page.waitForTimeout(2600);
    let ms = (await markers(page)).filter((m) => m.kind === kind && inView(m, w, h));
    const total = ((await snap(page))?.overlays ?? []).filter((o) => o.name === (kind === 'rev' ? 'reversalWarning' : 'emaSignal')).length;
    /* markers exist but are scrolled out of the window: pan the chart back in time with a real touch drag, up to 8 times */
    for (let i = 0; i < 8 && !ms.length && total > 0; i++) { const bx = await chartBox(page); await touchDragAt(page, { x: bx.x + bx.width * 0.3, y: bx.y + bx.height * 0.5 }, 140); ms = (await markers(page)).filter((m) => m.kind === kind && inView(m, w, h)); }
    tried.push(`${coin} ${tf}: ${ms.length} in the window of ${total} on the chart`);
    if (ms.length) return { coin, tf, tried };
  }
  return { coin: null, tf: null, tried };
}
async function touchDragAt(page: Page, p: Pt, dx: number) {
  const c = await page.context().newCDPSession(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
  for (let i = 1; i <= 6; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x + (dx * i) / 6, y: p.y, id: 1 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(700);
}
const tap = async (page: Page, x: number, y: number) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(450); };
/** a point of the chart at least `min` px from every marker centre (reversal and Buy / Sell), or null */
async function blankPoint(page: Page, all: Mk[], min: number, w: number, h: number): Promise<Pt | null> {
  const box = await chartBox(page);
  for (const fy of [0.5, 0.35, 0.65, 0.25, 0.75]) for (const fx of [0.5, 0.3, 0.7, 0.2, 0.8]) {
    const p = { x: box.x + box.width * fx, y: box.y + box.height * fy };
    if (inView(p, w, h) && all.every((m) => Math.hypot(m.x - p.x, m.y - p.y) > min && Math.hypot(m.x + 30 - p.x, m.y - p.y) > min)) return p;
  }
  return null;
}
async function touchDrag(ctx: BrowserContext, page: Page, p: Pt, dx: number, during?: () => Promise<void>) {
  const c = await ctx.newCDPSession(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
  for (let i = 1; i <= 4; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x + (dx * i) / 4, y: p.y, id: 1 }] });
  await page.waitForTimeout(250); if (during) await during();   /* what the page holds WHILE the finger is still down and has moved */
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
}
async function twoFingers(ctx: BrowserContext, page: Page, p: Pt) {
  const c = await ctx.newCDPSession(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }, { x: p.x + 70, y: p.y, id: 2 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
}

/* ROW 343 (#3783, draft): ON A PHONE A TAP ON A BUY OR SELL MARKER SHOWS THE PRICE IT FIRED AT. Runner build, local database, Pro fixture A, 390 x 844 with a touch screen, no strategy picked. The state is read from the QA chart seam: the emaSignal overlay's extendData.hovered (the flag the mouse sets on hover; the price tag shows while it is true).
 *   M1 a tap on the arrow box opens ONLY that marker; M2 a tap 9 px beyond the box edge opens it (reach 10), one 16 px beyond does not; M3 a tap on a blank place hides it; M4 a drag (more than 10 px) hides it, read while the finger is still moving (the chart may redraw after it lifts); M5 a second finger hides it
 * Candidates are tried until a Buy or Sell marker with a price is in the window (printed). Pictures into qa/pictures. */
const W = 390, H = 844;
test('M1-M5 (343): a tap on a Buy or Sell marker shows its price, at 390 with touch', async ({ browser }) => {
  const { ctx, page } = await open(browser, W, H); const problems: string[] = [];
  try {
    const f = await findChart(page, 'mark', W, H); console.log(`[343] candidates: ${f.tried.join(' | ')}`);
    expect(f.coin, `PRECONDITION (not the product): no Buy or Sell marker with a price in the window on any candidate: ${f.tried.join(' | ')}`).not.toBeNull();
    const hovered = async () => ((await snap(page))?.overlays ?? []).filter((o) => o.name === 'emaSignal' && o.extendData?.hovered === true).map((o) => o.id);
    const all0 = await markers(page); const m = all0.filter((x) => x.kind === 'mark' && inView(x, W, H))[0];
    console.log(`[343] ${f.coin} ${f.tf}: marker ${m.dir} arrow box centre at ${Math.round(m.x)},${Math.round(m.y)} (window)`);
    expect((await hovered()).length, 'a price tag is open before any tap').toBe(0);
    await tap(page, m.x, m.y); const h1 = await hovered(); console.log(`[343] M1 tap on the arrow box: hovered ${JSON.stringify(h1)} (the marker is ${m.id})`); await page.screenshot({ path: `${DIR}/touch-343-M1-${f.coin}-${f.tf}-${W}.png` });
    if (h1.length !== 1 || h1[0] !== m.id) problems.push(`M1: a tap on the arrow box opened ${h1.length} marker(s) (${h1.join(',') || 'none'}), expected only ${m.id}`);
    const blank = await blankPoint(page, all0, 60, W, H);
    if (!blank) problems.push('PRECONDITION: no blank place on the chart'); else { await tap(page, blank.x, blank.y); const h3 = await hovered(); console.log(`[343] M3 tap on a blank place: hovered ${JSON.stringify(h3)}`); if (h3.length) problems.push('M3: a tap on a blank place did not hide the price'); }
    /* M2: the arrow box is x - 50 to x - 10 (centre x - 30, so 20 px from either edge), y - 9 to y + 9; 9 px beyond the left edge is 29 px left of the centre, 16 px beyond is 36 px */
    const at = (dx: number, dy: number) => ({ x: m.x + dx, y: m.y + dy });
    const clear = (q: Pt) => inView(q, W, H) && all0.every((o) => o === m || Math.hypot(o.x - q.x, o.y - q.y) > 40);
    const nearQ = [at(-29, 0), at(0, 18), at(0, -18), at(29, 0)].find(clear), farQ = [at(-36, 0), at(0, 25), at(0, -25), at(36, 0)].find(clear);
    if (nearQ) { await tap(page, nearQ.x, nearQ.y); const h2 = await hovered(); console.log(`[343] M2 tap 9 px beyond the box edge: hovered ${JSON.stringify(h2)}`); if (h2.length !== 1) problems.push(`M2: a tap 9 px beyond the arrow box (reach 10) opened ${h2.length} marker(s)`); }
    else console.log('[343] M2 near: no free place (skipped, printed)');
    if (blank) await tap(page, blank.x, blank.y);
    if (farQ) { await tap(page, farQ.x, farQ.y); const h2b = await hovered(); console.log(`[343] M2 tap 16 px beyond the box edge: hovered ${JSON.stringify(h2b)}`); if (h2b.length) problems.push('M2: a tap 16 px beyond the arrow box (reach 10) opened a marker'); }
    else console.log('[343] M2 far: no free place (skipped, printed)');
    await tap(page, m.x, m.y);
    if ((await hovered()).length !== 1) problems.push('M4 precondition: the price did not open again'); else if (blank) {
      let mid: string[] = ['untouched']; await touchDrag(ctx, page, blank, 40, async () => { mid = await hovered(); }); console.log(`[343] M4 while the finger drags 40 px: hovered ${JSON.stringify(mid)}`); if (mid.length) problems.push('M4: a drag of 40 px did not hide the price while the finger moved');
    }
    const m2 = (await markers(page)).filter((x) => x.kind === 'mark' && inView(x, W, H))[0] ?? m;
    await tap(page, m2.x, m2.y);
    if ((await hovered()).length !== 1) problems.push('M5 precondition: the price did not open'); else {
      const spot = (await blankPoint(page, await markers(page), 60, W, H)) ?? { x: W / 2 - 40, y: m2.y + 80 };
      await twoFingers(ctx, page, spot); const h5 = await hovered(); console.log(`[343] M5 second finger: hovered ${JSON.stringify(h5)}`); await page.screenshot({ path: `${DIR}/touch-343-M5-${f.coin}-${f.tf}-${W}.png` });
      if (h5.length) problems.push('M5: a second finger did not hide the price');
    }
  } finally { await ctx.close(); }
  console.log(`[343] problems: ${problems.length ? problems.join(' || ') : 'none'}`);
  expect(problems, problems.join('\n')).toEqual([]);
});
