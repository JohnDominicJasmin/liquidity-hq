/* ROW 392, PART B: cases 5 to 8, on the runner's own build of PR #3830 (a18a52f47 or later). Prices are FED BY THE TEST (synthetic price socket).
 *   5  NO SHIFT: 99,999 -> 100,000 (and back) for BTC, and a many-decimals coin (PEPE), Arena head and watchlist row where it applies, 390 and 1280: layout shift 0 over the change and its motion, and the head price's font size is the same before, during and after.
 *   6  REDUCED MOTION: no movement: every digit box keeps transform none and opacity 1 at every frame, and no roll animation runs (only the colour may).
 *   7  CONTRAST while it moves, both themes: the animations are frozen at 0, 60, 120, 175, 245, 300, 500 and 690 ms (the box is held by the page's own 700 ms timer being stretched): the colour of a box against its ground is >= 4.5 at every moment (the fade-in opacity is printed and judged after the 250 ms roll), and the colour during the colour phase is the rise / fall token (--green-fg / --red-fg).
 *   8  THE LOAD: the watchlist with EVERY row changing for 30 s against the same watchlist with no change, same build: long tasks (count, total ms) and frames a second. Run the same file on the dev build for the "against dev" numbers (there the box counts are 0).
 * Local database run only; signed out; nothing is written. This cell proves no unit test. */
import { test, expect, type Page } from '@playwright/test';
import { measureElement } from './_contrast';
import { BTC, openPage, setStore, waitTagged, tagBtc, snap, birthsInTag, stablePrice, type Feed, diagOf } from './_price392';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[PRICE392B] ${s}`);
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

/* 5 */
for (const width of [1280, 390]) for (const s of SURFACES) test(`5. ${s.name}, ${width}: 99,999 -> 100,000 and back: layout shift 0, the price's font size does not change`, async ({ browser }) => {
  const label = `5 ${s.name} ${width}`; const { ctx, page, feed } = await openPage(browser, BASE(), { width, theme: 'dark', url: s.url, feed: { map: { [BTC]: '99999.00' } } });
  try {
    if (!(await settleOn(page, feed, s.scope, '99999.00'))) { problems.push(`${label}: no live price of 99999.00; ${diagOf()}`); return; }
    for (const to of ['100000.00', '99999.00']) {
      const a = (await snap(page))!; const before = await birthsInTag(page); feed.map[BTC] = to; const moved = await waitBirth(page, before);
      const mid = moved ? await snap(page) : null; await page.waitForTimeout(1600); const z = (await snap(page))!;
      await tagBtc(page, s.scope, Number(to));
      table.push(`${label} ${a.text} -> ${z.text}: layout shift ${(z.cls - a.cls).toFixed(5)}; font ${a.fontSize} / ${mid?.fontSize ?? 'no box'} / ${z.fontSize}; width ${Math.round(a.width)} -> ${Math.round(z.width)}; moved ${moved}`);
      if (z.cls - a.cls > 0.0001) problems.push(`${label} ${a.text} -> ${z.text}: layout shift ${(z.cls - a.cls).toFixed(4)} over the change`);
      if (a.fontSize !== z.fontSize || (mid && mid.fontSize !== a.fontSize)) problems.push(`${label} ${a.text} -> ${z.text}: the price's font size changed (${a.fontSize} / ${mid?.fontSize} / ${z.fontSize})`);
      if (!moved) problems.push(`${label} ${a.text} -> ${z.text}: no digit moved (the control that the change was seen)`);
    }
  } finally { await ctx.close().catch(() => undefined); }
});
for (const width of [1280, 390]) test(`5. Arena head, ${width}: a many-decimals coin (PEPE): 0.00001234 -> 0.00001299: layout shift 0, font size unchanged`, async ({ browser }) => {
  const label = `5 PEPE ${width}`; const { ctx, page, feed } = await openPage(browser, BASE(), { width, theme: 'dark', url: '/arena?coin=btc&tf=1h', feed: { map: { [BTC]: '64000.10', PEPEUSDT: '0.00001234', '1000PEPEUSDT': '0.00001234' } } });
  /* PEPE's price comes from the Bybit read (lib/coins.ts BINANCE_HOLD), which a local run answers empty: the price is written into the page's own market store */
  const put = async (price: number) => { const r = await setStore(page, { coin: { id: 'pepe', price } }); if (!r.ok) problems.push(`${label}: ${r.why}`); };
  try {
    await page.waitForTimeout(6000); await page.locator('[data-testid="scanner-trigger"]').first().click({ timeout: 8000 }).catch(() => undefined); await page.locator('[data-testid="scanner-row-pepe"]').first().click({ timeout: 8000 }).catch(() => undefined);   /* the coin is taken from the list (the Arena reads its address once) */
    await page.waitForTimeout(3000); await put(0.00001234); let ready = await tagExact(page, 0.00001234); await put(0.0000125); await page.waitForTimeout(1800); ready = ready && (await tagExact(page, 0.0000125)); await page.waitForTimeout(800);
    if (!ready) { await waitTagged(page, 'body', -5, 1); problems.push(`${label}: no live price of 0.00001234 after picking PEPE from the coin list; ${diagOf()}`); return; }
    const a = (await snap(page))!; const before = await birthsInTag(page); await put(0.00001299); const moved = await waitBirth(page, before); await page.waitForTimeout(1600); const z = (await snap(page))!;
    table.push(`${label} ${a.text} -> ${z.text}: layout shift ${(z.cls - a.cls).toFixed(5)}; font ${a.fontSize} -> ${z.fontSize}; moved ${moved}`);
    if (z.cls - a.cls > 0.0001) problems.push(`${label}: layout shift ${(z.cls - a.cls).toFixed(4)}`); if (a.fontSize !== z.fontSize) problems.push(`${label}: font size ${a.fontSize} -> ${z.fontSize}`); if (!moved) problems.push(`${label}: no digit moved (${a.text} -> ${z.text})`);
  } finally { await ctx.close().catch(() => undefined); }
});

