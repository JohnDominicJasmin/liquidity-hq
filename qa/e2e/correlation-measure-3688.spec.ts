/* THE NEW CORRELATION PAGE, MEASURED (QA, 28 Dec; PM's list for #3688 at 26259164e). Prices are served by a route from a repeatable walk (qa/e2e/_corr3688.ts), so every number can be computed independently here.
 *   M1  distances (CSS px, +-0.5): range buttons -> sentence 8; axis -> its hint 8; grid -> its hint 8; last box -> "Prices read" 14 (below 981 px, where the boxes sit under the list); list heading -> first row 2; and the computed margins say 8, read 8 (both), note 14, heading 2
 *   M2  "Closest pairs in the market" lists no pair at or below zero (every number in the box is above 0)
 *   M3  loading shows the count once and has no "Prices read" note
 *   M4  few coins: the grid canvas is at most 64 + 28 x n px wide, and tapping a square names the right pair (its value equals the value computed here from the same candles)
 *   M5  no pair above zero (four coins whose returns are pairwise negative, checked here): the grid is on the page and no "Closest pairs" heading
 * Dispatch-only, local build, Pro fixture; writes nothing. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installCorrelationPrices, walkRows, negativeRows, FEW_OK, type State, type Mode } from './_corr3688';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
const H = 3_600_000;
async function open(browser: import('@playwright/test').Browser, vw: number, state: State, mode: Mode, wait: number) {
  const vh = vw >= 1000 ? 900 : vw >= 700 ? 1024 : 844;
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vh }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installCorrelationPrices(page, state, mode);
  await gotoSignedIn(page, '/correlation'); await page.waitForTimeout(wait); return { ctx, page };
}
/* an independent Pearson over the closed hourly candles of two coins (the last row is the forming candle) */
function oracle(a: string, b: string, rowsOf: typeof walkRows): number {
  const now = Date.now(); const ret = (s: string) => { const c = rowsOf(s, H, 169, now).slice(0, -1).map((r) => Number(r[4])); return c.slice(1).map((v, i) => v / c[i] - 1); };
  const x = ret(a), y = ret(b); const n = x.length, mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}
const num = (s: string) => Number(s.replace('\u2212', '-'));

for (const vw of [1280, 768, 390]) test(`M1 distances at ${vw}`, async ({ browser }) => {
  const { ctx, page } = await open(browser, vw, 'normal', 'walk', 12000);
  try {
    const m = await page.evaluate(() => {
      const $ = (s: string) => document.querySelector<HTMLElement>(s); const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
      const range = $('[role="group"]'); const say = $('p[class*="say"]'); const axis = $('[class*="axis"]'); const reads = all('p[class*="read"]'); const gridRead = $('#cv-grid-read'); const canvas = $('canvas'); const note = $('[class*="note"]'); const h2 = $('h2[class*="h2"]');
      const row = h2?.parentElement?.querySelector<HTMLElement>('[class*="row"]'); const boxes = all('details'); const lastBox = boxes[boxes.length - 1];
      const r = (e: Element | null | undefined) => e?.getBoundingClientRect(); const mt = (e: Element | null | undefined, p: 'marginTop' | 'marginBottom') => (e ? parseFloat(getComputedStyle(e)[p]) : null);
      return {
        found: { range: !!range, say: !!say, axis: !!axis, read: reads.length, gridRead: !!gridRead, canvas: !!canvas, note: !!note, h2: !!h2, row: !!row, boxes: boxes.length },
        sayGap: say && range ? r(say)!.top - r(range)!.bottom : null, axisGap: axis && reads[0] ? r(reads[0])!.top - r(axis)!.bottom : null, gridGap: canvas && gridRead ? r(gridRead)!.top - r(canvas)!.bottom : null,
        noteGap: note && lastBox ? r(note)!.top - r(lastBox)!.bottom : null, headingGap: h2 && row ? r(row)!.top - r(h2)!.bottom : null,
        margins: { say: mt(say, 'marginTop'), read: reads.map((e) => mt(e, 'marginTop')), note: mt(note, 'marginTop'), h2: mt(h2, 'marginBottom') },
      };
    });
    console.log(`[CORRMEASURE] ${vw}: ${JSON.stringify(m)}`);
    expect(m.found.say && m.found.axis && m.found.canvas && m.found.gridRead && m.found.note && m.found.h2 && m.found.row, `CONTROL: the elements were found ${JSON.stringify(m.found)}`).toBeTruthy();
    const near = (v: number | null, want: number, what: string) => expect(v !== null && Math.abs(v - want) <= 0.5, `${what}: ${v} px, the picture has ${want}`).toBeTruthy();
    near(m.sayGap, 8, 'range buttons -> sentence'); near(m.axisGap, 8, 'axis -> its hint'); near(m.gridGap, 8, 'grid -> its hint'); near(m.headingGap, 2, 'list heading -> first row');
    if (vw < 981) near(m.noteGap, 14, 'last box -> "Prices read"');
    near(m.margins.say, 8, 'margin of the sentence'); for (const v of m.margins.read) near(v, 8, 'margin of a hint'); near(m.margins.note, 14, 'margin of the note'); near(m.margins.h2, 2, 'margin under a list heading');
  } finally { await ctx.close().catch(() => undefined); }
});

