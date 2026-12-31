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

/* ROW 342 (#3783, draft): ON A PHONE A TAP ON AN RSI REVERSAL MARKER OPENS ITS TEXT. Runner build, local database, Pro fixture A, 390 x 844 with a touch screen (real touch events: page.touchscreen.tap, and CDP touches for a drag and two fingers), no strategy picked.
 * THE CANDLES ARE BUILT, NOT TODAY'S MARKET (PM, 31 Dec): 1h BTC candles with one BULLISH and one BEARISH RSI divergence (checked with the divergence rule re-written outside the app: RSI 3 apart, price 0.25 ATR apart, 5 to 60 bars apart; here at least 1.7 times those margins), so both marker directions are tapped.
 *   R1 a tap on a marker's centre opens ITS text (bearish "Possible reversal down", bullish "Possible reversal up"); the forming candle is drawn wide (+-400) so that no marker sits at the pane's edge, for both directions; R2 a tap on a blank place of the chart closes it; R3 a tap 20 px off the centre opens it, one 32 px off does not
 *   R5 a mouse move right after a tap does not close it; R6 a second finger closes it; R4 a drag (more than 10 px) closes it, read while the finger is still moving (last: the drag moves the chart)
 * The marker's place comes from the QA chart seam (reversalWarning overlays). Pictures into qa/pictures. */
