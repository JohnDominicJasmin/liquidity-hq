/* THE LIVE RE-CHECK OF THE CORRELATION PAGE (#3688) AND THE OPEN-TRACKER BOXES (#3707), SIGNED OUT, on https://liquidity-hq.com (QA, 29 Dec; PM's order). Reads only; no account, nothing saved, no paid call.
 *   The Correlation page has no plan check in its code (components/CorrelationCoinView.tsx has no useAuth), so signed out and Free see the same page; Free is therefore the same cells.
 *   C  /correlation at 390, 768, 1280 in en, ko, zh, ru, in five states: LIVE (the page's own real prices, nothing stubbed), LOADING (the first 24 price reads answer, the rest never do), FAILED (every read 503),
 *      FEW (four coins have prices), MISSING (the chosen coin, BTC, has none). The stubs are in the browser only (route on /api/market/klines); nothing is written anywhere.
 *      Per cell: no sideways scroll, no text cut, none outside the screen, none over another; no raw label key on the page; the state's own words (read from the LIVE /api/labels, not from this repo) are on the page,
 *      once; in ko / zh / ru those words differ from the English ones (control) and the page shows the script of that language; LIVE: the grid and the Closest pairs box are there and no pair in the box is at or below zero.
 *   A  /arena at 320 in en, ko, zh, ru: the header row (.arena-head) with no strategy and after picking one: nothing cut, nothing over another, nothing outside, no sideways scroll, and the verdict row's height never goes down.
 * Dispatch: local-db-e2e.yml with -f base_url=https://liquidity-hq.com -f spec=live-recheck-corr-3688 */