/* 6 */
for (const s of SURFACES) test(`6. ${s.name}, 1280: reduced motion: no movement at any frame`, async ({ browser }) => {
  const label = `6 ${s.name}`; const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: s.url, reduced: true });
  try {
    if (!(await settleOn(page, feed, s.scope, '64000.10'))) { problems.push(`${label}: no live price of 64000.10; ${diagOf()}`); return; }
    let seen = 0;
    for (const to of ['64041.20', '64013.05']) {
      feed.map[BTC] = to;
      const r = await page.evaluate(() => new Promise<{ frames: number; boxFrames: number; badTransform: string[]; badOpacity: string[]; rolls: string[] }>((res) => { const out = { frames: 0, boxFrames: 0, badTransform: [] as string[], badOpacity: [] as string[], rolls: [] as string[] }; const t0 = performance.now(); const f = () => { out.frames++; document.querySelectorAll('[data-qa392] .live-price-digit').forEach((b) => { out.boxFrames++; const cs = getComputedStyle(b); if (cs.transform !== 'none') out.badTransform.push(cs.transform); if (cs.opacity !== '1') out.badOpacity.push(cs.opacity); b.getAnimations().forEach((a) => { const n = (a as CSSAnimation).animationName; if (/roll/.test(n)) out.rolls.push(n); }); }); if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(out); }; f(); }));
      seen += r.boxFrames; table.push(`${label} -> ${to}: ${r.frames} frames, ${r.boxFrames} frames with a box; transforms not none ${r.badTransform.length}; opacity not 1 ${r.badOpacity.length}; roll animations ${r.rolls.length}`);
      if (r.badTransform.length) problems.push(`${label} -> ${to}: a digit box had a transform under reduced motion (${r.badTransform[0]})`); if (r.badOpacity.length) problems.push(`${label} -> ${to}: a digit box had opacity ${r.badOpacity[0]} under reduced motion`); if (r.rolls.length) problems.push(`${label} -> ${to}: a roll animation ran under reduced motion (${r.rolls[0]})`);
      await page.waitForTimeout(1200);
    }
    say(`${label}: ${seen} frames with a digit box in total (colour only is allowed)`);
  } finally { await ctx.close().catch(() => undefined); }
});

