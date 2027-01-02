/* ROW 392, PART C: cases 9 to 12, on the runner's own build of PR #3830 (a18a52f47 or later). Prices are FED BY THE TEST (synthetic price socket).
 *   9  A PRICE MARKED OLD does not move: the Binance-only coins' last-good flag (store.binanceOnlyStaleAt, set through the market provider's own setStore, found from the page's React tree) on a Binance-only coin's row; controls: the same row moves when the flag is off, and BTC still moves while the flag is on.
 *  10  CONTROL: levels, entries and calculator fields NEVER animate: on Arena, Calc, Alerts and Journal with every price moving for 5 s no digit box is ever inside an input, a form, an entry / level / EMA / strategy-call block, and the Calc page never has a digit box at all.
 *  11  THE HEATMAP under reduced motion: no digit box at all on the Scanner's tiles (data-plain) for 6 s of moving prices; control, same page with motion allowed: the tiles' prices DO move, in their own ink (no rise / fall colour on a coloured tile).
 *  12  THE PAGE DOES NOT GROW: the watchlist's and the page's scroll height are the same at every sample (10 s) with moving prices and with still prices, at 1280 and 390.
 * Local database run only; signed out; nothing is written. This cell proves no unit test. */
import { test, expect, type Page } from '@playwright/test';
import { UNIVERSE_BINANCE_ONLY } from '../../lib/coins';
import { BTC, openPage, waitTagged, tagBtc, birthsInTag, stablePrice, type Feed, diagOf } from './_price392';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[PRICE392C] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const problems: string[] = []; const table: string[] = []; const notes: string[] = [];
/** every symbol moves at every tick: its stable price, plus 0.13 on every second tick */
const moving = (): NonNullable<Feed['gen']> => { const n: Record<string, number> = {}; return (sym) => { n[sym] = (n[sym] ?? 0) + 1; return (Number(stablePrice(sym)) + (n[sym] % 2 ? 0.13 : 0)).toFixed(2); }; };
type SetStoreFn = (fn: (p: { coins: Record<string, Record<string, unknown>>; binanceOnlyStaleAt?: number | null }) => unknown) => void;
async function setStore(page: Page, patch: { stale?: number | null; coin?: { id: string; price: number } }): Promise<{ ok: boolean; why?: string }> {
  return page.evaluate((patch) => {
    const el = document.querySelector('[data-testid="live-price"]'); if (!el) return { ok: false, why: 'no live price on the page' };
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber')); if (!key) return { ok: false, why: 'no React fiber key' };
    let f = (el as unknown as Record<string, { return?: unknown; memoizedProps?: { value?: { setStore?: unknown } } }>)[key] as { return?: unknown; memoizedProps?: { value?: { setStore?: unknown } } } | null; let fn: SetStoreFn | null = null as SetStoreFn | null;
    for (let i = 0; f && i < 600; i++, f = f.return as typeof f) { const v = f.memoizedProps?.value; if (v && typeof v.setStore === 'function') { fn = v.setStore as SetStoreFn; break; } } if (!fn) return { ok: false, why: 'the market provider was not found in the React tree' };
    (fn as SetStoreFn)((prev) => { const next = { ...prev } as { coins: Record<string, Record<string, unknown>>; binanceOnlyStaleAt?: number | null }; if (patch.stale !== undefined) next.binanceOnlyStaleAt = patch.stale; if (patch.coin) next.coins = { ...prev.coins, [patch.coin.id]: { ...(prev.coins[patch.coin.id] ?? {}), price: patch.coin.price } }; return next; }); return { ok: true };
  }, patch);
}
async function born(page: Page, tag = true) { return tag ? birthsInTag(page) : page.evaluate(() => (window as unknown as { __lp: { born: number } }).__lp.born); }

