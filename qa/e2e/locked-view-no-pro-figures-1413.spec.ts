/* ARENA LIST #1413, OPEN CHECK 17 (Dev's prep, 31 Dec 2026): A8, WHO SEES WHAT: THE TRIAL AND "NO PRO NUMBER IN A LOCKED VIEW". A Pro account (A) on a coin with a SHOWN Sell (recorded 1h candles served through qa/.synthetic-cut.json: ETH row 636 for ETHUSDT and for AEROUSDT, so the same candles and the same call on AERO and ETH; BTC row 606 for BTCUSDT) gives the figures that are Pro only: entry, stop, target.
 * The cases are NOT serial: one red does not hide the next.
 *   P   CONTROL: the Pro view draws the call (a position box with three prices), and its Pro labels (Entry / Stop / Target / Wrong if beyond, each with a price) are in its text or drawn texts
 *   L1  Free (B) on AERO, locked: the lock line, no position box, no strategy mark, and no figure at all in the page text, HTML or drawn texts; no Pro label; no overlay that carries an entry / stop / target text
 *   L2  trial (T, when that fixture exists) on AERO: the same, except that a figure may stand in a drawn text that is an S/R tag ("S $..." or "R $..."): the trial has the layers on every coin (#1545) and a support level is not a signal; the drawn text that holds a figure is PRINTED
 *   L3  signed out on ETH (locked for a visitor, whose ladder keeps direction-less locked markers): as L1; the markers are printed (kind, direction)
 *   L4  a trial account on BTC (its own coin) DOES get the call, the box and the marks; after switching to AERO in the SAME tab through the coin picker nothing of BTC's call stays: no box, no mark, none of BTC's figures on the page
 * The seam is checked structurally (its candle series hold every price the chart ever had; the stop of a call is often the low of a public candle). Dispatch-only. Prints "[A8] ..." lines. */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, FIXTURES, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';
