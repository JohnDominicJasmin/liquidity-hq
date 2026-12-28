/* #3656 pictures and numbers (PM, 27 Dec): the same fixtures on the build BEFORE (the released head) and AFTER (the PR head). Prints "[PIC3656] ..." lines; (the candle-countdown pixel cell is not part of this file: its tick pick could read the chart's low-price label as a tick; the /news status-line cells are not either: #3665 removes that line); the pictures are attached to the report. Dark, 1280 and 390.
 *   MP     /liq options panel: a served BTC options chain whose pooled max pain (54,000) is not the nearest-expiry one (49,000); the line's text, with the date after the fix
 * Fixture only (served candles, a served options chain, a served news list); AI fenced; nothing is written. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { serveShippedWords } from './_shippedLabels';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (s: string) => console.log(`[PIC3656] ${s}`);
const BEFORE = /before/i.test(process.env.GITHUB_REF_NAME ?? '');
const INIT = (lang: string) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); } catch { /* private */ } };

/* ---------- MP ---------- */
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const STRIKES: number[] = []; for (let k = 40_000; k <= 60_000; k += 1000) STRIKES.push(k);
const EXPIRIES = [{ days: 2, cC: 47_000, cP: 51_000, s: 1 }, { days: 9, cC: 50_000, cP: 50_000, s: 1.2 }, { days: 37, cC: 58_000, cP: 58_000, s: 3.5 }];
const oiOf = (e: { cC: number; cP: number; s: number }, k: number, t: 'C' | 'P') => Math.round(e.s * (50 + 400 * Math.exp(-(((k - (t === 'C' ? e.cC : e.cP)) / 3000) ** 2))));
function expiryCode(days: number) { const d = new Date(Date.now() + days * 86_400_000); return `${d.getUTCDate()}${MON[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}`; }
function chain() { const out: Array<{ instrument_name: string; open_interest: number; mark_iv: number; underlying_price: number }> = []; for (const e of EXPIRIES) for (const k of STRIKES) for (const t of ['C', 'P'] as const) out.push({ instrument_name: `BTC-${expiryCode(e.days)}-${k}-${t}`, open_interest: oiOf(e, k, t), mark_iv: 55, underlying_price: 49_000 }); return out; }
function maxPainOf(es: typeof EXPIRIES) { const calls: Record<number, number> = {}; const puts: Record<number, number> = {}; for (const e of es) for (const k of STRIKES) { calls[k] = (calls[k] ?? 0) + oiOf(e, k, 'C'); puts[k] = (puts[k] ?? 0) + oiOf(e, k, 'P'); } let best = 0; let min = Infinity; for (const t of STRIKES) { let p = 0; for (const k of STRIKES) p += calls[k] * Math.max(0, t - k) + puts[k] * Math.max(0, k - t); if (p < min) { min = p; best = t; } } return best; }

for (const w of [1280, 390] as const) test(`MP ${w}: the /liq options panel's max pain line`, async ({ browser }) => {
  const pooled = maxPainOf(EXPIRIES); const nearest = maxPainOf([EXPIRIES[0]]); say(`MP fixture: pooled max pain ${pooled.toLocaleString('en-US')}, nearest expiry (${expiryCode(EXPIRIES[0].days)}) ${nearest.toLocaleString('en-US')}`);
  expect(pooled, 'CONTROL: the fixture tells the two answers apart').not.toBe(nearest);
  for (const lang of w === 1280 ? ['en', 'ru'] : ['en', 'ru', 'ko', 'zh']) {
    /* a signed-in account carries its own saved language, so the other languages are read signed out (the page takes the language from the browser) */
    const ctx = lang === 'en' ? await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark' }) : await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: 'dark' }); await ctx.addInitScript(INIT, lang);
    const page = await ctx.newPage(); await installPaidAiFence(page); if (lang !== 'en') await serveShippedWords(page, lang);
    await page.route((u) => u.pathname === '/api/proxy' && u.searchParams.get('type') === 'deribit-book', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: chain() }) }));
    try {
      if (lang === 'en') await gotoSignedIn(page, '/liq'); else await page.goto('/liq', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(12_000);
      const meta = page.locator('.gex-meta').first(); const there = await meta.count();
      const text = there ? ((await meta.innerText()).replace(/\s+/g, ' ').trim()) : '(no max pain line on the page)';
      say(`MP ${w} ${lang}: line = ${JSON.stringify(text)}`);
      if (there && (lang === 'en' || lang === 'ru')) { await meta.scrollIntoViewIfNeeded(); await page.waitForTimeout(500); const b = await meta.boundingBox(); if (b) { const shot = await page.screenshot({ clip: { x: 0, y: Math.max(0, b.y - 170), width: w, height: 360 } }).catch(() => null); if (shot) await test.info().attach(`maxpain-${w}-${lang}`, { body: shot, contentType: 'image/png' }); } }
      if (lang === 'en' && w === 390) { const ar = await page.request.get('/api/labels?locale=ar').then((r) => r.json()).catch(() => ({})) as Record<string, string>; say(`MP labels table, ar: GEX_TABLE_MAX_PAIN_LABEL_EXPIRY = ${JSON.stringify(ar.GEX_TABLE_MAX_PAIN_LABEL_EXPIRY ?? '(no row)')}; NEWS_SOURCES_DOWN = ${JSON.stringify(ar.NEWS_SOURCES_DOWN ?? '(no row)')}`); }
      if (lang === 'en') { expect(there, 'CONTROL: the options panel drew a max pain line').toBeGreaterThan(0); const want = (BEFORE ? pooled : nearest).toLocaleString('en-US'); expect(text, `the line carries ${want}`).toContain(want); if (!BEFORE) expect(text, 'the line names a date').toMatch(/\d{1,2}\s+\w{3}|\w{3}\s+\d{1,2}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}/); }
    } finally { await ctx.close().catch(() => {}); }
  }
});
