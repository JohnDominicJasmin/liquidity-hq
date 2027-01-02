/* ROW 388 (e), "THE BUY OF ... IS OVER" (Dev's b96fe598a, 2 Jan 2027): when the chase limit (4 ATR) hid the OPPOSITE signal, the last signal says it is over instead of standing as if it were current. Hosted, on a test site that carries the fix (ci.yml base_url), Pro account, the EMA strategy picked, the strict switch as named per case, REAL candles. Per case the cell reads the candles the chart holds (window.__LHQ_QA_CHART__), works out with the product's own rule (lib/strategyCore.ts detectEMASignals) whether the trend has TURNED after the last shown mark (`turned`), and requires the page to say the same in BOTH places: the strategy box line (data-testid="strategy-call-last-signal", data-over="1") and the ribbon card line (data-testid="ema-signal-over"), with the words "is over" and the right side (a turn down ends a Buy, a turn up ends a Sell); and NO such line, in either place, where nothing turned (CONTROL: BTC 1h, a shown Sell).
 * Cases (Dev's, today's candles; they are printed next to what the lib computes so a moved candle is read, not failed): BTC 4h, ETH 1h, SOL 4h, BTC 1w, SOL 1w with the switch ON; SOL 4h with it OFF; BTC 1h ON as the control.
 * NOT covered here (needs candles cut at a moment: the repo holds none): "the line goes away with no new mark" (BTC 4h strict turned up 2026-11-04 12:00 gone at 2026-11-05 20:00; turned down 2026-10-12 20:00 gone at 2026-10-13 04:00); those are unit cases for Dev's lib on recorded data and are listed as a gap. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { detectEMASignals, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS } from '../../lib/strategyCore';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set to the test site that carries the fix');
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[OVER388] ${s}`);
const CASES: Array<{ coin: string; tf: string; strict: boolean; dev: string }> = [
  { coin: 'btc', tf: '4h', strict: true, dev: 'Buy 2026-12-30 20:00, turned 2027-01-01 20:00' }, { coin: 'eth', tf: '1h', strict: true, dev: 'Buy 2027-01-01 10:00, turned 2027-01-01 21:00' }, { coin: 'sol', tf: '4h', strict: true, dev: 'Buy 2026-12-30 20:00, turned 2027-01-01 20:00' },
  { coin: 'btc', tf: '1w', strict: true, dev: 'Buy 2026-08-31, turned 2026-11-16' }, { coin: 'sol', tf: '1w', strict: true, dev: 'Buy 2026-08-31, turned 2026-11-09' }, { coin: 'sol', tf: '4h', strict: false, dev: 'switch OFF: Buy 2027-01-01 08:00, turned 2027-01-01 20:00' },
  { coin: 'btc', tf: '1h', strict: true, dev: 'CONTROL: a shown Sell 2026-12-31 19:00, no over line' },
];
type Candle = { timestamp: number; open: number; high: number; low: number; close: number; volume: number | null };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? { candles: [] })) as Promise<{ candles: Candle[] }>;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + 'Z';
const table: string[] = []; const problems: string[] = [];
for (const c of CASES) test(`O. ${c.coin.toUpperCase()} ${c.tf}, switch ${c.strict ? 'ON' : 'OFF'}: the over line is there exactly where the trend turned`, async ({ browser }) => {
  const label = `${c.coin.toUpperCase()} ${c.tf} ${c.strict ? 'ON' : 'OFF'}`;
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    await gotoSignedIn(page, `/arena?coin=${c.coin}&tf=${c.tf}`); await page.waitForTimeout(9000); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(5000);
    const sw = page.getByRole('switch', { name: /fewer, stricter (EMA )?signals/i }).first(); if ((await sw.count()) === 0) { problems.push(`${label}: the strict switch is not on the page`); return; }
    if (((await sw.getAttribute('aria-checked')) === 'true') !== c.strict) { await sw.click(); await page.waitForTimeout(6000); }
    const s = await snap(page); const closed = s.candles.slice(0, -1).map((k) => ({ timestamp: k.timestamp, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.volume ?? 0 }));
    const d = detectEMASignals(closed as never, c.tf, c.strict ? STRICT_FILTER_PARAMS : DEFAULT_FILTER_PARAMS); const turned = d.turned ?? null;
    const newest = [...d.signalLongs, ...d.signalShorts].sort((a, b) => a.timestamp - b.timestamp).pop();
    const box = page.locator('[data-testid="strategy-call-last-signal"]').first(); const ribbon = page.locator('[data-testid="ema-signal-over"]').first();
    const boxOver = (await box.getAttribute('data-over').catch(() => null)) === '1'; const boxText = ((await box.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim(); const ribbonOver = (await ribbon.count()) > 0; const ribbonText = ribbonOver ? (((await ribbon.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim()) : '';
    table.push(`${label.padEnd(11)} dev says [${c.dev}]; lib: newest mark ${newest ? newest.dir + ' ' + iso(newest.timestamp) : 'none'}, turned ${turned ? turned.dir + ' ' + iso(turned.ts) : 'no'}; page: box over ${boxOver}, ribbon over ${ribbonOver}; box "${boxText.slice(0, 90)}"; ribbon "${ribbonText.slice(0, 90)}"`);
    if (turned) {
      const endedSide = turned.dir === 'short' ? 'Buy' : 'Sell';
      if (!boxOver || !/is over/i.test(boxText)) problems.push(`${label}: the lib says the trend turned ${turned.dir} at ${iso(turned.ts)} but the strategy box does not say the ${endedSide} is over (box: ${JSON.stringify(boxText.slice(0, 100))})`); else if (!new RegExp(`The ${endedSide} of`, 'i').test(boxText)) problems.push(`${label}: the box line names the wrong side (wanted "The ${endedSide} of ..."): ${JSON.stringify(boxText.slice(0, 100))}`);
      if (!ribbonOver || !/is over/i.test(ribbonText)) problems.push(`${label}: the ribbon card has no "is over" line although the trend turned`); else if (!new RegExp(`The ${endedSide} of`, 'i').test(ribbonText)) problems.push(`${label}: the ribbon line names the wrong side: ${JSON.stringify(ribbonText.slice(0, 100))}`);
    } else {
      if (boxOver) problems.push(`${label}: the strategy box says a signal is over although nothing turned (CONTROL; box: ${JSON.stringify(boxText.slice(0, 100))})`); if (ribbonOver) problems.push(`${label}: the ribbon card says a signal is over although nothing turned (CONTROL)`);
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say('TABLE:\n' + table.join('\n')); say(`problems: ${JSON.stringify(problems)}`); const controls = table.filter((l) => /turned no;/.test(l)).length; say(`cases where nothing turned on these candles: ${controls} (the control needs at least one)`); expect(problems, problems.join('\n')).toEqual([]); });