import { textRecorderInit } from './_textRecorder';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const CUT_FILE = 'qa/.synthetic-cut.json', FIX_ETH = 'qa/fixtures/btc-klines-2026-12-25/ethusdt-1h.json', FIX_BTC = 'qa/fixtures/btc-klines-2026-12-25/btcusdt-1h.json';
const say = (s: string) => console.log(`[A8] ${s}`);
type Ov = { name: string; points?: Array<{ timestamp?: number; value?: number }>; extendData?: Record<string, unknown> };
type Seam = { overlays: Ov[]; coin?: string; candles?: Array<{ high?: number; low?: number }> } | null;
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Seam>;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** every way the page could print the price v: to 2 places plain and with thousands commas, and as a whole number when it is one; not inside a longer number */
const patterns = (v: number): RegExp[] => { const a = [v.toFixed(2), v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })]; if (Number.isInteger(v)) a.push(String(v), v.toLocaleString('en-US')); return [...new Set(a)].map((t) => new RegExp(`(?<![\\d,.])${esc(t)}(?!\\d|\\.\\d)`)); };
/** the LABELS of the Pro call (a label with a price after it): the call itself */
const PRO_LABEL = /(\b(Entry|Stop|Target)\b\s*[:\u00a0 ]?\s*\$?\s*\d)|(Wrong if beyond\s*\$?\s*\d)/i;
const VIEW_CANDLES = 100;
const SR_TAG = /^\s*[SR]\s*\$?\s*[\d]/;
/** the chart also labels the highest and lowest candle of the range with the bare price ("1,401.2700"): a public candle price, like an S/R tag */
const BARE_PRICE = /^\s*[\d,]+\.\d{2,4}\s*$/;
async function everything(page: Page) {
  const text = await page.evaluate(() => document.body.innerText); const html = await page.content(); const sn = await snap(page);
  const drawn = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string }> }).__lhqTexts; return m ? [...m.values()].map((d) => d.text).join('\n') : ''; });
  const cs = (sn?.candles ?? []).slice(-VIEW_CANDLES); const his = cs.map((c) => c.high).filter((v): v is number => typeof v === 'number'), los = cs.map((c) => c.low).filter((v): v is number => typeof v === 'number');   /* the chart labels the HIGHEST and the LOWEST candle of the range in view with the bare price. The seam has no visible range, so the range is the last VIEW_CANDLES candles (about what 1440 px shows at 1h); both extremes are printed with the drawn text. A bare number that is neither extreme is a finding. */
  return { text, html, drawn, overlays: sn?.overlays ?? [], extremes: [his.length ? Math.max(...his) : NaN, los.length ? Math.min(...los) : NaN] };
}
type Who = 'a' | 'b' | 't' | 'out';
async function open(browser: Browser, who: Who, coin: string) {
  const ctx = who === 'out' ? await browser.newContext({ viewport: { width: 1440, height: 900 } }) : await signedInContext(browser, who, { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage(); await installSyntheticSocket(page);
  if (who === 'out') { await page.goto(`/arena?coin=${coin}&tf=1h`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000); } else { await gotoSignedIn(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(7000); await pickStrategy(page, 'auto'); await page.waitForTimeout(1200); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(8000); }
  return { ctx, page };
}
const boxValues = (ov: Ov[]) => (ov.find((o) => o.name === 'positionBox')?.points ?? []).map((p) => p.value).filter((v): v is number => typeof v === 'number');
/** the Pro figures of the call on one coin, read from a Pro account's position box */
const cache: Record<string, Promise<number[]>> = {};
const proFigures = (browser: Browser, coin: string): Promise<number[]> => (cache[coin] ??= (async () => { const { ctx, page } = await open(browser, 'a', coin); try { return boxValues((await snap(page))?.overlays ?? []).filter((v) => Math.abs(v) >= 100); } finally { await ctx.close(); } })());
/** what is wrong with a locked view: Pro labels, a position box or strategy mark, an overlay with an entry / stop / target text, and the figures (strict = anywhere; else only outside an S/R tag) */
function problemsOf(all: Awaited<ReturnType<typeof everything>>, figures: number[], strict: boolean): string[] {
  const out: string[] = []; const names = all.overlays.map((o) => o.name);
  if (names.includes('positionBox')) out.push('a position box is drawn'); if (names.includes('strategyMarker')) out.push('strategy marks are drawn');
  const carries = all.overlays.filter((o) => ['entryText', 'stopText', 'targetText', 'hasTarget', 'rrText'].some((k) => k in (o.extendData ?? {}))).map((o) => o.name); if (carries.length) out.push(`an overlay carries an entry / stop / target text: ${carries.join(', ')}`);
  for (const [where, txt] of Object.entries({ text: all.text, html: all.html, drawn: all.drawn })) { const m = PRO_LABEL.exec(txt); if (m) out.push(`a Pro label is in the ${where}: ${JSON.stringify(txt.slice(Math.max(0, m.index - 20), m.index + 40))}`); }
  for (const v of figures) {
    for (const [where, txt] of Object.entries({ text: all.text, html: all.html })) if (patterns(v).some((re) => re.test(txt))) out.push(`the figure ${v} is in the ${where}`);
    const lines = all.drawn.split('\n').filter((l) => patterns(v).some((re) => re.test(l))); for (const l of lines) { const bare = BARE_PRICE.test(l) && all.extremes.some((e) => Math.abs(Number(l.replace(/,/g, '')) - e) <= 0.005); if (BARE_PRICE.test(l)) say(`a bare drawn price ${JSON.stringify(l)}: highest / lowest of the last ${VIEW_CANDLES} candles are ${JSON.stringify(all.extremes)}`); const pub = SR_TAG.test(l) || bare; say(`the drawn text that holds ${v}: ${JSON.stringify(l.slice(0, 60))}${pub ? (SR_TAG.test(l) ? ' (an S/R tag)' : ' (the bare label of a candle high or low)') : ''}`); if (!(SR_TAG.test(l) ? !strict : bare)) out.push(`the figure ${v} is in a drawn text that is neither an S/R tag nor a bare candle price label: ${JSON.stringify(l.slice(0, 60))}`); }
  }
  return out;
}
test.beforeAll(() => { writeFileSync(CUT_FILE, JSON.stringify({ 'ETHUSDT|1h': { file: FIX_ETH, k: 636 }, 'AEROUSDT|1h': { file: FIX_ETH, k: 636 }, 'BTCUSDT|1h': { file: FIX_BTC, k: 606 } })); });
test.afterAll(() => { writeFileSync(CUT_FILE, '{}'); });

test('P. CONTROL: a Pro account on AERO 1h has the call drawn with its prices and labels', async ({ browser }) => {
  expect(JSON.parse(readFileSync(FIX_ETH, 'utf8')).length, 'CONTROL: the recorded file is there').toBeGreaterThan(636);
  const { ctx, page } = await open(browser, 'a', 'aero');
  try {
    const all = await everything(page); const box = all.overlays.find((o) => o.name === 'positionBox'); const vals = boxValues(all.overlays); const marks = all.overlays.filter((o) => o.name === 'strategyMarker').length;
    say(`P: the Pro view holds ${marks} strategy marks and a position box with values ${JSON.stringify(vals)}; verdict ${await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null)}`);
    expect(box, 'CONTROL: the Pro view draws a position box').toBeTruthy(); expect(vals.length, 'CONTROL: the box has entry, target and stop').toBeGreaterThanOrEqual(2);
    say(`P: the Pro labels are in the page text: ${PRO_LABEL.test(all.text)}, in the drawn texts: ${PRO_LABEL.test(all.drawn)}`); expect(PRO_LABEL.test(all.text) || PRO_LABEL.test(all.drawn), 'CONTROL: the label search finds the Pro labels where they ARE').toBe(true);
  } finally { await ctx.close(); }
});
test('L1. Free on AERO 1h (locked): the lock line, no box, no mark, no figure and no Pro label anywhere', async ({ browser }) => {
  const figures = await proFigures(browser, 'aero'); expect(figures.length, 'CONTROL: the Pro figures were read').toBeGreaterThan(0);
  const { ctx, page } = await open(browser, 'b', 'aero');
  try { const lock = await page.locator('[data-testid="strategy-call-locked"]').count(); say(`L1: lock line ${lock}; figures searched ${JSON.stringify(figures)}`); const p = problemsOf(await everything(page), figures, true); if (!lock) p.push('no lock line in the call box'); expect(p, p.join('\n')).toEqual([]); } finally { await ctx.close(); }
});
test('L2. trial on AERO 1h (locked): the lock line, no box, no mark; a figure only inside an S/R tag', async ({ browser }) => {
  test.skip(!(FIXTURES.tEmail && FIXTURES.tPassword), 'no trial fixture (T) in this environment');
  const figures = await proFigures(browser, 'aero'); expect(figures.length, 'CONTROL: the Pro figures were read').toBeGreaterThan(0);
  const { ctx, page } = await open(browser, 't', 'aero');
  try { const lock = await page.locator('[data-testid="strategy-call-locked"]').count(); say(`L2: lock line ${lock}; overlays ${JSON.stringify([...new Set((await snap(page))?.overlays.map((o) => o.name))])}`); const p = problemsOf(await everything(page), figures, false); if (!lock) p.push('no lock line in the call box'); expect(p, p.join('\n')).toEqual([]); } finally { await ctx.close(); }
});
test('L3. signed out on ETH 1h: no Pro figure, no Pro label; the locked markers are direction-less (printed)', async ({ browser }) => {
  const figures = await proFigures(browser, 'eth'); expect(figures.length, 'CONTROL: the Pro figures were read').toBeGreaterThan(0);
  const { ctx, page } = await open(browser, 'out', 'eth');
  try {
    const all = await everything(page); const markers = all.overlays.filter((o) => /Marker|emaSignal|locked/i.test(o.name)); say(`L3: overlays ${JSON.stringify([...new Set(all.overlays.map((o) => o.name))])}; marker-like overlays ${markers.length}; directions ${JSON.stringify([...new Set(markers.map((m) => String((m.extendData as { dir?: unknown } | undefined)?.dir ?? 'none')))])}`);
    const p = problemsOf(all, figures, false).filter((x) => !/strategy marks are drawn/.test(x));   /* a visitor has the S/R layer on ETH (srLevelLine): a support level is public */ expect(p, p.join('\n')).toEqual([]);
  } finally { await ctx.close(); }
});
test('L4. a trial account on BTC gets the call, box and marks; after switching to AERO in the same tab nothing of BTC\'s call stays', async ({ browser }) => {
  test.setTimeout(300_000); const step = (s: string) => say('L4 step: ' + s);
  test.skip(!(FIXTURES.tEmail && FIXTURES.tPassword), 'no trial fixture (T) in this environment');
  const { ctx, page } = await open(browser, 't', 'btc'); const problems: string[] = [];
  try {
    const s0 = await snap(page); const vals = boxValues(s0?.overlays ?? []).filter((v) => Math.abs(v) >= 100); const marks0 = (s0?.overlays ?? []).filter((o) => o.name === 'strategyMarker').length; const box0 = (s0?.overlays ?? []).some((o) => o.name === 'positionBox'); const lock0 = await page.locator('[data-testid="strategy-call-locked"]').count();
    say(`L4 BTC: position box ${box0} ${JSON.stringify(vals)}, marks ${marks0}, lock line ${lock0}`); expect(box0 && marks0 > 0 && !lock0, 'CONTROL: the trial account has the call, the box and the marks on BTC').toBe(true);
    step('BTC read, box ok'); const price0 = ((await page.locator('.arena-head-price').first().innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    step('opening the coin picker'); await page.locator('[data-arena-part="coin-picker"]').first().click({ timeout: 8000 }); await page.waitForTimeout(800); const search = page.locator('input[type="search"], input[placeholder*="earch" i]').first(); if (await search.count()) { await search.fill('AERO', { timeout: 4000 }).catch(() => undefined); await page.waitForTimeout(600); } await page.getByText(/^AERO$/i).first().click({ timeout: 8000 }); step('AERO clicked, waiting for the chart to switch');
    const t0 = Date.now(); let s1 = await snap(page); while (Date.now() - t0 < 8000 && (s1?.coin !== 'aero' || (s1?.overlays ?? []).some((o) => o.name === 'positionBox' || o.name === 'strategyMarker'))) { await page.waitForTimeout(500); s1 = await snap(page); } await page.waitForTimeout(1500);
    step('chart switched, reading the page'); const all = await everything(page); step('page read'); const price1 = ((await page.locator('.arena-head-price').first().innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim(); const lock1 = await page.locator('[data-testid="strategy-call-locked"]').count();
    say(`L4 AERO, same tab: chart coin ${s1?.coin}, lock line ${lock1}, price "${price1}" (BTC's was "${price0}"); BTC figures searched ${JSON.stringify(vals)}`);
    if (s1?.coin !== 'aero') problems.push(`the chart is on ${s1?.coin}, not AERO`); if (!lock1) problems.push('no lock line on AERO'); const aeroClose = Number((JSON.parse(readFileSync(FIX_ETH, 'utf8')) as string[][])[637][4]); const p1 = Number(price1.replace(/[^0-9.]/g, '')); say(`L4: the bar shows AERO's own price ${JSON.stringify(price1)}; the recorded AERO close of the cut is ${aeroClose}`);
    if (!price1) problems.push('the top bar shows no price for AERO (the ticker of the stand-in has none)'); else if (price0 && price1 === price0) problems.push(`BTC's price "${price0}" is left at the top`); else if (!(Math.abs(p1 - aeroClose) <= aeroClose * 0.02)) problems.push(`the top bar shows ${price1}, not AERO's price (about ${aeroClose})`);
    problems.push(...problemsOf(all, vals, true));
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});