/* 9 */
test('9. a price marked old does not move (a Binance-only coin with the last-good flag on); the controls move', async ({ browser }) => {
  const ids = Object.values(UNIVERSE_BINANCE_ONLY); const { ctx, page, feed } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/markets' });
  try {
    feed.map[BTC] = '64000.10'; if (!(await waitTagged(page, 'body', 64000.1, 45_000))) { notes.push('9: no BTC live price on /markets: the case cannot run'); say(notes[notes.length - 1]); return; }
    await page.waitForTimeout(4000);
    /* a Binance-only coin is given a price through the store; the element with that price is its row's */
    let found: string | null = null;
    for (const id of ids.slice(0, 18)) { const r = await setStore(page, { coin: { id, price: 123.4 } }); if (!r.ok) { notes.push(`9: ${r.why}`); break; } await page.waitForTimeout(600); const n = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="live-price"]')).filter((e) => Math.abs(Number(e.getAttribute('data-price')) - 123.4) < 0.001).length); if (n > 0) { found = id; break; } }
    if (!found) { notes.push('9: NOT TESTED for a Binance-only coin: no row of a Binance-only coin shows a live price on /markets in this build (the mark-old path was not reached); the BTC control below still runs'); say(notes[notes.length - 1]); }
    else {
      await page.evaluate(() => { document.querySelectorAll('[data-qa392]').forEach((e) => e.removeAttribute('data-qa392')); const e = Array.from(document.querySelectorAll('[data-testid="live-price"]')).find((x) => Math.abs(Number(x.getAttribute('data-price')) - 123.4) < 0.001); e?.setAttribute('data-qa392', 'x'); });
      await page.waitForTimeout(3500);
      await setStore(page, { stale: Date.now() }); const b0 = await born(page); await setStore(page, { coin: { id: found, price: 123.5 } }); await page.waitForTimeout(2500);
      const staleMoved = (await born(page)) - b0; table.push(`9 ${found}: flag ON: 123.4 -> 123.5: ${staleMoved} box(es)`); if (staleMoved > 0) problems.push(`9: a price marked old (${found}, last-good flag on) moved: ${staleMoved} digit box(es)`);
      await setStore(page, { stale: null }); await page.waitForTimeout(800); const b1 = await born(page); await setStore(page, { coin: { id: found, price: 123.7 } }); await page.waitForTimeout(2500);
      const freshMoved = (await born(page)) - b1; table.push(`9 ${found}: flag OFF: 123.5 -> 123.7: ${freshMoved} box(es)`); if (freshMoved === 0) problems.push(`9: CONTROL: with the flag off the same row did not move either (the case proves nothing)`);
    }
    /* control 2: BTC moves while the flag is on (BTC is not a Binance-only coin) */
    await tagBtc(page, 'body', 64000.1); await setStore(page, { stale: Date.now() }); const b2 = await born(page); feed.map[BTC] = '64041.35'; await page.waitForTimeout(3500);
    const btcMoved = (await born(page)) - b2; table.push(`9 BTC with the flag on: ${btcMoved} box(es)`); if (btcMoved === 0) problems.push('9: CONTROL: BTC did not move while the flag was on (the flag must only stop the Binance-only coins)');
  } finally { await ctx.close().catch(() => undefined); }
});

/* 10 */
test('10. CONTROL: levels, entries and calculator fields never animate (Arena, Calc, Alerts, Journal, every price moving)', async ({ browser }) => {
  for (const url of ['/arena?coin=btc&tf=1h', '/calc', '/alerts', '/journal']) {
    const { ctx, page } = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url, everyMs: 500, feed: { gen: moving() } });
    try {
      await page.waitForTimeout(9000);
      const r = await page.evaluate(() => new Promise<{ pricesOnPage: number; boxesTotalMax: number; violations: string[]; places: string[] }>((res) => {
        const BAD = 'input, textarea, select, form, [data-testid="ema-signal-over"], [data-testid="strategy-call-last-signal"], .strat-call-host, [class*="level" i], [data-testid*="level" i], [data-testid*="entry" i], [class*="calc" i]';
        const places = Array.from(document.querySelectorAll('[data-testid="live-price"]')).map((e) => `${e.parentElement?.className || e.parentElement?.tagName}`.slice(0, 40)); let boxesTotalMax = 0; const violations: string[] = []; const t0 = performance.now();
        const f = () => { const boxes = document.querySelectorAll('.live-price-digit'); boxesTotalMax = Math.max(boxesTotalMax, boxes.length); boxes.forEach((b) => { const bad = b.closest(BAD); if (bad && violations.length < 3) violations.push(`${bad.tagName}.${String(bad.className).slice(0, 40)}`); }); if (performance.now() - t0 < 5000) requestAnimationFrame(f); else res({ pricesOnPage: places.length, boxesTotalMax, violations, places: [...new Set(places)].slice(0, 6) }); }; f();
      }));
      table.push(`10 ${url}: ${r.pricesOnPage} live prices on the page (in ${JSON.stringify(r.places)}); most digit boxes at once ${r.boxesTotalMax}; inside a level / entry / field / form: ${r.violations.length}`);
      if (r.violations.length) problems.push(`10 ${url}: a digit box inside ${r.violations.join(', ')} (levels, entries and fields must never animate)`);
      if (url === '/calc' && r.boxesTotalMax > 0) problems.push(`10 /calc: ${r.boxesTotalMax} digit box(es) on the Calculator page (it has no live price to show)`);
    } finally { await ctx.close().catch(() => undefined); }
  }
});

