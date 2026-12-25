/* QA: THE PHONE VERDICT ROW KEEPS THE HEIGHT ITS WORDS NEED, AND A MARK STAYS WITH ITS WORD (PR #3572; PM's finding on picture 11, Russian at 360 px). Written from the PR text ("What changed", "Measured", "What QA could assert"), never from the CSS.
 * The row is `.arena-head > .arena-verdicts` ([data-arena-part="verdict-row"]), five cells (AI read, Signals, Ribbon, Times, Strategy); the market line under it is `.arena-mkt-strip` ([data-arena-part="market-strip"]). Signed out, a NEW context per case, BTC 1h,
 * dark (light for the Russian 320 and 360 cases), on the runner build. English, Korean, Chinese and Russian are the offered languages (AVAILABLE_LOCALES); Arabic shows English.
 * HOW THE LANGUAGE IS SET: the stored language (localStorage lhq_lang_v1) and, where the PR speaks of "the language cookie", the cookie lhq_lang the first paint reads. The "LS-only" cases set the stored language WITHOUT the cookie: the page is first drawn in English and the Russian words arrive later
 * (the PR's "language saved only in this browser").
 * CASES
 *   W  (ru 320, ru 360, dark and light)  the five cells do not fit side by side:
 *        W1 the row carries data-vfit="wrap";  W2 its height equals the --vrow-h it set on itself, within 1 px;  W3 the gap from the lowest verdict text to the market line is under 30 px (the PR measured 24);
 *        W4 two rows of three: the cells have exactly two distinct tops, three on the first;  W5 the row has no sideways overflow (scrollWidth <= clientWidth) and the page does not scroll sideways;
 *   E  (ru at 390)  PM ruling 2026-12-25: at ru 390 ONE LINE and TWO ROWS are both designed states (it depends on the font width; the runner's fonts are wider and wrap, the PR's Windows fonts did not). So the case accepts either state and judges it by its own rule:
 *        no data-vfit = O1-O3 below (54 px, one line); data-vfit="wrap" = W1-W5 below (height = --vrow-h). Judged in EITHER state, in every case: G the gap from the lowest verdict text to the market line is under 30 px, X no text is cut (no cell or text wider than its box), T the mark is on its word's line.
 *   O  (en, ko, zh at 320, 360, 390)  "One line of five ... unchanged: same look, same 54 px":
 *        O1 no data-vfit attribute;  O2 the row is 54 px (+-1);  O3 the cells share one top (one line);
 *   T  (every case) a leading mark ("▲", "▼") is on the line of its word: the mark's line box and the first letter's share a top (+-2 px). Cells without a mark are not judged; the number judged is printed. If the runner build shows no mark at all the case says so (that part is then not checked here);
 *   S  (LS-only, ru 320 and 360)  the row's own height does not move while the Russian words arrive: over every frame from the first one with the row to 5 s after load, the tallest and the shortest row height differ by at most 1 px (the PR: 66 px before, 0 after).
 *   Prints `[VROW3572] <lang> <w> <theme> <mode>: {...}`.
 * PLANTED DEFECT: take `data-vfit="wrap"` back to `min-height: 120px; flex-wrap: wrap` (dev): W2 is red when the words need less than 120 (the strip), W3 is red (the gap is over 30 at 360), W4 may go red, S is red (54 then 120). */
import { test, expect, type Browser } from '@playwright/test';

test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

const say = (s: string) => console.log(s);
type Lang = 'en' | 'ko' | 'zh' | 'ru';
type Case = { lang: Lang; w: number; theme: 'dark' | 'light'; mode: 'cookie' | 'ls-only'; kind: 'W' | 'O' | 'E' };
const CASES: Case[] = [];
for (const w of [320, 360]) for (const theme of ['dark', 'light'] as const) CASES.push({ lang: 'ru', w, theme, mode: 'cookie', kind: 'W' });
for (const lang of ['en', 'ko', 'zh'] as const) for (const w of [320, 360, 390]) CASES.push({ lang, w, theme: 'dark', mode: 'cookie', kind: 'O' });
CASES.push({ lang: 'ru', w: 390, theme: 'dark', mode: 'cookie', kind: 'E' });   // E: either state is fine, but it must be a CORRECT one (see the header)
for (const w of [320, 360]) CASES.push({ lang: 'ru', w, theme: 'dark', mode: 'ls-only', kind: 'W' });

