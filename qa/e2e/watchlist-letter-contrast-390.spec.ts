/* ROW 390 (owner, 2 Jan 2027, live): in the Dashboard watchlist the setup letter F is drawn in the background colour (BTC, ETH, SOL, XRP, BNB in his picture, since 8 December). THE CELL measures THE LETTERS THE APP DRAWS ITSELF (PM, 2 Jan: a copy of the recipe in the test would measure the old recipe, not the app):
 *   K  the measure proves itself once on known pairs: black on white = 21, #767676 on white = 4.54 (the canonical AA boundary), a text at opacity 0.1 on white is under 1.5
 *   L  six coins of the list are given market reads (through the market provider's own setStore, found from the page's React tree) that the product's OWN rule (lib/marketStore.ts computeCoinHealth, searched here over many inputs) grades A, B, C, D, F and "-" (a partial read); the app then draws its six letters. Each letter's ink against the row's REAL ground (the badge's own background where the page still paints one, else the row's, stacked over the page) must be at least 4.5, with the row normal AND selected (each of the six rows is selected in turn), in the dark and the light theme.
 *   R  the letters that really stand in the list (whatever grades the page has at that moment), same measure; this part finds F on live today.
 * Signed out, 1280, nothing is written (the store is the page's own memory). The table prints every value so "red for F and for nothing else" is read, not claimed. This cell proves no unit test (it opens the deployed page only). */
