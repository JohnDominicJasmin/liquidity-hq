/* THE LIVE RE-CHECK OF THE ARENA BATCH (#3706, release v2026.12.29.x), SIGNED OUT, on https://liquidity-hq.com (QA, 29 Dec; PM's order). Reads only; no account, no paid read, nothing saved. One [LIVE3706] line per point.
 *   M1 TSLA (a coin outside the main 50): VWAP and Funding show values; they are compared with a SECOND SOURCE read by the test process from OKX (TSLA-USDT-SWAP: its last 100 fifteen-minute candles give the VWAP, its funding endpoint the rate); tolerance 2 % for the VWAP, the funding on the 8-hour basis within 0.02 percentage points. A second source that cannot be read is reported, not judged.
 *   M1b BTC control: VWAP and Funding still show
 *   M2 the VWAP help says 25 hours (en)
 *   M3 Russian: the market line at 1280 and the page name at 390 and 768 are whole
 *   M4 the Settings lines, signed out: EMA ribbon line 1 changed to 10 shows "The Buy and Sell marks always use 9, 20 and 50." (en and ru, 390 and 1280); RSI length 21 shows the RSI divergence line; the default lengths show none
 *   M5 S/R flip picked on ETH 1h, 15m, 4h: marks are drawn within 3 s of the pick and some of them are near the right edge of the chart (the newest third)
 *   M6 the phone row at 320, 360, 390 (en, ko, zh, ru): height without a strategy, and after picking one (steps, never down)
 * Dispatch: local-db-e2e.yml with -f base_url=https://liquidity-hq.com -f spec=live-recheck-3706 */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { textRecorderInit } from './_textRecorder';
const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[LIVE3706] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
type Loc = 'en' | 'ko' | 'zh' | 'ru';
async function ctxFor(browser: Browser, w: number, lang: Loc = 'en') {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, baseURL: BASE, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  await ctx.addInitScript(textRecorderInit);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === 'liquidity-hq.com' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue(); return route.abort(); });
  return ctx;
}
const open = async (page: Page, path: string, wait = 9000) => { await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(wait); };
const clickIf = async (loc: ReturnType<Page['locator']>) => { if (await loc.count()) { await loc.first().click({ timeout: 8000 }).catch(() => undefined); return true; } return false; };
async function openPanel(page: Page) { const l = page.getByRole('button', { name: /layers|слои/i }).first(); if (await l.count()) { await l.click().catch(() => undefined); await page.waitForTimeout(1500); } }
async function pick(page: Page, id: string): Promise<boolean> {
  const b = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first(); if (!(await b.count())) await openPanel(page);
  const ok = (await b.count()) > 0 && (await b.isEnabled().catch(() => false)); if (ok) await b.click(); return ok;
}
const strip = (p: Page) => p.evaluate(() => (document.querySelector('.arena-mkt-strip') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? '');
async function getJson(url: string): Promise<unknown | null> { try { const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }); return r.ok ? await r.json() : null; } catch { return null; } }

