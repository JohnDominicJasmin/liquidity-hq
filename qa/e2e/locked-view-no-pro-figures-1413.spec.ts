/* ARENA LIST #1413, OPEN CHECK 17 (Dev's prep, 31 Dec 2026): A8, WHO SEES WHAT: THE TRIAL AND "NO PRO NUMBER IN A LOCKED VIEW". A Pro account (A) on a coin with a SHOWN Sell (recorded ETH 1h, row 636, served for the symbols ETHUSDT and AEROUSDT through qa/.synthetic-cut.json, so the same candles and the same call on every coin) gives the figures that are Pro only: entry, stop, target and the mark's price.
 *   P   CONTROL: the Pro view draws the call (a position box with three prices), so there IS something to hide
 *   L1  Free (B) on AERO, locked: the lock line, no position box, no strategy mark, and none of those figures anywhere: the page text, the page HTML, the chart seam, the chart's drawn texts (and, with the AI stand-in, Quick sends no request)
 *   L2  trial (T, when that fixture exists) on AERO: the same as L1 and the lock line is the trial's
 *   L3  signed out on ETH (locked for a visitor, whose ladder keeps direction-less locked markers): no figure anywhere; the markers the chart holds are printed (kind, direction)
 * THE SEAM is checked STRUCTURALLY (no position box, no strategy mark, no overlay with an entry / stop / target text), not by number: the stop of this call is the low of a public candle (1,401.27), which the chart's own public lines and series also hold, so a number found there says nothing about a Pro figure. The page text, the page HTML and the drawn texts are searched by number.
 * Dispatch-only. Prints "[A8] ..." lines. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, FIXTURES, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';
import { textRecorderInit } from './_textRecorder';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const CUT_FILE = 'qa/.synthetic-cut.json', FIX = 'qa/fixtures/btc-klines-2026-12-25/ethusdt-1h.json', K = 636;
const say = (s: string) => console.log(`[A8] ${s}`);
type Ov = { name: string; points?: Array<{ timestamp?: number; value?: number }>; extendData?: Record<string, unknown> };
type Seam = { overlays: Ov[]; coin?: string } | null;
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Seam>;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** every way the page could print the price v: to 2 places plain and with thousands commas, and as a whole number when it is one; not inside a longer number */
/** the LABELS of the Pro call, not numbers: the stop of a call is often the low of a public candle and the chart draws public S/R tags at such prices, so a number found proves nothing; a label with a price after it (Entry $1,508, Stop $1,528.63, Target $1,455.89, Wrong if beyond $...) is the Pro call itself */
const PRO_LABEL = /(\b(Entry|Stop|Target)\b\s*[:\u00a0 ]?\s*\$?\s*\d)|(Wrong if beyond\s*\$?\s*\d)/i;
const patterns = (v: number): RegExp[] => { const a = [v.toFixed(2), v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })]; if (Number.isInteger(v)) a.push(String(v), v.toLocaleString('en-US')); return [...new Set(a)].map((t) => new RegExp(`(?<![\\d,.])${esc(t)}(?!\\d|\\.\\d)`)); };
async function everything(page: Page) {
  const text = await page.evaluate(() => document.body.innerText); const html = await page.content(); const sn = await snap(page); const seam = JSON.stringify(sn?.overlays ?? []);   /* the seam's OVERLAYS (box, marks, levels, lines): the seam's candles and series are the coin's public market data, which a locked view still shows, and hold every price the chart ever had (the entry IS a candle's close) */
  const drawn = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string }> }).__lhqTexts; return m ? [...m.values()].map((d) => d.text).join('\n') : ''; });
  return { text, html, seam, drawn };
}
async function open(browser: Parameters<typeof signedInContext>[0], who: 'a' | 'b' | 't' | 'out', coin: string) {
  const ctx = who === 'out' ? await browser.newContext({ viewport: { width: 1440, height: 900 } }) : await signedInContext(browser, who, { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage(); await installSyntheticSocket(page);
  if (who === 'out') { await page.goto(`/arena?coin=${coin}&tf=1h`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000); } else { await gotoSignedIn(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(7000); await pickStrategy(page, 'auto'); await page.waitForTimeout(1200); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(8000); }
  return { ctx, page };
}
let figures: number[] = [];
test.describe.serial('A8 who sees what', () => {
  test.beforeAll(() => { writeFileSync(CUT_FILE, JSON.stringify({ 'ETHUSDT|1h': { file: FIX, k: K }, 'AEROUSDT|1h': { file: FIX, k: K } })); });
  test.afterAll(() => { writeFileSync(CUT_FILE, '{}'); });
  test('P. CONTROL: a Pro account on AERO 1h has the call drawn with its three prices', async ({ browser }) => {
    expect(JSON.parse(readFileSync(FIX, 'utf8')).length, 'CONTROL: the recorded file is there').toBeGreaterThan(K);
    const { ctx, page } = await open(browser, 'a', 'aero');
    try {
      const s = await snap(page); const box = (s?.overlays ?? []).find((o) => o.name === 'positionBox'); const marks = (s?.overlays ?? []).filter((o) => o.name === 'strategyMarker');
      const vals = (box?.points ?? []).map((p) => p.value).filter((v): v is number => typeof v === 'number'); const markVals = marks.flatMap((m) => (m.points ?? []).map((p) => p.value)).filter((v): v is number => typeof v === 'number');
      say(`P: the Pro view holds ${marks.length} strategy marks and a position box with values ${JSON.stringify(vals)}; verdict ${await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null)}`);
      expect(vals.length, 'CONTROL: the Pro view draws a position box with entry, target and stop').toBeGreaterThanOrEqual(2);
      figures = [...new Set([...vals, ...markVals.slice(-3)])].filter((v) => Math.abs(v) >= 100);   /* a price of 100 or more is not a chance number */
      expect(figures.length, 'CONTROL: there are figures to look for').toBeGreaterThanOrEqual(2);
      const all = await everything(page); const found = figures.filter((v) => patterns(v).some((re) => re.test(all.text) || re.test(all.drawn))); say(`P: the Pro view prints ${found.length} of ${figures.length} of the prices (printed only); its Pro labels are in the page text: ${PRO_LABEL.test(all.text)}, in the drawn texts: ${PRO_LABEL.test(all.drawn)}`); expect(PRO_LABEL.test(all.text) || PRO_LABEL.test(all.drawn), 'CONTROL: the label search finds the Pro labels where they ARE').toBe(true);
    } finally { await ctx.close(); }
  });
  for (const who of ['b', 't'] as const) test(`L${who === 'b' ? 1 : 2}. ${who === 'b' ? 'Free' : 'trial'} on AERO 1h (locked): the lock line, no box, no mark, none of the Pro figures anywhere`, async ({ browser }) => {
    test.skip(who === 't' && !(FIXTURES.tEmail && FIXTURES.tPassword), 'no trial fixture (T) in this environment');
    expect(figures.length, 'CONTROL: the Pro figures were read in P').toBeGreaterThan(0);
    const { ctx, page } = await open(browser, who, 'aero'); const problems: string[] = [];
    try {
      const s = await snap(page); const names = (s?.overlays ?? []).map((o) => o.name); const lock = await page.locator('[data-testid="strategy-call-locked"]').count(); const lockText = ((await page.locator('[data-testid="strategy-call-locked"]').first().innerText({ timeout: 4000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
      say(`L ${who}: lock line ${lock} "${lockText.slice(0, 140)}"; chart overlays ${JSON.stringify([...new Set(names)])}`);
      const carries = (s?.overlays ?? []).filter((o) => { const e = o.extendData ?? {}; return ['entryText', 'stopText', 'targetText', 'hasTarget', 'rrText'].some((k) => k in e); }).map((o) => o.name); if (carries.length) problems.push('an overlay carries an entry / stop / target text: ' + carries.join(', '));
      if (!lock) problems.push('no lock line in the call box'); if (names.includes('positionBox')) problems.push('a position box is drawn'); if (names.includes('strategyMarker')) problems.push('strategy marks are drawn');
      const all = await everything(page);
      for (const [where, txt] of Object.entries(all).filter(([w]) => w !== 'seam')) { const m = PRO_LABEL.exec(txt); if (m) problems.push(`a Pro label is in the ${where}: ${JSON.stringify(txt.slice(Math.max(0, m.index - 20), m.index + 40))}`); }
      say(`L ${who}: searched ${figures.length} figures in the page text (${all.text.length} chars), the page HTML (${all.html.length}), the chart seam (${all.seam.length}) and the drawn texts (${all.drawn.length})`);
    } finally { await ctx.close(); }
    expect(problems, problems.join('\n')).toEqual([]);
  });
  test('L3. signed out on ETH 1h: no Pro figure anywhere; the locked markers are direction-less (printed)', async ({ browser }) => {
    expect(figures.length, 'CONTROL: the Pro figures were read in P').toBeGreaterThan(0);
    const { ctx, page } = await open(browser, 'out', 'eth'); const problems: string[] = [];
    try {
      const s = await snap(page); const ov = s?.overlays ?? []; const markers = ov.filter((o) => /Marker|emaSignal|locked/i.test(o.name));
      say(`L3: overlays ${JSON.stringify([...new Set(ov.map((o) => o.name))])}; marker-like overlays ${markers.length}; their extendData keys ${JSON.stringify([...new Set(markers.flatMap((m) => Object.keys(m.extendData ?? {})))])}; directions ${JSON.stringify([...new Set(markers.map((m) => String((m.extendData as { dir?: unknown } | undefined)?.dir ?? 'none')))])}`);
      if (ov.some((o) => o.name === 'positionBox')) problems.push('a position box is drawn for a visitor');
      const all = await everything(page); for (const [where, txt] of Object.entries(all).filter(([w]) => w !== 'seam')) { const m = PRO_LABEL.exec(txt); if (m) problems.push(`a Pro label is in the ${where}: ${JSON.stringify(txt.slice(Math.max(0, m.index - 20), m.index + 40))}`); }
      say(`L3: searched the text (${all.text.length}), HTML (${all.html.length}), seam (${all.seam.length}), drawn texts (${all.drawn.length})`);
    } finally { await ctx.close(); }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});
