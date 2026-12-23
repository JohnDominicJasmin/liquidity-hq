/* QA: THE LAST ARENA PR (#3503, "nothing lost" from the audit of the old Arena against the new one; PM's check list of 2026-12-23). Desktop (1280), signed in as A (Pro) and B (Free). Dispatch-only (QA_SWEEP): it signs in as the dev-project fixtures.
 *   N1 the Market tab holds the VWAP / Open Interest / Funding values and they EQUAL the market strip's; "Not enough history yet" and "Unavailable" read the same in both places
 *   N2 "Squeeze ..." (data-testid market-squeeze-note) exists only when the scanner finds a squeeze or a flush risk, and then names it; recorded for the PR
 *   N3 a failed settings read: ONE message (role alert) and one Try again on every tab, the Strategy panel carries no copy of it; Try again works and clears it
 *   N4 the daily counts show the real limits of the plan (lib/limits.ts AI_LIMITS) and the reset time on the user's own clock (the browser runs in Asia/Kolkata: midnight UTC is 5:30 AM there) */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { AI_LIMITS } from '../../lib/limits';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

async function open(browser: import('@playwright/test').Browser, who: 'a' | 'b', opts: { failSettings?: boolean; tz?: string } = {}) {
  const ctx = await signedInContext(browser, who, { viewport: { width: 1280, height: 900 }, context: opts.tz ? { timezoneId: opts.tz } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const fail = { on: !!opts.failSettings };
  if (opts.failSettings) await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => (fail.on && route.request().method() === 'GET' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"qa-stub"}' }) : route.fallback()));
  await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
  return { ctx, page, fail };
}
const wideTab = (page: Page, id: string) => page.locator(`[data-arena-tab-wide="${id}"]`).first();

for (const who of ['a', 'b'] as const) {
  test(`N1 ${who}: the Market tab values equal the market strip; the unavailable and short-history states read the same in both`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who);
    try {
      const strip = page.getByTestId('market-strip'); await expect(strip, 'no market strip').toBeVisible();
      const items = await strip.locator('.cms-strip-item:not(.cms-strip-extra)').evaluateAll((els) => els.map((e) => ({ label: (e.querySelector('.cms-strip-label')?.textContent ?? '').replace(/\s+/g, ' ').trim(), val: ((e.querySelector('.cms-strip-val') as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' ').trim() })));   /* innerText: only what is drawn (the strip holds a long and a short wording and shows one) */
      await wideTab(page, 'market').click(); await page.waitForTimeout(1000);
      const pane = page.locator('[data-arena-part="market-snapshot"]').first(); await expect(pane, 'the Market tab shows no snapshot').toBeVisible();
      const text = ((await pane.innerText()) ?? '').replace(/\s+/g, ' ');
      console.log(`[N1] ${who} strip ${JSON.stringify(items)} pane "${text.slice(0, 300)}"`);
      expect(items.length, 'the strip has VWAP, Open Interest, Funding (and Health)').toBeGreaterThanOrEqual(3);
      const vals = items.slice(0, 3).map((x) => x.val).filter((v) => v && v !== '…' && !/^[-–—]$/.test(v));
      expect(vals.length, `the strip shows no value yet (${JSON.stringify(items)})`).toBeGreaterThan(0);
      for (const v of vals) expect(text, `the strip says "${v}" but the Market tab does not`).toContain(v);
      /* the short-history state: the strip says "Not enough history yet"; the card says "Unavailable" with the same sentence under it, so the sentence must be in BOTH; "Unavailable" in the strip (a phone prints it there) must be in the card too */
      const sentence = 'Not enough history yet'; expect(text.includes(sentence), `the strip and the Market tab disagree on "${sentence}"`).toBe(items.some((x) => x.val.includes(sentence)));
      if (items.some((x) => x.val.includes('Unavailable'))) expect(text, 'the strip says Unavailable but the Market tab does not').toContain('Unavailable');
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`N2 ${who}: the squeeze line exists only when something is building, and names it`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who);
    try {
      await wideTab(page, 'market').click(); await page.waitForTimeout(1500);
      const note = page.getByTestId('market-squeeze-note'); const n = await note.count(); const text = n ? ((await note.first().innerText()) ?? '').replace(/\s+/g, ' ') : '';
      console.log(`[N2] ${who} squeeze note count ${n} text "${text}"`);
      expect(n, 'more than one squeeze line').toBeLessThanOrEqual(1);
      if (n) expect(text, 'a squeeze line that names neither a squeeze nor a flush').toMatch(/squeeze/i);
      const others = await page.locator('[data-arena-tab-wide]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab-wide') ?? '').filter((x) => x !== 'market'));
      expect(others.length, 'no other wide tab to leave the Market tab for').toBeGreaterThan(0); await wideTab(page, others[0]).click(); await page.waitForTimeout(700);
      expect(await page.getByTestId('market-squeeze-note').isVisible().catch(() => false), 'the squeeze line shows outside the Market tab').toBe(false);
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('N3 a failed settings read: one message and one Try again on every tab, none in the Strategy panel; Try again clears it', async ({ browser }) => {
  test.setTimeout(300_000);
  const { ctx, page, fail } = await open(browser, 'a', { failSettings: true });
  try {
    const err = page.getByTestId('arena-settings-error'); await expect(err, 'no settings-read message').toBeVisible({ timeout: 40_000 });
    const ids = await page.locator('[data-arena-tab-wide]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab-wide') ?? '')); expect(ids.length, 'no wide tabs').toBeGreaterThanOrEqual(3);
    const problems: string[] = [];
    for (const id of ids) {
      await wideTab(page, id).click(); await page.waitForTimeout(700);
      const n = await err.count(); const retry = await err.locator('button').count(); const role = await err.first().getAttribute('role');
      if (n !== 1) problems.push(`${id}: ${n} messages`); if (retry !== 1) problems.push(`${id}: ${retry} Try again buttons`); if (role !== 'alert') problems.push(`${id}: role ${role}`);
      const copies = await page.locator('.strat-panel').getByText(/couldn.?t load|could not load|try again/i).count(); if (copies) problems.push(`${id}: the Strategy panel still carries its own copy (${copies})`);
    }
    console.log(`[N3] tabs ${JSON.stringify(ids)} problems ${JSON.stringify(problems)}`);
    expect(problems, 'the failed-read message is not once-per-page on every tab').toEqual([]);
    fail.on = false; await err.locator('button').first().click({ timeout: 10_000 });
    await expect(err, 'Try again did not clear the message').toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]:not(:disabled)').first(), 'the strategy row is still disabled after a good read').toBeVisible({ timeout: 20_000 });
  } finally { await ctx.close().catch(() => {}); }
});

