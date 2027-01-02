/* ROW 392 helpers (PM, 2 Jan 2027): live coin prices animate when they change. Everything here is driven by the TEST: the price socket is the synthetic one (qa/e2e/_fixtures.ts installSyntheticSocket) and its price comes from `feed`, so each case knows which price was sent when. A page recorder watches every digit box (.live-price-digit) come and go (when, which way, how long it lived) and the layout shift. */
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { WebSocketRoute } from '@playwright/test';
import { synthCombinedFrame } from '../syntheticMarket.mjs';
import { signedInContext, gotoSignedIn } from './_auth';

export const BTC = 'BTCUSDT';
export type Feed = {
  /** a fixed price for a symbol; every other symbol stays at its own stable price (nothing else moves) */
  map: Record<string, string | undefined>;
  /** when set, asked for every symbol at every tick (return undefined to use the map / the stable price) */
  gen: ((sym: string) => string | undefined) | null;
  /** every BTC price that was really sent, in order */
  sent: string[];
  /** the price link: 'down' refuses every new socket at once and closes the open ones (the page sees a failed feed, then connecting); 'live' serves them */
  link: 'live' | 'down';
  /** the sockets served and open now, and how many were ever served */
  sockets: WebSocketRoute[]; opened: number;
};
/** the feed goes down (open sockets close, new ones are refused) */
export function linkDown(feed: Feed) { feed.link = 'down'; for (const ws of feed.sockets.splice(0)) { try { ws.close(); } catch { /* gone */ } } }
/** the feed is served again: the page's own reconnect finds it */
export function linkUp(feed: Feed) { feed.link = 'live'; }
/** a stable, plausible price for a symbol that the case does not drive */
export const stablePrice = (sym: string): string => { let h = 7; for (const c of sym) h = (h * 31 + c.charCodeAt(0)) % 100003; return (20 + (h % 90000) / 100).toFixed(2); };

export const RECORDER = `(() => {
  const w = window; w.__lp = { born: 0, births: [], lives: [], cls: 0, hold: false };
  const born = new Map();
  const scan = (n, add, now) => { if (!n || n.nodeType !== 1) return; const els = []; if (n.matches && n.matches('.live-price-digit')) els.push(n); if (n.querySelectorAll) n.querySelectorAll('.live-price-digit').forEach((e) => els.push(e));
    for (const e of els) { if (add) { const inTag = !!e.closest('[data-qa392]'); born.set(e, { t: now, inTag }); w.__lp.born++; const host = e.closest('[data-testid="live-price"]'); w.__lp.births.push({ t: Math.round(now), dir: e.getAttribute('data-dir'), text: e.textContent, inTag, plain: !!e.closest('[data-plain]'), host: host ? (host.getAttribute('data-price') + ' "' + (host.textContent || '') + '"') : null, where: host && host.parentElement ? String(host.parentElement.className || host.parentElement.tagName).slice(0, 40) : null }); } else { const b = born.get(e); if (b) { w.__lp.lives.push({ life: now - b.t, dir: e.getAttribute('data-dir'), inTag: b.inTag }); born.delete(e); } } } };
  const mo = new MutationObserver((recs) => { const now = performance.now(); for (const r of recs) { r.addedNodes.forEach((n) => scan(n, true, now)); r.removedNodes.forEach((n) => scan(n, false, now)); } });
  const start = () => mo.observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) w.__lp.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) { /* no layout-shift entries */ }
  const st = window.setTimeout; window.setTimeout = function (fn, ms, ...a) { if (w.__lp.hold && ms === 700) ms = 3600000; return st.call(window, fn, ms, ...a); };
})();`;

/** every price changes every 1.5 s, by the clock: a price that flips at every frame sent can be read in step with the page's one-second reading and then never changes */
export const movingByClock = () => (sym: string): string => (Number(sym === BTC ? '64000.10' : stablePrice(sym)) + (Math.floor(Date.now() / 1500) % 5) * (sym === BTC ? 13 : 0.13)).toFixed(2);