/* 11 */
test('11. the heatmap tiles (Scanner), 1280: reduced motion: no digit box at all; control with motion allowed: the prices move in their own ink', async ({ browser }) => {
  const r1 = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/scanner', reduced: true, everyMs: 600, feed: { gen: moving() } });
  try {
    await r1.page.waitForTimeout(10_000); const tiles = await r1.page.evaluate(() => document.querySelectorAll('[data-testid="live-price"][data-plain]').length);
    if (tiles < 3) { problems.push(`11: only ${tiles} heatmap tile price(s) (data-plain) on /scanner (the case needs the tiles)`); }
    else { const b = await born(r1.page, false); await r1.page.waitForTimeout(6000); const d = (await born(r1.page, false)) - b; table.push(`11 reduced motion: ${tiles} tiles, ${d} digit box(es) in 6 s of moving prices (born before the window ${b})`); if (b > 0 || d > 0) problems.push(`11: ${b + d} digit box(es) on the heatmap under reduced motion (it must start no motion at all)`); }
  } finally { await r1.ctx.close().catch(() => undefined); }
  const r2 = await openPage(browser, BASE(), { width: 1280, theme: 'dark', url: '/scanner', everyMs: 600, feed: { gen: moving() } });
  try {
    await r2.page.evaluate(() => { (window as unknown as { __lp: { hold: boolean } }).__lp.hold = true; }); await r2.page.waitForTimeout(12_000);
    const c = await r2.page.evaluate(() => { const box = document.querySelector('[data-testid="live-price"][data-plain] .live-price-digit') as HTMLElement | null; if (!box) return null; box.getAnimations().forEach((a) => { a.pause(); a.currentTime = 100; }); const host = box.closest('[data-testid="live-price"]') as HTMLElement; return { boxes: document.querySelectorAll('[data-plain] .live-price-digit').length, box: getComputedStyle(box).color, host: getComputedStyle(host).color, anims: box.getAnimations().map((a) => (a as CSSAnimation).animationName) }; });
    if (!c) problems.push('11 control: with motion allowed no digit box appeared on a heatmap tile in 12 s (the control that the tiles move)');
    else { table.push(`11 control: ${c.boxes} boxes on tiles; box colour ${c.box} vs its tile text ${c.host}; animations ${JSON.stringify(c.anims)}`); if (c.box !== c.host) problems.push(`11 control: a digit on a coloured tile is ${c.box}, not the tile's own ink ${c.host} (no rise / fall colour there)`); if (c.anims.some((n) => /tint/.test(n))) problems.push(`11 control: a tile digit runs a colour animation (${c.anims.join(', ')})`); }
  } finally { await r2.ctx.close().catch(() => undefined); }
});

/* 12 */
for (const width of [1280, 390]) test(`12. watchlist, ${width}: the list's and the page's scroll height are the same with and without moving prices`, async ({ browser }) => {
  const seen: Record<string, { list: number[]; page: number[] }> = {};
  for (const mode of ['still', 'moving'] as const) {
    const { ctx, page } = await openPage(browser, BASE(), { width, theme: 'dark', url: '/dashboard', everyMs: 500, feed: { gen: mode === 'moving' ? moving() : null } });
    try {
      await page.locator('[data-testid="csb2-coin-list"] .csb2-card').first().waitFor({ state: 'attached', timeout: 40_000 }).catch(() => undefined); await page.waitForTimeout(8000);
      seen[mode] = await page.evaluate(() => new Promise<{ list: number[]; page: number[] }>((res) => { const list = new Set<number>(), pg = new Set<number>(); const t0 = performance.now(); const tick = () => { const l = document.querySelector('[data-testid="csb2-coin-list"]') as HTMLElement | null; if (l) list.add(l.scrollHeight); pg.add(document.documentElement.scrollHeight); if (performance.now() - t0 < 10_000) setTimeout(tick, 100); else res({ list: [...list], page: [...pg] }); }; tick(); }));
    } finally { await ctx.close().catch(() => undefined); }
  }
  table.push(`12 ${width}: still list ${JSON.stringify(seen.still.list)} page ${JSON.stringify(seen.still.page)} | moving list ${JSON.stringify(seen.moving.list)} page ${JSON.stringify(seen.moving.page)}`);
  if (seen.moving.list.length > 1 || seen.moving.page.length > 1) problems.push(`12 ${width}: the height changed while prices moved (list ${JSON.stringify(seen.moving.list)}, page ${JSON.stringify(seen.moving.page)})`);
  if (seen.still.list.length !== 1 || seen.still.page.length !== 1) problems.push(`12 ${width}: the height was not steady even with still prices (list ${JSON.stringify(seen.still.list)}, page ${JSON.stringify(seen.still.page)}): the case cannot judge`);
  else if (seen.still.list[0] !== seen.moving.list[0] || seen.still.page[0] !== seen.moving.page[0]) problems.push(`12 ${width}: the height with moving prices (list ${seen.moving.list[0]}, page ${seen.moving.page[0]}) is not the height with still prices (list ${seen.still.list[0]}, page ${seen.still.page[0]})`);
});

test('RESULT C', async () => { say('TABLE:\n' + table.join('\n')); if (notes.length) say(`NOT TESTED / notes:\n${notes.join('\n')}`); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