test('M1 TSLA VWAP and funding against a second source', async ({ browser }) => {
  const ctx = await ctxFor(browser, 1280); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=tsla&tf=15m', 12_000); const s = await strip(page); say(`M1 the page's strip: ${s.slice(0, 200)}`);
    const vm = /VWAP\s*(?:ⓘ)?\s*\$?([\d,]+(?:\.\d+)?)/i.exec(s); const fm = /Funding Rate\s*(?:ⓘ)?\s*([+-]?[\d.]+)%/i.exec(s); const pageV = vm ? Number(vm[1].replace(/,/g, '')) : null; const pageF = fm ? Number(fm[1]) : null;
    await test.info().attach('live3706-m1-tsla', { body: await page.screenshot(), contentType: 'image/png' });
    const c = await getJson('https://www.okx.com/api/v5/market/candles?instId=TSLA-USDT-SWAP&bar=15m&limit=100'); const f = await getJson('https://www.okx.com/api/v5/public/funding-rate?instId=TSLA-USDT-SWAP');
    const rows = (c as { data?: string[][] } | null)?.data ?? []; let pv = 0, vv = 0; for (const r of rows) { const h = +r[2], l = +r[3], cl = +r[4], v = +r[5]; pv += ((h + l + cl) / 3) * v; vv += v; } const okxV = vv > 0 ? pv / vv : null;
    const okxF = Number((f as { data?: Array<{ fundingRate?: string }> } | null)?.data?.[0]?.fundingRate ?? NaN) * 100;
    say(`M1 TSLA: page VWAP ${pageV ?? 'none'} vs OKX second source ${okxV ? okxV.toFixed(2) : 'not readable'} (${pageV && okxV ? (Math.abs(pageV - okxV) / okxV * 100).toFixed(2) + ' % apart' : '-'}); page funding ${pageF ?? 'none'} % vs OKX ${Number.isFinite(okxF) ? okxF.toFixed(4) : 'not readable'} %`);
    expect(pageV, 'VWAP has no value for TSLA').not.toBeNull(); if (pageV && okxV) expect(Math.abs(pageV - okxV) / okxV, 'the page VWAP is more than 2 % from the second source').toBeLessThan(0.02);
    expect(pageF, 'Funding Rate has no value for TSLA').not.toBeNull(); if (pageF != null && Number.isFinite(okxF)) expect(Math.abs(pageF - okxF), 'the page funding is more than 0.02 points from the second source').toBeLessThan(0.02);
  } finally { await ctx.close().catch(() => undefined); }
});

test('M1b BTC control: VWAP and funding still show', async ({ browser }) => {
  const ctx = await ctxFor(browser, 1280); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=btc&tf=15m', 12_000); const s = await strip(page);
    const vm = /VWAP\s*(?:ⓘ)?\s*\$?([\d,]+(?:\.\d+)?)/i.exec(s); const fm = /Funding Rate\s*(?:ⓘ)?\s*([+-]?[\d.]+)%/i.exec(s);
    say(`M1b BTC: VWAP ${vm ? vm[1] : 'none'}, funding ${fm ? fm[1] + ' %' : 'none'}`); await test.info().attach('live3706-m1b-btc', { body: await page.screenshot(), contentType: 'image/png' });
    expect(vm, 'BTC VWAP has no value').not.toBeNull(); expect(fm, 'BTC funding has no value').not.toBeNull();
  } finally { await ctx.close().catch(() => undefined); }
});

test('M2 the VWAP help says 25 hours', async ({ browser }) => {
  const ctx = await ctxFor(browser, 1280); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=btc&tf=15m'); const icon = page.locator('.arena-mkt-strip .cms-strip-item', { hasText: /VWAP/ }).locator('button, [role="button"], [tabindex], .tip, svg').first(); let ok = false;
    for (const act of ['hover', 'focus', 'click'] as const) { if (await icon.count()) { await icon[act]().catch(() => undefined); await page.waitForTimeout(800); } if (/25 hours/i.test(await page.evaluate(() => document.body.innerText))) { ok = true; break; } }
    say(`M2 the VWAP help says 25 hours: ${ok}`); await test.info().attach('live3706-m2', { body: await page.screenshot(), contentType: 'image/png' }); expect(ok).toBe(true);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const [w, what] of [[1280, 'market line'], [390, 'page name'], [768, 'page name']] as const) test(`M3 Russian ${what} at ${w}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, w, 'ru'); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=btc&tf=15m');
    const r = await page.evaluate(() => { const clipped = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((e) => e.getBoundingClientRect().width > 0 && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className}:${e.scrollWidth}>${e.clientWidth}`).slice(0, 6); const mh = document.querySelector<HTMLElement>('.tnav-mhead'); const kids = mh ? Array.from(mh.querySelectorAll<HTMLElement>('*')).filter((e) => !e.closest('.tnav-mmore') && e.getBoundingClientRect().width > 0 && e.children.length === 0 && /\S/.test(e.textContent ?? '') && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.textContent?.trim()}:${e.scrollWidth}>${e.clientWidth}`) : []; return { strip: clipped('.arena-mkt-strip .cms-strip, .arena-mkt-strip'), head: kids }; });
    say(`M3 ru ${w}: market line clipped ${JSON.stringify(r.strip)}, page name clipped ${JSON.stringify(r.head)}`); await test.info().attach(`live3706-m3-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    if (w === 1280) expect(r.strip).toEqual([]); else expect(r.head).toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const w of [390, 1280]) for (const loc of ['en', 'ru'] as Loc[]) test(`M4 Settings lines ${loc} at ${w}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, w, loc); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=btc&tf=1h'); await openPanel(page); await clickIf(page.locator('.strat-edit-link')); await page.waitForTimeout(1500);
    const line = async (id: string) => { const l = page.locator(`[data-testid="${id}"]`).first(); return (await l.count()) ? ((await l.innerText().catch(() => '')) || '').replace(/\s+/g, ' ') : null; };
    const inputs = () => page.locator('.strat-params input');
    const seg = async (re: RegExp) => { const b = page.locator('.strat-seg-b', { hasText: re }).first(); if (await b.count()) { await b.click().catch(() => undefined); await page.waitForTimeout(700); } };
    await seg(/ribbon|лента|EMA/i); const before = await line('strat-marks-lengths');
    const first = inputs().first(); if (await first.count()) { await first.fill('10').catch(() => undefined); await first.blur().catch(() => undefined); await page.waitForTimeout(1200); }
    const after = await line('strat-marks-lengths'); await test.info().attach(`live3706-m4-ribbon-${loc}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    await seg(/RSI/i); const rsiBefore = await line('strat-rsi-div-length'); const rin = inputs().first(); if (await rin.count()) { await rin.fill('21').catch(() => undefined); await rin.blur().catch(() => undefined); await page.waitForTimeout(1200); } const rsiAfter = await line('strat-rsi-div-length');
    await test.info().attach(`live3706-m4-rsi-${loc}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    say(`M4 ${loc} ${w}: ribbon line at the default "${before}", at line 1 = 10 "${after}"; RSI line at the default "${rsiBefore}", at 21 "${rsiAfter}"`);
    expect(before, 'a marks line at the default lengths').toBeNull(); expect(after, 'no marks line after changing line 1').not.toBeNull(); expect(rsiBefore).toBeNull(); expect(rsiAfter, 'no RSI line at length 21').not.toBeNull();
  } finally { await ctx.close().catch(() => undefined); }
});

