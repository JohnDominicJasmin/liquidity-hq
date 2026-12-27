/* #3656 pictures and numbers (PM, 27 Dec): the same fixtures on the build BEFORE (the released head) and AFTER (the PR head). Prints "[PIC3656] ..." lines; the pictures are attached to the report. Dark, 1280 and 390.
 *   MP     /liq options panel: a served BTC options chain whose pooled max pain (54,000) is not the nearest-expiry one (49,000); the line's text, with the date after the fix
 *   NEWS   /news with one source down (the page's own read answered {total: 13, failing: 1}): the status line's rect, its text, whether the sources text is cut, the top of the page
 *   COUNT  the chart's candle countdown with an axis price 11 to 24 px under the current price: the countdown's ground colour and alpha, the gap, the zoomed picture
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

/* ---------- NEWS ---------- */
const SOURCES = ['CoinDesk', 'The Block', 'Decrypt', 'Cointelegraph', 'Bloomberg', 'Reuters', 'CNBC', 'Bitcoin Magazine', 'Blockworks', 'Axios'];
const newsRows = () => Array.from({ length: 20 }, (_, i) => ({ dedup_key: `qa-3656-${i}`, headline: `${['Bitcoin ETF flows turn positive', 'Fed minutes show split on rate path', 'Exchange reserves fall to a multi-year low', 'Solana network upgrade goes live on mainnet', 'Stablecoin supply passes a new record high'][i % 5]} (${i + 1})`, source: SOURCES[i % SOURCES.length], published_at: new Date(Date.now() - (2 + i * 7) * 60_000).toISOString(), severity: i % 6 === 0 ? 'amber' : null, cat: i % 3 === 0 ? 'markets' : 'crypto', link: null, image: null }));
for (const w of [1280, 390] as const) for (const lang of w === 390 ? ['en', 'ru', 'ko', 'zh'] : ['en']) test(`NEWS ${w} ${lang}: the status line with one source down`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: 'dark' }); await ctx.addInitScript(INIT, lang);
  const page = await ctx.newPage();
  await page.route((u) => u.pathname === '/api/news/recent', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: newsRows(), readAt: new Date().toISOString(), stale: false }) }));
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(newsRows()) }));
  await page.route((u) => u.pathname === '/api/news/sources', async (r) => { await new Promise((res) => setTimeout(res, 600)); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: 13, failing: 1 }) }); });
  try {
    await page.goto('/news', { waitUntil: 'commit' }); await page.waitForTimeout(8_000);
    const m = await page.evaluate(() => { const line = document.querySelector('.news-status-line') as HTMLElement | null; const src = (document.querySelector('.news-status-sources') as HTMLElement | null) ?? ([...document.querySelectorAll('body *')].find((e) => e.children.length === 0 && (/(^|\D)13(\D|$)/.test((e.textContent || '').trim()) && /(^|\D)1(\D|$)/.test((e.textContent || '').trim())) && (e.textContent || '').length < 90) as HTMLElement | undefined) ?? null; const r = (e: HTMLElement | null) => (e ? { x: Math.round(e.getBoundingClientRect().x), y: Math.round(e.getBoundingClientRect().y), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) } : null); return { line: r(line), lineText: line ? (line.innerText || '').replace(/\s+/g, ' ').trim() : null, src: r(src), srcText: src ? (src.innerText || '').replace(/\s+/g, ' ').trim() : null, cut: src ? src.scrollWidth > src.clientWidth + 1 : null, sw: document.documentElement.scrollWidth, vw: window.innerWidth }; });
    say(`NEWS ${w} ${lang}: status line (own box) ${JSON.stringify(m.line)} text ${JSON.stringify(m.lineText)}; sources text ${JSON.stringify(m.srcText)} box ${JSON.stringify(m.src)}; cut by the ellipsis: ${m.cut}; page scrollWidth ${m.sw} of ${m.vw}`);
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: w < 500 ? 560 : 640 } }).catch(() => null); if (shot) await test.info().attach(`news-${w}-${lang}`, { body: shot, contentType: 'image/png' });
    expect(m.src, 'CONTROL: the sources-down text is on the page').not.toBeNull(); expect(m.sw, 'sideways scroll').toBeLessThanOrEqual(m.vw);
    if (!BEFORE && w === 390) { expect(m.line, 'the status texts have a line of their own').not.toBeNull(); expect(m.cut, 'the sources text is whole at 390').toBe(false); }
  } finally { await ctx.close().catch(() => {}); }
});

