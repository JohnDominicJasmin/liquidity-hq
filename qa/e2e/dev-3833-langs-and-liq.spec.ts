/* ROW 3833 (PM, 2 Jan 2027): after 20270103b (the browser roles lost two tables) on the DEV site: (1) any page in the four languages (en, ko, zh, ru) shows no RAW LABEL KEY (an UPPER_CASE_WITH_UNDERSCORES token of three or more parts in the page text), signed out; (2) the Hyperliquid bands (the census feeds them): GET /api/hl-levels?coin=BTC&tf=1h answers ready: true with a non-empty bands list, polled for up to 4 minutes (the snapshot is in the server memory; the first minute after a restart is not judged). READ ONLY: GET pages only, nothing is written, nothing is signed in. Runs against E2E_BASE_URL (the dev site, behind the site gate). */
import { test, expect } from '@playwright/test';
test.skip(!process.env.E2E_BASE_URL, 'a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[DEV3833] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL);
const PAGES = ['/', '/dashboard', '/arena?coin=btc&tf=1h', '/markets', '/liq?coin=btc', '/news', '/alerts', '/calc', '/scanner', '/funding', '/correlation', '/learn', '/faq', '/about', '/help'];
const RAW = /\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+){2,}\b/g;
const problems: string[] = []; const table: string[] = [];
for (const lang of ['en', 'ko', 'zh', 'ru'] as const) test(`raw keys: ${lang}: ${PAGES.length} pages signed out`, async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: BASE(), viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
  await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: BASE() }]);
  try {
    for (const path of PAGES) {
      const page = await ctx.newPage();
      try {
        const r = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => null); const st = r?.status() ?? 0; await page.waitForTimeout(7000);
        const txt = await page.evaluate(() => document.body.innerText); const tokens = [...new Set(txt.match(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+){2,}\b/g) ?? [])];
        table.push(`${lang} ${path}: HTTP ${st}, ${txt.length} chars, raw keys ${tokens.length ? JSON.stringify(tokens.slice(0, 6)) : 'none'}`);
        if (st !== 200) problems.push(`${lang} ${path}: HTTP ${st}`); if (txt.length < 200) problems.push(`${lang} ${path}: almost no text (${txt.length} chars)`);
        if (tokens.length) problems.push(`${lang} ${path}: raw key(s) in the page: ${JSON.stringify(tokens.slice(0, 6))}`);
      } finally { await page.close().catch(() => undefined); }
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('Hyperliquid bands: /api/hl-levels for BTC 1h is ready and has bands (the census feeds them)', async ({ browser }) => {
  test.skip(!process.env.QA_HL_CENSUS, 'the dev site has 0 census rows (lhq_dev_hl_census), so nothing can be tracked there: the bands are proven by a read-only check of the live database, not by this cell; set QA_HL_CENSUS where the census is filled');
  const ctx = await browser.newContext({ baseURL: BASE(), viewport: { width: 1280, height: 900 } });
  try {
    const page = await ctx.newPage(); await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 60_000 });   // through the site gate like a visitor; the read is then a same-origin GET
    /* the server keeps the sweep's snapshot in memory: right after a restart it is not ready until the first sweep, so the first minute is never judged: poll every 20 s for up to 4 min */
    let last = ''; let ok = false; const t0 = Date.now();
    while (Date.now() - t0 < 240_000) {
      const r = await page.evaluate(async () => { try { const res = await fetch('/api/hl-levels?coin=BTC&tf=1h'); const j = await res.json().catch(() => null) as { ready?: boolean; bands?: unknown[] } | null; return { status: res.status, ready: j?.ready ?? null, bands: Array.isArray(j?.bands) ? j!.bands!.length : null }; } catch (e) { return { status: 0, ready: null, bands: null, err: String(e).slice(0, 60) }; } });
      last = JSON.stringify(r); if (r.status === 200 && r.ready === true && (r.bands ?? 0) > 0) { ok = true; break; } await page.waitForTimeout(20_000);
    }
    table.push(`hl-levels BTC 1h after ${Math.round((Date.now() - t0) / 1000)} s: ${last}`);
    if (!ok) problems.push(`hl-levels BTC 1h never gave ready:true with bands in 4 min (last: ${last})`);
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT 3833', async () => { say('TABLE:\n' + table.join('\n')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
