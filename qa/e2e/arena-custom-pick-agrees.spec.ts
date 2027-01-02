/* THE STRATEGY ROW, THE PANEL AND THE TOP STRIP NAME THE SAME PICK (PM, 2 Jan 2027, a fault found on live): with nothing picked, pressing "Custom" in the Arena strategy row underlines Custom, but the panel still says "Let the read choose" and the top strip stays "Auto".
 * Wanted: the row, the Strategy panel (its menu and its note), the top strip's Strategy cell and, on a phone, the same row and the Strategy tab always name ONE pick.
 *   K1 start: nothing picked, "Let the read choose" pressed: row = Auto, strip = "Auto", panel menu = "Let the read choose" (CONTROL: the start is what the test says it is, printed)
 *   K2 press Custom with nothing picked and no indicator ticked (the fault): row = Custom, strip = "Custom", panel menu = "Custom" and its note is the Custom note
 *   W1 (PM, 2 Jan, PR with the 1W/1M rule): BTC 1W with the support / resistance flip: the row button for it is disabled with a 'not available' reason, the call box/panel says it is not available on this timeframe, and NO strategy mark is drawn (the EMA 9/20/50/100 + MA 200 strategy stays the one that gives calls there, printed)
 *   K3 press "Let the read choose" again: all three say Auto       K4 pick EMA ribbon, then press Custom: all three say Custom (the strip cannot say Custom unless an indicator is ticked: printed)
 * The words are read from the page (row: the pressed button; strip: the Strategy cell; panel: the selected option of the strategy menu and the note under it) and compared with the label texts of the product. Desktop 1280 and phone 390. Local stack, dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, openStrategyPanel, activeStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { readFileSync } from 'node:fs';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const AUTO_WORD = 'Let the read choose', CUSTOM_WORD = 'Custom', STRIP_AUTO = 'Auto', STRIP_CUSTOM = 'Custom', NOTE_CUSTOM = /^Custom: only the indicators you tick are used/;
type Read = { row: string | null; strip: string; menu: string; note: string };
async function readPlaces(page: Page, phone: boolean): Promise<Read> {
  const row = await activeStrategy(page);
  const strip = ((await page.locator('[data-verdict="strategy"] .arena-verdict-text').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  await openStrategyPanel(page); await page.waitForTimeout(800);
  const menu = await page.locator('[data-testid="strategy-set-select"]').first().evaluate((s) => (s as HTMLSelectElement).selectedOptions[0]?.textContent ?? '').catch(() => '(no menu)');
  const note = ((await page.locator('[data-testid="strategy-no-pick-note"]').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  if (phone) { const tabs = await page.locator('[data-testid="arena-tabs"] [data-arena-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab'))); const other = tabs.find((t) => t && t !== 'strategy'); if (other) { await page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${other}"]`).first().click(); await page.waitForTimeout(500); } }
  return { row, strip, menu: menu.trim(), note };
}
for (const vp of [{ w: 1280, h: 900, tag: 'desktop 1280', phone: false }, { w: 390, h: 844, tag: 'phone 390', phone: true }]) test(`K. ${vp.tag}: row, panel and top strip name the same pick`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vp.w, height: vp.h }, theme: 'dark', ...(vp.phone ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const bad: string[] = [];
  const say = (c: string, r: Read, want: { row: string; strip: string; menu: string; note?: RegExp }) => {
    const ok = r.row === want.row && r.strip === want.strip && r.menu === want.menu && (!want.note || want.note.test(r.note)); console.log(`[K] ${vp.tag} ${c}: ${ok ? 'PASS' : 'FAIL'} row ${JSON.stringify(r.row)}, strip ${JSON.stringify(r.strip)}, panel menu ${JSON.stringify(r.menu)}, panel note ${JSON.stringify(r.note.slice(0, 70))}; wanted row ${want.row}, strip ${want.strip}, menu ${want.menu}${want.note ? ', the Custom note' : ''}`);
    if (!ok) bad.push(`${c}: row ${r.row}, strip ${r.strip}, menu ${r.menu}, note ${r.note.slice(0, 50)}`);
  };
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000); await pickStrategy(page, 'auto'); await page.waitForTimeout(2500);
    const k1 = await readPlaces(page, vp.phone); say('K1 start (CONTROL)', k1, { row: 'auto', strip: STRIP_AUTO, menu: AUTO_WORD }); expect(k1.row, 'CONTROL: the start is Auto').toBe('auto');
    await pickStrategy(page, 'custom'); await page.waitForTimeout(2500); say('K2 Custom pressed with nothing picked', await readPlaces(page, vp.phone), { row: 'custom', strip: STRIP_CUSTOM, menu: CUSTOM_WORD, note: NOTE_CUSTOM });
    await pickStrategy(page, 'auto'); await page.waitForTimeout(2500); say('K3 back to Let the read choose', await readPlaces(page, vp.phone), { row: 'auto', strip: STRIP_AUTO, menu: AUTO_WORD });
    await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(3500); await pickStrategy(page, 'custom'); await page.waitForTimeout(2500); say('K4 EMA ribbon, then Custom', await readPlaces(page, vp.phone), { row: 'custom', strip: STRIP_CUSTOM, menu: CUSTOM_WORD });
  } finally { await ctx.close().catch(() => undefined); }
  expect(bad, 'the row, the panel and the top strip name different picks:\n' + bad.join('\n')).toEqual([]);
});

test('W1. BTC 1W with the support / resistance flip: not available on this timeframe, and no marks', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const bad: string[] = [];
  const marks = () => page.evaluate(() => (((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: Array<{ name: string }> } } }).__LHQ_QA_CHART__?.get().overlays ?? []).filter((o) => o.name === 'strategyMarker').length));
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000); await pickStrategy(page, 'sr_flip'); await page.waitForTimeout(4000); console.log('[W1] on 1h with sr_flip picked: strategy marks drawn ' + (await marks()));
    await gotoSignedIn(page, '/arena?coin=btc&tf=1w'); await page.waitForTimeout(10_000); await pickStrategy(page, 'sr_flip').catch((e) => { console.log('[W1] the flip could not be pressed on 1W: ' + String(e).slice(0, 120)); }); await page.waitForTimeout(4000);
    const btn = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="sr_flip"]').first(); const ema = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="ema_stack"]').first();
    const sr = { disabled: await btn.isDisabled().catch(() => null), title: (await btn.getAttribute('title').catch(() => '')) ?? '' }; const em = { disabled: await ema.isDisabled().catch(() => null), title: (await ema.getAttribute('title').catch(() => '')) ?? '' };
    await openStrategyPanel(page); await page.waitForTimeout(1500);
    const panelText = ((await page.locator('[data-testid="strategy-panel"], .strat-panel, [data-arena-part="strategy-panel"]').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 300);
    const callBox = ((await page.locator('[data-testid^="strategy-call"]').allInnerTexts().catch(() => [])) as string[]).join(' | ').replace(/\s+/g, ' ').slice(0, 300);
    const n = await marks(); console.log('[W1] 1W: sr_flip button ' + JSON.stringify(sr) + '; ema_stack button ' + JSON.stringify(em) + '; call box text ' + JSON.stringify(callBox) + '; strategy marks drawn ' + n + '; panel text ' + JSON.stringify(panelText));
    const said = /not available/i.test(sr.title + ' ' + callBox + ' ' + panelText);
    if (!said) bad.push('nothing on the page says the flip is not available on 1W (button title ' + JSON.stringify(sr.title) + ', call box ' + JSON.stringify(callBox.slice(0, 80)) + ')'); if (n !== 0) bad.push('the flip draws ' + n + ' strategy marks on 1W'); if (em.disabled) bad.push('CONTROL: the EMA strategy is disabled on 1W');
  } finally { await ctx.close().catch(() => undefined); }
  expect(bad, bad.join('\n')).toEqual([]);
});

/* W2 (PM, 2 Jan, #3820): on 1W the live candle keeps trying to connect. Every market socket is refused; the chart must keep opening new ones over two minutes (it used to hand over to a server feed that cannot start on 1W) and keep its drawn candles. */
test('W2. BTC 1W with every market socket refused: the live stream keeps trying to connect', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const t0 = Date.now(); const tries: number[] = []; const oneMin: number[] = [];
  await page.routeWebSocket(/(binance|bybit|fstream|stream)/i, (ws) => { tries.push(Math.round((Date.now() - t0) / 1000)); void ws.close(); });
  page.on('request', (r) => { if (/\/api\/market\/klines\?/.test(r.url()) && /interval=(1m|1)(&|$)/.test(r.url())) oneMin.push(Math.round((Date.now() - t0) / 1000)); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1w'); await page.waitForTimeout(120_000);
    const candles = await page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: unknown[] } } }).__LHQ_QA_CHART__?.get().candles ?? []).length);
    console.log('[W2] market socket attempts at seconds ' + JSON.stringify(tries) + '; 1-minute candle reads at seconds ' + JSON.stringify(oneMin) + '; candles on the chart ' + candles);
    expect(candles, 'the weekly chart keeps its candles').toBeGreaterThan(20); expect(tries.length, 'the live stream tries again: attempts ' + JSON.stringify(tries)).toBeGreaterThanOrEqual(3);
  } finally { await ctx.close().catch(() => undefined); }
});

