/* THROWAWAY probe. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.skip(!process.env.QA_SWEEP, 'dispatch-only');
test('L7 probe', async ({ browser }) => {
  test.setTimeout(200_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 864 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const labelReq: string[] = []; page.on('response', (r) => { if (/api\/labels/.test(r.url())) labelReq.push(`${r.status()} ${r.url().slice(-60)}`); });
  await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(12_000);
  console.log('[L7P] ' + JSON.stringify(await page.evaluate(() => ({ lang: document.documentElement.lang, ls: localStorage.getItem('lhq_lang_v1'), title: document.title, nav: Array.from(document.querySelectorAll('nav a, header a')).slice(0, 6).map((e) => (e.textContent ?? '').trim()), verdicts: Array.from(document.querySelectorAll('[data-verdict]')).map((e) => (e.textContent ?? '').trim()) }))) + ' labels ' + JSON.stringify(labelReq));
  await ctx.close();
  const c2 = await signedInContext(browser, 'a', { viewport: { width: 1440, height: 864 }, theme: 'dark' }); await c2.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); } catch { /* private */ } });
  const p2 = await c2.newPage(); await installPaidAiFence(p2); await installSyntheticSocket(p2); await gotoSignedIn(p2, '/arena?coin=btc&tf=15m'); await p2.waitForTimeout(12_000);
  console.log('[L7P] signed-in ' + JSON.stringify(await p2.evaluate(() => ({ lang: document.documentElement.lang, verdicts: Array.from(document.querySelectorAll('[data-verdict]')).map((e) => (e.textContent ?? '').trim()), pb: [document.querySelector('[data-testid="pullback-none"]') ? 'none-present' : 'none-absent', document.querySelector('[data-arena-part="pullback-warning"]') ? 'warn-present' : 'warn-absent'], rowHost: (() => { const b = document.querySelector('[data-arena-part="strategy-picker"] [data-arena-strategy]'); const out: string[] = []; let e: HTMLElement | null = b as HTMLElement | null; for (let i = 0; i < 5 && e; i++, e = e.parentElement) out.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 26)}[${e.getAttribute('data-testid') ?? ''}] ox=${getComputedStyle(e).overflowX} sw=${e.scrollWidth} cw=${e.clientWidth}`); return out; })() }))));
  await c2.close();
});
