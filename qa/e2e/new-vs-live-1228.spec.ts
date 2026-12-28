/* LIVE RULE BESIDE NEW RULE ON TODAY'S REAL CANDLES (QA, 28 Dec; PM: the same four coins, 15m and 1h, EMA 20/50/100/200 picked, judged by PM before the owner sees them). The candles are REAL Binance spot candles of 28 Dec 2026 read by this test process from the public data API with a FIXED end time (candles up to a fixed closed candle), so two runs of this spec on two builds (the live build and the new-rules build) get the very same candles; the page clock is fixed 40 s after that candle; the Bybit socket is held silent and the Binance socket is fed the last close, so the chart's newest candle is that close. One picture per coin and time frame (chart screen and the strategy box) at 1280 and 390, dark. What the chart HOLDS (marks and their times) is private strategy data: it goes only into a sealed table (image/png tbl-*), never into the log. */
import { test, expect } from '@playwright/test';
import { createCipheriv, publicEncrypt, randomBytes, constants } from 'node:crypto';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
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
for (const [coin, sym] of COINS) for (const tf of ['15m', '1h']) for (const vw of [1280, 390]) test(`new vs live ${coin} ${tf} ${vw}`, async ({ browser }) => {
  const rows = await candlesOf(sym, tf); const last = rows[rows.length - 1]; const lastClose = last[4];
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vw < 500 ? 844 : 900 }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.clock.setFixedTime(new Date(T_END + 40_000));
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
    await page.locator('.klc-canvas').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
    await test.info().attach(`pic-${coin}-${tf}-${vw}`, { body: await page.screenshot(), contentType: 'image/png' });
    const tab = page.locator('[data-arena-tab="strategy"], [data-arena-tab-wide="strategy"]').first(); if (await tab.isVisible().catch(() => false)) { await tab.click().catch(() => undefined); await page.waitForTimeout(800); }
    const box = page.locator('[data-testid="strategy-call-box"]').first(); let text: string | null = null; if (await box.isVisible().catch(() => false)) { await box.scrollIntoViewIfNeeded().catch(() => undefined); text = await box.innerText().catch(() => null); await test.info().attach(`box-${coin}-${tf}-${vw}`, { body: await box.screenshot(), contentType: 'image/png' }); }
    await test.info().attach(`tbl-${coin}-${tf}-${vw}`, { body: Buffer.from(seal({ coin, tf, vw, lastCandle: last[0], held, box: text })), contentType: 'image/png' });
    console.log(`[NEWVSLIVE] ${coin} ${tf} ${vw}: candles ${rows.length}, newest closed candle ${new Date(last[0]).toISOString().slice(0, 16)}, the chart's newest close equals the price fed`);
  } finally { await ctx.close().catch(() => undefined); }
});