/* ---------- COUNT ---------- */
const TF = 900_000;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
function candles(end: number, lastClose: number, n = 300): C[] {
  let s = 77; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; const base = end - (n - 1) * TF; const out: C[] = []; let prev = 65_000;
  for (let i = 0; i < n; i++) { const target = i === n - 1 ? lastClose : 65_000 + 260 * Math.sin(i / 17) + (rnd() - 0.5) * 120; const o = prev; const c = target; out.push({ time: base + i * TF, open: o, high: Math.max(o, c) + rnd() * 25, low: Math.min(o, c) - rnd() * 25, close: c, volume: 100 + i }); prev = c; }
  return out;
}
const RECORDER = () => {
  try { const w = window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }; w.__lhqTexts = new Map(); const proto = CanvasRenderingContext2D.prototype; const orig = proto.fillText; const origClear = proto.clearRect; let cid = 0;
    const cidOf = (c: HTMLCanvasElement & { __cid?: number }) => { if (!c.__cid) c.__cid = ++cid; return c.__cid; };
    proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; if (cv.__cid) { const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const cx0 = (tr.a * x + tr.e) / dpr, cx1 = (tr.a * (x + wd) + tr.e) / dpr, cy0 = (tr.d * y + tr.f) / dpr, cy1 = (tr.d * (y + ht) + tr.f) / dpr; for (const [k, v] of [...w.__lhqTexts!.entries()]) if (k.startsWith(`${cv.__cid}|`) && v.x0 < cx1 && v.x1 > cx0 && v.y0 < cy1 && v.y1 > cy0) w.__lhqTexts!.delete(k); } } catch { /* never break the page */ } return origClear.call(this, x, y, wd, ht); } as typeof proto.clearRect;
    proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, ...rest: unknown[]) {
      try { if (typeof text === 'string' && text.length > 1) { const m = this.measureText(text); const asc = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : 9, desc = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : 2; const lft = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0, rgt = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width;
        const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const X = (v: number) => (tr.a * v + tr.e) / dpr, Y = (v: number) => (tr.d * v + tr.f) / dpr; const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; const rec = { text, x0: X(x - lft), x1: X(x + rgt), y0: Y(y - asc), y1: Y(y + desc) };
        w.__lhqTexts!.set(`${cidOf(cv)}|${text}|${Math.round(rec.x0)}|${Math.round(rec.y0)}`, rec); if (w.__lhqTexts!.size > 3000) w.__lhqTexts!.clear(); } } catch { /* never break the page */ }
      return (orig as (...a: unknown[]) => void).call(this, text, x, y, ...rest);
    } as typeof proto.fillText; } catch { /* no canvas */ }
};
const fmt = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
async function loadWith(browser: import('@playwright/test').Browser, w: number, lastClose: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark', context: { hasTouch: false, deviceScaleFactor: 2 } }); await ctx.addInitScript(INIT, 'en'); await ctx.addInitScript(RECORDER);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const end = Math.floor(Date.now() / TF) * TF; const rows = candles(end, lastClose);
  await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; if (!/BTC/i.test(sym) || !/^(15|15m)$/i.test(q.get('interval') ?? '')) return r.fallback();
    const e = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x.time <= e).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x.time), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.time, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.time + TF - 1, '0', 0, '0', '0', '0'])) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(11_000);
  return { ctx, page };
}
const measure = (page: Page, priceText: string) => page.evaluate((pt) => {
  const recs = [...((window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }).__lhqTexts?.values() ?? [])];
  const yc = (r: { y0: number; y1: number }) => (r.y0 + r.y1) / 2; const price = recs.find((r) => r.text === pt) ?? null;
  const ticks = recs.filter((r) => /^\d{2,3},\d{3}\.\d{2}$/.test(r.text) && r.text !== pt).map((r) => ({ v: Number(r.text.replace(/,/g, '')), y: yc(r), x1: r.x1 }));
  const cd = [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+\s?[hms](\s?\d+\s?[hms])*$/.test((d.textContent || '').trim()) && getComputedStyle(d).fontFamily.includes('mono')) as HTMLElement | undefined;
  const rc = cd?.getBoundingClientRect();
  return { priceY: price ? yc(price) : null, ticks, cd: cd && rc ? { text: (cd.textContent || '').trim(), x: rc.x, y: rc.y, w: rc.width, h: rc.height, bg: getComputedStyle(cd).backgroundColor } : null };
}, priceText);
const alphaOf = (c: string) => { const s = /\/\s*([\d.]+%?)\s*\)/.exec(c); if (s) return s[1].endsWith('%') ? Number(s[1].slice(0, -1)) / 100 : Number(s[1]); const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return /^color\(/.test(c) ? 1 : null; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length >= 4 ? Number(p[3]) : 1; };