/* 7 */
const TIMES = [0, 60, 120, 175, 245, 300, 500, 690];
for (const theme of ['dark', 'light'] as const) for (const s of SURFACES) test(`7. ${s.name}, 1280 ${theme}: the digit's colour against its ground, frozen at ${TIMES.join(', ')} ms, up and down`, async ({ browser }) => {
  const label = `7 ${s.name} ${theme}`; const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme, url: s.url, before: async (pg) => { await pg.addInitScript({ content: MEASURE }); } });   /* never a script tag: it is added before React has taken over the page */
  try {
    if (!(await settleOn(page, feed, s.scope, '64000.10'))) { problems.push(`${label}: no live price of 64000.10; ${diagOf()}`); return; }
    await page.evaluate(() => { (window as unknown as { __lp: { hold: boolean } }).__lp.hold = true; });
    for (const [to, dir, token] of [['64041.20', 'up', '--green-fg'], ['64013.05', 'down', '--red-fg']] as const) {
      const before = await birthsInTag(page); feed.map[BTC] = to; if (!(await waitBirth(page, before))) { problems.push(`${label} ${dir}: no digit box appeared; the marked price says ${JSON.stringify(await snap(page))}`); continue; }
      const rows: string[] = [];
      for (const t of TIMES) {
        const m = await page.evaluate(({ t, token }) => { const box = document.querySelector('[data-qa392] .live-price-digit') as HTMLElement | null; if (!box) return null; const anims = box.getAnimations(); anims.forEach((a) => { a.pause(); a.currentTime = t; });
          const w = window as unknown as { __measure: (el: Element) => { ratio: number; ink: string; ground: string } }; const withOpacity = w.__measure(box); const op = getComputedStyle(box).opacity; const colour0 = getComputedStyle(box).color; anims.filter((a) => /roll/.test((a as CSSAnimation).animationName)).forEach((a) => { a.currentTime = 250; }); const inkOnly = w.__measure(box);   /* the roll at its end: opacity 1, so this is the colour against its ground alone */ anims.forEach((a) => { a.currentTime = t; });
          const probe = document.createElement('span'); probe.style.color = `var(${token})`; document.body.appendChild(probe); const tokenColour = getComputedStyle(probe).color; probe.remove(); return { withOpacity: withOpacity.ratio, inkOnly: inkOnly.ratio, colour: colour0, tokenColour, opacity: op }; }, { t, token });
        if (!m) { problems.push(`${label} ${dir} t=${t}: the digit box was gone`); continue; }
        rows.push(`t=${t}: ink ${m.inkOnly.toFixed(2)}, seen ${m.withOpacity.toFixed(2)} (opacity ${Number(m.opacity).toFixed(2)}), colour ${m.colour}${t <= 245 ? (m.colour === m.tokenColour ? ' = token' : ` != token ${m.tokenColour}`) : ''}`);
        if (t >= 60 && m.inkOnly < 4.5) problems.push(`${label} ${dir} t=${t}: the digit colour against its ground is ${m.inkOnly.toFixed(2)} (< 4.5)`);
        if (t >= 250 && m.withOpacity < 4.5) problems.push(`${label} ${dir} t=${t}: as seen (opacity ${m.opacity}) ${m.withOpacity.toFixed(2)} (< 4.5) after the roll`);
        if (t <= 175 && m.colour !== m.tokenColour) problems.push(`${label} ${dir} t=${t}: the colour ${m.colour} is not the ${token} token ${m.tokenColour}`);
      }
      table.push(`${label} ${dir}: ${rows.join(' | ')}`);
      await page.evaluate(() => { (window as unknown as { __lp: { hold: boolean } }).__lp.hold = false; }); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000); await tagBtc(page, s.scope, Number(to)); await page.locator('[data-qa392]').first().scrollIntoViewIfNeeded().catch(() => undefined);
      { const bumped = (Number(to) + 1.3).toFixed(2); feed.map[BTC] = bumped; await waitTagged(page, s.scope, Number(bumped), 15_000); await page.waitForTimeout(1500); await tagBtc(page, s.scope, Number(bumped)); }   /* the first change after a page connects never moves: one extra change first */
      await page.evaluate(() => { (window as unknown as { __lp: { hold: boolean } }).__lp.hold = true; });
    }
  } finally { await ctx.close().catch(() => undefined); }
});

