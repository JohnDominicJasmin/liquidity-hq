/* ROW 392 (owner, 2 Jan 2027: "add animation on the price changes by each coin"), PART A: cases 1 to 4, on the runner's own build of PR #3830 (a18a52f47 or later). Prices are FED BY THE TEST through the synthetic price socket; nothing else on the page moves (every other coin stays at one stable price).
 *   1  the last digits that changed move, green for a rise and red for a fall (direction only here; the colours are measured in part B case 7): only the digits that differ from the old text; a price that does not change moves nothing; no digit box at rest. Arena head and watchlist row of BTC, 1280 dark and 390 light.
 *   2  the text is always ONE real price: textContent and innerText are equal at every frame (also during a motion), it is a single price (no copy), it is a price really sent, and data-price is the same number.
 *   3  NO motion: the first price on load, a change of coin (in-page), a change of timeframe, the return of a hidden tab, and after the browser was offline; each followed by a control that a normal change still moves afterwards.
 *   4  a fast market: 10 prices a second for 5 seconds: a started motion plays to its end (every box lives at least 600 ms, no restart), the characters always show the newest price, then the motion can start again; after the stream the boxes are gone and the text is the last price sent.
 * Local database run only (or any base URL); signed out; nothing is written. This cell proves no unit test. */
import { test, expect, type Page } from '@playwright/test';
import { BTC, linkDown, linkUp, openPage, waitTagged, tagBtc, snap, birthsInTag, changedDigits, SINGLE_PRICE, priceNum, decimalsOf, isSent, type Feed, diagOf } from './_price392';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 600_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[PRICE392A] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const problems: string[] = []; const table: string[] = [];
const SURFACES = [{ name: 'Arena head', url: '/arena?coin=btc&tf=1h', scope: 'body' }, { name: 'watchlist row', url: '/dashboard', scope: '[data-testid="csb2-coin-list"]' }];
const VARIANTS = [{ width: 1280, theme: 'dark' as const }, { width: 390, theme: 'light' as const }];
async function settleOn(page: Page, feed: Feed, scope: string, price: string) {
  feed.map[BTC] = price; const ok = await waitTagged(page, scope, Number(price)); if (!ok) return false; await page.waitForTimeout(3500); await tagBtc(page, scope, Number(price)); await page.locator('[data-qa392]').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
  /* THE FIRST CHANGE AFTER THE PAGE CONNECTS NEVER MOVES (PM's rule, e3e35627e): one extra change of more than a whole dollar is sent and seen first, then 1.5 s of rest, so the case's own first change is a real one */
  const bumped = (Number(price) + 1.3).toFixed(2); feed.map[BTC] = bumped; if (!(await waitTagged(page, scope, Number(bumped), 15_000))) return false; await page.waitForTimeout(1500); await tagBtc(page, scope, Number(bumped)); return true;   /* a price off the screen never moves, so the row is brought into view first */
}
async function waitBirth(page: Page, before: number, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if ((await birthsInTag(page)) > before) return true; await page.waitForTimeout(60); } return false; }

