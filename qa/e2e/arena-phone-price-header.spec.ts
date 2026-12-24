/* THE PHONE ARENA HEADER WITH A LONG PRICE (owner via PM 2026-12-25). READ-ONLY, signed out, on the live build, the exchange answers STOOD IN: BTC at 100,000, at 126,198 and at 1,250,000; the coin with the longest name; the coin with the longest price text; a change of -12.4% and of +105.3%; at 320, 360, 390 and 430 px.
 * The stand-in is the page's own price path: the price WebSocket frames (c = price, P = change) and the market snapshot's ticker row for that coin. Nothing is sent anywhere; nothing is written.
 * PER CASE it prints `[PXHEAD] <w>px <case>: {...}`: the free pixels between the end of the price / change / arrow / coin name and the first of the four icon buttons on the same row (negative = overlap), whether the price, the change or the arrow overlaps a button, any text cut inside the coin picker, the header's height against the calm case, and the page's sideways scroll. `valid:false` means the stand-in price did not reach the screen (that case measures nothing).
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-phone-price-header -f base_url=https://liquidity-hq.com -f project=desktop */
import { test, expect, type Page } from '@playwright/test';
import { COIN_UNIVERSE } from '../../lib/coinUniverse.generated';
import { synthCombinedFrame } from '../syntheticMarket.mjs';
import { coinKind, coinLabel } from '../../lib/coins';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: measures a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });
const WIDTHS: Array<[number, number]> = [[320, 640], [360, 780], [390, 844], [430, 932]];
const rows = COIN_UNIVERSE as ReadonlyArray<{ id: string; binance: string | null; dec?: number }>;
const label = (id: string) => (coinKind(id) ? coinLabel(id) : id.toUpperCase());
const longestName = [...rows].filter((r) => r.binance).sort((a, b) => label(b.id).length - label(a.id).length)[0];

type Case = { name: string; coin: string; price: number | null; chg: number };
const CASES_FIXED: Case[] = [
  { name: 'btc 100,000 / -12.4', coin: 'btc', price: 100_000, chg: -12.4 }, { name: 'btc 100,000 / +105.3', coin: 'btc', price: 100_000, chg: 105.3 },
  { name: 'btc 126,198 / -12.4', coin: 'btc', price: 126_198, chg: -12.4 }, { name: 'btc 126,198 / +105.3', coin: 'btc', price: 126_198, chg: 105.3 },
  { name: 'btc 1,250,000 / -12.4', coin: 'btc', price: 1_250_000, chg: -12.4 }, { name: 'btc 1,250,000 / +105.3', coin: 'btc', price: 1_250_000, chg: 105.3 },
];

async function forcePrice(page: Page, coin: string, price: number | null, chg: number) {
  const row = rows.find((r) => r.id === coin); const sym = row?.binance ?? `${coin.toUpperCase()}USDT`;
  await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com/, (ws) => {
    let symbols: string[] = [];
    try { symbols = (new URL(ws.url()).searchParams.get('streams') ?? '').split('/').filter((s) => s.includes('@ticker')).map((s) => s.split('@')[0].toUpperCase()).filter(Boolean); } catch { /* default below */ }
    if (symbols.length === 0) symbols = ['BTCUSDT', 'ETHUSDT'];
    const emit = () => { const now = Date.now(); for (const s of symbols) { let f = synthCombinedFrame(s, now); if (s === sym.toUpperCase()) { const p = JSON.parse(f) as { stream: string; data: Record<string, unknown> }; if (price != null) p.data.c = String(price); p.data.P = chg.toFixed(2); f = JSON.stringify(p); } try { ws.send(f); } catch { /* gone */ } } };
    emit(); const t = setInterval(emit, 1000); ws.onClose(() => clearInterval(t)); page.once('close', () => clearInterval(t));
  });
  await page.route('**/api/market/snapshot*', async (r) => { try { const res = await r.fetch(); const b = await res.json() as { ticker?: Record<string, { price?: number; change?: number } | null> }; const e = b.ticker?.[coin]; if (e) { if (price != null) e.price = price; e.change = chg; } await r.fulfill({ response: res, json: b }); } catch { await r.fallback(); } });
}