for (const w of [1280, 390] as const) test(`COUNT ${w}: the candle countdown with an axis price 11 to 24 px under the current price`, async ({ browser }) => {
  /* the series' last close is moved until the nearest axis price under the price tag is about 17 px under it (at most 5 loads); the gap is read off the chart's own drawn texts */
  let c = 65_037.25; let done = false;
  for (let round = 1; round <= 5 && !done; round++) {
    const h = await loadWith(browser, w, c);
    try {
      const m = await measure(h.page, fmt(c)); const pY = m.priceY;
      const under = pY == null ? [] : m.ticks.filter((t) => t.y > pY).sort((a, b) => a.y - b.y);
      const g = pY != null && under[0] ? under[0].y - pY : null;
      say(`COUNT ${w} load ${round}: last close ${c}; price tag y ${pY == null ? 'not read' : pY.toFixed(1)}; axis prices under it at ${under.slice(0, 3).map((t) => (t.y - (pY as number)).toFixed(1)).join(', ') || 'none'} px; countdown ${JSON.stringify(m.cd)}`);
      expect(pY, 'CONTROL: the price tag was read').not.toBeNull(); expect(under.length, 'CONTROL: axis prices were read').toBeGreaterThan(0);
      if ((g as number) >= 13 && (g as number) <= 22 || round === 5) {
        done = true; const alpha = m.cd ? alphaOf(m.cd.bg) : null;
        say(`COUNT ${w}: RESULT axis price ${(g as number).toFixed(1)} px under the price tag; countdown ${m.cd ? `${m.cd.text} at x ${Math.round(m.cd.x)} y ${Math.round(m.cd.y)}, ${Math.round(m.cd.w)} x ${Math.round(m.cd.h)}` : 'NOT FOUND'}; countdown ground ${m.cd?.bg ?? '-'} (alpha ${alpha})`);
        const chart = await h.page.locator('[data-arena-part="chart"]').first().screenshot().catch(() => null); if (chart) await test.info().attach(`countdown-${w}`, { body: chart, contentType: 'image/png' });
        if (m.cd) { const clip = { x: Math.max(0, m.cd.x - 150), y: Math.max(0, m.cd.y - 60), width: Math.min(w, 300), height: 130 }; const zoom = await h.page.screenshot({ clip }).catch(() => null); if (zoom) await test.info().attach(`countdown-zoom-${w}`, { body: zoom, contentType: 'image/png' }); }
        expect(m.cd, 'CONTROL: the countdown is on the page').not.toBeNull(); expect((g as number) >= 11 && (g as number) <= 24, `an axis price is 11 to 24 px under the current price (seen ${(g as number).toFixed(1)})`).toBe(true);
        if (!BEFORE) expect(alpha, 'the countdown ground is opaque').toBe(1);
      } else {
        const below = under[0]; const ppu = (below.y - (pY as number)) / Math.max(0.5, c - below.v); c = Math.round((below.v + 17 / (ppu > 0.02 ? ppu : 0.2)) * 100) / 100;
      }
    } finally { await h.ctx.close().catch(() => {}); }
  }
});