import { test, expect, type Page, type Browser, type BrowserContext } from '@playwright/test';
import { installCorrelationPrices, type State } from './_corr3688';
const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[LIVECORR] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
type Loc = 'en' | 'ko' | 'zh' | 'ru';
const LOCS: Loc[] = ['en', 'ko', 'zh', 'ru'];
const SCRIPT: Record<Loc, RegExp> = { en: /[A-Za-z]/, ko: /[가-힯]/, zh: /[一-鿿]/, ru: /[Ѐ-ӿ]/ };
async function ctxFor(browser: Browser, w: number, lang: Loc): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : w < 1000 ? 1024 : 900 }, baseURL: BASE, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === 'liquidity-hq.com' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue(); return route.abort(); });
  return ctx;
}
async function labelsOf(ctx: BrowserContext, loc: string): Promise<Record<string, string> | null> {
  try { const r = await ctx.request.get(`/api/labels?locale=${loc}`); if (!r.ok()) return null; const j = (await r.json()) as Record<string, unknown>; return ((j.labels && typeof j.labels === 'object' ? j.labels : j) as Record<string, string>); } catch { return null; }
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** a label text with {n} {m} {coin} in it, as a pattern: the fixed parts as they are, each value as anything short */
const tpl = (v: string) => new RegExp(v.split(/\{[a-zA-Z]+\}/).map((p) => esc(p.trim()).replace(/\s+/g, '\\s*')).join('.{1,40}?'));
const flat = (s: string) => s.replace(/\s+/g, ' ');

/** the layout facts of one page: sideways scroll, text cut, text outside the screen (not inside a scroller made for it), text over other text */
const layout = (p: Page, scope: string) => p.evaluate((sel) => {
  const root = document.querySelector<HTMLElement>(sel) ?? document.body; const vw = window.innerWidth;
  const inScroller = (e: Element) => { for (let a: Element | null = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if ((o === 'auto' || o === 'scroll') && a.scrollWidth > a.clientWidth + 1) return true; } return false; };
  const leaves = Array.from(root.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width >= 4 && e.getBoundingClientRect().height >= 4 && !e.closest('canvas, svg, script, style, footer, nav, [class*="sr-only"], details:not([open]) > :not(summary)'));
  const R = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; };
  const rec = leaves.map((e) => ({ k: e.className.toString().slice(0, 20), x: (e.textContent ?? '').trim().slice(0, 36), ...R(e), cut: e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline', cutInfo: `${e.tagName.toLowerCase()}.${e.className.toString().slice(0, 30)} "${(e.textContent ?? '').trim().slice(0, 20)}" scroll ${e.scrollWidth} client ${e.clientWidth} box ${Math.round(e.getBoundingClientRect().width)}`, sc: inScroller(e), multi: e.getClientRects().length > 1 }));
  const cut = rec.filter((l) => l.cut).map((l) => `${l.k}|${l.x}|${l.cutInfo}`); const outside = rec.filter((l) => !l.sc && (l.l + l.w > vw + 1 || l.l < -1)).map((l) => `${l.k}|${l.x}`);
  const over: string[] = []; for (let i = 0; i < rec.length; i++) for (let j = i + 1; j < rec.length; j++) { const a = rec[i], b = rec[j]; if (a.multi || b.multi) continue; const ox = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), oy = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t); if (ox > 2 && oy > 2) over.push(`${a.x} x ${b.x}`); }
  return { vw, sideways: document.documentElement.scrollWidth > vw + 1, leaves: rec.length, cut: cut.slice(0, 5), outside: outside.slice(0, 5), over: over.slice(0, 5) };
}, scope);

const STATES: Array<'live' | State> = ['live', 'loading', 'failed', 'few', 'missing'];
for (const w of [390, 768, 1280]) for (const loc of LOCS) for (const state of STATES) test(`C ${state} ${loc} ${w}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, w, loc); const page = await ctx.newPage();
  try {
    const L = await labelsOf(ctx, loc); const E = loc === 'en' ? L : await labelsOf(ctx, 'en');
    expect(L, 'CONTROL: /api/labels answered').not.toBeNull();
    if (state !== 'live') await installCorrelationPrices(page, state, 'walk');
    await page.goto('/correlation', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(state === 'loading' ? 3500 : state === 'live' ? 16_000 : 9000);
    const main = flat(await page.evaluate(() => document.querySelector('main')?.innerText ?? document.body.innerText)); const lay = await layout(page, 'main');
    const states = await page.evaluate(() => ({ status: document.querySelectorAll('main [role="status"]').length, statusTexts: Array.from(document.querySelectorAll('main [role="status"]')).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()), alert: document.querySelectorAll('main [role="alert"]').length, alertBtn: document.querySelectorAll('main [role="alert"] button').length, canvas: document.querySelectorAll('canvas').length, canvasW: Math.round(document.querySelector('canvas')?.getBoundingClientRect().width ?? 0), pairsText: Array.from(document.querySelectorAll('details')).filter((d) => /Closest|가장 가까운|最相近|最接近|Ближайш|Самые/i.test(d.querySelector('summary')?.textContent ?? '')).map((d) => d.textContent ?? '').join(' ') }));
    const raw = main.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){1,}\b/g) ?? [];
    await test.info().attach(`livecorr-${state}-${loc}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    if (state === 'live' && states.canvas) { await page.locator('canvas').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(500); await test.info().attach(`livecorr-${state}-${loc}-${w}-grid`, { body: await page.screenshot(), contentType: 'image/png' }); }
    const word = (key: string) => (L && L[key] ? tpl(L[key]) : null);
    const hits = (key: string) => { const r = word(key); return r ? (main.match(new RegExp(r.source, 'g')) ?? []).length : -1; };
    const vals = [...states.pairsText.matchAll(/[−-]?\d\.\d\d\b/g)].map((m) => Number(m[0].replace('−', '-')));
    say(`${state} ${loc} ${w}: layout ${JSON.stringify(lay)}; status ${states.status}, alert ${states.alert}/${states.alertBtn}, canvas ${states.canvas} (${states.canvasW} px), pairs ${vals.length} values, raw keys ${JSON.stringify(raw.slice(0, 3))}; words: loading ${hits('CORR_LOADING')}, failed ${hits('CORRELATION_LOAD_FAILED')}, few ${hits('CORR_FEW_BODY')}, missing ${hits('CORR_MISSING_BODY')}`);
    expect(lay.sideways, 'the page scrolls sideways').toBe(false); expect(lay.cut, 'text is cut').toEqual([]); expect(lay.outside, 'text is outside the screen').toEqual([]); expect(lay.over, 'text sits over other text').toEqual([]); expect(raw, 'a raw label key is on the page').toEqual([]);
    if (loc !== 'en') { expect(L!.CORR_FEW_BODY, 'CONTROL: the live label differs from the English one').not.toBe(E?.CORR_FEW_BODY); expect(SCRIPT[loc].test(main), `no ${loc} script on the page`).toBe(true); }
    if (state === 'loading') { expect(states.statusTexts.some((x) => { const r = word('CORR_LOADING'); return !!r && r.test(x); }), `no status line carries the loading words: ${JSON.stringify(states.statusTexts)}`).toBe(true); expect(hits('CORR_LOADING'), 'the loading words appear once').toBe(1); }
    if (state === 'failed') { expect(hits('CORRELATION_LOAD_FAILED'), 'the could-not-load words appear once').toBe(1); expect(states.alertBtn, 'a try-again button in the alert').toBeGreaterThan(0); }
    if (state === 'few') { expect(hits('CORR_FEW_BODY'), 'the too-few-coins words appear once').toBe(1); if (w === 1280) expect(states.canvasW, 'the grid is at most 64 + 28 x 4 px wide').toBeLessThanOrEqual(64 + 28 * 4 + 0.5); }
    if (state === 'missing') { expect(hits('CORR_MISSING_BODY'), 'the coin-missing words appear once').toBe(1); }
    if (state === 'live') { expect(states.canvas, 'the grid is on the page').toBeGreaterThan(0); expect(vals.length, 'CONTROL: the Closest pairs box has numbers').toBeGreaterThan(0); expect(vals.filter((v) => !(v > 0)), 'a pair at or below zero is listed').toEqual([]); expect(hits('CORR_LOADING') + hits('CORRELATION_LOAD_FAILED'), 'a loading or failed line stays on a settled page').toBe(0); }
  } finally { await ctx.close().catch(() => undefined); }
});