const measure = (page: Page) => page.evaluate(() => {
  const head = document.querySelector('.arena-head') as HTMLElement | null; const pick = document.querySelector('[data-arena-part="coin-picker"]') as HTMLElement | null;
  if (!head || !pick) return { found: false } as const;
  const rect = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const inter = (a: { l: number; r: number; t: number; b: number }, b: { l: number; r: number; t: number; b: number }) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
  const price = pick.querySelector('.arena-head-price') as HTMLElement | null; const chg = pick.querySelector('.arena-head-chg') as HTMLElement | null;
  const svgs = Array.from(pick.querySelectorAll('svg')).filter((s) => s.getBoundingClientRect().width > 0); const arrow = svgs[svgs.length - 1] ?? null;
  const chip = (pick.querySelector('span') as HTMLElement | null);
  const names: Array<[string, RegExp]> = [['quick', /quick research/i], ['deep', /deep research/i], ['ask', /ask liquidityai/i], ['alert', /set alert/i]];
  const btns = names.map(([k, re]) => { const b = Array.from(document.querySelectorAll('button,[role="button"]')).find((e) => (re.test(e.getAttribute('aria-label') ?? '') || re.test((e as HTMLElement).innerText ?? '')) && e.getBoundingClientRect().width > 0); return b ? { k, ...rect(b) } : null; }).filter(Boolean) as Array<{ k: string; l: number; r: number; t: number; b: number; w: number; h: number }>;
  const items = [['price', price], ['change', chg], ['arrow', arrow], ['name', chip]].filter(([, e]) => e && (e as Element).getBoundingClientRect().width > 0).map(([n, e]) => ({ n: n as string, ...rect(e as Element) }));
  const first = btns.length ? btns.reduce((a, b) => (a.l < b.l ? a : b)) : null;
  const sameRow = (a: { t: number; b: number }, b: { t: number; b: number }) => Math.min(a.b, b.b) - Math.max(a.t, b.t) > 4;
  const gaps = items.map((i) => (first && sameRow(i, first) ? Math.round((first.l - i.r) * 10) / 10 : null));
  const overlaps = items.filter((i) => btns.some((b) => inter(i, b))).map((i) => i.n);
  const textEnd = items.filter((i) => first && sameRow(i, first)); const endX = textEnd.length ? Math.max(...textEnd.map((i) => i.r)) : null;
  const cut = Array.from(pick.querySelectorAll('*')).filter((e) => { const h = e as HTMLElement; return h.children.length === 0 && (h.textContent ?? '').trim() && h.scrollWidth > h.clientWidth + 1; }).map((e) => (e.className?.toString() ?? e.tagName).slice(0, 30));
  const wrapped = first ? items.filter((i) => !sameRow(i, first)).map((i) => i.n) : [];
  return { found: true, priceText: price?.textContent ?? null, chgText: chg?.textContent ?? null, headH: Math.round(head.getBoundingClientRect().height * 10) / 10, freeToFirstButton: first && endX !== null ? Math.round((first.l - endX) * 10) / 10 : null, gapsByItem: Object.fromEntries(items.map((i, k) => [i.n, gaps[k]])), overlaps, cut, itemsOnAnotherRow: wrapped, buttons: btns.length, sideways: document.documentElement.scrollWidth - innerWidth } as const;
});

for (const [w, h] of WIDTHS) {
  test(`PX ${w} px: the header with long prices and changes`, async ({ browser }) => {
    test.setTimeout(900_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, colorScheme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    let calmH: number | null = null; let worst: { name: string; free: number } | null = null; let seen = 0;
    const cases: Case[] = [...CASES_FIXED, { name: `longest name ${longestName?.id} / -12.4`, coin: longestName?.id ?? 'btc', price: null, chg: -12.4 }, { name: `longest name ${longestName?.id} / +105.3`, coin: longestName?.id ?? 'btc', price: null, chg: 105.3 }];
    /* the coin with the longest price text: asked of the page's own market snapshot, formatted as the page does (the coin's decimals) */
    const probe = await ctx.newPage(); let longestPx: { id: string; len: number } | null = null;
    try { const r = await probe.request.get('/api/market/snapshot'); const j = await r.json() as { ticker?: Record<string, { price?: number } | null> }; for (const [id, e] of Object.entries(j.ticker ?? {})) { if (!e?.price) continue; const dec = rows.find((x) => x.id === id)?.dec ?? 2; const len = e.price.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }).length; if (!longestPx || len > longestPx.len) longestPx = { id, len }; } } catch { /* none */ }
    await probe.close();
    if (longestPx) for (const chg of [-12.4, 105.3]) cases.push({ name: `longest price text ${longestPx.id} (${longestPx.len} chars) / ${chg > 0 ? '+' : ''}${chg}`, coin: longestPx.id, price: null, chg });
    try {
      for (const c of cases) {
        const page = await ctx.newPage();
        try {
          await forcePrice(page, c.coin, c.price, c.chg);
          await page.goto(`/arena?coin=${c.coin}&tf=15m`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
          await expect(page.locator('[data-arena-part="coin-picker"]').first()).toBeVisible({ timeout: 60_000 });
          const want = c.price == null ? null : String(Math.round(c.price)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
          let m = await measure(page);
          for (let i = 0; i < 20 && !(m.found && m.priceText && (!want || m.priceText.replace(/[^0-9,]/g, '').includes(want))); i++) { await page.waitForTimeout(1000); m = await measure(page); }
          await page.waitForTimeout(1500); m = await measure(page);
          const valid = m.found && !!m.priceText && (!want || m.priceText.replace(/[^0-9,]/g, '').includes(want)) && (m.chgText ?? '').includes(Math.abs(c.chg).toFixed(1));
          console.log(`[PXHEAD] ${w}px ${c.name}: ${JSON.stringify({ valid, ...m })}`);
          if (valid && m.found) { seen++; if (calmH === null) calmH = m.headH; const f = m.freeToFirstButton; if (f !== null && (worst === null || f < worst.free)) worst = { name: c.name, free: f }; }
        } finally { await page.close().catch(() => {}); }
      }
      console.log(`[PXHEAD] ${w}px SUMMARY: ${JSON.stringify({ casesMeasured: seen, firstCaseHeaderHeight: calmH, worst })}`);
      expect(seen, 'no case reached the screen: the stand-in price never showed').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