for (const s of SURFACES) for (const v of VARIANTS) test(`1. ${s.name}, ${v.width} ${v.theme}: the changed digits move up and down, a same price moves nothing, nothing at rest`, async ({ browser }) => {
  const label = `1 ${s.name} ${v.width}`; const { ctx, page, feed } = await openPage(browser, BASE(), { ...v, url: s.url });
  try {
    if (!(await settleOn(page, feed, s.scope, '64000.10'))) { problems.push(`${label}: no live price of 64000.10 on the page after 40 s (the page does not follow the fed price, or has no live price here); ${diagOf()}`); return; }
    const pre = (await snap(page))!; if (pre.boxCount !== 0) problems.push(`${label}: a digit box at rest before any change (${pre.boxCount})`);
    for (const [to, dir] of [['64041.20', 'up'], ['64013.05', 'down']] as const) {   /* tens and units change, so the Arena head (no decimals) shows a different price too */
      const before = await birthsInTag(page); const prev = (await snap(page))!.text; feed.map[BTC] = to;
      const got = await waitBirth(page, before); const a = await snap(page);
      if (!got || !a) { problems.push(`${label}: after ${prev} -> ${to} no digit box appeared within 4 s`); await page.waitForTimeout(1500); continue; }
      const want = changedDigits(prev, a.text); const offs = a.boxes.map((b) => b.offset);
      table.push(`${label} ${prev} -> ${a.text} ${dir}: boxes at ${JSON.stringify(offs)} dirs ${JSON.stringify([...new Set(a.boxes.map((b) => b.dir))])}; digits that differ ${JSON.stringify(want)}`);
      if (a.boxes.some((b) => b.dir !== dir)) problems.push(`${label}: a ${dir} change gave boxes of direction ${JSON.stringify(a.boxes.map((b) => b.dir))}`);
      if (JSON.stringify(offs) !== JSON.stringify(want)) problems.push(`${label} ${prev} -> ${a.text}: the moving digits are at ${JSON.stringify(offs)}, the digits that differ are at ${JSON.stringify(want)}`);
      await page.waitForTimeout(1300); const rest = (await snap(page))!; if (rest.boxCount !== 0) problems.push(`${label}: ${rest.boxCount} digit box(es) still there 1.3 s after the change (no digit box at rest)`);
    }
    const b0 = await birthsInTag(page); await page.waitForTimeout(3000); if ((await birthsInTag(page)) !== b0) problems.push(`${label}: a digit moved while the price stayed the same`);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const v of VARIANTS) test(`2. Arena head, ${v.width} ${v.theme}: the text is always one real price that was sent, at every frame, also during a motion`, async ({ browser }) => {
  const label = `2 ${v.width}`; let k = 0; const { ctx, page, feed } = await openPage(browser, BASE(), { ...v, url: '/arena?coin=btc&tf=1h', everyMs: 150 });
  try {
    if (!(await settleOn(page, feed, 'body', '64000.10'))) { problems.push(`${label}: no live price of 64000.10; ${diagOf()}`); return; }
    feed.sent.length = 0; feed.sent.push('64000.10', '64001.40'); feed.gen = (sym) => (sym === BTC ? (64000.3 + (k++) * 7.7).toFixed(2) : undefined);   /* the price before the stream is a price that was sent too */
    const samples = await page.evaluate(() => new Promise<[string, string, string | null][]>((res) => { const out: [string, string, string | null][] = []; const t0 = performance.now(); const f = () => { const el = document.querySelector('[data-qa392]') as HTMLElement | null; if (el) out.push([el.textContent ?? '', el.innerText, el.getAttribute('data-price')]); if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(out); }; f(); }));
    feed.gen = null; const sent = feed.sent.map(Number); const texts = new Set(samples.map((x) => x[0]));
    say(`${label}: ${samples.length} frames, ${texts.size} distinct texts, ${new Set(sent).size} distinct prices sent`);
    if (texts.size < 3) problems.push(`${label}: only ${texts.size} distinct price texts in 3 s of changing prices (the control that the price moves)`);
    const bad = (why: string, x: string) => problems.push(`${label}: ${why}: ${JSON.stringify(x)}`);
    for (const [t, i, p] of samples) { if (t !== i) { bad('textContent differs from innerText', `${t} | ${i}`); break; } if (!SINGLE_PRICE.test(t)) { bad('the text is not one single price', t); break; } if (!isSent(sent, t)) { bad('the text is a price that was never sent', t); break; } if (p == null || !sent.includes(Number(p))) { bad('data-price is not a price that was sent', String(p)); break; } if (Math.abs(priceNum(t) - Number(p)) > 0.5 * Math.pow(10, -decimalsOf(t)) + 1e-9) { bad('the text and data-price are different numbers', `${t} vs ${p}`); break; } }
  } finally { await ctx.close().catch(() => undefined); }
});

test('3. Arena head, 1280 dark: no motion on the first price, a change of coin, a change of timeframe, the return of a hidden tab, or after offline; a normal change moves afterwards', async ({ browser }) => {
  const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/arena?coin=btc&tf=1h' });
  const born = () => page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born);
  try {
    if (!(await waitTagged(page, 'body', 64000.1))) { problems.push('3: no live price of 64000.10'); return; }
    await page.waitForTimeout(6000);
    /* a. the Arena's first price comes from the stand-in read and the test's feed sends another one: that is a real change. The births of the opening are printed; once the page shows the fed price, a constant price must give 0 boxes. */
    const opening = await page.evaluate(() => (window as unknown as { __lp: { births: unknown[] } }).__lp.births); if (opening.length) say(`3a opening: ${opening.length} box(es) while the stand-in read was replaced by the fed price: ${JSON.stringify(opening.slice(0, 6))}`);
    await page.evaluate(() => { const lp = (window as unknown as { __lp: { born: number; births: unknown[] } }).__lp; lp.born = 0; lp.births = []; }); await page.waitForTimeout(6000);
    if ((await born()) !== 0) problems.push(`3a first price: ${await born()} digit box(es) were born although the fed price stayed constant at 64000.10 for 6 s`);
    const control = async (name: string, price: string, coin = BTC) => { const b = await born(); feed.map[coin] = price; const end = Date.now() + 4000; while (Date.now() < end && (await born()) === b) await page.waitForTimeout(80); if ((await born()) === b) problems.push(`3 control after ${name}: a normal change to ${price} did not move (the case proves nothing)`); await page.waitForTimeout(1500); };
    /* b and c. a change of coin with the coin list, a change of timeframe with its button (the Arena reads its address once, when it opens) */
    let b = await born(); await page.locator('[data-testid="scanner-trigger"]').first().click({ timeout: 8000 }).catch(() => undefined); const row = page.locator('[data-testid="scanner-row-eth"]').first();
    if ((await row.count()) === 0) problems.push('3b: the coin list has no ETH row (scanner-row-eth), so a coin change cannot be made by the test');
    else {
      await row.click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(5000);
      const onEth = await tagBtc(page, 'body', 3000.1); if (!onEth) problems.push(`3b: after the coin change no live price of 3000.10 (ETH) is on the page; the head says ${JSON.stringify((await page.evaluate(() => (document.body.innerText || '').slice(0, 240).replace(/\\s+/g, ' '))))}; ${diagOf()}`);
      if ((await born()) !== b) problems.push(`3b change of coin: ${(await born()) - b} digit box(es) appeared (BTC price to ETH price is not a price change)`);
      if (onEth) await control('the coin change', '3012.20', 'ETHUSDT');
      b = await born(); const tfBtn = page.locator('button, span, div').filter({ hasText: /^4h$/ }).first();
      if ((await tfBtn.count()) === 0) problems.push('3c: no 4h button on the chart, so a timeframe change cannot be made by the test'); else { await tfBtn.click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(5000); if ((await born()) !== b) problems.push(`3c change of timeframe: ${(await born()) - b} digit box(es) appeared`); }
      /* as a person does it: the mouse leaves the bar first (a resting mouse opens the list by itself after 0.8 s, and a click then closes it), one click on the bar, one on the row; every step says what it found */
      const steps: string[] = []; await page.mouse.move(640, 860); await page.waitForTimeout(600);
      await page.locator('[data-arena-part="coin-picker"]').first().click({ timeout: 8000 }).then(() => steps.push('bar clicked'), (e) => steps.push(`bar: ${String(e).slice(0, 260)}`)); await page.waitForTimeout(800);
      steps.push(`rows ${JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid^="scanner-row-"]')).slice(0, 6).map((e) => e.getAttribute('data-testid'))))}, open ${await page.locator('[data-arena-part="coin-picker"]').first().getAttribute('aria-expanded').catch(() => '?')}`);
      await page.locator('[data-testid="scanner-row-btc"]').first().click({ timeout: 8000 }).then(() => steps.push('BTC clicked'), (e) => steps.push(`BTC row: ${String(e).slice(0, 260)}`)); say(`3b2 steps: ${steps.join(' | ')}`);
      const back = await waitTagged(page, 'body', 64000.1, 20_000); table.push(`3 back to BTC: ${back}`); if (!back) problems.push(`3b2: the way back from ETH to BTC did not show BTC's price; ${diagOf()}`);
    }
  } finally { await ctx.close().catch(() => undefined); }
});

test('3de. Arena head, 1280 dark: the return of a hidden tab and the return from offline: the first change does not move, the next one does', async ({ browser }) => {
  const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/arena?coin=btc&tf=1h' });
  const born = () => page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born); let b = 0;
  const seen = async (name: string, price: string, ms: number) => { const t0 = Date.now(); feed.map[BTC] = price; const ok = await waitTagged(page, 'body', Number(price), ms); table.push(`3de ${name}: ${price} on the page after ${Date.now() - t0} ms (${ok})`); if (!ok) problems.push(`3de ${name}: ${price} did not reach the page in ${ms} ms; ${diagOf()}`); await page.waitForTimeout(1500); return ok; };
  const control = async (name: string, price: string) => { const b1 = await born(); feed.map[BTC] = price; const end = Date.now() + 6000; while (Date.now() < end && (await born()) === b1) await page.waitForTimeout(80); if ((await born()) === b1) problems.push(`3 control after ${name}: a normal change to ${price} did not move; the head says ${JSON.stringify((await snap(page))?.text)}`); await page.waitForTimeout(1500); };
  try {
    if (!(await settleOn(page, feed, 'body', '64000.10'))) { problems.push(`3de: no live price of 64000.10; ${diagOf()}`); return; }
    await control('the start', '64012.30');
    /* d. the return of a hidden tab */
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => (window as unknown as { __hid?: boolean }).__hid === true }); (window as unknown as { __hid: boolean }).__hid = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(400); await page.evaluate(() => { (window as unknown as { __hid: boolean }).__hid = false; document.dispatchEvent(new Event('visibilitychange')); });
    b = await born(); await seen('hidden tab', '64020.40', 20_000); if ((await born()) !== b) problems.push(`3d return of a hidden tab: ${(await born()) - b} digit box(es) appeared on the first price after the return`);
    await control('the hidden tab', '64035.55');
    /* e. after the browser was offline */
    await ctx.setOffline(true); await page.waitForTimeout(700); await ctx.setOffline(false); await page.waitForTimeout(400);
    b = await born(); await seen('offline', '64050.70', 75_000); if ((await born()) !== b) problems.push(`3e after offline: ${(await born()) - b} digit box(es) appeared on the first price after the browser came back`);
    await control('offline', '64061.85');
  } finally { await ctx.close().catch(() => undefined); }
});