export type Opts = { width: number; theme: 'dark' | 'light'; url: string; reduced?: boolean; everyMs?: number; /** opened as fixture account A: the Arena as a Pro member sees it, every coin open */ signedIn?: boolean; feed?: Partial<Feed>; /** runs on the page before it opens (routes of the case) */ before?: (page: Page, feed: Feed) => Promise<void> };
export async function openPage(browser: Browser, baseURL: string, o: Opts): Promise<{ ctx: BrowserContext; page: Page; feed: Feed }> {
  const feed: Feed = { map: { [BTC]: '64000.10', ETHUSDT: '3000.10' }, gen: null, sent: [], link: 'live', sockets: [], opened: 0, ...(o.feed ?? {}) };   /* BTC and ETH are fed their first price BEFORE the page opens: a page that first gets a stable price and then the case's price has seen a real change */
  const viewport = { width: o.width, height: o.width < 500 ? 844 : 900 };
  const ctx = o.signedIn ? await signedInContext(browser, 'a', { viewport, theme: o.theme, context: { baseURL, colorScheme: o.theme, reducedMotion: o.reduced ? 'reduce' : 'no-preference' } }) : await browser.newContext({ viewport, baseURL, colorScheme: o.theme, reducedMotion: o.reduced ? 'reduce' : 'no-preference', ...(o.width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  const page = await ctx.newPage();
  await page.addInitScript({ content: RECORDER });
  await page.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq-design-mode', 'terminal'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }, o.theme);
  const everyMs = o.everyMs ?? 150;
  await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com/, (ws) => {
    if (feed.link === 'down') { try { ws.close(); } catch { /* gone */ } return; }
    let symbols: string[] = [];
    try { const streams = new URL(ws.url()).searchParams.get('streams') ?? ''; symbols = streams.split('/').filter((s) => s.includes('@ticker')).map((s) => s.split('@')[0].toUpperCase()).filter(Boolean); } catch { /* default below */ }
    if (symbols.length === 0) symbols = ['BTCUSDT', 'ETHUSDT'];
    feed.sockets.push(ws); feed.opened += 1;
    const emit = () => { const now = Date.now(); for (const sym of symbols) { const v = feed.gen?.(sym) ?? feed.map[sym] ?? stablePrice(sym); if (sym === BTC) feed.sent.push(v); const parsed = JSON.parse(synthCombinedFrame(sym, now)) as { stream: string; data: Record<string, unknown> }; parsed.data.c = v; try { ws.send(JSON.stringify(parsed)); } catch { /* socket gone between ticks */ } } };
    emit(); const timer = setInterval(emit, everyMs);
    ws.onClose(() => { clearInterval(timer); feed.sockets = feed.sockets.filter((x) => x !== ws); });
  });
  /* THE ARENA HEAD'S PRICE IS THE CHART'S OWN LAST CLOSE while that close is fresh (< 15 s) and within 5 % of the store's price (lib/chartLastPrice.ts): the chart's candles are therefore served FAR from the fed price (40 %), so the head is always the store's price, which is the one the case feeds */
  await page.route(/\/api\/market\/klines\?/, async (route) => {
    const q = new URL(route.request().url()).searchParams; const sym = (q.get('symbol') ?? '').toUpperCase(); if (!sym) return route.fallback();
    const IV: Record<string, number> = { '1m': 60e3, '3m': 180e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3600e3, '2h': 7200e3, '4h': 14400e3, '6h': 21600e3, '12h': 43200e3, '1d': 86400e3, '1w': 604800e3 }; const raw = q.get('interval') ?? '1h'; const iv = IV[raw] ?? (Number.isFinite(Number(raw)) && Number(raw) > 0 ? Number(raw) * 60e3 : 3600e3);
    const far = Math.max(1e-9, Number(feed.map[sym] ?? stablePrice(sym)) * 0.4); const limit = Math.min(300, Number(q.get('limit') ?? 200)); const end = Number(q.get('end') ?? Date.now()); const open0 = Math.floor(Math.min(end, Date.now()) / iv) * iv;
    const rows = Array.from({ length: limit }, (_, i) => { const t = open0 - (limit - 1 - i) * iv; const w = 1 + Math.sin(i / 7) * 0.01; const c = far * w; return [t, String(far * w * 0.999), String(c * 1.003), String(c * 0.996), String(c), '100', t + iv - 1] as const; });
    if (q.get('source') === 'bybit') await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: rows.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    else await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
  await o.before?.(page, feed);
  if (o.signedIn) {
    await gotoSignedIn(page, '/dashboard'); await gotoSignedIn(page, o.url); const at = new URL(page.url()).pathname, want = o.url.split('?')[0];
    if (at !== want) throw new Error(`signed in, ${want} opened ${at}: nothing here would be about ${want}`);
    return { ctx, page, feed };
  }
  const r = await page.goto(o.url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if ((r?.status() ?? 0) !== 200) throw new Error(`the page did not open (HTTP ${r?.status()}) ${o.url}`);
  return { ctx, page, feed };
}
/** mark the live price element of BTC (its data-price is within 1.0 of `approx`) inside `scope`; returns how many were marked */
export async function tagBtc(page: Page, scope: string, approx: number): Promise<number> {
  return page.evaluate(({ scope, approx }) => {
    document.querySelectorAll('[data-qa392]').forEach((e) => e.removeAttribute('data-qa392'));
    let n = 0; for (const root of Array.from(document.querySelectorAll(scope))) for (const e of Array.from(root.querySelectorAll('[data-testid="live-price"]'))) { const p = Number(e.getAttribute('data-price')); if (Number.isFinite(p) && Math.abs(p - approx) < 1 && n === 0) { e.setAttribute('data-qa392', 'btc'); n++; } }
    return n;
  }, { scope, approx });
}
let lastDiag = '';
/** what the live prices on the page were when the last wait for one failed (name them when a case cannot start) */
export const diagOf = (): string => lastDiag;
export async function waitTagged(page: Page, scope: string, approx: number, ms = 40_000): Promise<boolean> {
  const end = Date.now() + ms; while (Date.now() < end) { if ((await tagBtc(page, scope, approx).catch(() => 0)) > 0) return true; await page.waitForTimeout(500); }
  lastDiag = await page.evaluate(() => { const all = Array.from(document.querySelectorAll('[data-testid="live-price"]')); return `${all.length} live price(s) on the page: ${JSON.stringify(all.slice(0, 8).map((e) => `${e.getAttribute('data-price')} \"${(e.textContent ?? '').slice(0, 14)}\"`))}, url ${location.pathname}${location.search}`; }).catch(() => 'the page could not be read');
  return false;
}
export type Snap = { text: string; inner: string; price: number | null; boxes: { offset: number; char: string; dir: string | null }[]; boxCount: number; born: number; cls: number; fontSize: string; width: number };
export async function snap(page: Page): Promise<Snap | null> {
  return page.evaluate(() => {
    const el = document.querySelector('[data-qa392]') as HTMLElement | null; if (!el) return null;
    const lp = (window as unknown as { __lp: { born: number; cls: number } }).__lp;
    let off = 0; const boxes: { offset: number; char: string; dir: string | null }[] = [];
    el.childNodes.forEach((n) => { const t = n.textContent ?? ''; if (n.nodeType === 1 && (n as HTMLElement).classList.contains('live-price-digit')) boxes.push({ offset: off, char: t, dir: (n as HTMLElement).getAttribute('data-dir') }); off += t.length; });
    const p = Number(el.getAttribute('data-price'));
    return { text: el.textContent ?? '', inner: el.innerText, price: Number.isFinite(p) ? p : null, boxes, boxCount: el.querySelectorAll('.live-price-digit').length, born: lp.born, cls: lp.cls, fontSize: getComputedStyle(el).fontSize, width: el.getBoundingClientRect().width };
  });
}
/** digits born INSIDE the marked element since the page opened */
export async function birthsInTag(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __lp: { births: { inTag: boolean }[] } }).__lp.births.filter((b) => b.inTag).length);
}
/** the positions in `next` of the digits that differ from `prev`, the two texts aligned on their right end (the product's own rule, components/LivePrice.tsx changedDigits) */
export function changedDigits(prev: string, next: string): number[] {
  const out: number[] = []; for (let i = 0; i < next.length; i++) { const j = prev.length - (next.length - i); if (/\d/.test(next[i]) && (j < 0 || prev[j] !== next[i])) out.push(i); } return out;
}
export const SINGLE_PRICE = /^\$?\d{1,3}(,\d{3})*(\.\d+)?$|^\$?\d+(\.\d+)?$/;
/** the decimals a printed price shows */
export const decimalsOf = (t: string): number => (t.split('.')[1] ?? '').length;
/** a printed price is a price that was sent when it equals one of them rounded to the decimals the page prints */
export const isSent = (sent: Iterable<number>, printed: string): boolean => { const tol = 0.5 * Math.pow(10, -decimalsOf(printed)) + 1e-9; const v = Number(printed.replace(/[$,\s]/g, '')); for (const x of sent) if (Math.abs(x - v) <= tol) return true; return false; };
export const priceNum = (t: string): number => Number(t.replace(/[$,\s]/g, ''));
/** writes into the market store of the page (found from its React tree): a price of a coin whose venue the local run cannot answer, or the last-good flag */
type SetStoreFn = (fn: (p: { coins: Record<string, Record<string, unknown>>; binanceOnlyStaleAt?: number | null }) => unknown) => void;
export async function setStore(page: Page, patch: { stale?: number | null; coin?: { id: string; price: number } }): Promise<{ ok: boolean; why?: string }> {
  return page.evaluate((patch) => {
    const el = document.querySelector('[data-testid="live-price"], [data-arena-part="coin-picker"], [data-testid="csb2-coin-list"]'); if (!el) return { ok: false, why: 'no live price, coin picker or coin list on the page to start from' };   /* a coin without a price has no live-price element yet: the coin picker is under the same provider */
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber')); if (!key) return { ok: false, why: 'no React fiber key' };
    let f = (el as unknown as Record<string, { return?: unknown; memoizedProps?: { value?: { setStore?: unknown } } }>)[key] as { return?: unknown; memoizedProps?: { value?: { setStore?: unknown } } } | null; let fn: SetStoreFn | null = null as SetStoreFn | null;
    for (let i = 0; f && i < 600; i++, f = f.return as typeof f) { const v = f.memoizedProps?.value; if (v && typeof v.setStore === 'function') { fn = v.setStore as SetStoreFn; break; } } if (!fn) return { ok: false, why: 'the market provider was not found in the React tree' };
    (fn as SetStoreFn)((prev) => { const next = { ...prev } as { coins: Record<string, Record<string, unknown>>; binanceOnlyStaleAt?: number | null }; if (patch.stale !== undefined) next.binanceOnlyStaleAt = patch.stale; if (patch.coin) next.coins = { ...prev.coins, [patch.coin.id]: { change: 0, high: patch.coin.price, low: patch.coin.price, ...(prev.coins[patch.coin.id] ?? {}), price: patch.coin.price } }; return next; }); return { ok: true };
  }, patch);
}