/* 8 */
test('8. watchlist, 1280: every row changing for 30 s against no change: long tasks and frames', async ({ browser }) => {
  const res: Record<string, { frames: number; tasks: number; taskMs: number; births: number }> = {};
  for (const mode of ['still', 'moving'] as const) {
    const n: Record<string, number> = {};
    const { ctx, page } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/dashboard', everyMs: 1000, feed: { gen: mode === 'moving' ? (sym) => { n[sym] = (n[sym] ?? 0) + 1; return (Number(stablePrice(sym)) + (n[sym] % 2 ? 0.13 : 0)).toFixed(2); } : null } });
    try {
      await page.locator('[data-testid="csb2-coin-list"] .csb2-card').first().waitFor({ state: 'attached', timeout: 40_000 }).catch(() => undefined); await page.waitForTimeout(6000); await page.locator('[data-testid="csb2-coin-list"] .csb2-card').nth(3).scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(2500);   /* a row off the screen never moves */
      const born0 = await page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born);
      const r = await page.evaluate(() => new Promise<{ frames: number; tasks: number; taskMs: number }>((resolve) => { let frames = 0, tasks = 0, taskMs = 0; const po = new PerformanceObserver((l) => { for (const e of l.getEntries()) { tasks++; taskMs += e.duration; } }); try { po.observe({ type: 'longtask', buffered: false }); } catch { /* unsupported */ } const t0 = performance.now(); const f = () => { frames++; if (performance.now() - t0 < 30_000) requestAnimationFrame(f); else { po.disconnect(); resolve({ frames, tasks, taskMs: Math.round(taskMs) }); } }; requestAnimationFrame(f); }));
      const births = (await page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born)) - born0;
      res[mode] = { ...r, births };
    } finally { await ctx.close().catch(() => undefined); }
  }
  const a = res.still, b = res.moving; const fps = (x: { frames: number }) => (x.frames / 30).toFixed(1);
  table.push(`8 watchlist 30 s: still ${fps(a)} fps, ${a.tasks} long tasks (${a.taskMs} ms), ${a.births} boxes | moving ${fps(b)} fps, ${b.tasks} long tasks (${b.taskMs} ms), ${b.births} boxes`);
  say(`8: ${table[table.length - 1]}`);
  if (b.births < 50) problems.push(`8: only ${b.births} digit boxes in 30 s with every row changing (the load was not there, so the frames say nothing)`);
  if (b.frames < a.frames * 0.85) problems.push(`8: frames a second fell from ${fps(a)} to ${fps(b)} with every row changing`);
  if (b.tasks > a.tasks + 5 || b.taskMs > a.taskMs + 600) problems.push(`8: long tasks rose from ${a.tasks} (${a.taskMs} ms) to ${b.tasks} (${b.taskMs} ms) with every row changing`);
});

test('RESULT B', async () => { say('TABLE:\n' + table.join('\n')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
