/* NEVER RUN THE TWO GRIDS (ema and auto) SIDE BY SIDE: they use the same fixture account and the strict switch is stored on the account, so one run turns the other one's switch between its two reads (PM, 2 Jan 2027; SOL 1m and SOL 1M of the first EMA grid). The state of the switch is read at each of the two reads and printed. */
/* ROW 388, THE WHOLE GRID ON REAL CANDLES (PM, 2 Jan 2027: the owner's words are "all the time frames, all the coins, BTC, Ethereum, Solana"). Hosted, on the dev test site after Dev's fix is there (ci.yml base_url), Pro account, NO FIXTURES: the chart loads the real candles; the cell READS them from the chart seam (window.__LHQ_QA_CHART__) and works out the expected marks with the PRODUCT'S OWN RULE from lib (detectEMASignals with DEFAULT_FILTER_PARAMS for the switch off and STRICT_FILTER_PARAMS for on), on the closed candles. 3 coins (BTC, ETH, SOL) x 10 timeframes (1m, 5m, 15m, 30m, 1h, 2h, 4h, 1d, 1w, 1M). MODE = "auto" (the EMA strategy picked, or no strategy: Let the read choose).
 * Per pair: switch OFF: the marks the chart holds in the newest 75 candles against the expected default marks; switch ON (pressed, no reload): against the expected strict marks; the last signal in the box and the top row against the newest mark on the chart. A pair where the default and the strict rule give the SAME marks in those 75 candles is printed as "same by rule": it says nothing about the switch and is not a pass. The table (one line per pair) is printed at the end; a run with many "same by rule" lines is the candles of the day, read the table.
 * Closed candles only: the last candle the chart holds is the forming one and is left out. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { detectEMASignals, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS } from '../../lib/strategyCore';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set to the test site that carries the fix');
test.describe.configure({ retries: 0, timeout: 1_500_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const MODE = 'auto' as 'auto' | 'ema'; const STRATEGY = MODE === 'ema' ? 'ema_stack' : 'auto';
const say = (s: string) => console.log(`[REAL388] ${s}`);
const COINS = ['btc', 'eth']; const TFS = ['5m', '15m', '4h'];   /* THE REPEAT (PM, 2 Jan 2027): the three pairs of the first auto grid that were read while the other grid pressed the same account: BTC 15m, BTC 4h, ETH 5m, alone, with the switch state printed at each read */
const WANT = new Set(['BTC 15m', 'BTC 4h', 'ETH 5m']);
type Candle = { timestamp: number; open: number; high: number; low: number; close: number; volume: number | null };
type Snap = { candles: Candle[]; overlays: Array<{ name: string; points?: Array<{ timestamp?: number }>; extendData?: { dir?: string } }> };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? { candles: [], overlays: [] })) as Promise<Snap>;
const sideOf = (d: string) => (/long|buy|bull/i.test(d) ? 'Buy' : /short|sell|bear/i.test(d) ? 'Sell' : '?');
const table: string[] = []; const problems: string[] = [];
const norm = (t: string) => t.replace(/\s+/g, ' ').trim();
function expected(candles: Candle[], tf: string, strict: boolean, from: number): Set<string> {
  const closed = candles.slice(0, -1).map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume ?? 0 }));
  const d = detectEMASignals(closed as never, tf, strict ? STRICT_FILTER_PARAMS : DEFAULT_FILTER_PARAMS);
  return new Set([...d.signalLongs, ...d.signalShorts].filter((s) => s.timestamp >= from).map((s) => `${s.timestamp}:${s.dir}`));
}
const chartMarks = (s: Snap, from: number, last: number): Set<string> => new Set(s.overlays.filter((o) => /Marker|emaSignal/.test(o.name)).map((o) => ({ t: o.points?.[0]?.timestamp, dir: o.extendData?.dir ?? '?' })).filter((m) => m.t != null && m.t >= from && m.t <= last).map((m) => `${m.t}:${/long|buy|bull/i.test(m.dir) ? 'long' : 'short'}`));
/** THE SECONDS UNTIL THE CHART HOLDS THE EXPECTED MARKS (PM, 2 Jan 2027): the past marks of a strategy are drawn in slices, so a read right after a press can see part of them. The chart is read every 300 ms until its marks equal the expected ones (secs = how long that took) or 30 s have passed (ok = false: the last read is returned). A customer who looks at an incomplete chart for more than 20 s is a finding of its own. */
async function untilMarks(page: Page, want: Set<string>, from: number, last: number, ms = 30_000): Promise<{ s: Snap; secs: number; ok: boolean }> { const t0 = Date.now(); let s = await snap(page); while (Date.now() - t0 < ms) { s = await snap(page); if (sameSet(chartMarks(s, from, last), want)) return { s, secs: Math.round((Date.now() - t0) / 100) / 10, ok: true }; await page.waitForTimeout(300); } return { s, secs: Math.round((Date.now() - t0) / 100) / 10, ok: false }; }
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));
for (const coin of COINS) test(`R. ${coin.toUpperCase()}: ${TFS.length} timeframes, ${MODE === 'ema' ? 'the EMA strategy' : 'no strategy'}, the strict switch on real candles`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const sw = () => page.getByRole('switch', { name: /fewer, stricter (EMA )?signals/i }).filter({ visible: true }).first();
  try {
    for (const tf of TFS) {
      const label = `${coin.toUpperCase()} ${tf}`; if (!WANT.has(label)) continue;
      try {
        await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(8000); await pickStrategy(page, STRATEGY); await page.waitForTimeout(5000);
        if ((await sw().count()) === 0) { table.push(`${label.padEnd(9)} no strict switch on the page`); problems.push(`${label}: the strict switch is not on the page`); continue; }
        if ((await sw().getAttribute('aria-checked')) === 'true') { await sw().click(); await page.waitForTimeout(3000); }
        const sFirst = await snap(page); await page.waitForTimeout(1500); const sOff = await snap(page); void sFirst; const n = sOff.candles.length; if (n < 40) { table.push(`${label.padEnd(9)} only ${n} candles on the chart`); problems.push(`${label}: only ${n} candles`); continue; }   /* fewer than 80 candles: judged on what there is, the number is written beside the pair */
        const closedTs = sOff.candles.slice(0, -1).map((c) => c.timestamp); const from = closedTs[Math.max(0, closedTs.length - 75)]; const last = closedTs[closedTs.length - 1];
        const eDef = expected(sOff.candles, tf, false, from), eStr = expected(sOff.candles, tf, true, from); const sameRule = sameSet(eDef, eStr);
        const offW = await untilMarks(page, eDef, from, last); const offSw = await sw().getAttribute('aria-checked', { timeout: 3000 }).catch(() => '?'); const mOff = chartMarks(offW.s, from, last); await sw().click({ timeout: 5000 }); await page.waitForTimeout(800); const onW = await untilMarks(page, eStr, from, last); const onSw = await sw().getAttribute('aria-checked', { timeout: 3000 }).catch(() => '?'); const sOn = onW.s; const mOn = chartMarks(sOn, from, last); const box = norm((await page.locator('[data-testid="strategy-call-box"]').first().innerText().catch(() => '')) || ''); const strip = norm((await page.locator('[data-verdict="strategy"] .arena-verdict-text').first().innerText().catch(() => '')) || '');
        const offOk = sameSet(mOff, eDef), onOk = sameSet(mOn, eStr); const newestOn = [...mOn].map((k) => ({ t: Number(k.split(':')[0]), d: k.split(':')[1] })).sort((a, b) => a.t - b.t).pop(); const side = newestOn ? sideOf(newestOn.d) : '-'; const said = /\b(Buy|Sell)\b/.exec(box + ' ' + strip)?.[1] ?? '-';
        const verdict = sameRule ? 'same by rule (says nothing about the switch)' : offOk && onOk ? 'PASS' : 'FAIL';
        const missing = (have: Set<string>, want: Set<string>) => [...want].filter((k) => !have.has(k)).map((k) => k.split(':')[0]).map((t) => new Date(Number(t)).toISOString().slice(5, 16)).join(' ');
        const swNote = offSw === 'false' && onSw === 'true' ? '' : ` SWITCH STATE off-read ${offSw}, on-read ${onSw} (another run on the same account?)`;
        table.push(`${label.padEnd(9)} (${n} candles)${swNote} rules ${eDef.size}/${eStr.size} marks; chart off ${mOff.size}${offOk ? '=' : '≠'}expected after ${offW.secs} s${offOk ? '' : ` (missing ${missing(mOff, eDef) || 'none'}; extra ${[...mOff].filter((k) => !eDef.has(k)).length})`}, on ${mOn.size}${onOk ? '=' : '≠'}expected after ${onW.secs} s${onOk ? '' : ` (missing ${missing(mOn, eStr) || 'none'})`}; newest on chart ${side}, box/top row ${said}${said !== '-' && side !== '-' && said !== side ? ' MISMATCH' : ''}; ${verdict}`);
        if (swNote) problems.push(`${label}:${swNote}: the pair was not read with the switch where it should be`);
        if (!sameRule && !offOk) problems.push(`${label}: with the switch OFF the chart's marks are not the default rule's (${mOff.size} on the chart, ${eDef.size} expected)`);
        if (!sameRule && !onOk) problems.push(`${label}: with the switch ON the chart's marks are not the strict rule's (${mOn.size} on the chart, ${eStr.size} expected)`);
        if (offOk && offW.secs > 20) problems.push(`${label}: with the switch OFF the chart held the expected marks only after ${offW.secs} s (over 20 s)`); if (onOk && onW.secs > 20) problems.push(`${label}: with the switch ON the chart held the expected marks only after ${onW.secs} s (over 20 s)`);
        if (said !== '-' && side !== '-' && said !== side) problems.push(`${label}: the box or top row says ${said}, the newest mark on the chart is a ${side}`);
      } catch (e) { table.push(`${label.padEnd(9)} could not be read: ${(e as Error).message.slice(0, 80)}`); problems.push(`${label}: could not be read`); }
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say(`TABLE (${MODE === 'ema' ? 'the EMA strategy' : 'no strategy'}):\n` + table.join('\n')); const same = table.filter((l) => /same by rule/.test(l)).length; say(`same by rule: ${same} of ${table.length} pairs (a pair that is "same by rule" is not a pass)`); say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