for (const who of ['a', 'b'] as const) {
  test(`N4 ${who}: the daily counts show the plan's real limits and the reset time in the user's own clock`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who, { tz: 'Asia/Kolkata' });
    try {
      const meter = page.getByTestId('usage-inline'); await expect(meter, 'no counts line on the desktop').toBeVisible({ timeout: 40_000 });
      const text = ((await meter.innerText()) ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' '); console.log(`[N4] ${who} "${text}"`);
      const tier = who === 'a' ? 'pro' : 'free'; const lim = AI_LIMITS[tier];
      const q = text.match(/Quick\s+(\d+)\/(\d+)/i); const d = text.match(/Deep\s+(\d+)\/(\d+)/i);
      expect(q && d, `the counts line has no Quick x/y and Deep x/y: "${text}"`).toBeTruthy();
      expect(Number(q![2]), `Quick limit for ${tier}`).toBe(lim.quick); expect(Number(d![2]), `Deep limit for ${tier}`).toBe(lim.deep);
      const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1, 0, 0, 0));
      const want = next.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: 'Asia/Kolkata' }).replace(/[  ]/g, ' ');
      expect(text, `the reset time is not midnight UTC on the user's clock (${want})`).toContain(want);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* N3p: the same on a phone (390), where the seven tabs are the tabs */