test('3f. Arena head, 1280 dark: the price changes TWICE while the tab is hidden: back on the screen the first change does not move, the next one does', async ({ browser }) => {
  const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/arena?coin=btc&tf=1h' });
  const born = () => page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born);
  try {
    if (!(await settleOn(page, feed, 'body', '64000.10'))) { problems.push(`3f: no live price of 64000.10; ${diagOf()}`); return; }
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => (window as unknown as { __hid?: boolean }).__hid === true }); (window as unknown as { __hid: boolean }).__hid = true; document.dispatchEvent(new Event('visibilitychange')); });
    let b = await born(); feed.map[BTC] = '64020.40'; await page.waitForTimeout(1800); feed.map[BTC] = '64030.40'; await page.waitForTimeout(1800);   // two changes while the tab is hidden
    await page.evaluate(() => { (window as unknown as { __hid: boolean }).__hid = false; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1200);
    b = await born(); feed.map[BTC] = '64041.40'; await page.waitForTimeout(3500);
    const first = (await born()) - b; table.push(`3f hidden twice, then back: the first change after the return gave ${first} box(es)`);
    if (first !== 0) problems.push(`3f: the first change after the tab came back moved (${first} digit box(es)) although the tab had been hidden for two changes (the hidden mark is used up by the first hidden change)`);
    b = await born(); feed.map[BTC] = '64055.40'; const end = Date.now() + 4000; while (Date.now() < end && (await born()) === b) await page.waitForTimeout(80);
    if ((await born()) === b) problems.push('3f control: the NEXT change after the return did not move');
  } finally { await ctx.close().catch(() => undefined); }
});

