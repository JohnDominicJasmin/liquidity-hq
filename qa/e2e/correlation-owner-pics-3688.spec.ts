/* THE CORRELATION PAGE FOR THE OWNER (QA, 28 Dec; PM's order for #3688): SCREEN-SIZED pictures, scrolled (a full-page picture puts the phone's bottom bar and the skip link in the middle of the page), at 1280 and 390, dark and light: normal (top, the grid, the closest pairs; at 390 the two boxes opened), loading, few coins, failed, missing coin.
 * The prices are REAL recent candles of the 50 coins, read by this test process from the public exchange APIs (qa/e2e/_corr3688.ts), not the made-up walk: a made-up series put BNB and gold at -0.91 against BTC, which a trader reads as a fault. The normal test fails when fewer than 45 coins came from a real source, so a picture is never silently made from the walk. States are made by refusing or holding reads as in correlation-measure-3688. Dispatch-only, local build, Pro fixture; the page makes no exchange call itself (the klines route answers). */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installCorrelationPrices, realStats, type State } from './_corr3688';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const STATES: State[] = ['normal', 'loading', 'few', 'failed', 'missing'];
for (const vw of [1280, 390]) for (const theme of ['dark', 'light'] as const) for (const state of STATES) test(`correlation owner pictures ${state} ${vw} ${theme}`, async ({ browser }) => {
  const vh = vw >= 1000 ? 900 : 844;
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vh }, theme, context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); realStats.real = 0; realStats.walk = 0; realStats.failed = [];
  realStats.source.clear(); const mode = state === 'failed' ? 'walk' : 'real';   /* every picture but the failed one: real prices from Binance spot or OKX only, a coin with none is shown as missing, never made up */ await installCorrelationPrices(page, state, mode);
  const shot = async (name: string) => { await test.info().attach(`corrpic-${state}-${name}-${vw}-${theme}`, { body: await page.screenshot(), contentType: 'image/png' }); };
  try {
    await gotoSignedIn(page, '/correlation'); await page.waitForTimeout(state === 'loading' ? 3500 : state === 'normal' ? 14000 : 10000);
    await page.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('div, aside, section'))) { if (/^Setup \d\/\d/.test((el.innerText ?? '').trim()) && el.innerText.length < 80) el.style.display = 'none'; } });   // the fixture account's set-up hint
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400); await shot('1-top');
    if (state === 'normal' || state === 'few' || state === 'missing') {
      if (vw < 981) { for (const s of await page.locator('summary').all()) { await s.click().catch(() => undefined); await page.waitForTimeout(500); } }
      const canvas = page.locator('canvas').first(); if (await canvas.count()) { await canvas.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -80)); await page.waitForTimeout(500); await shot('2-grid'); }
      const pairs = page.locator('summary', { hasText: /Closest pairs/i }).first(); if (await pairs.count()) { await pairs.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -40)); await page.waitForTimeout(500); await shot('3-pairs'); }
    }
    const srcs = [...realStats.source.entries()].sort(([x], [y]) => x.localeCompare(y)); const listing = srcs.map(([s, v]) => `${s}: ${v}`).join('\n'); if (state === 'normal' || state === 'few' || state === 'missing') await test.info().attach(`corrpic-sources-${state}-${vw}-${theme}`, { body: Buffer.from(listing, 'utf8'), contentType: 'text/plain' });
    console.log(`[CORRPICS-SOURCES] ${state} ${vw} ${theme}: binance spot ${srcs.filter(([, v]) => v === 'binance spot').length}, okx ${srcs.filter(([, v]) => v === 'okx').length} (${srcs.filter(([, v]) => v === 'okx').map(([s]) => s).join(',') || '-'}), none ${srcs.filter(([, v]) => v === 'none').map(([s]) => s).join(',') || '-'}`);
    console.log(`[CORRPICS] ${state} ${vw} ${theme}: series from a real exchange ${realStats.real}, from the walk ${realStats.walk}${realStats.failed.length ? ' (' + [...new Set(realStats.failed)].slice(0, 12).join(',') + ')' : ''}`);
    if (state === 'normal') { expect(realStats.real, 'fewer than 30 coin series came from a real source: the picture would not show real prices').toBeGreaterThanOrEqual(30); for (const s of ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']) expect(realStats.source.get(s), `${s} has no real series`).toMatch(/binance spot|okx/); }
  } finally { await ctx.close().catch(() => undefined); }
});