const SAMPLER = () => {
  const w = window as unknown as { __vrow: Array<[number, number]> };
  w.__vrow = [];
  const loop = () => {
    const row = document.querySelector('.arena-head > .arena-verdicts') as HTMLElement | null;
    if (row) { const r = row.getBoundingClientRect(); if (r.height > 0) w.__vrow.push([Math.round(performance.now()), Math.round(r.height * 10) / 10]); }
    if (w.__vrow.length < 4000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

async function measure(browser: Browser, baseURL: string | undefined, c: Case) {
  const ctx = await browser.newContext({ viewport: { width: c.w, height: 844 }, colorScheme: c.theme, hasTouch: true, isMobile: true });
  await ctx.addInitScript(({ th, lang }) => { try { localStorage.setItem('theme', th); localStorage.setItem('lhq_lang_v1', lang); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ } }, { th: c.theme, lang: c.lang });
  await ctx.addInitScript(SAMPLER);
  if (c.mode === 'cookie' && c.lang !== 'en' && baseURL) await ctx.addCookies([{ name: 'lhq_lang', value: c.lang, url: baseURL }]);
  const page = await ctx.newPage();
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'no verdict row on the phone layout of this build').toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(5000);   // the fit runs, the words arrive, the page settles
    const m = await page.evaluate(() => {
      const row = document.querySelector('.arena-head > .arena-verdicts') as HTMLElement;
      const rr = row.getBoundingClientRect();
      const cells = Array.from(row.querySelectorAll('[data-verdict]')) as HTMLElement[];
      const tops = cells.map((e) => Math.round(e.getBoundingClientRect().top * 2) / 2);
      const texts = cells.map((e) => (e.querySelector('.arena-verdict-text') as HTMLElement | null));
      const lowest = Math.max(...texts.map((t) => (t ? t.getBoundingClientRect().bottom : 0)));
      const strip = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null;
      const vrowH = row.style.getPropertyValue('--vrow-h');
      // a leading mark and the first letter: their line boxes
      const marks: Array<{ id: string | null; text: string; markTop: number; letterTop: number }> = [];
      for (const [i, t] of texts.entries()) {
        if (!t) continue; const full = (t.textContent ?? '').replace(/\s+/g, ' ');
        const m = /^([^\p{L}\p{N}\s]+)\s*\p{L}/u.exec(full.trimStart()); if (!m) continue;
        const walker = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); const nodes: Text[] = []; for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
        const flat = nodes.map((n) => n.data).join(''); const iMark = flat.search(/[^\p{L}\p{N}\s]/u); const iLetter = flat.search(/\p{L}/u);
        const at = (idx: number): number | null => { let acc = 0; for (const n of nodes) { if (idx < acc + n.data.length) { const r = document.createRange(); r.setStart(n, idx - acc); r.setEnd(n, idx - acc + 1); const rs = r.getClientRects(); return rs.length ? Math.round(rs[0].top * 2) / 2 : null; } acc += n.data.length; } return null; };
        const mt = at(iMark), lt = at(iLetter); if (mt !== null && lt !== null) marks.push({ id: cells[i].getAttribute('data-verdict'), text: full.trim().slice(0, 40), markTop: mt, letterTop: lt });
      }
      const cut = cells.map((e) => ({ id: e.getAttribute('data-verdict'), sw: e.scrollWidth, cw: e.clientWidth, tsw: (e.querySelector('.arena-verdict-text') as HTMLElement | null)?.scrollWidth ?? 0, tcw: (e.querySelector('.arena-verdict-text') as HTMLElement | null)?.clientWidth ?? 0 })).filter((c) => c.sw > c.cw + 1 || c.tsw > c.tcw + 1);
      const samples = (window as unknown as { __vrow: Array<[number, number]> }).__vrow;
      return {
        vfit: row.getAttribute('data-vfit'), rowH: Math.round(rr.height * 10) / 10, vrowH, vcols: row.style.getPropertyValue('--vcols'), scrollW: row.scrollWidth, clientW: row.clientWidth, pageScrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
        tops, distinctTops: Array.from(new Set(tops)).sort((a, b) => a - b), firstRowCount: tops.filter((x) => x === Math.min(...tops)).length, gap: strip ? Math.round((strip.getBoundingClientRect().top - lowest) * 10) / 10 : null,
        cut, cellTexts: cells.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)), marks, rowHeightRange: samples.length ? [Math.min(...samples.map((s) => s[1])), Math.max(...samples.map((s) => s[1]))] : null, frames: samples.length,
      };
    });
    return m;
  } finally { await ctx.close().catch(() => {}); }
}