test('N3p a failed settings read on a phone: one message and one Try again on each of the seven tabs', async ({ browser }) => {
  test.setTimeout(300_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"qa-stub"}' }) : route.fallback()));
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    const err = page.getByTestId('arena-settings-error'); await expect(err, 'no settings-read message').toBeVisible({ timeout: 40_000 });
    const problems: string[] = [];
    for (const id of ['ai-read', 'strategy', 'ribbon', 'signals', 'times', 'market', 'history']) { await page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${id}"]`).first().click(); await page.waitForTimeout(700); const n = await err.count(); if (n !== 1) problems.push(`${id}: ${n} messages`); if (!(await err.first().isVisible())) problems.push(`${id}: not visible`); if ((await err.locator('button').count()) !== 1) problems.push(`${id}: not exactly one Try again`); }
    console.log(`[N3p] problems ${JSON.stringify(problems)}`);
    expect(problems).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

/* N5 (#3504, PM from the #3503 shots): with the Hyperliquid levels unavailable the note is drawn in the chart's TOP-LEFT stack, not over the time labels at the bottom (it did at 981 px). The note exists only while the Liq layer is ON and the coin has liquidation data (show = showLiq && liqButtonShown), so the test first PROVES both: from 981 px the toolbar's Liq button is on screen (that is liqButtonShown) and pressed; on a phone the switch is the 'Liq clusters' chip in the Strategy tab, which is clicked for real until it reads on. If the precondition cannot be reached it says so loudly and fails with that reason instead of passing on nothing. */
for (const w of [390, 981, 1280]) test(`N5 ${w}: the Hyperliquid-unavailable note is at the top of the chart, clear of the time labels`, async ({ browser }) => {
  test.setTimeout(300_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await page.route('**/api/hl-levels**', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"qa-stub"}' }));
  /* THE LIQUIDATION DATA, ANSWERED BY THE TEST (PM): the 4h chart reads the realized window through the stored-buckets function (lib/useLiqWindow.ts, an rpc call); the reply holds BTC buckets on both sides of the price, so the Liq layer exists on every run and does not depend on the runner's feed */
  await page.route(/\/rest\/v1\/rpc\/[a-z_]*liq_buckets/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([66000, 67000, 67600, 68800, 69400, 70500].map((price, i) => ({ coin: 'BTC', source: i % 2 ? 'BN' : 'BB', price, long_usd: price < 68200 ? 4_000_000 + i * 250_000 : 0, short_usd: price > 68200 ? 3_000_000 + i * 250_000 : 0, per_token: true }))) }));
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(9000);
    let liqState = 'unknown';
    if (w >= 981) {
      const btn = page.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: /^\s*Liq/i }).first();
      try { await btn.waitFor({ state: 'visible', timeout: 60_000 }); } catch { throw new Error('PRECONDITION NOT REACHED at ' + w + ': the toolbar has no Liq button, so this coin has no liquidation data on the runner (liqButtonShown is false) and the note cannot exist'); }
      for (let k = 0; k < 3 && (await btn.getAttribute('aria-pressed')) !== 'true'; k++) { await btn.click({ timeout: 8_000 }); await page.waitForTimeout(700); }
      liqState = String(await btn.getAttribute('aria-pressed'));
    } else {
      await openStrategyPanel(page);
      const chip = page.locator('.strat-layer-chip').filter({ hasText: /Liq/i }).first(); await chip.waitFor({ state: 'visible', timeout: 20_000 });
      const read = async () => (await chip.getAttribute('aria-checked')) ?? (await chip.getAttribute('aria-pressed'));
      for (let k = 0; k < 3 && (await read()) !== 'true'; k++) { await chip.click({ timeout: 8_000 }); await page.waitForTimeout(700); }
      liqState = String(await read());
      await page.locator('[data-testid="arena-tabs"] [data-arena-tab="ai-read"]').first().click(); await page.waitForTimeout(500);
    }
    console.log(`[N5] ${w} Liq control reads ${liqState}`);
    expect(liqState, 'the Liq layer could not be switched on (PRECONDITION)').toBe('true');
    const note = page.getByTestId('chart-hl-unavailable'); await expect(note, 'Liq is ON, /api/hl-levels answers 503 and NO note is drawn: the user sees missing levels with no reason (APP DEFECT)').toBeVisible({ timeout: 40_000 });
    expect(await note.getAttribute('role'), 'the note is not a status').toBe('status');
    const m = await page.evaluate(() => { const n = document.querySelector('[data-testid="chart-hl-unavailable"]') as HTMLElement; const c = document.querySelector('[data-arena-part="chart"]') as HTMLElement; const r = n.getBoundingClientRect(); const cr = c.getBoundingClientRect(); return { top: Math.round(r.top - cr.top), bottom: Math.round(r.bottom - cr.top), chartH: Math.round(cr.height), left: Math.round(r.left - cr.left), inside: r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1 }; });
    console.log(`[N5] ${w} ${JSON.stringify(m)}`);
    expect(m.inside, 'the note is outside the chart').toBe(true); expect(m.bottom, 'the note is not in the top part of the chart').toBeLessThan(110); expect(m.chartH - m.bottom, 'the note is within 40 px of the chart bottom, where the time labels are').toBeGreaterThan(40);
  } finally { await ctx.close().catch(() => {}); }
});

