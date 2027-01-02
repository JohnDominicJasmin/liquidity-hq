/* ROW 392, PART B: cases 5 to 8, on the runner's own build of PR #3830 (a18a52f47 or later). Prices are FED BY THE TEST (synthetic price socket).
 *   5  NO SHIFT: 99,999 -> 100,000 (and back) for BTC, and a many-decimals coin (PEPE), Arena head and watchlist row where it applies, 390 and 1280: layout shift 0 over the change and its motion, and the head price's font size is the same before, during and after.
 *   6  REDUCED MOTION: no movement: every digit box keeps transform none and opacity 1 at every frame, and no roll animation runs (only the colour may).
 *   7  CONTRAST while it moves, both themes: the animations are frozen at 0, 60, 120, 175, 245, 300, 500 and 690 ms (the box is held by the page's own 700 ms timer being stretched): the colour of a box against its ground is >= 4.5 at every moment (the fade-in opacity is printed and judged after the 250 ms roll), and the colour during the colour phase is the rise / fall token (--green-fg / --red-fg).
 *   8  THE LOAD: the watchlist with EVERY row changing for 30 s against the same watchlist with no change, same build: long tasks (count, total ms) and frames a second. Run the same file on the dev build for the "against dev" numbers (there the box counts are 0).
 * Local database run only; signed out; nothing is written. This cell proves no unit test. */
import { test, expect, type Page } from '@playwright/test';
import { measureElement } from './_contrast';
import { BTC, openPage, setStore, waitTagged, tagBtc, snap, birthsInTag, stablePrice, type Feed, diagOf, movingByClock } from './_price392';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 110_000, mode: 'default' });
/* no trace and no picture: nothing of ours may wait on the page's own animations */
test.use({ trace: 'off', screenshot: 'off' });
const closeSoon = (ctx: { close: () => Promise<void> }) => Promise.race([ctx.close().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 8000))]);
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[PRICE392E] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const problems: string[] = []; const table: string[] = [];
const SURFACES = [{ name: 'Arena head', url: '/arena?coin=btc&tf=1h', scope: 'body' }, { name: 'watchlist row', url: '/dashboard', scope: '[data-testid="csb2-coin-list"]' }];
async function settleOn(page: Page, feed: Feed, scope: string, price: string, sym = BTC) {
  feed.map[sym] = price; if (sym === 'PEPEUSDT') feed.map['1000PEPEUSDT'] = price; const ok = await waitTagged(page, scope, Number(price)); if (!ok) return false; await page.waitForTimeout(3500); await tagBtc(page, scope, Number(price)); await page.locator('[data-qa392]').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
  /* the first change after the page connects never moves (PM's rule): one extra change first (a whole dollar or more; a tiny coin's last digits), then rest */
  const bumped = sym === 'PEPEUSDT' ? '0.00001250' : (Number(price) + (Number(price) > 90000 ? -1.3 : 1.3)).toFixed(2); feed.map[sym] = bumped; if (sym === 'PEPEUSDT') feed.map['1000PEPEUSDT'] = bumped; if (!(await waitTagged(page, scope, Number(bumped), 15_000))) return false; await page.waitForTimeout(1500); await tagBtc(page, scope, Number(bumped)); return true;
}
/** marks the live price whose number is exactly this one (a tiny coin: every price below 1 is within tagBtc's 1.0) */
async function tagExact(page: Page, price: number, ms = 10_000): Promise<boolean> { const end = Date.now() + ms; while (Date.now() < end) { const n = await page.evaluate((v) => { document.querySelectorAll('[data-qa392]').forEach((e) => e.removeAttribute('data-qa392')); const e = Array.from(document.querySelectorAll('[data-testid="live-price"]')).find((x) => Math.abs(Number(x.getAttribute('data-price')) / v - 1) < 1e-6 && (x as HTMLElement).offsetWidth > 0); e?.setAttribute('data-qa392', 'pepe'); return e ? 1 : 0; }, price); if (n) return true; await page.waitForTimeout(300); } return false; }
const MEASURE = `window.__measure = ${measureElement.toString()};`;
async function waitBirth(page: Page, before: number, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if ((await birthsInTag(page)) > before) return true; await page.waitForTimeout(60); } return false; }

/* 8 */
test('8. watchlist, 1280: every row changing for 30 s against no change: long tasks and frames', async ({ browser }) => {
  test.setTimeout(240_000);
  const res: Record<string, { frames: number; tasks: number; taskMs: number; births: number }> = {};
  for (const mode of ['still', 'moving'] as const) {
    const { ctx, page } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/dashboard', everyMs: 1000, feed: { gen: mode === 'moving' ? movingByClock() : null } });
    try {
      await page.locator('[data-testid="csb2-coin-list"] .csb2-card').first().waitFor({ state: 'attached', timeout: 40_000 }).catch(() => undefined); await page.waitForTimeout(6000); await page.locator('[data-testid="csb2-coin-list"] .csb2-card').nth(3).scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(2500);   /* a row off the screen never moves */
      const born0 = await page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born);
      const r = await page.evaluate(() => new Promise<{ frames: number; tasks: number; taskMs: number }>((resolve) => { let frames = 0, tasks = 0, taskMs = 0; const po = new PerformanceObserver((l) => { for (const e of l.getEntries()) { tasks++; taskMs += e.duration; } }); try { po.observe({ type: 'longtask', buffered: false }); } catch { /* unsupported */ } const t0 = performance.now(); const f = () => { frames++; if (performance.now() - t0 < 30_000) requestAnimationFrame(f); else { po.disconnect(); resolve({ frames, tasks, taskMs: Math.round(taskMs) }); } }; requestAnimationFrame(f); }));
      const births = (await page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born)) - born0;
      res[mode] = { ...r, births };
    } finally { await closeSoon(ctx); }
  }
  const a = res.still, b = res.moving; const fps = (x: { frames: number }) => (x.frames / 30).toFixed(1);
  table.push(`8 watchlist 30 s: still ${fps(a)} fps, ${a.tasks} long tasks (${a.taskMs} ms), ${a.births} boxes | moving ${fps(b)} fps, ${b.tasks} long tasks (${b.taskMs} ms), ${b.births} boxes`);
  say(`8: ${table[table.length - 1]}`);
  if (b.births < 50) problems.push(`8: only ${b.births} digit boxes in 30 s with every row changing (the load was not there, so the frames say nothing)`);
  if (b.frames < a.frames * 0.85) problems.push(`8: frames a second fell from ${fps(a)} to ${fps(b)} with every row changing`);
  if (b.tasks > a.tasks + 5 || b.taskMs > a.taskMs + 600) problems.push(`8: long tasks rose from ${a.tasks} (${a.taskMs} ms) to ${b.tasks} (${b.taskMs} ms) with every row changing`);
});

test('RESULT E', async () => { say('TABLE:\n' + table.join('\n')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(table.length, 'the load case left its line').toBe(1); expect(u, u.join('\n')).toEqual([]); });
