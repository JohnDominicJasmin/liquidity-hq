/* ROW 368 / #3796 (PM, 1 Jan 2027): THE MARKS, THE CALL BOX AND THE TOP ROW NAME THE SAME SIDE AND DATE ON 1W; THEN 1M, THEN 15m LEAVES NOTHING OF THE LONG TIMEFRAMES; THEN WITH NO STRATEGY THE RIBBON'S MARKS, CARD AND FIELD AGREE. Desktop 1440 px, Pro fixture account A, ETH on stored candles (1w, 1M, 1d, 15m: qa/data/ema3793), the klines routed.
 *   A  the EMA stack picked, 1W: the newest mark the chart draws (strategyMarker, not the hollow forming one), the call box and the top row's strategy cell name the same side; the box's date is the mark's date
 *   B  then 1M, then 15m: within 8 s on 15m every mark the chart holds stands on a 15m candle of the chart, the box's date is one of those candles' dates, and the three agree again on 15m (no 1W / 1M mark, call or date is left)
 *   C  "Let the read choose" on 1W: the ribbon's newest mark (emaSignal), its card and the "EMA ribbon" field name the same side
 * Each cell starts with the saved strategy cleared ("Let the read choose" picked first), so the call is not there before the klines are served. Prints "[LT3796] ..." lines. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';
import { signalTimeText } from '../../lib/signalTimeText.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[LT3796] ${s}`);
type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const load = (name: string): Cn[] => JSON.parse(readFileSync(`qa/data/ema3793/${name}.json`, 'utf8')) as Cn[];
const MS: Record<string, number> = { '15m': 900_000, '1d': 86_400_000, '1w': 7 * 86_400_000, '1M': 30 * 86_400_000 };
/** the stored closed candles plus the candle that is forming now, as an exchange sends it */
function withForming(a: Cn[], tf: string): Cn[] {
  const last = a[a.length - 1]; const now = Date.now(); const d = new Date(now); let open: number;
  if (tf === '15m') open = Math.floor(now / 900_000) * 900_000; else if (tf === '1d') open = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  else if (tf === '1w') { const day = (d.getUTCDay() + 6) % 7; open = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day); } else open = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  if (open <= last.timestamp) return a;
  return [...a, { timestamp: open, open: last.close, high: last.close, low: last.close, close: last.close, volume: 1 }];
}
const FILE: Record<string, string> = { '15m': 'ETHUSDT-15m', '1d': 'ETHUSDT-1d', '1w': 'ETHUSDT-1w', '1M': 'ETHUSDT-1M' };
const SETS: Record<string, Cn[]> = Object.fromEntries(Object.keys(FILE).map((tf) => [tf, withForming(load(FILE[tf]), tf)]));
async function install(page: Page) {
  await installSyntheticSocket(page);
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'ETHUSDT') return r.fallback(); const itv = q.get('interval') ?? '';
    const key = itv === 'W' ? '1w' : itv === 'M' ? '1M' : itv === '15' ? '15m' : itv === 'D' ? '1d' : itv; const rows = SETS[key]; if (!rows) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x.timestamp <= end).slice(-Number(q.get('limit') ?? 1000)); const ms = MS[key];
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'ETHUSDT', list: slice.slice().reverse().map((x) => [String(x.timestamp), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.timestamp, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.timestamp + ms - 1])) });
  });
}
type Ov = { name: string; points?: Array<{ timestamp: number }>; extendData?: { dir?: string; past?: boolean; forming?: boolean } };
type Snap = { tf: string; strategy: string | null; candles: Array<{ timestamp: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Snap | null>;
/* RE-ANCHORED 2 Jan 2027 (#3802, row 373): on 1d, 1w and 1M a signal is written as its day with the year and no clock (lib/signalTimeText.ts); on shorter timeframes day, month and clock as before */
const dateText = (ts: number, tf = '15m') => signalTimeText(ts, 'en-US', tf);
const cell = (page: Page, id: string) => page.locator(`[data-arena-part="verdict-row"] [data-verdict="${id}"] .arena-verdict-text`).first();
const side = (s: string) => (/\bbuy\b/i.test(s) ? 'long' : /\bsell\b/i.test(s) ? 'short' : null);
/** the newest mark the chart draws with this overlay name: confirmed ones only (the hollow forming one is not a signal yet) */
const newest = (s: Snap, name: string) => { const m = s.overlays.filter((o) => o.name === name && !o.extendData?.forming && o.points?.[0]?.timestamp != null).sort((a, b) => b.points![0].timestamp - a.points![0].timestamp)[0]; return m ? { dir: m.extendData?.dir ?? '?', ts: m.points![0].timestamp } : null; };
async function selectTf(page: Page, tf: string) { const b = page.locator('.klc-tf-btn', { hasText: new RegExp(`^${tf}$`) }).first(); await b.click({ timeout: 10_000 }); }

test('1W strategy: chart, box and top row agree; 1M then 15m leaves nothing; no strategy: the ribbon agrees', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await install(page); const problems: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=eth&tf=1w'); await page.waitForTimeout(5000);
    await selectTf(page, '1w'); await pickStrategy(page, 'auto'); await page.waitForTimeout(1500); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(8000);
    /* A: 1W, the strategy */
    const a = await snap(page); expect(a, 'the chart seam is not on this build').not.toBeNull(); expect(a!.tf).toBe('1w');
    const mark = newest(a!, 'strategyMarker'); const boxVerdict = await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null);
    const lastEl = page.locator('[data-testid="strategy-call-last-signal"]').first(); const lastDir = await lastEl.getAttribute('data-dir').catch(() => null); const lastTxt = (await lastEl.innerText().catch(() => '')).trim();
    const boxSide = boxVerdict === 'buy' ? 'long' : boxVerdict === 'sell' ? 'short' : lastDir; const rowSide = side(await cell(page, 'strategy').innerText());
    say(`A 1w strategy: chart newest ${JSON.stringify(mark)} (${mark ? dateText(mark.ts, '1w') : '-'}); box verdict ${boxVerdict}, last signal "${lastTxt}" dir ${lastDir}; top row side ${rowSide}; marks ${a!.overlays.filter((o) => o.name === 'strategyMarker').length}`);
    if (!mark) problems.push('A: the chart draws no strategy mark on 1W'); if (mark && boxSide && mark.dir !== boxSide) problems.push(`A: the chart's newest mark is ${mark.dir}, the box says ${boxSide}`);
    if (mark && lastTxt && boxVerdict === 'wait' && !lastTxt.includes(dateText(mark.ts, '1w'))) problems.push(`A: the box's date "${lastTxt}" is not the mark's ${dateText(mark.ts, '1w')}`);
    if (rowSide && boxSide && rowSide !== boxSide) problems.push(`A: the top row says ${rowSide}, the box ${boxSide}`);
    /* B: 1M then 15m */
    await selectTf(page, '1M'); await page.waitForTimeout(3000); await selectTf(page, '15m'); const t0 = Date.now(); let ok = false; let b: Snap | null = null;
    while (Date.now() - t0 < 8_000) { b = await snap(page); const set = new Set((b?.candles ?? []).map((c) => c.timestamp)); const marks = (b?.overlays ?? []).filter((o) => o.name === 'strategyMarker'); if (b?.tf === '15m' && set.size > 100 && marks.every((m) => set.has(m.points?.[0]?.timestamp ?? -1))) { ok = true; break; } await page.waitForTimeout(500); }
    if (!ok) problems.push(`B: within 8 s on 15m the chart still holds marks that are not on its 15m candles (tf ${b?.tf}, ${(b?.overlays ?? []).filter((o) => o.name === 'strategyMarker').length} marks)`);
    await page.waitForTimeout(6000); const b2 = await snap(page); const set2 = new Set((b2?.candles ?? []).map((c) => c.timestamp)); const mark2 = b2 ? newest(b2, 'strategyMarker') : null;
    const v2 = await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null); const lastEl2 = page.locator('[data-testid="strategy-call-last-signal"]').first(); const lastDir2 = await lastEl2.getAttribute('data-dir').catch(() => null); const lastTxt2 = (await lastEl2.innerText().catch(() => '')).trim();
    const side2 = v2 === 'buy' ? 'long' : v2 === 'sell' ? 'short' : lastDir2; const row2 = side(await cell(page, 'strategy').innerText());
    say(`B 15m strategy: chart newest ${JSON.stringify(mark2)} (${mark2 ? dateText(mark2.ts) : '-'}); box verdict ${v2}, last signal "${lastTxt2}" dir ${lastDir2}; top row side ${row2}`);
    if (mark2 && !set2.has(mark2.ts)) problems.push('B: the newest mark is not on a 15m candle'); if (mark2 && side2 && mark2.dir !== side2) problems.push(`B: on 15m the chart's newest mark is ${mark2.dir}, the box says ${side2}`);
    if (mark2 && lastTxt2 && v2 === 'wait' && !lastTxt2.includes(dateText(mark2.ts))) problems.push(`B: the box's date "${lastTxt2}" is not the mark's ${dateText(mark2.ts)} (a 1W / 1M date left in the box?)`);
    if (row2 && side2 && row2 !== side2) problems.push(`B: on 15m the top row says ${row2}, the box ${side2}`);
    /* C: no strategy, 1W */
    await selectTf(page, '1w'); await pickStrategy(page, 'auto'); await page.waitForTimeout(9000);
    const c = await snap(page); const rm = c ? newest(c, 'emaSignal') : null; const card = (await page.locator('[data-arena-part="ema-ribbon"]').first().innerText().catch(() => '')).replace(/\s+/g, ' '); const field = (await cell(page, 'ema').innerText().catch(() => '')).trim();
    say(`C 1w no strategy: ribbon newest ${JSON.stringify(rm)}; card "${card.slice(0, 120)}"; field "${field}"`);
    if (!rm) problems.push('C: the chart draws no ribbon mark on 1W'); if (/unavailable/i.test(card) || /unavailable/i.test(field)) problems.push('C: the card or the field says Unavailable on 1W');
    const cardSide = side(card.slice(0, 200)), fieldSide = side(field); if (rm && cardSide && rm.dir !== cardSide) problems.push(`C: the ribbon's newest mark is ${rm.dir}, the card says ${cardSide}`); if (cardSide && fieldSide && cardSide !== fieldSide) problems.push(`C: the card says ${cardSide}, the field ${fieldSide}`);
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});
