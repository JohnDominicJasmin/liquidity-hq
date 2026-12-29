/* "HOW THIS PAGE WORKS" AT 1280 (PM, 29 Dec): the header leaf reported "text wider than its box" at 1280 in en, ko, zh (not ru) without any strategy. A picture of the right end of the header and the numbers of the leaf, in each language, dark and light. */
import { test, type Browser } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 200_000 });
for (const theme of ['dark', 'light'] as const) for (const loc of ['en', 'ko', 'zh', 'ru']) test(`hint link 1280 ${loc} ${theme}`, async ({ browser }: { browser: Browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme });
  await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [loc, theme]);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.route(/\/api\/settings(\?|$)/, async (route) => { const req = route.request(); if (req.method() === 'GET') return route.fallback(); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: [], rejected: [], settings: null }) }); });
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, arena_strategy: null, strategy_selection: [], language: loc }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000);
    await page.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('div, aside, section'))) { if (/^Setup \d\/\d/.test((el.innerText ?? '').trim()) && el.innerText.length < 80) el.style.display = 'none'; } });
    const m = await page.evaluate(() => { const head = document.querySelector<HTMLElement>('.arena-head'); if (!head) return null; const hr = head.getBoundingClientRect(); const leaves = Array.from(head.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && e.getBoundingClientRect().width > 0); const link = leaves.filter((e) => /\?|how|작동|工作|работ/i.test(e.textContent ?? '') && e.getBoundingClientRect().left > hr.left + hr.width * 0.6).pop(); if (!link) return { found: false, head: { l: Math.round(hr.left), w: Math.round(hr.width), h: Math.round(hr.height) } }; const cs = getComputedStyle(link); const r = link.getBoundingClientRect(); return { found: true, text: (link.textContent ?? '').trim(), box: { l: Math.round(r.left), w: Math.round(r.width) }, scrollW: link.scrollWidth, clientW: link.clientWidth, overflow: cs.overflow, textOverflow: cs.textOverflow, whiteSpace: cs.whiteSpace, head: { l: Math.round(hr.left), w: Math.round(hr.width), h: Math.round(hr.height) } }; });
    console.log(`[HINTLINK] ${loc} ${theme}: ${JSON.stringify(m)}`);
    const head = page.locator('.arena-head').first(); if (await head.count()) await test.info().attach(`hint-${loc}-${theme}`, { body: await head.screenshot(), contentType: 'image/png' });
    await test.info().attach(`hintfull-${loc}-${theme}`, { body: await page.screenshot({ clip: { x: 0, y: 40, width: 1280, height: 120 } }), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});
