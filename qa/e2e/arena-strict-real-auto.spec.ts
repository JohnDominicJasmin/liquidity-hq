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
const COINS = ['btc', 'eth', 'sol']; const TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', '1M'];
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
/** THE MARKS, ONCE THE CHART HAS FINISHED DRAWING THEM: the past marks of a strategy come in slices (a long history takes seconds), so a read right after a press can see none yet. The list is read until it is the same for 2.5 s (up to 15 s); the last read otherwise. */
async function settledSnap(page: Page, ms = 15_000): Promise<Snap> { const t0 = Date.now(); let prev = ''; let prevAt = 0; let last = await snap(page); while (Date.now() - t0 < ms) { last = await snap(page); const k = JSON.stringify(last.overlays.filter((o) => /Marker|emaSignal/.test(o.name)).map((o) => `${o.points?.[0]?.timestamp}:${o.extendData?.dir}`).sort()); const now = Date.now() - t0; if (k === prev && now - prevAt >= 2500) return last; if (k !== prev) { prev = k; prevAt = now; } await page.waitForTimeout(300); } return last; }
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));
for (const coin of COINS) test(`R. ${coin.toUpperCase()}: ${TFS.length} timeframes, ${MODE === 'ema' ? 'the EMA strategy' : 'no strategy'}, the strict switch on real candles`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const sw = () => page.getByRole('switch', { name: /fewer, stricter (EMA )?signals/i }).filter({ visible: true }).first();
  try {
    for (const tf of TFS) {
      const label = `${coin.toUpperCase()} ${tf}`;
      try {
        await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(8000); await pickStrategy(page, STRATEGY); await page.waitForTimeout(5000);
        if ((await sw().count()) === 0) { table.push(`${label.padEnd(9)} no strict switch on the page`); problems.push(`${label}: the strict switch is not on the page`); continue; }
        if ((await sw().getAttribute('aria-checked')) === 'true') { await sw().click(); await page.waitForTimeout(3000); }
        const sOff = await settledSnap(page); const n = sOff.candles.length; if (n < 60) { table.push(`${label.padEnd(9)} only ${n} candles on the chart`); problems.push(`${label}: only ${n} candles`); continue; }
        const closedTs = sOff.candles.slice(0, -1).map((c) => c.timestamp); const from = closedTs[Math.max(0, closedTs.length - 75)]; const last = closedTs[closedTs.length - 1];
        const eDef = expected(sOff.candles, tf, false, from), eStr = expected(sOff.candles, tf, true, from); const sameRule = sameSet(eDef, eStr);
        const mOff = chartMarks(sOff, from, last); await sw().click(); await page.waitForTimeout(1500); const sOn = await settledSnap(page); const mOn = chartMarks(sOn, from, last); const box = norm((await page.locator('[data-testid="strategy-call-box"]').first().innerText().catch(() => '')) || ''); const strip = norm((await page.locator('[data-verdict="strategy"] .arena-verdict-text').first().innerText().catch(() => '')) || '');
        const offOk = sameSet(mOff, eDef), onOk = sameSet(mOn, eStr); const newestOn = [...mOn].map((k) => ({ t: Number(k.split(':')[0]), d: k.split(':')[1] })).sort((a, b) => a.t - b.t).pop(); const side = newestOn ? sideOf(newestOn.d) : '-'; const said = /\b(Buy|Sell)\b/.exec(box + ' ' + strip)?.[1] ?? '-';
        const verdict = sameRule ? 'same by rule (says nothing about the switch)' : offOk && onOk ? 'PASS' : 'FAIL';
        table.push(`${label.padEnd(9)} rules ${eDef.size}/${eStr.size} marks; chart off ${mOff.size}${offOk ? '=' : '≠'}expected, on ${mOn.size}${onOk ? '=' : '≠'}expected; newest on chart ${side}, box/top row ${said}${said !== '-' && side !== '-' && said !== side ? ' MISMATCH' : ''}; ${verdict}`);
        if (!sameRule && !offOk) problems.push(`${label}: with the switch OFF the chart's marks are not the default rule's (${mOff.size} on the chart, ${eDef.size} expected)`);
        if (!sameRule && !onOk) problems.push(`${label}: with the switch ON the chart's marks are not the strict rule's (${mOn.size} on the chart, ${eStr.size} expected)`);
        if (said !== '-' && side !== '-' && said !== side) problems.push(`${label}: the box or top row says ${said}, the newest mark on the chart is a ${side}`);
      } catch (e) { table.push(`${label.padEnd(9)} could not be read: ${(e as Error).message.slice(0, 80)}`); problems.push(`${label}: could not be read`); }
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say(`TABLE (${MODE === 'ema' ? 'the EMA strategy' : 'no strategy'}):\n` + table.join('\n')); const same = table.filter((l) => /same by rule/.test(l)).length; say(`same by rule: ${same} of ${table.length} pairs (a pair that is "same by rule" is not a pass)`); say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