import { test, expect, type Page } from '@playwright/test';
import { measureElement, sweepPage } from './_contrast';
import { computeCoinHealth } from '../../lib/marketStore';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 300_000, mode: 'serial' });
const say = (s: string) => console.log(`[LETTERS] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const table: string[] = []; const problems: string[] = [];
type Coin = Record<string, unknown>;
/** reads that the product's own rule grades A, B, C, D, F and "-": found by searching inputs with computeCoinHealth itself */
function findReads(): { reads: Record<string, Coin>; missing: string[] } {
  const found: Record<string, Coin> = {}; const want = ['A', 'B', 'C', 'D', 'F', '-'];
  for (const rsi14 of [null, 50, 62, 68, 72, 25]) for (const oiTrend of [null, 'weak_up', 'strong_up', 'weak_down', 'strong_down']) for (const cvdDivergence of [null, 'bullish', 'bearish']) for (const fundingRate of [0.0001, 0.0008, -0.0008, 0.003, -0.003]) for (const longRatio of [0.5, 0.7, 0.3]) for (const takerBuyRatio of [0.5, 0.7, 0.3]) for (const oi of [null, 1e6]) for (const cvd of [null, 1e5]) {
    const c: Coin = { price: 100, change: 1, rsi14, oiTrend, cvdDivergence, fundingRate, longRatio, shortRatio: 1 - longRatio, takerBuyRatio, oi, cvd };
    const h = computeCoinHealth(c as never); const k = !h.hasData ? null : h.partial ? '-' : h.grade; if (k && want.includes(k) && !found[k]) found[k] = c;
  }
  return { reads: found, missing: want.filter((w) => !found[w]) };
}
async function open(page: Page, theme: 'dark' | 'light', width = 1280) { void width;
  await page.addInitScript({ content: `window.__measure = ${measureElement.toString()}; window.__sweep = ${sweepPage.toString()};` });
  await page.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq-design-mode', 'terminal'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }, theme);
  const r = await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 60_000 }); if ((r?.status() ?? 0) !== 200) throw new Error(`the page did not open (HTTP ${r?.status()})`);
  await page.locator('[data-testid="csb2-coin-list"] .csb2-card').first().waitFor({ state: 'attached', timeout: 40_000 }).catch(() => { throw new Error('the page did not open (HTTP 200 but no watchlist row after 40 s)'); }); await page.waitForTimeout(6000);
}
test('K. the measure proves itself on known pairs', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: BASE() }); const page = await ctx.newPage();
  try {
    await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.addScriptTag({ content: `window.__measure = ${measureElement.toString()};` });
    const r = await page.evaluate(() => { const w = window as unknown as { __measure: (el: Element) => { ratio: number } }; const mk = (css: string) => { const d = document.createElement('div'); d.textContent = 'sample'; d.style.cssText = 'position:fixed;left:0;top:0;width:80px;height:20px;background:#ffffff;' + css; document.body.appendChild(d); const m = w.__measure(d).ratio; d.remove(); return m; }; return { blackOnWhite: mk('color:#000000'), grey767676: mk('color:#767676'), faint: mk('color:#000000;opacity:0.1') }; });
    say(`K: black on white ${r.blackOnWhite}, #767676 on white ${r.grey767676}, black at opacity 0.1 ${r.faint}`); if (Math.abs(r.blackOnWhite - 21) > 0.05) problems.push(`K: black on white measured ${r.blackOnWhite}, must be 21`); if (Math.abs(r.grey767676 - 4.54) > 0.05) problems.push(`K: #767676 on white measured ${r.grey767676}, must be 4.54`); if (!(r.faint < 1.5)) problems.push(`K: a text at opacity 0.1 measured ${r.faint}, must be under 1.5`);
  } finally { await ctx.close().catch(() => undefined); }
});
for (const width of [1280, 390]) for (const theme of ['dark', 'light'] as const) test(`L and R. the letters in the watchlist, ${theme} theme, ${width}`, async ({ browser }) => {
  const { reads, missing } = findReads(); if (missing.length) { problems.push(`${theme}: the product's own rule gave no read for the grade(s) ${missing.join(', ')}; the cell cannot draw them`); }
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, baseURL: BASE(), colorScheme: theme, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) }); const page = await ctx.newPage();
  try {
    await open(page, theme, width); const actual = await page.evaluate(() => document.documentElement.getAttribute('data-theme')); if (actual && actual !== theme) problems.push(`${theme}: the page is in the "${actual}" theme`);
    /* R: the letters that really stand in the list, before anything is changed */
    const real = await page.evaluate(() => { const w = window as unknown as { __measure: (el: Element) => { ratio: number; ink: string; ground: string } }; return Array.from(document.querySelectorAll('[data-testid="csb2-coin-list"] .csb2-health-badge')).map((b) => { const m = w.__measure(b); return { t: (b.textContent ?? '').trim(), coin: (b.closest('.csb2-card')?.querySelector('.csb2-name') as HTMLElement | null)?.innerText ?? '?', ratio: m.ratio, ink: m.ink, ground: m.ground }; }); });
    say(`${theme} R: the ${real.length} letters that really stand in the list: ${JSON.stringify(real.map((r) => `${r.coin} ${r.t} ${r.ratio} (${r.ink} on ${r.ground})`))}`); for (const r of real) if (r.ratio < 4.5) problems.push(`${theme} R: the real letter ${r.t} on ${r.coin} is ${r.ratio} (ink ${r.ink} on ${r.ground})`);
    if (missing.length) return;
    /* L: give six coins the reads, through the provider's own setStore, found from the page's React tree */
    const apply = async (grades: string[]) => page.evaluate(({ reads, grades }) => {
      const list = document.querySelector('[data-testid="csb2-coin-list"]') as HTMLElement; const rows = Array.from(list.querySelectorAll('.csb2-card')).slice(0, 6); const ids = rows.map((r) => ((r.querySelector('.csb2-name') as HTMLElement | null)?.innerText ?? '').toLowerCase());
      const key = Object.keys(list).find((k) => k.startsWith('__reactFiber')); if (!key) return { ok: false, why: 'no React fiber key on the list', ids };
      let f = (list as unknown as Record<string, { return?: unknown; memoizedProps?: { value?: { setStore?: unknown } } }>)[key] as { return?: unknown; memoizedProps?: { value?: { setStore?: unknown } } } | null; type SetStore = (fn: (p: { coins: Record<string, Record<string, unknown>> }) => unknown) => void; let setStore = null as SetStore | null;
      for (let i = 0; f && i < 400; i++, f = f.return as typeof f) { const v = f.memoizedProps?.value; if (v && typeof v.setStore === 'function') { setStore = v.setStore as SetStore; break; } } if (!setStore) return { ok: false, why: 'the market provider was not found in the React tree', ids };
      (setStore as SetStore)((prev) => { const coins = { ...prev.coins }; ids.forEach((id, i) => { coins[id] = { ...(coins[id] ?? {}), ...(reads as Record<string, Record<string, unknown>>)[grades[i]] }; }); return { ...prev, coins }; }); return { ok: true, ids };
    }, { reads, grades });
    const GR = ['A', 'B', 'C', 'D', 'F', '-'];
    for (let sel = 0; sel < 6; sel++) {
      const ap = await apply(GR); if (!ap.ok) { problems.push(`${theme}: ${(ap as { why?: string }).why}`); return; } await page.waitForTimeout(500);
      await page.locator('[data-testid="csb2-coin-list"] .csb2-card').nth(sel).locator('.csb2-name-btn').click({ timeout: 8000 }).catch(() => undefined); await apply(GR); await page.waitForTimeout(500);
      const got = await page.evaluate(() => { const w = window as unknown as { __measure: (el: Element) => { ratio: number; ink: string; ground: string } }; return Array.from(document.querySelectorAll('[data-testid="csb2-coin-list"] .csb2-card')).slice(0, 6).map((c) => { const b = c.querySelector('.csb2-health-badge') as HTMLElement; const m = w.__measure(b); return { t: (b.textContent ?? '').trim(), ratio: m.ratio, ink: m.ink, ground: m.ground, sel: c.classList.contains('csb2-sel') }; }); });
      got.forEach((g, i) => { const want = GR[i]; table.push(`${theme.padEnd(5)} ${width} row ${i + 1} letter ${g.t.padEnd(1)} (wanted ${want})${g.sel ? ' SELECTED' : '         '} ink ${g.ink} on ${g.ground}: ${g.ratio}${g.ratio < 4.5 ? '  < 4.5' : ''}`); if (g.t !== want && !(want === 'C' && g.t === '-')) problems.push(`${theme}: row ${i + 1} draws "${g.t}", the cell gave it the reads of ${want} (the store was refreshed in between?)`); else if (g.ratio < 4.5) problems.push(`${theme} ${g.sel ? 'selected' : 'normal'} row ${i + 1}, letter ${g.t}: ${g.ratio} (ink ${g.ink} on ${g.ground})`); });
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say('TABLE (the app\'s own letters: ink on the row\'s real ground, ratio; a line marked < 4.5 is a fail):\n' + table.join('\n')); say(`problems (${problems.length}): ${JSON.stringify([...new Set(problems)])}`); expect([...new Set(problems)], [...new Set(problems)].join('\n')).toEqual([]); });
