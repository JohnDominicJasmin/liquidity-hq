/* #3667, pictures for the owner (PM, 28 Dec): the fade at the RIGHT END of the correlation matrix and of the chat's quick prompts on a phone (390), dark and light, scrolled fully right, the visible screen only (the phone top bar and the skip link hidden for the picture). The stand-in's candles are given a different wobble per coin so the correlation numbers are uneven (a few opposite), not all 1.00. Same spec on dev (before) and the PR head (after: lib/useMoreToRight.ts exists). Read-only, local stack, dispatch-only. */
import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const SIDE = existsSync('lib/useMoreToRight.ts') ? 'after' : 'before';
const HIDE = '.skip-link, header, .tnav, nav.tnav { visibility: hidden !important; }';
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
for (const theme of ['dark', 'light'] as const) test(`fade at the right end, 390 ${theme}, ${SIDE}`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme, context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  /* uneven correlation: each coin's closes get a wobble of its own (frequency and phase from its symbol; every fifth coin runs against the others) */
  await page.route(/\/api\/market\/klines\?/, async (route) => {
    const sym = new URL(route.request().url()).searchParams.get('symbol') ?? ''; const resp = await route.fetch();
    try { const rows = await resp.json() as Array<[number, string, string, string, string, string, ...unknown[]]>; const h = hash(sym); const f = 0.15 + (h % 7) * 0.09; const ph = (h % 13) / 2; const sgn = h % 5 === 0 ? -1 : 1;
      const out = rows.map((r, i) => { const w = 1 + sgn * 0.02 * Math.sin(i * f + ph) + 0.004 * Math.sin(i * 1.9 + h); const m = (v: string) => String(Number(v) * w); return [r[0], m(r[1]), m(r[2]), m(r[3]), m(r[4]), r[5], ...r.slice(6)]; });
      await route.fulfill({ response: resp, body: JSON.stringify(out) });
    } catch { await route.fulfill({ response: resp }); }
  });
  try {
    await gotoSignedIn(page, '/correlation'); await page.waitForTimeout(9000);
    const outer = page.locator('.corr-grid-outer').first(); await expect(outer, 'CONTROL: the matrix is on the page').toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: HIDE });
    await page.evaluate(() => { const o = document.querySelector('.corr-grid-outer') as HTMLElement; const row = o.querySelector('.corr-grid-wrap') as HTMLElement; row.scrollLeft = row.scrollWidth; });
    await page.evaluate(() => { const o = document.querySelector('.corr-grid-outer') as HTMLElement; const y = o.getBoundingClientRect().top + window.scrollY - 40; window.scrollTo(0, y); }); await page.waitForTimeout(900);
    const st = await page.evaluate(() => { const o = document.querySelector('.corr-grid-outer') as HTMLElement; const row = o.querySelector('.corr-grid-wrap') as HTMLElement; const cells = Array.from(o.querySelectorAll('.corr-grid-wrap *')).map((e) => (e.textContent ?? '').trim()).filter((t) => /^-?\d\.\d\d$/.test(t)); return { room: row.scrollWidth - row.clientWidth, left: Math.round(row.scrollLeft), more: o.classList.contains('more'), after: parseFloat(getComputedStyle(o, '::after').opacity), distinct: new Set(cells).size }; });
    console.log(`[MXPIC] ${SIDE} ${theme} matrix: room ${st.room}, scrolled to ${st.left}, more class ${st.more}, fade opacity ${st.after}, distinct numbers ${st.distinct}`);
    await test.info().attach(`mx-${SIDE}-390-${theme}`, { body: await page.screenshot(), contentType: 'image/png' });
    /* the chat's quick prompts, scrolled to their end, on /news */
    await gotoSignedIn(page, '/news'); await page.waitForTimeout(5000); await page.addStyleTag({ content: HIDE });
    const fab = page.locator('button.gchat-fab').first(); if ((await fab.count()) && (await fab.isVisible().catch(() => false))) await fab.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(1_200);
    if (!(await page.locator('.gchat-panel.gchat-open').count())) { const ask = page.getByRole('link', { name: /Ask AI/i }).or(page.getByRole('button', { name: /Ask AI/i })).first(); if (await ask.count()) await ask.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(1_500); }
    expect(await page.locator('.gchat-panel.gchat-open').count(), 'CONTROL: the chat panel is OPEN').toBeGreaterThanOrEqual(1);
    await page.evaluate(() => { const o = document.querySelector('.gchat-panel .hscroll-fade-outer') as HTMLElement; const row = o.firstElementChild as HTMLElement; row.scrollLeft = row.scrollWidth; }); await page.waitForTimeout(700);
    const cs = await page.evaluate(() => { const o = document.querySelector('.gchat-panel .hscroll-fade-outer') as HTMLElement; const row = o.firstElementChild as HTMLElement; const f = o.querySelector('.hscroll-fade') as HTMLElement | null; return { room: row.scrollWidth - row.clientWidth, left: Math.round(row.scrollLeft), more: o.classList.contains('more'), fade: f ? parseFloat(getComputedStyle(f).opacity) : null }; });
    console.log(`[MXPIC] ${SIDE} ${theme} chat prompts: room ${cs.room}, scrolled to ${cs.left}, more class ${cs.more}, fade opacity ${cs.fade}`);
    await test.info().attach(`chatend-${SIDE}-390-${theme}`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});
