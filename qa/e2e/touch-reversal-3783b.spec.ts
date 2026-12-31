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
async function touchDrag(ctx: BrowserContext, page: Page, p: Pt, dx: number) {
  const c = await ctx.newCDPSession(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
  for (let i = 1; i <= 4; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x + (dx * i) / 4, y: p.y, id: 1 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
}
async function twoFingers(ctx: BrowserContext, page: Page, p: Pt) {
  const c = await ctx.newCDPSession(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }, { x: p.x + 70, y: p.y, id: 2 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
}

/* ROW 342 (#3783, draft): ON A PHONE A TAP ON AN RSI REVERSAL MARKER OPENS ITS TEXT. Runner build, local database, Pro fixture A, 390 x 844 with a touch screen (real touch events: page.touchscreen.tap, and CDP touches for a drag and two fingers), no strategy picked.
 *   R1 a tap on the marker's centre opens the text ("Possible reversal ..."); R2 a tap on a blank place of the chart closes it; R3 a tap 20 px off the centre opens it, one 32 px off does not; R4 a drag (more than 10 px) closes it; R5 a mouse move right after a tap does not close it; R6 a second finger closes it
 * The marker's place comes from the QA chart seam (reversalWarning overlays); the candidate coins and timeframes are tried until one has a marker in the window (printed). Pictures into qa/pictures. */
const W = 390, H = 844;
test('R1-R6 (342): a tap on an RSI reversal marker opens its text, at 390 with touch', async ({ browser }) => {
  const { ctx, page } = await open(browser, W, H); const problems: string[] = [];
  try {
    const f = await findChart(page, 'rev', W, H); console.log(`[342] candidates: ${f.tried.join(' | ')}`);
    expect(f.coin, `PRECONDITION (not the product): no reversal marker in the window on any candidate: ${f.tried.join(' | ')}`).not.toBeNull();
    const shown = async () => (await page.getByText(RW_TEXT).count()) > 0;
    const all0 = await markers(page); const m = all0.filter((x) => x.kind === 'rev' && inView(x, W, H))[0];
    console.log(`[342] ${f.coin} ${f.tf}: marker ${m.dir} at ${Math.round(m.x)},${Math.round(m.y)} (window)`);
    expect(await shown(), 'the text is open before any tap').toBe(false);
    await tap(page, m.x, m.y); const r1 = await shown(); console.log(`[342] R1 tap on the centre: text shown ${r1}`); await page.screenshot({ path: `${DIR}/touch-342-R1-${f.coin}-${f.tf}-${W}.png` });
    if (!r1) problems.push('R1: a tap on the marker centre did not open the text');
    const blank = await blankPoint(page, all0, 60, W, H); if (!blank) problems.push('PRECONDITION: no blank place on the chart'); else {
      await tap(page, blank.x, blank.y); const r2 = await shown(); console.log(`[342] R2 tap on a blank place: text shown ${r2}`); if (r2) problems.push('R2: a tap on a blank place did not close the text');
    }
    /* R3: 20 px off opens (reach 22), 32 px off does not */
    const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const free = (dx: number, dy: number, d: number) => { const q = { x: m.x + dx * d, y: m.y + dy * d }; return inView(q, W, H) && all0.every((o) => o === m || Math.hypot(o.x - q.x, o.y - q.y) > 50) ? q : null; };
    const near = dirs.map(([dx, dy]) => free(dx, dy, 20)).find(Boolean), far = dirs.map(([dx, dy]) => free(dx, dy, 32)).find(Boolean);
    if (near) { await tap(page, near.x, near.y); const r3 = await shown(); console.log(`[342] R3 tap 20 px off: text shown ${r3}`); if (!r3) problems.push('R3: a tap 20 px off the centre (reach 22) did not open the text'); }
    else console.log('[342] R3 near: no free direction (skipped, printed)');
    if (blank) await tap(page, blank.x, blank.y);
    if (far) { await tap(page, far.x, far.y); const r3b = await shown(); console.log(`[342] R3 tap 32 px off: text shown ${r3b}`); if (r3b) problems.push('R3: a tap 32 px off the centre (reach 22) opened the text'); }
    else console.log('[342] R3 far: no free direction (skipped, printed)');
    /* R4 drag, R5 mouse after touch, R6 second finger: each starts from an open text */
    await tap(page, m.x, m.y); if (!(await shown())) problems.push('R4 precondition: the text did not open again'); else {
      if (blank) { await touchDrag(ctx, page, blank, 40); const r4 = await shown(); console.log(`[342] R4 after a 40 px drag: text shown ${r4}`); if (r4) problems.push('R4: a drag of 40 px did not close the text'); }
    }
    const m2 = (await markers(page)).filter((x) => x.kind === 'rev' && inView(x, W, H))[0] ?? m;   // a drag may have moved the chart
    await tap(page, m2.x, m2.y); if (!(await shown())) problems.push('R5 precondition: the text did not open'); else {
      await page.mouse.move(m2.x + 120 > W ? m2.x - 120 : m2.x + 120, m2.y + 150 > H ? m2.y - 150 : m2.y + 150); await page.waitForTimeout(120);
      const r5 = await shown(); console.log(`[342] R5 mouse move 120 ms after the tap: text shown ${r5}`); if (!r5) problems.push('R5: a mouse move right after a tap closed the text (the late mouse events of a phone)');
    }
    await page.waitForTimeout(1000);
    const m3 = (await markers(page)).filter((x) => x.kind === 'rev' && inView(x, W, H))[0] ?? m2;
    await tap(page, m3.x, m3.y);
    if (!(await shown())) problems.push('R6 precondition: the text did not open'); else {
      const spot = (await blankPoint(page, await markers(page), 60, W, H)) ?? { x: W / 2 - 40, y: m3.y + 80 };
      await twoFingers(ctx, page, spot); const r6 = await shown(); console.log(`[342] R6 second finger: text shown ${r6}`); await page.screenshot({ path: `${DIR}/touch-342-R6-${f.coin}-${f.tf}-${W}.png` });
      if (r6) problems.push('R6: a second finger did not close the text');
    }
  } finally { await ctx.close(); }
  console.log(`[342] problems: ${problems.length ? problems.join(' || ') : 'none'}`);
  expect(problems, problems.join('\n')).toEqual([]);
});