test('3g. Arena head, 1280 dark: the feed goes down, the price changes twice, the feed is back: the first live price does not move, the next change does', async ({ browser }) => {
  const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/arena?coin=btc&tf=1h', before: async (pg, fd) => { await pg.route(/\/api\/proxy\?type=binance-24hr/, async (route) => { if (fd.link === 'down') await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }); else await route.fallback(); }); } });   /* while the feed is down the backup read fails too (the backup feed moves prices by rule; this case is about the feed that is simply gone) */
  const born = () => page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born);
  try {
    if (!(await settleOn(page, feed, 'body', '64000.10'))) { problems.push(`3g: no live price of 64000.10; ${diagOf()}`); return; }
    const opened0 = feed.opened; linkDown(feed); await page.waitForTimeout(2500); feed.map[BTC] = '64020.40'; await page.waitForTimeout(2500); feed.map[BTC] = '64030.40'; await page.waitForTimeout(4000);   // down for about 9 s: two changes that cannot arrive
    const during = await born(); const b0 = during; linkUp(feed);
    const end = Date.now() + 60_000; while (Date.now() < end && feed.opened === opened0) await page.waitForTimeout(500);
    if (feed.opened === opened0) { problems.push('3g: the page did not reconnect within 60 s after the feed was served again (the case cannot judge)'); return; }
    await page.waitForTimeout(4000); const first = (await born()) - b0; table.push(`3g feed down and back: reconnected (sockets served ${opened0} -> ${feed.opened}); the first live price after connecting gave ${first} box(es)`);
    if (first !== 0) problems.push(`3g: the first live price after the feed came back moved (${first} digit box(es)); its birth: ${JSON.stringify(await page.evaluate(() => (window as unknown as { __lp: { births: unknown[] } }).__lp.births.slice(-3)))}`);
    const b = await born(); feed.map[BTC] = '64052.40'; const end2 = Date.now() + 4000; while (Date.now() < end2 && (await born()) === b) await page.waitForTimeout(80);
    if ((await born()) === b) problems.push('3g control: the NEXT change after the feed was back did not move');
  } finally { await ctx.close().catch(() => undefined); }
});

