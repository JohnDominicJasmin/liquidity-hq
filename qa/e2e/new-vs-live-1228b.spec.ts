/* LIVE RULE BESIDE NEW RULE ON TODAY'S REAL CANDLES (QA, 28 Dec; PM: the same four coins, 15m and 1h, EMA 20/50/100/200 picked, judged by PM before the owner sees them). The candles are REAL Binance spot candles of 28 Dec 2026 read by this test process from the public data API with a FIXED end time (candles up to a fixed closed candle), so two runs of this spec on two builds (the live build and the new-rules build) get the very same candles; the page clock is fixed 40 s after that candle; the Bybit socket is held silent and the Binance socket is fed the last close, so the chart's newest candle is that close. One picture per coin and time frame (chart screen and the strategy box) at 1280 and 390, dark. What the chart HOLDS (marks and their times) is private strategy data: it goes only into a sealed table (image/png tbl-*), never into the log. */
import { test, expect } from '@playwright/test';
import { createCipheriv, publicEncrypt, randomBytes, constants } from 'node:crypto';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000 });
const PUB = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAqQY3ZTNwBppn/bLB6mgf
M0NnKeuff7jMsdmaGk8k578X/V5pSOSUhwXi4JKcgVLNgDbEsHCKU7XTwkZG/UGE
oeSRxiWG8Ymx1nADOyQOg9npxWRbTVEAGB79dywL6pubdBboT4ONVrbQy5O1RNiG
7f0ueY91GnabK8PzP3MxXTQOvSDU/pa8eoX6o/kR1aN42QJXbXNUbNZedsMVHMK1
qtvwoZVxnpC+joXe8FZ+a3EjJZFmNHYHjqVdW7KV9TM89uIYfHX1OPWDDAPRiKTB
6lYentbmPQPa1CwZbmaQW4H6dZRLtkvOQ7HNWjRLhCVHxJuXjk8mIkergCoLY/gN
yjhwnU7f7KIscZQbgaD3AiEYcM+IyNeLNe+2LanNhvJBDRYUjUvDBv2o+cIAfMja
hLGFhw2VgdFNCu+0ERu+ZiEync+DoCe1sZhDv2LEC699ttJcJGc8S/8X73iA0gm8
llM67aGJWLh3FugD5A1lF5Gg0zJZo7n9T3Mj4SLg70JZAgMBAAE=
-----END PUBLIC KEY-----`;
const seal = (obj: unknown): string => { const key = randomBytes(32), iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv); const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]); return JSON.stringify({ k: publicEncrypt({ key: PUB, padding: constants.RSA_PKCS1_OAEP_PADDING }, key).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') }); };
const T_END = Date.UTC(2026, 11, 28, 11, 0, 0);   // the fixed moment: candles that closed at or before 11:00 UTC on 28 Dec 2026
const IVMS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000 }; const IV: Record<string, string> = { '15': '15m', '15m': '15m', '60': '1h', '1h': '1h' };
type Row = [number, string, string, string, string, string, number];
const cache = new Map<string, Row[]>();
async function candlesOf(sym: string, iv: string): Promise<Row[]> {
  const key = `${sym} ${iv}`; if (cache.has(key)) return cache.get(key)!;
  const get = async (end: number, limit: number): Promise<Row[]> => { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${iv}&limit=${limit}&endTime=${end}`, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`candles ${key}: HTTP ${r.status}`); return (await r.json() as unknown[][]).map((k) => [Number(k[0]), String(k[1]), String(k[2]), String(k[3]), String(k[4]), String(k[5]), Number(k[6])] as Row); };
  const a = await get(T_END - 1, 1000); const b = await get(a[0][0] - 1, 500); const rows = [...b, ...a].filter((x) => x[6] < T_END); cache.set(key, rows); return rows;
}
const COINS = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT'], ['xrp', 'XRPUSDT']] as const;
const CELLS: Array<[typeof COINS[number], string]> = [[COINS[0], '15m'], [COINS[1], '15m'], [COINS[2], '15m'], [COINS[3], '15m'], [COINS[0], '1h']];
for (const [[coin, sym], tf] of CELLS) for (const vw of [1280, 390]) test(`nvlb ${coin} ${tf} ${vw}`, async ({ browser }) => {
  const rows = await candlesOf(sym, tf); const last = rows[rows.length - 1]; const lastClose = last[4];
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vw < 500 ? 844 : 900 }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.clock.install({ time: new Date(T_END + 40_000) });   /* a RUNNING clock from the fixed moment (a paused or fixed clock reproduces the chart freeze of row 251) */
  await page.routeWebSocket(/bybit\.com/, () => { /* held silent */ });
  await installSyntheticSocket(page, { priceOverride: (x) => (x === sym ? lastClose : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const s = q.get('symbol') ?? ''; const iv = IV[q.get('interval') ?? '']; if (s !== sym || !iv) return r.fallback();
    const all = await candlesOf(s, iv); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = all.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: s, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: T_END }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  try {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(9000);
    expect(await enabledStrategyIds(page), 'CONTROL: the strategy is offered').toContain('ema_stack'); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(9000);
    await page.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('div, aside, section'))) { if (/^Setup \d\/\d/.test((el.innerText ?? '').trim()) && el.innerText.length < 80) el.style.display = 'none'; } });
    const held = await page.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { strategy: string | null; candles: Array<{ timestamp: number; close: number }>; overlays: Array<{ name: string; points: Array<{ timestamp?: number }>; extendData: Record<string, unknown> | null }> } | null } }).__LHQ_QA_CHART__?.get(); if (!g) return null; return { strategy: g.strategy, lastClose: g.candles[g.candles.length - 1]?.close ?? null, lastTs: g.candles[g.candles.length - 1]?.timestamp ?? null, marks: g.overlays.filter((o) => o.name === 'strategyMarker' || /ema.?signal/i.test(o.name)).map((o) => ({ name: o.name, dir: o.extendData?.dir ?? null, ts: o.points[0]?.timestamp ?? null })) }; });
    expect(held && Math.abs((held.lastClose ?? 0) - Number(lastClose)) / Number(lastClose), 'the chart newest close is not the price fed').toBeLessThan(0.003);
    /* OWNER PICTURE: layers EMA ribbon, RSI and S/R OFF (nothing covers the marks); the newest mark moved into view; only the candle pane (no VWAP row, no volume pane) and, apart, the call box */
    for (const l of ['ema', 'rsi', 'sr'] as const) await setLayer(page, l, false); await page.waitForTimeout(2000);
    type Seam = { layers: { sr: boolean; ema: boolean; rsi: boolean }; overlays: Array<{ name: string; label: string | null; extendData: unknown; points: Array<{ timestamp?: number }>; pixels: Array<{ x: number | null; y: number | null }> }> } | null;
    const seam = () => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Seam>;
    const pane = async () => page.evaluate(() => { const part = document.querySelector<HTMLElement>('[data-arena-part="chart"]'); if (!part) return null; const pr = part.getBoundingClientRect(); let best: DOMRect | null = null; for (const c of Array.from(part.querySelectorAll('canvas'))) { const r = c.getBoundingClientRect(); if (r.width > 100 && (!best || r.height > best.height)) best = r; } return best ? { x: pr.left + window.scrollX, y: pr.top + window.scrollY, w: pr.width, bottom: best.bottom + window.scrollY, cx: best.left + window.scrollX, cw: best.width, cy: best.top + window.scrollY } : null; });
    await page.locator('.klc-canvas').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
    const newestTs = held?.marks.map((m) => m.ts ?? 0).sort((a, b) => b - a)[0] ?? 0; let inView = false;
    const shoot = async (tag: string) => { await page.mouse.move(1, 1); await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()); await page.waitForTimeout(1500); const q = await pane(); if (q) await test.info().attach(`${tag}-${coin}-${tf}-${vw}`, { body: await page.screenshot({ fullPage: true, clip: { x: q.x, y: q.y, width: q.w, height: q.bottom - q.y } }), contentType: 'image/png' }); };
    const markInView = async () => { const s = await seam(); const p = await pane(); const m = s?.overlays.find((o) => (o.name === 'strategyMarker' || /ema.?signal/i.test(o.name)) && o.points[0]?.timestamp === newestTs); const x = m?.pixels?.[0]?.x ?? null; return { ok: !!(x != null && p && x > 8 && x < p.cw - 70), x, p }; };
    /* PICTURE 1: the view as it opens (newest candle with room on the right, so the EMA names show). PICTURE 2 (pan-): only when the newest mark is not in that view, dragged back until it is (the names then sit off the right edge). */
    await shoot('pic'); inView = (await markInView()).ok;
    for (let i = 0; i < 10 && newestTs && !inView; i++) { const { ok, x, p } = await markInView(); if (ok) { inView = true; break; } if (!p) break; const sy = await page.evaluate(() => window.scrollY); const y = p.cy + 60 - sy, mid = p.cx + p.cw / 2; await page.mouse.move(mid, y); await page.mouse.down(); await page.mouse.move(mid + (x == null || x > p.cw / 2 ? -p.cw * 0.4 : p.cw * 0.4), y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(900); }
    if (!newestTs || inView) { /* no second picture needed when the first already holds the mark */ }
    const s2 = await seam(); const layersOff = !!s2 && !s2.layers.ema && !s2.layers.rsi && !s2.layers.sr; expect.soft(layersOff, 'CONTROL: layers EMA ribbon, RSI and S/R are off in the picture').toBe(true);
    const names = new Set<string>(); for (const o of s2?.overlays ?? []) { const txt = `${o.label ?? ''} ${JSON.stringify(o.extendData ?? '')}`; for (const m of txt.matchAll(/EMA\s?(20|50|100|200)\b/g)) names.add(m[1]); }
    expect.soft(names.size, `the four EMA names (20, 50, 100, 200) are on the chart: found ${[...names].join(',') || 'none'}`).toBe(4);
    console.log(`[NAMES] ${coin} ${tf} ${vw}: EMA names ${[...names].sort().join(',')}; newest mark in view ${inView}; layers off ${layersOff}`);
    await page.mouse.move(1, 1); await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()); await page.waitForTimeout(1500);   /* no crosshair tooltip, no focused button in the picture */
    await shoot('pan');
    const tab = page.locator('[data-arena-tab="strategy"], [data-arena-tab-wide="strategy"]').first(); if (await tab.isVisible().catch(() => false)) { await tab.click().catch(() => undefined); await page.waitForTimeout(800); }
    const header = await page.evaluate(() => { const hs = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => e.children.length <= 4 && /^Strategy\b/.test((e.innerText ?? '').trim()) && (e.innerText ?? '').length < 160 && e.getBoundingClientRect().top < 140); return hs.map((e) => e.innerText.replace(/\s+/g, ' ').trim()).slice(0, 3); });
    const box = page.locator('[data-testid="strategy-call-box"]').first(); let text: string | null = null; if (await box.isVisible().catch(() => false)) { await box.scrollIntoViewIfNeeded().catch(() => undefined); text = await box.innerText().catch(() => null); await test.info().attach(`box-${coin}-${tf}-${vw}`, { body: await box.screenshot(), contentType: 'image/png' }); }
    await test.info().attach(`tbl-${coin}-${tf}-${vw}`, { body: Buffer.from(seal({ coin, tf, vw, lastCandle: last[0], held, box: text, header })), contentType: 'image/png' });
    console.log(`[NEWVSLIVE] ${coin} ${tf} ${vw}: candles ${rows.length}, newest closed candle ${new Date(last[0]).toISOString().slice(0, 16)}, the chart's newest close equals the price fed`);
  } finally { await ctx.close().catch(() => undefined); }
});
