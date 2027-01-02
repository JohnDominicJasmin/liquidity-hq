/* ROW 392, THE FILM STRIP (PM, 2 Jan 2027): the Arena head price and the watchlist row of BTC, at 1280 and 390, dark and light, for a change UP and a change DOWN: pictures of the price before the change and at 0, 120, 250, 500 and 800 ms after it. The motion is held by stretching the page's own 700 ms timer and the animations are set to the moment (0 / 120 / 250 / 500 / 800 ms), so every picture is exactly that moment, not a lucky frame. The prices are FED BY THE TEST. The pictures are ATTACHED to each test (the run's local-db-report; fullrun/extract-report.cjs pulls them out by name: film-<surface>-<width>-<theme>-<dir>-<ms>). The cell fails only when the motion does not start or a picture cannot be taken; what the pictures show is judged by looking at them. This cell proves no unit test. */
import { test, expect } from '@playwright/test';
import { BTC, openPage, waitTagged, tagBtc, birthsInTag, diagOf } from './_price392';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[FILM392] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const problems: string[] = [];
const SURFACES = [{ name: 'arena-head', url: '/arena?coin=btc&tf=1h', scope: 'body', around: 'header, [class*="arena-head" i]' }, { name: 'watchlist', url: '/dashboard', scope: '[data-testid="csb2-coin-list"]', around: '.csb2-card' }];
const TIMES = [0, 120, 250, 500, 800];
for (const s of SURFACES) for (const width of [1280, 390]) for (const theme of ['dark', 'light'] as const) for (const [start, to, dir] of [['64000.10', '64041.20', 'up'], ['64041.20', '64013.05', 'down']] as const) test(`film ${s.name} ${width} ${theme} ${dir}`, async ({ browser }) => {
  const label = `${s.name}-${width}-${theme}-${dir}`; const { ctx, page, feed } = await openPage(browser, BASE(), { width, theme, url: s.url, feed: { map: { [BTC]: start } } });   /* the price starts where the change starts from: up from 64,000, down from 64,041 */
  try {
    if (!(await waitTagged(page, s.scope, Number(start)))) { problems.push(`${label}: no live price of ${start}; ${diagOf()}`); return; }
    await page.waitForTimeout(3500); await tagBtc(page, s.scope, Number(start)); await page.locator('[data-qa392]').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
    { const bumped = (Number(start) + 1.3).toFixed(2); feed.map[BTC] = bumped; if (!(await waitTagged(page, s.scope, Number(bumped), 15_000))) { problems.push(`${label}: the extra change to ${bumped} was not seen`); return; } await page.waitForTimeout(1500); await tagBtc(page, s.scope, Number(bumped)); }   /* the first change after the page connects never moves: one extra change first */
    await page.evaluate(() => { (window as unknown as { __lp: { hold: boolean } }).__lp.hold = true; });
    const el = page.locator('[data-qa392]').first(); await el.scrollIntoViewIfNeeded().catch(() => undefined);
    const clipOf = async () => { const b = await page.evaluate((around) => { const e = document.querySelector('[data-qa392]') as HTMLElement; const host = (e.closest(around) as HTMLElement | null) ?? e; const r = e.getBoundingClientRect(), h = host.getBoundingClientRect(); const big = h.width > 700 || h.height > 200; const x = big ? r.x - 70 : h.x, y = big ? r.y - 30 : h.y, w = big ? r.width + 140 : h.width, ht = big ? r.height + 60 : h.height; return { x: Math.max(0, x), y: Math.max(0, y), width: Math.min(w, window.innerWidth - Math.max(0, x)), height: ht }; }, s.around); return b; };
    await test.info().attach(`film-${label}-0-before`, { body: await page.screenshot({ clip: await clipOf() }), contentType: 'image/png' });
    const before = await birthsInTag(page); feed.map[BTC] = to; const end = Date.now() + 4000; while (Date.now() < end && (await birthsInTag(page)) === before) await page.waitForTimeout(40);
    if ((await birthsInTag(page)) === before) { problems.push(`${label}: no digit box appeared after ${to}`); return; }
    for (const t of TIMES) {
      const info = await page.evaluate((t) => { const boxes = Array.from(document.querySelectorAll('[data-qa392] .live-price-digit')) as HTMLElement[]; boxes.forEach((b) => b.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; })); const b = boxes[0]; return b ? { n: boxes.length, dir: b.getAttribute('data-dir'), colour: getComputedStyle(b).color, opacity: getComputedStyle(b).opacity, transform: getComputedStyle(b).transform } : null; }, t);
      await test.info().attach(`film-${label}-${String(t).padStart(3, '0')}ms`, { body: await page.screenshot({ clip: await clipOf() }), contentType: 'image/png' });
      if (info && info.dir !== dir) problems.push(`${label} t=${t}: the digit box says data-dir ${info.dir}, the change was ${dir} (the picture would show the wrong direction)`);
      say(`${label} t=${t}: ${info ? `${info.n} box(es), dir ${info.dir}, colour ${info.colour}, opacity ${Number(info.opacity).toFixed(2)}, transform ${info.transform}` : 'no box'}`);
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT FILM', async () => { const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