test('3h. Arena head, 1280 dark: the BACKUP FEED (the price socket refused from the first connect; /api/proxy?type=binance-24hr answered by the test: 64000, then 64015, then 64032): the first read does not move, the third read does', async ({ browser }) => {
  const reads: string[] = []; const PRICES = ['64000', '64015', '64032'];
  const { ctx, page } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/arena?coin=btc&tf=1h', feed: { link: 'down' }, before: async (pg) => { await pg.route(/\/api\/proxy\?type=binance-24hr/, async (route) => { const p = PRICES[Math.min(reads.length, PRICES.length - 1)]; reads.push(p); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ symbol: 'BTCUSDT', lastPrice: p, priceChangePercent: '1.20', highPrice: '64100', lowPrice: '63800' }]) }); }); } });
  const born = () => page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born);
  /* every price the Arena's head showed, with its time, and the moment the page first said "backup feed": the rule is that the FIRST change after the feed is back does not move, and the head's price can change more than once before the first backup read */
  type Seq = { ok: number | null; prices: { t: number; p: string | null }[] };
  try {
    await page.evaluate(() => { const w = window as unknown as { __seq: Seq }; w.__seq = { ok: null, prices: [] }; const f = () => { const q = w.__seq; const e = document.querySelector('[data-testid="live-price"]'); const p = e ? e.getAttribute('data-price') : null; if (e && (q.prices.length === 0 || q.prices[q.prices.length - 1].p !== p)) q.prices.push({ t: Math.round(performance.now()), p }); if (q.ok == null && /backup feed/i.test(document.body.innerText)) q.ok = Math.round(performance.now()); requestAnimationFrame(f); }; f(); });
    if (!(await waitTagged(page, 'body', 64000, 60_000))) { problems.push(`3h: no live price of 64000 from the backup feed (reads so far: ${JSON.stringify(reads)}); ${diagOf()}`); return; }
    await page.waitForTimeout(4000); const status = await page.evaluate(() => /backup feed/i.test(document.body.innerText));
    const b1 = await born(); table.push(`3h backup feed: first read ${reads[0]}: ${b1} box(es); the page says backup feed: ${status}`);
    const seq = await page.evaluate(() => { const w = window as unknown as { __seq: Seq; __lp: { births: { t: number; host: string | null }[] } }; return { ...w.__seq, births: w.__lp.births.map((x) => ({ t: x.t, host: x.host })) }; }); say(`3h sequence: ${JSON.stringify(seq)}`);
    if (seq.ok == null) problems.push('3h: the moment of "backup feed" was not seen, so the first change after it cannot be named');
    else {
      const changes = seq.prices.slice(1), after = changes.filter((c) => c.t >= seq.ok! - 50), first = after[0]; table.push(`3h: ${changes.length} price change(s), ${after.length} after "backup feed"; the first: ${JSON.stringify(first ?? null)}`);
      if (seq.births.some((x) => x.t < seq.ok! - 50)) problems.push(`3h: a digit moved before the feed was back (${JSON.stringify(seq.births)})`);
      if (first && seq.births.some((x) => Math.abs(x.t - first.t) < 60)) problems.push(`3h: the first change after the feed came back moved (${JSON.stringify(first)}, ${JSON.stringify(seq.births)})`);
      if (b1 > 0 && after.length < 2) problems.push(`3h: ${b1} box(es) although only ${after.length} change(s) came after the feed was back`);
    }
    if (!status) problems.push('3h: the page does not say "backup feed" although the socket was refused (the case may not be on the backup feed)');
    const end = Date.now() + 75_000; while (Date.now() < end && reads.length < 3) await page.waitForTimeout(1000);
    await page.waitForTimeout(3000); const b3 = await born();
    table.push(`3h backup feed: reads ${JSON.stringify(reads)}; boxes after the third: ${b3}`);
    if (reads.length < 3) problems.push(`3h: only ${reads.length} backup read(s) in 75 s (the case cannot judge the third)`); else if (b3 < 1) problems.push('3h: the third read of the backup feed (64032) did not move (prices must move on the backup feed)');
  } finally { await ctx.close().catch(() => undefined); }
});