/* K5-K7 (PM, 2 Jan: the owner's words were 'I selected it, nothing happened'): what the customer SEES. K5 on Custom tick one indicator (SMA): it is drawn on the chart and the count beside 'Indicators' goes from 0 to 1. K6 press 'Let the read choose' after that: the line is gone and the count is 0. K7 on 'Let the read choose' with 'EMA ribbon: fewer, stricter signals' ON, BTC 15m on the recorded candles of 2 Jan: at least one Buy or Sell mark with its word is on the chart. */
type Row7 = [number, string, string, string, string, string, number];
const REC7: Row7[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-02/btcusdt-15m-2027-01-02.json', 'utf8')) as Row7[];
const IV15 = 900_000, CUT7 = REC7.findIndex((r) => r[0] === Date.UTC(2027, 0, 2, 1, 0));
const served7 = () => { const nowOpen = Math.floor(Date.now() / IV15) * IV15; const shift = nowOpen - IV15 - REC7[CUT7][0]; return REC7.slice(0, CUT7 + 2).map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row7); };
type Snap7 = { indicators: Array<{ name: string; shortName: string | null }>; overlays: Array<{ name: string; extendData?: { word?: string; dir?: string; past?: boolean; forming?: boolean } }> };
const snap7 = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? { indicators: [], overlays: [] })) as Promise<Snap7>;
const countOf = async (page: Page) => { const t = ((await page.locator('.strat-count').first().innerText().catch(() => '')) || '').trim(); const m = /(\d+)/.exec(t); return { text: t, n: m ? Number(m[1]) : 0 }; };
const smaLines = (s: Snap7) => s.indicators.filter((i) => /^SMA\b/i.test(i.name) || /^SMA\b/i.test(i.shortName ?? '')).length;
test('K5-K6. Custom, tick SMA: the line is drawn and the count goes 0 to 1; Let the read choose: the line is gone and the count is 0', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const bad: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000); await pickStrategy(page, 'auto'); await page.waitForTimeout(2500); await pickStrategy(page, 'custom'); await page.waitForTimeout(2500); await openStrategyPanel(page);
    const chip = page.locator('[data-testid="strategy-indicator-SMA"]').first(); if ((await chip.getAttribute('aria-pressed')) === 'true') { await chip.click(); await page.waitForTimeout(1500); }
    const c0 = await countOf(page); const l0 = smaLines(await snap7(page)); console.log('[K5] on Custom before the tick: count ' + JSON.stringify(c0.text) + ', SMA lines on the chart ' + l0); if (c0.n !== 0 || l0 !== 0) bad.push('CONTROL: the start is not 0 indicators (' + c0.n + ' shown, ' + l0 + ' lines)');
    await chip.click(); await page.waitForTimeout(3500); const c1 = await countOf(page); const l1 = smaLines(await snap7(page)); console.log('[K5] after ticking SMA: count ' + JSON.stringify(c1.text) + ', SMA lines on the chart ' + l1 + ', chip pressed ' + (await chip.getAttribute('aria-pressed')));
    if (c1.n !== 1) bad.push('K5: the count beside Indicators is ' + c1.n + ', wanted 1'); if (l1 < 1) bad.push('K5: the SMA line is not drawn on the chart');
    await pickStrategy(page, 'auto'); await page.waitForTimeout(3500); await openStrategyPanel(page); const c2 = await countOf(page); const l2 = smaLines(await snap7(page)); console.log('[K6] after Let the read choose: count ' + JSON.stringify(c2.text) + ', SMA lines on the chart ' + l2);
    if (c2.n !== 0) bad.push('K6: the count is ' + c2.n + ', wanted 0'); if (l2 !== 0) bad.push('K6: the SMA line is still drawn (' + l2 + ')');
  } finally { await ctx.close().catch(() => undefined); }
  expect(bad, bad.join('\n')).toEqual([]);
});
test('K7. Let the read choose with "EMA ribbon: fewer, stricter signals" ON, BTC 15m on the recorded candles: the marks are DIFFERENT from the ones with it OFF (compared by candle time and side, not by count)', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  let shift7 = 0; const servedK7 = () => { const nowOpen = Math.floor(Date.now() / IV15) * IV15; shift7 = nowOpen - IV15 - REC7[CUT7][0]; return served7(); };
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, { priceOverride: (sym: string) => (sym === 'BTCUSDT' ? REC7[CUT7 + 1][4] : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['15m', '15'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = servedK7().filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  /** every mark the chart holds with its candle time (back in recorded time: the recording is re-timed to now) and its side */
  const marksNow = async () => (await snap7(page)).overlays.filter((o) => /Marker|emaSignal/.test(o.name)).map((o) => { const p = (o as unknown as { points?: Array<{ timestamp?: number }> }).points?.[0]?.timestamp; return { n: o.name, dir: o.extendData?.dir ?? '?', word: o.extendData?.word ?? '', t: p == null ? null : new Date(p - shift7).toISOString().slice(0, 16) + 'Z' }; });
  const key = (m: { n: string; dir: string; t: string | null }) => m.n + '|' + m.dir + '|' + m.t;
  const lastOf = (ms: Array<{ dir: string; t: string | null }>, side: RegExp) => ms.filter((m) => side.test(m.dir) && m.t).map((m) => m.t as string).sort().pop() ?? '-';
  const sw = () => page.getByRole('switch', { name: /fewer, stricter (EMA )?signals/i }).filter({ visible: true }).first();
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000); await pickStrategy(page, 'auto'); await page.waitForTimeout(6000);
    const has = (await sw().count()) > 0; console.log('[K7] the strict switch (role switch) is on the page: ' + has); expect(has, 'the strict switch is on the page').toBe(true);
    const before = await sw().getAttribute('aria-checked'); const storedBefore = await page.evaluate(() => localStorage.getItem('lhq_anti_chop_enabled')); console.log('[K7] switch before: aria-checked ' + before + ', localStorage lhq_anti_chop_enabled ' + storedBefore);
    if (before === 'true') { await sw().click(); await page.waitForTimeout(5000); }   // start from OFF
    const offState = await sw().getAttribute('aria-checked'); await page.waitForTimeout(2000); const off = await marksNow(); console.log('[K7] OFF: switch ' + offState + ', marks ' + off.length + ', last Sell ' + lastOf(off, /short|sell|bear/i) + ', last Buy ' + lastOf(off, /long|buy|bull/i));
    await sw().click(); await page.waitForTimeout(6000); const onState = await sw().getAttribute('aria-checked'); const storedAfter = await page.evaluate(() => localStorage.getItem('lhq_anti_chop_enabled')); const on = await marksNow(); console.log('[K7] ON (no reload): switch aria-checked ' + onState + ', localStorage ' + storedAfter + ', marks ' + on.length + ', last Sell ' + lastOf(on, /short|sell|bear/i) + ', last Buy ' + lastOf(on, /long|buy|bull/i));
    await page.reload(); await page.waitForTimeout(12_000); const reState = await sw().getAttribute('aria-checked').catch(() => '?'); const re = await marksNow(); console.log('[K7] ON (after a reload): switch ' + reState + ', marks ' + re.length + ', last Sell ' + lastOf(re, /short|sell|bear/i) + ', last Buy ' + lastOf(re, /long|buy|bull/i));
    const offKeys = new Set(off.map(key)), onKeys = new Set(on.map(key)), reKeys = new Set(re.map(key)); const onlyOff = [...offKeys].filter((k) => !onKeys.has(k)), onlyOn = [...onKeys].filter((k) => !offKeys.has(k));
    console.log('[K7] marks only with the switch OFF: ' + JSON.stringify(onlyOff.slice(0, 6)) + ' (' + onlyOff.length + '); only with it ON: ' + JSON.stringify(onlyOn.slice(0, 6)) + ' (' + onlyOn.length + '); ON after reload equals ON before: ' + (JSON.stringify([...reKeys].sort()) === JSON.stringify([...onKeys].sort())));
    expect(onState, 'the switch really turned on').toBe('true');
    expect(onlyOff.length + onlyOn.length, 'the marks with the strict switch ON differ from the marks with it OFF (same candle times and sides means the switch changes nothing)').toBeGreaterThan(0);
  } finally { await ctx.close().catch(() => undefined); }
});