const W = 390, H = 844, TFMS = 3_600_000;
const DIV = JSON.parse(String.raw`[{"open":60000,"high":60015,"low":59985,"close":60000,"volume":1000},{"open":60000,"high":60055,"low":59985,"close":60040,"volume":1000},{"open":60040,"high":60071,"low":60025,"close":60056,"volume":1000},{"open":60056,"high":60071,"low":60024,"close":60039,"volume":1000},{"open":60039,"high":60054,"low":59992,"close":60007,"volume":1000},{"open":60007,"high":60022,"low":59970,"close":59985,"volume":1000},{"open":59985,"high":60004,"low":59970,"close":59989,"volume":1000},{"open":59989,"high":60029,"low":59974,"close":60014,"volume":1000},{"open":60014,"high":60051,"low":59999,"close":60036,"volume":1000},{"open":60036,"high":60051,"low":60019,"close":60034,"volume":1000},{"open":60034,"high":60049,"low":59988,"close":60003,"volume":1000},{"open":60003,"high":60018,"low":59947,"close":59962,"volume":1000},{"open":59962,"high":59977,"low":59922,"close":59937,"volume":1000},{"open":59937,"high":59960,"low":59922,"close":59945,"volume":1000},{"open":59945,"high":59994,"low":59930,"close":59979,"volume":1000},{"open":59979,"high":60030,"low":59964,"close":60015,"volume":1000},{"open":60015,"high":60045,"low":60000,"close":60030,"volume":1000},{"open":60030,"high":60045,"low":60001,"close":60016,"volume":1000},{"open":60016,"high":60031,"low":59975,"close":59990,"volume":1000},{"open":59990,"high":60005,"low":59963,"close":59978,"volume":1000},{"open":59978,"high":60007,"low":59963,"close":59992,"volume":1000},{"open":59992,"high":60042,"low":59977,"close":60027,"volume":1000},{"open":60027,"high":60072,"low":60012,"close":60057,"volume":1000},{"open":60057,"high":60073,"low":60042,"close":60058,"volume":1000},{"open":60058,"high":60073,"low":60013,"close":60028,"volume":1000},{"open":60028,"high":60043,"low":59970,"close":59985,"volume":1000},{"open":59985,"high":60000,"low":59941,"close":59956,"volume":1000},{"open":59956,"high":59972,"low":59941,"close":59957,"volume":1000},{"open":59957,"high":59998,"low":59942,"close":59983,"volume":1000},{"open":59983,"high":60024,"low":59968,"close":60009,"volume":1000},{"open":60009,"high":60028,"low":59994,"close":60013,"volume":1000},{"open":60013,"high":60028,"low":59977,"close":59992,"volume":1000},{"open":59992,"high":60007,"low":59948,"close":59963,"volume":1000},{"open":59963,"high":59978,"low":59937,"close":59952,"volume":1000},{"open":59952,"high":59986,"low":59937,"close":59971,"volume":1000},{"open":59971,"high":60028,"low":59956,"close":60013,"volume":1000},{"open":60013,"high":60065,"low":59998,"close":60050,"volume":1000},{"open":60050,"high":60076,"low":60035,"close":60061,"volume":1000},{"open":60061,"high":60076,"low":60024,"close":60039,"volume":1000},{"open":60039,"high":60054,"low":59988,"close":60003,"volume":1000},{"open":60003,"high":60018,"low":59965,"close":59980,"volume":1000},{"open":59980,"high":59999,"low":59965,"close":59984,"volume":1000},{"open":59984,"high":60023,"low":59969,"close":60008,"volume":1000},{"open":60008,"high":60044,"low":59993,"close":60029,"volume":1000},{"open":60029,"high":60044,"low":60009,"close":60024,"volume":1000},{"open":60024,"high":60039,"low":59978,"close":59993,"volume":1000},{"open":59993,"high":60008,"low":59940,"close":59955,"volume":1000},{"open":59955,"high":59970,"low":59920,"close":59935,"volume":1000},{"open":59935,"high":59965,"low":59920,"close":59950,"volume":1000},{"open":59950,"high":60003,"low":59935,"close":59988,"volume":1000},{"open":59988,"high":60040,"low":59973,"close":60025,"volume":1000},{"open":60025,"high":60053,"low":60010,"close":60038,"volume":1000},{"open":60038,"high":60053,"low":60007,"close":60022,"volume":1000},{"open":60022,"high":60037,"low":59980,"close":59995,"volume":1000},{"open":59995,"high":60010,"low":59968,"close":59983,"volume":1000},{"open":59983,"high":60012,"low":59968,"close":59997,"volume":1000},{"open":59997,"high":60044,"low":59982,"close":60029,"volume":1000},{"open":60029,"high":60069,"low":60014,"close":60054,"volume":1000},{"open":60054,"high":60069,"low":60035,"close":60050,"volume":1000},{"open":60050,"high":60065,"low":60001,"close":60016,"volume":1000},{"open":60016,"high":60031,"low":59957,"close":59972,"volume":1000},{"open":59972,"high":59987,"low":59931,"close":59946,"volume":1000},{"open":59946,"high":59967,"low":59931,"close":59952,"volume":1000},{"open":59952,"high":59997,"low":59937,"close":59982,"volume":1000},{"open":59982,"high":60025,"low":59967,"close":60010,"volume":1000},{"open":60010,"high":60030,"low":59995,"close":60015,"volume":1000},{"open":60015,"high":60030,"low":59980,"close":59995,"volume":1000},{"open":59995,"high":60010,"low":59954,"close":59969,"volume":1000},{"open":59969,"high":59984,"low":59946,"close":59961,"volume":1000},{"open":59961,"high":59998,"low":59946,"close":59983,"volume":1000},{"open":59983,"high":60039,"low":59968,"close":60024,"volume":1000},{"open":60024,"high":60073,"low":60009,"close":60058,"volume":1000},{"open":60058,"high":60077,"low":60043,"close":60062,"volume":1000},{"open":60062,"high":60077,"low":60020,"close":60035,"volume":1000},{"open":60035,"high":60050,"low":59981,"close":59996,"volume":1000},{"open":59996,"high":60011,"low":59958,"close":59973,"volume":1000},{"open":59973,"high":59993,"low":59958,"close":59978,"volume":1000},{"open":59978,"high":60017,"low":59963,"close":60002,"volume":1000},{"open":60002,"high":60037,"low":59987,"close":60022,"volume":1000},{"open":60022,"high":60037,"low":60001,"close":60016,"volume":1000},{"open":60016,"high":60031,"low":59971,"close":59986,"volume":1000},{"open":59986,"high":60001,"low":59936,"close":59951,"volume":1000},{"open":59951,"high":59966,"low":59923,"close":59938,"volume":1000},{"open":59938,"high":59973,"low":59923,"close":59958,"volume":1000},{"open":59958,"high":60015,"low":59943,"close":60000,"volume":1000},{"open":60000,"high":60052,"low":59985,"close":60037,"volume":1000},{"open":60037,"high":60061,"low":60022,"close":60046,"volume":1000},{"open":60046,"high":60061,"low":60012,"close":60027,"volume":1000},{"open":60027,"high":60042,"low":59983,"close":59998,"volume":1000},{"open":59998,"high":60013,"low":59970,"close":59985,"volume":1000},{"open":59985,"high":60014,"low":59970,"close":59999,"volume":1000},{"open":59999,"high":60043,"low":59984,"close":60028,"volume":1000},{"open":60028,"high":60063,"low":60013,"close":60048,"volume":1000},{"open":60048,"high":60063,"low":60025,"close":60040,"volume":1000},{"open":60040,"high":60055,"low":59988,"close":60003,"volume":1000},{"open":60003,"high":60018,"low":59946,"close":59961,"volume":1000},{"open":59961,"high":59976,"low":59924,"close":59939,"volume":1000},{"open":59939,"high":59966,"low":59924,"close":59951,"volume":1000},{"open":59951,"high":60000,"low":59936,"close":59985,"volume":1000},{"open":59985,"high":60029,"low":59970,"close":60014,"volume":1000},{"open":60014,"high":60035,"low":59999,"close":60020,"volume":1000},{"open":60020,"high":60035,"low":59985,"close":60000,"volume":1000},{"open":60000,"high":60015,"low":59960,"close":59975,"volume":1000},{"open":59975,"high":59990,"low":59955,"close":59970,"volume":1000},{"open":59970,"high":60008,"low":59955,"close":59993,"volume":1000},{"open":59993,"high":60048,"low":59978,"close":60033,"volume":1000},{"open":60033,"high":60077,"low":60018,"close":60062,"volume":1000},{"open":60062,"high":60077,"low":60044,"close":60059,"volume":1000},{"open":60059,"high":60074,"low":60012,"close":60027,"volume":1000},{"open":60027,"high":60042,"low":59971,"close":59986,"volume":1000},{"open":59986,"high":60001,"low":59949,"close":59964,"volume":1000},{"open":59964,"high":59986,"low":59949,"close":59971,"volume":1000},{"open":59971,"high":60012,"low":59956,"close":59997,"volume":1000},{"open":59997,"high":60031,"low":59982,"close":60016,"volume":1000},{"open":60016,"high":60031,"low":59996,"close":60011,"volume":1000},{"open":60011,"high":60026,"low":59967,"close":59982,"volume":1000},{"open":59982,"high":59997,"low":59937,"close":59952,"volume":1000},{"open":59952,"high":59967,"low":59929,"close":59944,"volume":1000},{"open":59944,"high":59984,"low":59929,"close":59969,"volume":1000},{"open":59969,"high":60027,"low":59954,"close":60012,"volume":1000},{"open":60012,"high":60062,"low":59997,"close":60047,"volume":1000},{"open":60047,"high":60068,"low":60032,"close":60053,"volume":1000},{"open":60053,"high":60068,"low":60014,"close":60029,"volume":1000},{"open":60029,"high":60044,"low":59983,"close":59998,"volume":1000},{"open":59998,"high":60013,"low":59969,"close":59984,"volume":1000},{"open":59984,"high":60012,"low":59969,"close":59997,"volume":1000},{"open":59997,"high":60039,"low":59982,"close":60024,"volume":1000},{"open":60024,"high":60056,"low":60009,"close":60041,"volume":1000},{"open":60041,"high":60056,"low":60014,"close":60029,"volume":1000},{"open":60029,"high":60044,"low":59976,"close":59991,"volume":1000},{"open":59991,"high":60006,"low":59937,"close":59952,"volume":1000},{"open":59952,"high":59967,"low":59921,"close":59936,"volume":1000},{"open":59936,"high":59968,"low":59921,"close":59953,"volume":1000},{"open":59953,"high":60006,"low":59938,"close":59991,"volume":1000},{"open":59991,"high":60037,"low":59976,"close":60022,"volume":1000},{"open":60022,"high":60041,"low":60007,"close":60026,"volume":1000},{"open":60026,"high":60041,"low":59991,"close":60006,"volume":1000},{"open":60006,"high":60021,"low":59967,"close":59982,"volume":1000},{"open":59982,"high":59997,"low":59963,"close":59978,"volume":1000},{"open":59978,"high":60017,"low":59963,"close":60002,"volume":1000},{"open":60002,"high":60053,"low":59987,"close":60038,"volume":1000},{"open":60038,"high":60076,"low":60023,"close":60061,"volume":1000},{"open":60061,"high":60076,"low":60038,"close":60053,"volume":1000},{"open":60053,"high":60068,"low":60001,"close":60016,"volume":1000},{"open":60016,"high":60031,"low":59960,"close":59975,"volume":1000},{"open":59975,"high":59990,"low":59939,"close":59954,"volume":1000},{"open":59954,"high":59980,"low":59939,"close":59965,"volume":1000},{"open":59965,"high":60008,"low":59950,"close":59993,"volume":1000},{"open":59993,"high":60029,"low":59978,"close":60014,"volume":1000},{"open":60014,"high":60029,"low":59994,"close":60009,"volume":1000},{"open":60009,"high":60024,"low":59967,"close":59982,"volume":1000},{"open":59982,"high":59997,"low":59940,"close":59955,"volume":1000},{"open":59955,"high":59970,"low":59938,"close":59953,"volume":1000},{"open":59953,"high":59996,"low":59938,"close":59981,"volume":1000},{"open":59981,"high":60040,"low":59966,"close":60025,"volume":1000},{"open":60025,"high":60071,"low":60010,"close":60056,"volume":1000},{"open":60056,"high":60071,"low":60041,"close":60056,"volume":1000},{"open":60056,"high":60071,"low":60013,"close":60028,"volume":1000},{"open":60028,"high":60043,"low":59979,"close":59994,"volume":1000},{"open":59994,"high":60009,"low":59964,"close":59979,"volume":1000},{"open":59979,"high":60007,"low":59964,"close":59992,"volume":1000},{"open":59992,"high":60033,"low":59977,"close":60018,"volume":1000},{"open":60018,"high":60047,"low":60003,"close":60032,"volume":1000},{"open":60032,"high":60047,"low":60003,"close":60018,"volume":1000},{"open":60018,"high":60033,"low":59966,"close":59981,"volume":1000},{"open":59981,"high":59996,"low":59931,"close":59946,"volume":1000},{"open":59946,"high":59961,"low":59921,"close":59936,"volume":1000},{"open":59936,"high":59974,"low":59921,"close":59959,"volume":1000},{"open":59959,"high":60015,"low":59944,"close":60000,"volume":1000},{"open":60000,"high":60046,"low":59985,"close":60031,"volume":1000},{"open":60031,"high":60049,"low":60016,"close":60034,"volume":1000},{"open":60034,"high":60049,"low":59997,"close":60012,"volume":1000},{"open":60012,"high":60027,"low":59973,"close":59988,"volume":1000},{"open":59988,"high":60003,"low":59969,"close":59984,"volume":1000},{"open":59984,"high":60022,"low":59969,"close":60007,"volume":1000},{"open":60007,"high":60055,"low":59992,"close":60040,"volume":1000},{"open":60040,"high":60073,"low":60025,"close":60058,"volume":1000},{"open":60058,"high":60073,"low":60028,"close":60043,"volume":1000},{"open":60043,"high":60058,"low":59989,"close":60004,"volume":1000},{"open":60004,"high":60019,"low":59948,"close":59963,"volume":1000},{"open":59963,"high":59978,"low":59931,"close":59946,"volume":1000},{"open":59946,"high":59976,"low":59931,"close":59961,"volume":1000},{"open":59961,"high":60007,"low":59946,"close":59992,"volume":1000},{"open":59992,"high":60029,"low":59977,"close":60014,"volume":1000},{"open":60014,"high":60029,"low":59995,"close":60010,"volume":1000},{"open":60010,"high":60025,"low":59970,"close":59985,"volume":1000},{"open":59985,"high":60000,"low":59947,"close":59962,"volume":1000},{"open":59962,"high":59978,"low":59947,"close":59963,"volume":1000},{"open":59963,"high":60009,"low":59948,"close":59994,"volume":1000},{"open":59994,"high":60051,"low":59979,"close":60036,"volume":1000},{"open":60036,"high":60077,"low":60021,"close":60062,"volume":1000},{"open":60062,"high":60077,"low":60041,"close":60056,"volume":1000},{"open":60056,"high":60071,"low":60008,"close":60023,"volume":1000},{"open":60023,"high":60038,"low":59972,"close":59987,"volume":1000},{"open":59987,"high":60002,"low":59958,"close":59973,"volume":1000},{"open":59973,"high":60001,"low":59958,"close":59986,"volume":1000},{"open":59986,"high":60027,"low":59971,"close":60012,"volume":1000},{"open":60012,"high":60039,"low":59997,"close":60024,"volume":1000},{"open":60024,"high":60039,"low":59995,"close":60010,"volume":1000},{"open":60010,"high":60025,"low":59959,"close":59974,"volume":1000},{"open":59974,"high":59989,"low":59928,"close":59943,"volume":1000},{"open":59943,"high":59958,"low":59925,"close":59940,"volume":1000},{"open":59940,"high":59984,"low":59925,"close":59969,"volume":1000},{"open":59969,"high":60027,"low":59954,"close":60012,"volume":1000},{"open":60012,"high":60056,"low":59997,"close":60041,"volume":1000},{"open":60041,"high":60056,"low":60026,"close":60041,"volume":1000},{"open":60041,"high":60056,"low":60001,"close":60016,"volume":1000},{"open":60016,"high":60031,"low":59976,"close":59991,"volume":1000},{"open":59991,"high":60006,"low":59972,"close":59987,"volume":1000},{"open":59987,"high":60023,"low":59972,"close":60008,"volume":1000},{"open":60008,"high":60053,"low":59993,"close":60038,"volume":1000},{"open":60038,"high":60066,"low":60023,"close":60051,"volume":1000},{"open":60051,"high":60066,"low":60017,"close":60032,"volume":1000},{"open":60032,"high":60047,"low":59976,"close":59991,"volume":1000},{"open":59991,"high":60006,"low":59937,"close":59952,"volume":1000},{"open":59952,"high":59967,"low":59926,"close":59941,"volume":1000},{"open":59941,"high":59976,"low":59926,"close":59961,"volume":1000},{"open":59961,"high":60010,"low":59946,"close":59995,"volume":1000},{"open":59995,"high":60033,"low":59980,"close":60018,"volume":1000},{"open":60018,"high":60033,"low":59999,"close":60014,"volume":1000},{"open":60014,"high":60029,"low":59975,"close":59990,"volume":1000},{"open":59990,"high":60005,"low":59954,"close":59969,"volume":1000},{"open":59969,"high":59988,"low":59954,"close":59973,"volume":1000},{"open":59973,"high":60019,"low":59958,"close":60004,"volume":1000},{"open":60004,"high":60059,"low":59989,"close":60044,"volume":1000},{"open":60044,"high":60080,"low":60029,"close":60065,"volume":1000},{"open":60065,"high":60080,"low":60037,"close":60052,"volume":1000},{"open":60052,"high":60067,"low":60000,"close":60015,"volume":1000},{"open":60015,"high":60030,"low":59963,"close":59978,"volume":1000},{"open":59978,"high":59993,"low":59949,"close":59964,"volume":1000},{"open":59964,"high":59979,"low":59949,"close":59964,"volume":1000},{"open":59964,"high":59979,"low":59949,"close":59964,"volume":1000},{"open":59964,"high":59979,"low":59949,"close":59964,"volume":1000},{"open":59964,"high":59979,"low":59839,"close":59854,"volume":1000},{"open":59854,"high":59869,"low":59729,"close":59744,"volume":1000},{"open":59744,"high":59759,"low":59619,"close":59634,"volume":1000},{"open":59634,"high":59649,"low":59509,"close":59524,"volume":1000},{"open":59524,"high":59539,"low":59399,"close":59414,"volume":1000},{"open":59414,"high":59429,"low":59289,"close":59304,"volume":1000},{"open":59304,"high":59409,"low":59289,"close":59394,"volume":1000},{"open":59394,"high":59499,"low":59379,"close":59484,"volume":1000},{"open":59484,"high":59589,"low":59469,"close":59574,"volume":1000},{"open":59574,"high":59679,"low":59559,"close":59664,"volume":1000},{"open":59664,"high":59679,"low":59599,"close":59614,"volume":1000},{"open":59614,"high":59629,"low":59549,"close":59564,"volume":1000},{"open":59564,"high":59579,"low":59499,"close":59514,"volume":1000},{"open":59514,"high":59529,"low":59449,"close":59464,"volume":1000},{"open":59464,"high":59479,"low":59399,"close":59414,"volume":1000},{"open":59414,"high":59429,"low":59349,"close":59364,"volume":1000},{"open":59364,"high":59379,"low":59299,"close":59314,"volume":1000},{"open":59314,"high":59329,"low":59249,"close":59264,"volume":1000},{"open":59264,"high":59339,"low":59249,"close":59324,"volume":1000},{"open":59324,"high":59399,"low":59309,"close":59384,"volume":1000},{"open":59384,"high":59459,"low":59369,"close":59444,"volume":1000},{"open":59444,"high":59519,"low":59429,"close":59504,"volume":1000},{"open":59504,"high":59709,"low":59489,"close":59694,"volume":1000},{"open":59694,"high":59899,"low":59679,"close":59884,"volume":1000},{"open":59884,"high":60089,"low":59869,"close":60074,"volume":1000},{"open":60074,"high":60279,"low":60059,"close":60264,"volume":1000},{"open":60264,"high":60469,"low":60249,"close":60454,"volume":1000},{"open":60454,"high":60659,"low":60439,"close":60644,"volume":1000},{"open":60644,"high":60659,"low":60579,"close":60594,"volume":1000},{"open":60594,"high":60609,"low":60529,"close":60544,"volume":1000},{"open":60544,"high":60559,"low":60479,"close":60494,"volume":1000},{"open":60494,"high":60509,"low":60429,"close":60444,"volume":1000},{"open":60444,"high":60459,"low":60379,"close":60394,"volume":1000},{"open":60394,"high":60409,"low":60329,"close":60344,"volume":1000},{"open":60344,"high":60359,"low":60279,"close":60294,"volume":1000},{"open":60294,"high":60309,"low":60229,"close":60244,"volume":1000},{"open":60244,"high":60259,"low":60179,"close":60194,"volume":1000},{"open":60194,"high":60209,"low":60129,"close":60144,"volume":1000},{"open":60144,"high":60229,"low":60129,"close":60214,"volume":1000},{"open":60214,"high":60299,"low":60199,"close":60284,"volume":1000},{"open":60284,"high":60369,"low":60269,"close":60354,"volume":1000},{"open":60354,"high":60439,"low":60339,"close":60424,"volume":1000},{"open":60424,"high":60509,"low":60409,"close":60494,"volume":1000},{"open":60494,"high":60579,"low":60479,"close":60564,"volume":1000},{"open":60564,"high":60649,"low":60549,"close":60634,"volume":1000},{"open":60634,"high":60719,"low":60619,"close":60704,"volume":1000},{"open":60704,"high":60719,"low":60629,"close":60644,"volume":1000},{"open":60644,"high":60659,"low":60569,"close":60584,"volume":1000},{"open":60584,"high":60599,"low":60509,"close":60524,"volume":1000},{"open":60524,"high":60539,"low":60449,"close":60464,"volume":1000}]`) as Array<{ open: number; high: number; low: number; close: number; volume: number }>;
async function installDiv(page: Page) {
  const n = DIV.length; const lastOpen = Math.floor(Date.now() / TFMS) * TFMS - TFMS; const lastClose = String(DIV[n - 1].close);
  const rows = DIV.map((x, i) => [lastOpen - (n - 1 - i) * TFMS, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), lastOpen - (n - 1 - i) * TFMS + TFMS - 1] as const);
  await installSyntheticSocket(page, { priceOverride: (s) => (s === 'BTCUSDT' ? lastClose : undefined) });
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {
    let subscribed = false;
    ws.onMessage((m) => {
      const text = typeof m === 'string' ? m : m.toString();
      if (/"op":"ping"/.test(text)) { try { ws.send(JSON.stringify({ op: 'pong' })); } catch { /* closed */ } return; }
      const topic = text.match(/"(kline\.[^"]+)"/)?.[1];
      if (subscribed || !/"op":"subscribe"/.test(text) || !topic) return;
      subscribed = true; try { ws.send(JSON.stringify({ op: 'subscribe', success: true })); } catch { /* closed */ }
      const lc = Number(lastClose);
      const emit = () => { const start = Math.floor(Date.now() / TFMS) * TFMS; try { ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{ start, end: start + TFMS - 1, interval: topic.split('.')[1] ?? '60', open: lastClose, close: lastClose, high: String(lc + 400), low: String(lc - 400), volume: '10', turnover: '1000', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    });
  });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['60', '1h'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '1000']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
}
async function bring(page: Page, dir: 'bullish' | 'bearish') {
  /* the marker's own place, also when it is outside the window (PM, 31 Dec): pan by the difference to the middle of the pane, in drags of at most 140 px, read again, up to 6 times, print x and y after each */
  const own = async () => { const s = (await snap(page))!; const o = s.overlays.filter((x) => x.name === 'reversalWarning' && x.extendData?.dir === dir)[0]; const p = o?.pixels[0]; return p && p.x != null && p.y != null ? { x: p.x, y: p.y } : null; };
  for (let i = 0; i < 6; i++) {
    const bx = await chartBox(page); const p = await own();
    console.log(`[342] bring ${dir} step ${i}: marker x ${p ? Math.round(p.x) : 'none'} y ${p ? Math.round(p.y) : 'none'} (pane ${Math.round(bx.width)} x ${Math.round(bx.height)})`);
    if (!p) return undefined;
    const dx = bx.width / 2 - p.x; if (Math.abs(dx) < 20) break;
    const d = Math.sign(dx) * Math.min(Math.abs(dx), 140);
    await touchDragAt(page, { x: bx.x + bx.width / 2 - d / 2, y: bx.y + bx.height * 0.5 }, d);
  }
  const m = (await markers(page)).filter((x) => x.kind === 'rev' && x.dir === dir && inView(x, W, H))[0];
  if (!m) { const p = await own(); console.log(`[342] bring ${dir}: not in the window after the pans: marker y ${p ? Math.round(p.y) : 'none'} of a pane ${Math.round((await chartBox(page)).height)} high (if x is in the middle, it is the height)`); }
  return m;
}
test('R1-R6 (342): a tap on an RSI reversal marker opens its text, at 390 with touch, both directions', async ({ browser }) => {
  const { ctx, page } = await open(browser, W, H); const problems: string[] = [];
  try {
    await installDiv(page);
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000);
    await pickStrategy(page, 'auto').catch(() => undefined); await page.waitForTimeout(2600);
    const rev = (await snap(page))!.overlays.filter((o) => o.name === 'reversalWarning').map((o) => o.extendData?.dir);
    console.log(`[342] reversal markers on the chart: ${JSON.stringify(rev)}`);
    expect(rev.includes('bullish') && rev.includes('bearish'), `PRECONDITION (not the product): the built candles must give one bullish and one bearish marker, the chart holds ${JSON.stringify(rev)}`).toBe(true);
    const txt = (d: string) => (d === 'bearish' ? EN.CHART_RW_BEARISH : EN.CHART_RW_BULLISH);
    const shown = async (d: string) => (await page.getByText(txt(d), { exact: false }).count()) > 0;
    const anyShown = async () => (await page.getByText(RW_TEXT).count()) > 0;
    let last: Mk | null = null;
    for (const dir of ['bearish', 'bullish'] as const) {
      if (dir === 'bullish') { await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000); await pickStrategy(page, 'auto').catch(() => undefined); await page.waitForTimeout(2600); }   /* a fresh chart for the second direction */
      const m = await bring(page, dir); if (!m) { problems.push(`PRECONDITION: the ${dir} marker could not be brought into the window`); continue; }
      last = m; const all = await markers(page);
      await tap(page, m.x, m.y); const r1 = await shown(dir); console.log(`[342] R1 ${dir}: tap on the centre at ${Math.round(m.x)},${Math.round(m.y)}: its text shown ${r1}`); await page.screenshot({ path: `${DIR}/touch-342-R1-${dir}-${W}.png` });
      if (!r1) problems.push(`R1 (${dir}): a tap on the marker centre did not open its text`);
      const blank = await blankPoint(page, all, 60, W, H); if (!blank) problems.push('PRECONDITION: no blank place on the chart'); else { await tap(page, blank.x, blank.y); const r2 = await anyShown(); console.log(`[342] R2 ${dir}: tap on a blank place: text shown ${r2}`); if (r2) problems.push(`R2 (${dir}): a tap on a blank place did not close the text`); }
      const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const free = (dx: number, dy: number, d: number) => { const q = { x: m.x + dx * d, y: m.y + dy * d }; return inView(q, W, H) && all.every((o) => o.id === m.id || o.kind !== 'rev' || Math.hypot(o.x - q.x, o.y - q.y) > 40) ? q : null; };   /* only another REVERSAL marker can make the reach test ambiguous; Buy and Sell arrows are not read by it */
      const near = dirs.map(([dx, dy]) => free(dx, dy, 20)).find(Boolean), far = dirs.map(([dx, dy]) => free(dx, dy, 32)).find(Boolean);
      if (near) { await tap(page, near.x, near.y); const r3 = await shown(dir); console.log(`[342] R3 ${dir}: tap 20 px off: text shown ${r3}`); if (!r3) problems.push(`R3 (${dir}): a tap 20 px off the centre (reach 22) did not open the text`); } else problems.push(`R3 (${dir}): no free spot 20 px from the marker (a skipped cell is a red cell)`);
      if (blank) await tap(page, blank.x, blank.y);
      if (far) { await tap(page, far.x, far.y); const r3b = await anyShown(); console.log(`[342] R3 ${dir}: tap 32 px off: text shown ${r3b}`); if (r3b) problems.push(`R3 (${dir}): a tap 32 px off the centre (reach 22) opened the text`); } else problems.push(`R3 (${dir}): no free spot 32 px from the marker (a skipped cell is a red cell)`);
      if (blank) await tap(page, blank.x, blank.y);
    }
    if (last) {
      const again = async (d: string) => (await markers(page)).filter((x) => x.kind === 'rev' && x.dir === d && inView(x, W, H))[0] ?? last!;
      const m5 = await again(last.dir);
      await tap(page, m5.x, m5.y);
      if (!(await anyShown())) problems.push('R5 precondition: the text did not open'); else {
        await page.mouse.move(m5.x + 120 > W ? m5.x - 120 : m5.x + 120, m5.y + 150 > H ? m5.y - 150 : m5.y + 150); await page.waitForTimeout(120);
        const r5 = await anyShown(); console.log(`[342] R5 mouse move 120 ms after the tap: text shown ${r5}`); if (!r5) problems.push('R5: a mouse move right after a tap closed the text (the late mouse events of a phone)');
      }
      await page.waitForTimeout(1000);
      const m6 = await again(last.dir);
      await tap(page, m6.x, m6.y);
      if (!(await anyShown())) problems.push('R6 precondition: the text did not open'); else {
        const spot = (await blankPoint(page, await markers(page), 60, W, H)) ?? { x: W / 2 - 40, y: m6.y + 80 };
        await twoFingers(ctx, page, spot); const r6 = await anyShown(); console.log(`[342] R6 second finger: text shown ${r6}`); await page.screenshot({ path: `${DIR}/touch-342-R6-${W}.png` });
        if (r6) problems.push('R6: a second finger did not close the text');
      }
      await page.waitForTimeout(1000);
      const m4 = await again(last.dir);
      await tap(page, m4.x, m4.y);
      if (!(await anyShown())) problems.push('R4 precondition: the text did not open'); else {
        const spot = (await blankPoint(page, await markers(page), 60, W, H)) ?? { x: W / 2 - 40, y: m4.y + 80 };
        let mid: boolean | null = null; await touchDrag(ctx, page, spot, 40, async () => { mid = await anyShown(); });
        console.log(`[342] R4 while the finger drags 40 px: text shown ${mid}`); if (mid !== false) problems.push('R4: a drag of 40 px did not close the text while the finger moved');
      }
    }
  } finally { await ctx.close(); }
  console.log(`[342] problems: ${problems.length ? problems.join(' || ') : 'none'}`);
  expect(problems, problems.join('\n')).toEqual([]);
});