for (const c of CASES) {
  test(`${c.lang} ${c.w} ${c.theme} ${c.mode}: ${c.kind === 'W' ? 'two rows of three, the height its words need' : c.kind === 'E' ? 'one line at 54 px or two rows at the height its words need' : 'one line, 54 px, unchanged'}`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const m = await measure(browser, baseURL, c);
    say(`[VROW3572] ${c.lang} ${c.w} ${c.theme} ${c.mode}: ${JSON.stringify(m)}`);
    // T: a mark stays on its word's line (judged only where the build shows one)
    for (const k of m.marks) expect(Math.abs(k.markTop - k.letterTop), `T: in the "${k.id}" cell ("${k.text}") the mark is on a different line from its first word (mark top ${k.markTop}, letter top ${k.letterTop})`).toBeLessThanOrEqual(2);
    expect(m.pageScrollW, `the page scrolls sideways (${m.pageScrollW} > ${m.innerW})`).toBeLessThanOrEqual(m.innerW);
    expect(m.cut, `X: text is cut in ${JSON.stringify(m.cut)} (scroll width over client width)`).toEqual([]);
    expect(m.gap, 'G: no market line to measure the gap to').not.toBeNull();
    expect(m.gap!, `G: ${m.gap} px between the lowest verdict text and the market line (under 30 in either state)`).toBeLessThan(30);
    const asWrap = c.kind === 'W' || (c.kind === 'E' && m.vfit === 'wrap');
    if (asWrap) {
      expect(m.vfit, `W1: the five Russian cells do not fit on one line at ${c.w} px, so the row must carry data-vfit="wrap" (it has ${JSON.stringify(m.vfit)})`).toBe('wrap');
      const vh = parseFloat(m.vrowH);
      expect(Number.isFinite(vh), `W2: the row has no --vrow-h (${JSON.stringify(m.vrowH)}): the fit did not set the height it measured`).toBe(true);
      expect(Math.abs(m.rowH - vh), `W2: the row is ${m.rowH} px tall, its --vrow-h is ${vh} px`).toBeLessThanOrEqual(1);
      expect(m.gap, 'W3: no market line to measure the gap to').not.toBeNull();
      expect(m.gap!, `W3: ${m.gap} px between the lowest verdict text and the market line (the PR: under 30; it measured 24)`).toBeLessThan(30);
      expect(m.distinctTops.length, `W4: the cells have ${m.distinctTops.length} distinct tops ${JSON.stringify(m.distinctTops)}, not two rows`).toBe(2);
      expect(m.firstRowCount, `W4: ${m.firstRowCount} cells on the first row, not three`).toBe(3);
      expect(m.scrollW, `W5: the row is wider than itself (${m.scrollW} > ${m.clientW})`).toBeLessThanOrEqual(m.clientW);
      if (c.mode === 'ls-only') {
        expect(m.rowHeightRange, 'S: the sampler never saw the row').not.toBeNull();
        const [lo, hi] = m.rowHeightRange!;
        expect(hi - lo, `S: the row's height moved from ${lo} to ${hi} px while the Russian words arrived (the PR: 0; dev 54 to 120)`).toBeLessThanOrEqual(1);
      }
    } else {
      expect(m.vfit, `O1: ${c.lang} at ${c.w} px should be one line of five, no data-vfit (it has ${JSON.stringify(m.vfit)})`).toBeNull();
      expect(Math.abs(m.rowH - 54), `O2: the row is ${m.rowH} px, expected 54`).toBeLessThanOrEqual(1);
      expect(m.distinctTops.length, `O3: the cells are on ${m.distinctTops.length} lines ${JSON.stringify(m.distinctTops)}`).toBe(1);
    }
  });
}
