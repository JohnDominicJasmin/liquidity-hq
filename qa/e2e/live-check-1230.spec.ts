/* QA (31 Dec, PM's live check of v2026.12.30), SIGNED OUT, GETs only, on https://liquidity-hq.com :
 *   L1  /correlation (en, 1280 and 390): requests made while the page opens (the one close-set read and any per-coin klines), the page's coin rows, then 24h -> 7d -> 24h: the second open of 24h shows its rows at once (ms) with no new request
 *   L2  the Arena's names in ko, zh, ru at 390 and 1280: no Latin "Arena", "Quick" or "Deep" left in the visible text outside the brand name; the three names printed
 *   L3  Russian widths at 390: /arena, /upgrade, /liq: text over text, text cut, sideways scroll
 * Dispatch: local-db-e2e.yml -f base_url=https://liquidity-hq.com -f spec=live-check-1230. Prints [LIVE1230] lines; no assert fails the run on a finding (a report), only on a cell that cannot run. */
import { test, expect, type Page } from '@playwright/test';
import { textOverlaps } from './_overlap1229';
const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[LIVE1230] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const init = ([l]: [string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } };
const ctxFor = async (browser: import('@playwright/test').Browser, w: number, lang: string) => { const c = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, baseURL: BASE, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) }); await c.addInitScript(init, [lang] as [string]); return c; };
const shot = async (page: Page, ti: import('@playwright/test').TestInfo, n: string) => { await page.waitForTimeout(500); await ti.attach(`live1230-${n}`, { body: await page.screenshot(), contentType: 'image/png' }); };

for (const w of [1280, 390]) test(`L1 correlation ${w}`, async ({ browser }, ti) => {
  const ctx = await ctxFor(browser, w, 'en'); const page = await ctx.newPage(); const reqs: Array<{ t: number; u: string }> = []; let t0 = Date.now();
  page.on('request', (r) => { const u = new URL(r.url()); if (/\/api\/market\/(close-set|klines)/.test(u.pathname)) reqs.push({ t: Date.now() - t0, u: `${u.pathname.split('/').pop()}${u.searchParams.get('interval') ? '?' + u.searchParams.get('interval') : ''}` }); });
  try {
    t0 = Date.now(); await page.goto('/correlation', { waitUntil: 'load', timeout: 60_000 });
    const rowsAt = async () => page.evaluate(() => document.querySelectorAll('main [role="option"], main [class*="row"] button').length);
    let firstRows = -1; for (let i = 0; i < 60; i++) { const n = await rowsAt(); if (n > 5) { firstRows = Date.now() - t0; break; } await page.waitForTimeout(250); }
    const open = { close: reqs.filter((r) => r.u.startsWith('close-set')).length, klines: reqs.filter((r) => r.u.startsWith('klines')).length };
    say(`L1 ${w}: first open: close-set requests ${open.close}, per-coin klines ${open.klines}, rows after ${firstRows} ms; requests ${JSON.stringify(reqs.slice(0, 6))}`);
    await shot(page, ti, `corr-${w}-first`);
    const btn = (name: RegExp) => page.getByRole('button', { name }).first();
    const before = reqs.length; await btn(/7d|7 d|7일|7天|7 д/i).click({ timeout: 8000 }).catch(() => say(`L1 ${w}: no 7d button by name`)); await page.waitForTimeout(6000); const afterSeven = reqs.length - before;
    const b2 = reqs.length; const tBack = Date.now(); await btn(/24h|24 h|24시간|24小时|24 ч/i).click({ timeout: 8000 }).catch(() => say(`L1 ${w}: no 24h button by name`));
    let atOnce = -1; for (let i = 0; i < 40; i++) { if ((await rowsAt()) > 5) { atOnce = Date.now() - tBack; break; } await page.waitForTimeout(50); }
    await page.waitForTimeout(1500);
    say(`L1 ${w}: 7d opened: ${afterSeven} request(s); back to 24h (opened before): rows after ${atOnce} ms, new requests ${reqs.length - b2}`); await shot(page, ti, `corr-${w}-back`);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const w of [1280, 390]) for (const lang of ['ko', 'zh', 'ru']) test(`L2 arena names ${lang} ${w}`, async ({ browser }, ti) => {
  const ctx = await ctxFor(browser, w, lang); const page = await ctx.newPage();
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000);
    const info = await page.evaluate(() => { const txt = (document.querySelector('main') as HTMLElement | null)?.innerText ?? document.body.innerText; const latin = Array.from(new Set(txt.split('\n').filter((l) => /\b(Arena|Quick|Deep)\b/.test(l.replace(/LiquidityAI/g, ''))).map((l) => l.trim().slice(0, 60)))).slice(0, 6); const names = Array.from(document.querySelectorAll('button.arena-quick-btn, button.arena-deep-btn, [class*="arena-quick"], [class*="arena-deep"]')).map((e) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4); return { latin, names, title: document.title }; });
    say(`L2 ${lang} ${w}: Latin Arena/Quick/Deep left ${JSON.stringify(info.latin)}; Quick/Deep control names ${JSON.stringify(info.names)}; tab title "${info.title}"`); await shot(page, ti, `arena-${lang}-${w}`);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const route of ['/arena?coin=btc&tf=1h', '/upgrade', '/liq']) test(`L3 russian ${route}`, async ({ browser }, ti) => {
  const ctx = await ctxFor(browser, 390, 'ru'); const page = await ctx.newPage();
  try {
    await page.goto(route, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000);
    const f = await page.evaluate(() => { const cut: string[] = []; for (const e of Array.from(document.querySelectorAll<HTMLElement>('main *'))) { if (e.children.length) continue; const s = (e.textContent ?? '').trim(); if (!s || getComputedStyle(e).display === 'inline') continue; if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).textOverflow !== 'ellipsis') cut.push(s.slice(0, 40)); } return { scrollW: document.documentElement.scrollWidth, vw: innerWidth, cut: cut.slice(0, 6) }; });
    const ov = await textOverlaps(page).catch(() => []);
    say(`L3 ru 390 ${route}: sideways ${f.scrollW > f.vw + 1 ? 'YES ' + f.scrollW : 'no'}; cut ${JSON.stringify(f.cut)}; text over text ${ov.length} ${JSON.stringify(ov.slice(0, 4).map((o) => `${o.a} x ${o.b}`))}`); await shot(page, ti, `ru-${route.replace(/[^a-z]+/g, '-')}`);
    expect(true).toBe(true);
  } finally { await ctx.close().catch(() => undefined); }
});
