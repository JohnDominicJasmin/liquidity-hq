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
const say = (s: string) => console.log(`[PRICE392D] ${s}`);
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

/* 7 */
const TIMES = [0, 60, 120, 175, 245, 300, 500, 690];
for (const theme of ['dark', 'light'] as const) for (const s of SURFACES) for (const [to, dir, token] of [['64041.20', 'up', '--green-fg'], ['63913.05', 'down', '--red-fg']] as const) test(`7. ${s.name}, 1280 ${theme}, ${dir}: the digit's colour against its ground, frozen at ${TIMES.join(', ')} ms`, async ({ browser }) => {
  const label = `7 ${s.name} ${theme}`; const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme, url: s.url, before: async (pg) => { await pg.addInitScript({ content: MEASURE }); } });   /* never a script tag: it is added before React has taken over the page */
  try {
    if (!(await settleOn(page, feed, s.scope, '64000.10'))) { problems.push(`${label}: no live price of 64000.10; ${diagOf()}`); return; }
    feed.map[BTC] = to;
    const got = await Promise.race([new Promise<'slow'>((r) => setTimeout(() => r('slow'), 15_000)), page.evaluate(({ times, token }) => new Promise<null | { t: number; seen: number; ink: number; colour: string; tokenColour: string; opacity: string }[]>((resolve) => {
      const w = window as unknown as { __measure: (el: Element) => { ratio: number } }; const t0 = performance.now();
      const look = () => {
        const box = document.querySelector('[data-qa392] .live-price-digit') as HTMLElement | null;
        if (!box || !box.parentElement) { if (performance.now() - t0 > 8000) resolve(null); else requestAnimationFrame(look); return; }
        /* a copy of the box in the same place carries the same classes, colours and animations; it is stopped, measured and taken out in one go */
        const copy = box.cloneNode(true) as HTMLElement; box.parentElement.appendChild(copy); const probe = document.createElement('span'); probe.style.color = `var(${token})`; document.body.appendChild(probe); const tokenColour = getComputedStyle(probe).color; probe.remove();
        const anims = copy.getAnimations(); anims.forEach((a) => a.pause()); const roll = anims.filter((a) => /roll/.test((a as CSSAnimation).animationName));
        const out = anims.length === 0 ? [] : times.map((t) => { anims.forEach((a) => { a.currentTime = t; }); const seen = w.__measure(copy).ratio; const cs = getComputedStyle(copy); const opacity = cs.opacity; const colour = cs.color; roll.forEach((a) => { a.currentTime = 250; }); const ink = w.__measure(copy).ratio; return { t, seen, ink, colour, tokenColour, opacity }; });
        copy.remove(); resolve(out);
      };
      requestAnimationFrame(look);
    }), { times: TIMES, token })]);
    if (got === 'slow') { problems.push(`${label} ${dir}: the page gave no answer in 15 s`); return; }
    if (!got) { problems.push(`${label} ${dir}: no digit box appeared in 8 s; the marked price says ${JSON.stringify(await snap(page))}`); return; }
    if (got.length === 0) { problems.push(`${label} ${dir}: the digit box carries no animation, nothing judged`); return; }
    const rows: string[] = [];
    for (const m of got) { const { t } = m;
      rows.push(`t=${t}: ink ${m.ink.toFixed(2)}, seen ${m.seen.toFixed(2)} (opacity ${Number(m.opacity).toFixed(2)}), colour ${m.colour}${t <= 245 ? (m.colour === m.tokenColour ? ' = token' : ` != token ${m.tokenColour}`) : ''}`);
      if (t >= 60 && m.ink < 4.5) problems.push(`${label} ${dir} t=${t}: the digit colour against its ground is ${m.ink.toFixed(2)} (< 4.5)`);
      if (t >= 250 && m.seen < 4.5) problems.push(`${label} ${dir} t=${t}: as seen (opacity ${m.opacity}) ${m.seen.toFixed(2)} (< 4.5) after the roll`);
      if (t <= 175 && m.colour !== m.tokenColour) problems.push(`${label} ${dir} t=${t}: the colour ${m.colour} is not the ${token} token ${m.tokenColour}`);
    }
    table.push(`${label} ${dir}: ${rows.join(' | ')}`); say(table[table.length - 1]);
  } finally { await closeSoon(ctx); }
});

test('RESULT D', async () => { say('TABLE:\n' + table.join('\n')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(table.length, 'every case left its line').toBe(8); expect(u, u.join('\n')).toEqual([]); });