const headFacts = (p: Page) => p.evaluate(() => {
  const head = document.querySelector<HTMLElement>('.arena-head'); const vw = window.innerWidth; if (!head) return null;
  const R = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; };
  const leaves = Array.from(head.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && e.getBoundingClientRect().width >= 4 && e.getBoundingClientRect().height >= 4 && getComputedStyle(e).visibility !== 'hidden').map((e) => ({ k: e.className.toString().slice(0, 24), x: (e.textContent ?? '').trim().slice(0, 40), ...R(e), cut: e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' }));
  const over: string[] = []; for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) { const a = leaves[i], b = leaves[j]; const ox = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), oy = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t); if (ox > 2 && oy > 2) over.push(`${a.k}|${a.x} x ${b.k}|${b.x}`); }
  const row = document.querySelector('[data-arena-part="verdict-row"]');
  return { head: R(head), rowH: row ? Math.round(row.getBoundingClientRect().height) : -1, cut: leaves.filter((l) => l.cut).map((l) => `${l.k}|${l.x}`).slice(0, 5), outside: leaves.filter((l) => l.l + l.w > vw + 1 || l.l < -1).map((l) => `${l.k}|${l.x}`).slice(0, 5), over: over.slice(0, 5), sideways: document.documentElement.scrollWidth > vw + 1, leaves: leaves.length };
});
async function pickEmaStack(page: Page): Promise<boolean> {
  const sel = '[data-arena-part="strategy-picker"] [data-arena-strategy="ema_stack"]'; let b = page.locator(sel).first();
  if (!(await b.count())) { const l = page.getByRole('button', { name: /layers|слои|레이어|图层|圖層/i }).first(); if (await l.count()) { await l.click().catch(() => undefined); await page.waitForTimeout(1500); } b = page.locator(sel).first(); }
  const ok = (await b.count()) > 0 && (await b.isEnabled().catch(() => false)); if (ok) await b.click(); return ok;
}
for (const loc of LOCS) test(`A arena header row at 320 ${loc}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, 320, loc); const page = await ctx.newPage();
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(10_000);
    const A = await headFacts(page); await test.info().attach(`livecorr-arena320-${loc}-nostrategy`, { body: await page.screenshot(), contentType: 'image/png' });
    const ok = await pickEmaStack(page); const hs: number[] = []; for (let i = 0; i < 40; i++) { hs.push((await headFacts(page))?.rowH ?? -1); await page.waitForTimeout(200); }
    const B = await headFacts(page); await page.evaluate(() => window.scrollTo(0, 0)); await test.info().attach(`livecorr-arena320-${loc}-strategy`, { body: await page.screenshot(), contentType: 'image/png' });
    const steps = hs.filter((v, i) => i === 0 || v !== hs[i - 1]); const down = steps.some((v, i) => i > 0 && v < steps[i - 1]);
    say(`arena 320 ${loc}: no strategy ${JSON.stringify(A && { rowH: A.rowH, cut: A.cut, outside: A.outside, over: A.over, sideways: A.sideways, leaves: A.leaves })}; strategy ${ok ? 'picked' : 'not offered'}: row heights ${JSON.stringify(steps)}, ${JSON.stringify(B && { cut: B.cut, outside: B.outside, over: B.over, sideways: B.sideways })}; goes down: ${down}`);
    expect(A, 'CONTROL: the Arena header is on the page').not.toBeNull(); expect(A!.leaves, 'CONTROL: the header has text').toBeGreaterThan(2);
    for (const [nm, f] of [['no strategy', A], ['strategy', B]] as const) if (f) { expect(f.sideways, `${nm}: the page scrolls sideways`).toBe(false); expect(f.cut, `${nm}: text is cut`).toEqual([]); expect(f.outside, `${nm}: text is outside the screen`).toEqual([]); expect(f.over, `${nm}: text sits over other text`).toEqual([]); }
    expect(down, 'the verdict row went down').toBe(false);
  } finally { await ctx.close().catch(() => undefined); }
});