/* N2s (PM, 2026-12-23): THE SQUEEZE LINE IN EVERY STATE, with the scanner's inputs answered by page.route (the runner's own feed never has one). The squeeze engine scores the account ratio (Bybit long / short share, `/api/market/account-ratio?period=1h`) and the funding rate; the stub answers every coin the same way:
 *   building   shortRatio 0.70 for every coin  (shorts crowded: a squeeze building)  -> the line says "Squeeze building" and not "flush risk"
 *   flush      longRatio 0.70 for every coin   (longs crowded: a flush risk)         -> "Squeeze flush risk" and not "building"
 *   neither    0.50 / 0.50                                                          -> no line
 *   failed     the route answers 500                                                -> no line (two inputs are not there: nothing is claimed) */
import { BYBIT_SYMS } from '../../lib/coins';
/* A direction needs TWO agreeing inputs and 40 points (lib/squeezeEngine.ts): so each scene answers BOTH the account ratio and the funding rate of the Bybit bulk ticker (the real reply with its fundingRate rewritten). */
const SCENES: Array<{ name: string; ratio: { longRatio: number; shortRatio: number } | 'fail'; funding: string; want: RegExp | null; not: RegExp | null }> = [
  { name: 'building', ratio: { longRatio: 0.3, shortRatio: 0.7 }, funding: '-0.0008', want: /building/i, not: /flush/i },
  { name: 'flush risk', ratio: { longRatio: 0.7, shortRatio: 0.3 }, funding: '0.0008', want: /flush risk/i, not: /building/i },
  { name: 'neither', ratio: { longRatio: 0.5, shortRatio: 0.5 }, funding: '0', want: null, not: null },
  { name: 'failed', ratio: 'fail', funding: '0', want: null, not: null },
];
for (const sc of SCENES) test(`N2s ${sc.name}: the squeeze line says the right words, or does not show`, async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await page.route('**/api/market/account-ratio**', (route) => (sc.ratio === 'fail'
    ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"qa-stub"}' })
    : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: Object.fromEntries(Object.values(BYBIT_SYMS).map((sym) => [sym, sc.ratio])) }) })));
  let bulk = 'not requested';
  await page.route('**/api/proxy?type=bybit-tickers**', async (route) => {
    try { const res = await route.fetch(); const body = await res.json() as { result?: { list?: Array<Record<string, string>> } }; if (!Array.isArray(body.result?.list)) { bulk = 'the bulk ticker had no list'; return route.fulfill({ response: res, json: body }); } bulk = 'rewritten ' + body.result!.list!.length; body.result!.list = body.result!.list!.map((t) => ({ ...t, fundingRate: sc.funding, fundingIntervalHour: '8' })); return route.fulfill({ response: res, json: body }); } catch (e) { bulk = 'fetch failed: ' + String(e).slice(0, 80); return route.abort(); }
  });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(12_000);
    await page.locator('[data-arena-tab-wide="market"]').first().click(); await page.waitForTimeout(2500); console.log(`[N2s] ${sc.name} bulk ticker: ${bulk}`);
    const note = page.getByTestId('market-squeeze-note'); const n = await note.count(); const text = n ? ((await note.first().innerText()) ?? '').replace(/\s+/g, ' ') : '';
    console.log(`[N2s] ${sc.name} count ${n} text "${text}"`);
    if (sc.want) { expect(n, `${sc.name}: no squeeze line although every coin reports it`).toBe(1); expect(text, `${sc.name}: wrong words`).toMatch(/squeeze/i); expect(text).toMatch(sc.want); if (sc.not) expect(text, `${sc.name}: the other state's words are in the line`).not.toMatch(sc.not); }
    else expect(n, `${sc.name}: a squeeze line shows although nothing is building (${text})`).toBe(0);
  } finally { await ctx.close().catch(() => {}); }
});