test('M2 Closest pairs lists only pairs above zero (walk with opposite coins)', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280, 'normal', 'walk', 12000);
  try {
    const txt = await page.evaluate(() => { const s = [...document.querySelectorAll<HTMLElement>('summary')].find((e) => /Closest pairs/i.test(e.innerText)); return (s?.parentElement as HTMLElement | undefined)?.innerText ?? null; });
    expect(txt, 'CONTROL: the Closest pairs box is on the page').not.toBeNull();
    const values = [...(txt ?? '').matchAll(/[\u2212-]?\d\.\d\d\b/g)].map((m) => num(m[0])); console.log(`[CORRMEASURE] closest pairs values: ${JSON.stringify(values)}`);
    expect(values.length, 'CONTROL: the box shows numbers').toBeGreaterThan(0); expect(values.filter((v) => !(v > 0)), 'a pair at or below zero is listed').toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});

test('M3 loading: the count once, no note', async ({ browser }) => {
  const { ctx, page } = await open(browser, 390, 'loading', 'walk', 3500);
  try {
    const main = ((await page.locator('main').first().innerText()) ?? '').replace(/\s+/g, ' '); const counts = [...main.matchAll(/\d+ of \d+ coins/g)].length; const notes = [...main.matchAll(/Prices read/g)].length;   /* by the words, not by a class name: two unrelated elements carry "note" in their class */
    console.log(`[CORRMEASURE] loading: count shown ${counts} time(s), notes ${notes}`); expect(counts, 'the count is shown once').toBe(1); expect(notes, 'no "Prices read" note while loading').toBe(0);
  } finally { await ctx.close().catch(() => undefined); }
});

test('M4 few coins: squares at most 28 px, a tap names the right pair', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280, 'few', 'walk', 9000);
  try {
    const box = await page.locator('canvas').first().boundingBox(); expect(box, 'CONTROL: the grid canvas is on the page').not.toBeNull(); const n = FEW_OK.size;
    console.log(`[CORRMEASURE] few: canvas ${Math.round(box!.width)} x ${Math.round(box!.height)}, ${n} coins`); expect(box!.width, `the grid is at most 64 + 28 x ${n} = ${64 + 28 * n} px wide`).toBeLessThanOrEqual(64 + 28 * n + 0.5);
    const names = new Set(['BTC', 'ETH', 'SOL', 'BNB']); const seenPairs = new Set<string>(); const bad: string[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === j) continue; const off = 64; const cell = (box!.width - off) / n;   /* the coin names sit on the sides at 1280: 64 px, then n squares of at most 28 */
      await page.mouse.click(box!.x + off + cell * (j + 0.5), box!.y + off + cell * (i + 0.5)); await page.waitForTimeout(250);
      const read = ((await page.locator('#cv-grid-read').innerText()) ?? '').replace(/\s+/g, ' '); const mm = /([A-Z0-9]+) and ([A-Z0-9]+)\s+([\u2212-]?\d\.\d\d)/.exec(read);
      if (!mm || !names.has(mm[1]) || !names.has(mm[2]) || mm[1] === mm[2]) { bad.push(`square ${i},${j}: read "${read.slice(0, 60)}"`); continue; }
      const want = oracle(mm[1] + 'USDT', mm[2] + 'USDT', walkRows); seenPairs.add([mm[1], mm[2]].sort().join('-'));
      if (Math.abs(num(mm[3]) - want) > 0.011) bad.push(`square ${i},${j} names ${mm[1]} and ${mm[2]} with ${mm[3]}, computed here ${want.toFixed(2)}`);
    }
    console.log(`[CORRMEASURE] few: ${seenPairs.size} different pairs read, problems ${bad.length}`); expect(bad.slice(0, 4), 'a tapped square names a pair with another value than the pair has').toEqual([]); expect(seenPairs.size, 'every pair of the four coins was read').toBe(6);
  } finally { await ctx.close().catch(() => undefined); }
});

test('M5 no pair above zero: the grid stays, no Closest pairs heading', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280, 'normal', 'negative', 9000);
  try {
    const syms = [...FEW_OK]; const vals: number[] = []; for (let a = 0; a < syms.length; a++) for (let b = a + 1; b < syms.length; b++) vals.push(oracle(syms[a], syms[b], negativeRows));
    console.log(`[CORRMEASURE] negative fixture pair values: ${vals.map((v) => v.toFixed(2)).join(' ')}`); expect(vals.filter((v) => v > 0), 'CONTROL: the fixture has no pair above zero').toEqual([]);
    expect(await page.locator('canvas').count(), 'the grid is on the page').toBeGreaterThan(0);
    const headings = await page.locator('summary').allInnerTexts(); console.log(`[CORRMEASURE] negative: headings on the page ${JSON.stringify(headings)}`); expect(headings.filter((h) => /Closest pairs/i.test(h)), 'the Closest pairs heading is shown although no pair is above zero').toEqual([]);   /* the box heading (a summary), not the help text under the page, which says "closest pairs" in its own words */
  } finally { await ctx.close().catch(() => undefined); }
});