test('4. Arena head, 1280 dark: a fast market, 10 prices a second for 5 seconds: a started motion plays to its end, the text is always the newest price', async ({ browser }) => {
  let k = 0; const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/arena?coin=btc&tf=1h', everyMs: 100 });
  try {
    if (!(await settleOn(page, feed, 'body', '64000.10'))) { problems.push('4: no live price of 64000.10'); return; }
    feed.sent.length = 0; feed.gen = (sym) => (sym === BTC ? (64000.2 + (k++) * 3.3).toFixed(2) : undefined);
    const r = await page.evaluate(() => new Promise<{ frames: number; off: number; maxBoxes: number }>((res) => { let frames = 0, off = 0, maxBoxes = 0; const t0 = performance.now(); const f = () => { const el = document.querySelector('[data-qa392]') as HTMLElement | null; if (el) { frames++; const txt = el.textContent ?? ''; const dec = (txt.split('.')[1] ?? '').length; const t = Number(txt.replace(/[$,\s]/g, '')), p = Number(el.getAttribute('data-price')); if (!(Math.abs(t - p) <= 0.5 * Math.pow(10, -dec) + 1e-9)) off++; maxBoxes = Math.max(maxBoxes, el.querySelectorAll('.live-price-digit').length); } if (performance.now() - t0 < 5000) requestAnimationFrame(f); else res({ frames, off, maxBoxes }); }; f(); }));
    const sentN = feed.sent.length; feed.gen = null; feed.map[BTC] = (64000.2 + k * 3.3).toFixed(2); await page.waitForTimeout(2500);
    const rec = await page.evaluate(() => { const lp = (window as unknown as { __lp: { births: { t: number; inTag: boolean }[]; lives: { life: number; inTag: boolean }[] } }).__lp; return { births: lp.births.filter((b) => b.inTag).map((b) => b.t), lives: lp.lives.filter((l) => l.inTag).map((l) => l.life) }; });
    const starts: number[] = []; for (const t of rec.births) if (!starts.length || t - starts[starts.length - 1] > 40) starts.push(t);
    const gaps = starts.slice(1).map((t, i) => Math.round(t - starts[i])); const minLife = rec.lives.length ? Math.round(Math.min(...rec.lives)) : -1; const maxLife = rec.lives.length ? Math.round(Math.max(...rec.lives)) : -1;
    const fin = (await snap(page))!; const lastSent = feed.map[BTC]!;
    say(`4: ${sentN} prices sent in 5 s; ${r.frames} frames; ${starts.length} motions; gaps between starts ${JSON.stringify(gaps)} ms; box lives min ${minLife} max ${maxLife} ms over ${rec.lives.length} boxes; frames with the text differing from data-price ${r.off}; after the stream ${fin.boxCount} boxes, text ${fin.text}`);
    table.push(`4 fast market: ${sentN} sent, ${starts.length} motions, start gaps ${JSON.stringify(gaps)}, lives ${minLife}..${maxLife} ms, text differs ${r.off}`);
    if (sentN < 20) problems.push(`4: only ${sentN} prices were sent in 5 s (the control that the market was fast)`);
    if (starts.length < 1) problems.push('4: no motion at all under a fast market');
    if (rec.lives.length && minLife < 600) problems.push(`4: a motion box lived only ${minLife} ms under a fast market (a started motion must play to its end, at least 600 ms)`);
    if (gaps.some((g) => g < 600)) problems.push(`4: a new motion started ${Math.min(...gaps)} ms after the last one (a motion is not restarted inside its 700 ms)`);
    if (r.off > 0) problems.push(`4: in ${r.off} frame(s) the text was not the newest price (data-price)`);
    if (fin.boxCount !== 0) problems.push(`4: ${fin.boxCount} digit box(es) left after the stream ended`);
    if (Math.abs(priceNum(fin.text) - Number(lastSent)) > 0.5 * Math.pow(10, -decimalsOf(fin.text)) + 1e-9) problems.push(`4: after the stream the text ${fin.text} is not the last price sent ${lastSent}`);
  } finally { await ctx.close().catch(() => undefined); }
});

test('RESULT A', async () => { say('TABLE:\n' + table.join('\n')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