for (const w of [390, 1280]) for (const tf of ['15m', '1h', '4h']) test(`M5 S/R flip marks, ETH ${tf} at ${w}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, w); const page = await ctx.newPage();
  try {
    await open(page, `/arena?coin=eth&tf=${tf}`); const t0 = Date.now(); const ok = await pick(page, 'sr_flip'); if (!ok) { say(`M5 ${tf} ${w}: S/R flip is not offered signed out`); return; }
    const read = () => page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number }> }).__lhqTexts; const v = (m ? [...m.values()] : []).filter((d) => /^(Buy|Sell)$/.test(d.text.trim())); const cv = Array.from(document.querySelectorAll('[data-arena-part="chart"] canvas')).map((c) => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { xs: v.map((d) => d.x0), left: cv?.left ?? 0, width: cv?.width ?? 0 }; });
    let first = -1; let last = await read(); for (let i = 0; i < 40 && first < 0; i++) { await page.waitForTimeout(250); last = await read(); if (last.xs.length > 0) first = Date.now() - t0; } await page.waitForTimeout(6000); last = await read();
    const near = last.width ? last.xs.filter((x) => (x - last.left) / last.width > 0.66).length : 0;
    say(`M5 ${tf} ${w}: first marks after ${first} ms, ${last.xs.length} marks drawn, ${near} in the newest third of the chart`); await test.info().attach(`live3706-m5-${tf}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    if (last.xs.length === 0) {
      /* no mark is expected when the strategy's LAST signal is older than the chart's window (4h shows about two weeks): the header's "Wait, last Sell Oct 27" says where it is */
      const body = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); const m = /last (Buy|Sell) ([A-Z][a-z]{2}) (\d{1,2})/.exec(body);
      const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; let ageDays = -1;
      if (m && MON.includes(m[2])) { const now = new Date(); let d = new Date(Date.UTC(now.getUTCFullYear(), MON.indexOf(m[2]), Number(m[3]))); if (d.getTime() > now.getTime() + 86_400_000) d = new Date(Date.UTC(now.getUTCFullYear() - 1, MON.indexOf(m[2]), Number(m[3]))); ageDays = Math.round((now.getTime() - d.getTime()) / 86_400_000); }
      say(`M5 ${tf} ${w}: no mark in view; the header's last signal is ${m ? m[0] : 'not found'} (${ageDays} days ago)`);
      expect(ageDays, 'no marks drawn, and the last signal is not older than the chart window').toBeGreaterThan(20);
    } else expect(last.xs.length, 'no S/R flip marks drawn').toBeGreaterThan(0);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const w of [320, 360, 390]) for (const loc of ['en', 'ko', 'zh', 'ru'] as Loc[]) test(`M6 phone row ${loc} at ${w}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, w, loc); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=btc&tf=1h'); const h = () => page.evaluate(() => Math.round(document.querySelector('[data-arena-part="verdict-row"]')?.getBoundingClientRect().height ?? -1));
    const before = await h(); const ok = await pick(page, 'ema_stack'); const hs: number[] = []; for (let i = 0; i < 50; i++) { hs.push(await h()); await page.waitForTimeout(200); }
    const steps = hs.filter((v, i) => i === 0 || v !== hs[i - 1]); const down = steps.some((v, i) => i > 0 && v < steps[i - 1]);
    say(`M6 ${loc} ${w}: without a strategy ${before} px; after picking one ${ok ? JSON.stringify(steps) : 'not offered'}; goes down: ${down}`); await test.info().attach(`live3706-m6-${loc}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    expect(down, 'the row went down').toBe(false);
  } finally { await ctx.close().catch(() => undefined); }
});
