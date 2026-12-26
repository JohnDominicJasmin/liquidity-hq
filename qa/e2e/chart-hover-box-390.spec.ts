/* The chart's hover box at 390 px (PM, 26 Dec, measurement 5): does any part of it stand outside the screen when the pointer (the finger) is near the left or right edge? The chart's one HTML hover box is the RSI reversal tooltip (components/KLineProChart.tsx: position fixed, centred on the pointer, no clamp in the code).
 * The candles are generated (seed 1088: a 300-candle series with 6 clear RSI divergences, found with the app's own detector), served through a page route; the chart is scrolled through its instance (scrollByDistance) so that a reversal marker lands at chosen x positions across the 390 px window, the pointer is put on the marker (as a finger would), and the box is measured against the window: left >= 0 and right <= 390.
 * Prints "[HOVER390] ..." lines (target x, pointer x, the box's left and right, overflow in px) and attaches a picture per position; one cell per language (en, ru). A marker the scroll cannot bring to a position is said so. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { serveShippedWords } from './_shippedLabels';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[HOVER390] ${s}`);
const TF = 900_000;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
function mk(seed: number, end: number, n = 300): C[] {
  let s = seed; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const out: C[] = []; let px = 65000; const base = end - (n - 1) * TF; let dir = 1, left = 8 + Math.floor(rnd() * 14), speed = 0.002 + rnd() * 0.003;
  for (let i = 0; i < n; i++) {
    if (left-- <= 0) { dir = -dir; left = 8 + Math.floor(rnd() * 16); speed = 0.0008 + rnd() * 0.004; }
    const move = dir * speed * px * (0.5 + rnd()) + 0.0004 * px;
    const o = px; px = Math.max(1000, px + move); const c = px; out.push({ time: base + i * TF, open: o, high: Math.max(o, c) + rnd() * 20, low: Math.min(o, c) - rnd() * 20, close: c, volume: 100 + i });
  }
  return out;
}
type Ov = { name: string; pixels: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string } };
const overlays = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } } }).__LHQ_QA_CHART__?.get().overlays ?? [])) as Promise<Ov[]>;
const probe = (page: Page) => page.evaluate(() => { const w = window as unknown as { __uChart?: () => unknown }; w.__uChart = () => { const el = document.querySelector('.klc-canvas') as HTMLElement | null; if (!el) return null; const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$')); if (!key) return null; let f = (el as unknown as Record<string, unknown>)[key] as { memoizedState?: unknown; return?: unknown } | null; while (f) { let s = f.memoizedState as { memoizedState?: { current?: { getOverlays?: unknown } } | null; next?: unknown } | null; let n = 0; while (s && n < 300) { const q = s.memoizedState; if (q && typeof q === 'object' && q.current && typeof q.current.getOverlays === 'function') return q.current; s = s.next as typeof s; n++; } f = f.return as typeof f; } return null; }; });
const scrollBy = (page: Page, d: number) => page.evaluate((dist) => { (window as unknown as { __uChart?: () => { scrollByDistance?: (d: number, ms?: number) => void } | null }).__uChart?.()?.scrollByDistance?.(dist, 0); }, d);
const markers = async (page: Page) => (await overlays(page)).filter((o) => o.name === 'reversalWarning').map((o) => ({ x: o.pixels[0]?.x ?? null, y: o.pixels[0]?.y ?? null, dir: o.extendData?.dir ?? 'bearish' }));

for (const lang of ['en', 'ru'] as const) test(`hover box at 390 (${lang}): inside the window from the left edge to the right edge`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: false } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); if (lang !== 'en') await serveShippedWords(page, lang);
  const end = Math.floor(Date.now() / TF) * TF; const rows = mk(1088, end);
  await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; if (!/BTC/i.test(sym) || !/^(15|15m)$/i.test(q.get('interval') ?? '')) return r.fallback();
    const e = q.get('end') ? Number(q.get('end')) : Infinity; const closedOnly = q.get('closed') === '1'; const slice = rows.filter((x) => x.time <= e && (!closedOnly || x.time < end)).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x.time), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.time, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.time + TF - 1, '0', 0, '0', '0', '0'])) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(10_000); await probe(page);
    const canvas = page.locator('.klc-canvas').first(); const box = (await canvas.boundingBox())!; const all0 = await markers(page);
    say(`${lang}: the chart holds ${all0.length} reversal markers at x = ${all0.map((m) => m.x == null ? '-' : Math.round(m.x)).join(', ')} (canvas at x ${Math.round(box.x)} to ${Math.round(box.x + box.width)})`);
    expect(all0.length, 'CONTROL: the chart holds reversal markers').toBeGreaterThan(0);
    const results: string[] = []; const bad: string[] = []; let measured = 0;
    for (const target of [6, 20, 40, 80, 130, 195, 260, 310, 350, 370, 384]) {
      /* bring a marker to the target x: scroll by the distance, read where it is, and correct once */
      let ms = (await markers(page)).filter((m) => m.x != null); if (!ms.length) { results.push(`target ${target}: no marker in view`); continue; }
      ms.sort((a, b) => Math.abs((a.x as number) - target) - Math.abs((b.x as number) - target)); let m = ms[0]; const idx0 = (await markers(page)).findIndex((q) => q.x === m.x && q.y === m.y);
      for (let k = 0; k < 3; k++) { const cur = ((await markers(page))[idx0 >= 0 ? idx0 : 0]?.x ?? m.x) as number; if (Math.abs(cur - target) <= 3) break; await scrollBy(page, target - cur); await page.waitForTimeout(500); const now = ((await markers(page))[idx0 >= 0 ? idx0 : 0]?.x ?? cur) as number; if (Math.abs(now - target) > Math.abs(cur - target)) { await scrollBy(page, -2 * (target - cur)); await page.waitForTimeout(500); } }
      const after = (await markers(page))[idx0 >= 0 ? idx0 : 0]; if (!after || after.x == null || after.y == null) { results.push(`target ${target}: the marker left the chart`); continue; }
      const px = box.x + after.x, py = box.y + after.y + (after.dir === 'bearish' ? -24 : 24); if (px < 1 || px > 389) { results.push(`target ${target}: the marker is at x ${Math.round(px)}, outside the window`); continue; }
      await page.mouse.move(px - 12, py); await page.mouse.move(px, py, { steps: 4 }); await page.waitForTimeout(400);
      const tip = await page.evaluate(() => { const el = [...document.querySelectorAll('div')].find((d) => getComputedStyle(d).position === 'fixed' && /reversal|разворот|반전|反转/i.test(d.textContent ?? '') && (d.children.length <= 3)) as HTMLElement | undefined; if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, width: r.width, vw: window.innerWidth, text: (el.textContent ?? '').slice(0, 60) }; });
      if (!tip) { results.push(`target ${target} (pointer x ${Math.round(px)}): no hover box appeared`); continue; }
      measured++; const overL = Math.max(0, -tip.left), overR = Math.max(0, tip.right - tip.vw); const ok = overL <= 0.5 && overR <= 0.5;
      results.push(`target ${target} (pointer x ${Math.round(px)}): box ${Math.round(tip.left)} to ${Math.round(tip.right)} of ${tip.vw}, width ${Math.round(tip.width)}: ${ok ? 'INSIDE' : `OUTSIDE by ${Math.round(overL)} px on the left, ${Math.round(overR)} px on the right`}`); if (!ok) bad.push(`pointer x ${Math.round(px)}`);
      const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`hover-${lang}-x${Math.round(px)}`, { body: shot, contentType: 'image/png' });
      await page.mouse.move(box.x + 5, box.y + box.height - 5); await page.waitForTimeout(200);
    }
    for (const r of results) say(`${lang}: ${r}`); say(`${lang}: ${measured} positions measured; ${bad.length} with part of the box outside the window${bad.length ? ': ' + bad.join(', ') : ''}`);
    expect(measured, 'CONTROL: the hover box was measured at several positions').toBeGreaterThanOrEqual(4); expect(bad, 'part of the hover box stands outside the window').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
