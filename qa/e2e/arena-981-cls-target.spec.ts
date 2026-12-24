/* PIN: THE ARENA AT 981 PX STAYS UNDER ITS LAYOUT-SHIFT TARGET, QUIET AND UNDER PRESSURE (#3546 L4 flake; PM 2026-12-24: option B, target median 0.02 or lower, 24 loads each, none over 0.1).
 * The same measurement as the probe that found the fault (run 51526326151 on the qa build: quiet median 0.064, none over 0.1; under pressure 4 of 24 over 0.1, highest 0.222, median 0.078):
 * runner build, local database, AI stubbed (installPaidAiFence), synthetic live feed, signed in as the Pro fixture A, 981 x 800, dark, /arena?coin=btc&tf=15m, and L4's own steps (load + 8 s, the last
 * strategy picked, back to Let the read choose, the 4h timeframe + 5 s). Each load in a FRESH browser context. 24 loads one at a time ("quiet"), then 6 rounds of 4 loads at the same moment
 * ("loaded": a runner with every core busy, as in a four-shard release run).
 * ASSERTS, for each of the two groups: no load over 0.1 (the budget), and the median of the 24 at 0.02 or lower. Prints one [ARENACLS] line per load with the shift entries over 0.01 (what moved) so a red can be read.
 * DISPATCH-ONLY (about 35 minutes): it runs only when the spec filter names it (QA_SPEC).
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-981-cls-target -f project=desktop */
import { test, expect, type Browser } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!/arena-981-cls-target/.test(process.env.QA_SPEC ?? ''), 'dispatch-only: the spec filter must name this spec (QA_SPEC)');

const BUDGET = 0.1;
const MEDIAN_TARGET = 0.02;
type Row = { mode: 'quiet' | 'loaded'; n: number; total: number; shifts: string };
const rows: Row[] = [];

async function oneLoad(browser: Browser, mode: 'quiet' | 'loaded', n: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 981, height: 800 }, theme: 'dark' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const w = window as unknown as { __ls: Array<{ v: number; t: number; src: string[] }> };
    w.__ls = [];
    const desc = (n: Node | null): string => { const e = !n ? null : n.nodeType === 1 ? (n as Element) : n.parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? String((e as HTMLElement).className).trim().split(/\s+/).slice(0, 2).join('.') : ''; const mark = e.getAttribute('data-arena-part') ?? e.id ?? ''; return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${mark ? '[' + mark + ']' : ''}`; };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; w.__ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).slice(0, 3).map((s) => `${desc(s.node)} dy${Math.round(s.currentRect.y - s.previousRect.y)} dx${Math.round(s.currentRect.x - s.previousRect.x)}`) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
  });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
    await page.locator('[data-arena-part="verdict-row"]').first().waitFor({ state: 'visible', timeout: 45_000 });
    await page.waitForTimeout(8000);
    const ids = await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy')));
    const lastId = ids[ids.length - 1];
    if (lastId) { const last = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${lastId}"]`).first(); await last.focus(); await page.waitForTimeout(1800); await last.click({ timeout: 10_000 }); await page.waitForTimeout(1500); }
    await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="auto"]').first().click({ timeout: 10_000 }); await page.waitForTimeout(3000);
    await page.locator('[data-arena-part="chart-controls"] button').filter({ hasText: /^4h$/ }).first().click({ timeout: 10_000 }); await page.waitForTimeout(5000);
    const out = await page.evaluate(() => { const l = (window as unknown as { __ls: Array<{ v: number; t: number; src: string[] }> }).__ls; return { total: Math.round(l.reduce((a, s) => a + s.v, 0) * 1000) / 1000, big: l.filter((s) => s.v > 0.01).slice(0, 5).map((s) => `${s.t}ms ${Math.round(s.v * 1000) / 1000} ${s.src.join(' + ')}`) }; });
    rows.push({ mode, n, total: out.total, shifts: out.big.join(' | ') });
    console.log(`[ARENACLS] ${mode} #${n}: total ${out.total}${out.big.length ? ' :: ' + out.big.join(' | ') : ''}`);
  } finally { await ctx.close().catch(() => {}); }
}

test.describe.configure({ mode: 'serial', retries: 0 });
for (let n = 1; n <= 24; n++) test(`quiet load ${n}`, async ({ browser }, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewport'); test.setTimeout(240_000); await oneLoad(browser, 'quiet', n); });
for (let r = 1; r <= 6; r++) test(`loaded round ${r} (4 loads at once)`, async ({ browser }, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewport'); test.setTimeout(360_000); await Promise.all([1, 2, 3, 4].map((k) => oneLoad(browser, 'loaded', (r - 1) * 4 + k))); });

test('the 24 quiet loads and the 24 loaded loads meet the target', async () => {
  const med = (xs: number[]) => (xs.length ? xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] : NaN);
  for (const mode of ['quiet', 'loaded'] as const) {
    const rs = rows.filter((x) => x.mode === mode), totals = rs.map((x) => x.total);
    console.log(`[ARENACLS-SUMMARY] ${mode}: ${JSON.stringify({ loads: rs.length, over: totals.filter((t) => t > BUDGET).length, median: med(totals), max: Math.max(0, ...totals) })}`);
    expect(rs.length, `${mode}: every one of the 24 loads must have been measured`).toBe(24);
    expect(totals.filter((t) => t > BUDGET), `${mode}: loads over the ${BUDGET} budget`).toEqual([]);
    expect(med(totals), `${mode}: median of 24 loads`).toBeLessThanOrEqual(MEDIAN_TARGET);
  }
});
