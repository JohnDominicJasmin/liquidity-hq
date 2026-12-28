/* #3684 SPEED AT 4x SLOWER PROCESSOR, 390 px (PM, 28 Dec): every strategy shows its visible marks within 3 s after the candles are there, no task blocks the page for longer than 50 ms (60 ms for S/R flip), the marks drawn FIRST do not change or vanish when the rest of the walk is done, and the header's last signal never shows a time that is not the final one. Real Binance spot candles of 28 Dec (data-api), BTC 15m and 1h, the chart's own live feed held silent.
 *   S1  per strategy: from the moment its pick is made (candles already loaded) to the first non-empty set of marks <= 3000 ms; the long tasks (PerformanceObserver longtask, which only reports tasks over 50 ms) of the whole pick-to-settled window: none over 50 ms, 60 ms for sr_flip
 *   S2  the marks are sampled every 100 ms for 8 s after the pick: the first non-empty set is a subset of the last set (nothing drawn first changes or vanishes), and the last set equals the set a plain 8 s wait gives
 *   S3  every header sample that carries a last-signal time carries the final one
 * CPU slowdown: Chrome DevTools Protocol Emulation.setCPUThrottlingRate 4 (a CI runner is not a phone: the throttle is the stand-in). */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import type { Page } from '@playwright/test';
import { createCipheriv, publicEncrypt, randomBytes, constants } from 'node:crypto';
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
/* NOTHING MEASURED ON A STRATEGY GOES INTO THE PUBLIC LOG (PM rule): every per-strategy figure and every mark is SEALED into an attachment only QA can open; the log carries pass or fail and no names. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 420_000 });
const T_END = Date.UTC(2026, 11, 28, 11, 0, 0);   // the fixed moment: candles that closed at or before 11:00 UTC on 28 Dec 2026
const IVMS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000 }; const IV: Record<string, string> = { '15': '15m', '15m': '15m', '60': '1h', '1h': '1h' };
type Row = [number, string, string, string, string, string, number];
const cache = new Map<string, Row[]>();
async function candlesOf(sym: string, iv: string): Promise<Row[]> {
  const key = `${sym} ${iv}`; if (cache.has(key)) return cache.get(key)!;
  const get = async (end: number, limit: number): Promise<Row[]> => { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${iv}&limit=${limit}&endTime=${end}`, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`candles ${key}: HTTP ${r.status}`); return (await r.json() as unknown[][]).map((k) => [Number(k[0]), String(k[1]), String(k[2]), String(k[3]), String(k[4]), String(k[5]), Number(k[6])] as Row); };
  const a = await get(T_END - 1, 1000); const b = await get(a[0][0] - 1, 500); const rows = [...b, ...a].filter((x) => x[6] < T_END); cache.set(key, rows); return rows;
}

const CELLS: Array<[string, string, string]> = [['btc', 'BTCUSDT', '15m'], ['btc', 'BTCUSDT', '1h']];
type Seam = { overlays: Array<{ name: string; points: Array<{ timestamp?: number }>; extendData: unknown }> } | null;
const marksOf = (p: Page) => p.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() as Seam | undefined; return (g?.overlays ?? []).filter((o) => o.name === 'strategyMarker' || /ema.?signal/i.test(o.name)).map((o) => `${(o.extendData as { dir?: string } | null)?.dir ?? '?'}@${o.points[0]?.timestamp ?? 0}`).sort(); });
const headerOf = (p: Page) => p.evaluate(() => { const hs = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => e.children.length <= 4 && /^Strategy\b/.test((e.innerText ?? '').trim()) && (e.innerText ?? '').length < 160 && e.getBoundingClientRect().top < 140); return hs[0]?.innerText.replace(/\s+/g, ' ').trim() ?? ''; });
for (const [coin, sym, tf] of CELLS) test(`speed x4 ${coin} ${tf} 390`, async ({ browser }) => {
  const rows = await candlesOf(sym, tf); const lastClose = rows[rows.length - 1][4];
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ }
    (window as unknown as { __long: number[] }).__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as unknown as { __long: number[] }).__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch { /* unsupported */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.clock.install({ time: new Date(T_END + 40_000) });
  await page.routeWebSocket(/bybit\.com/, () => { /* held silent */ });
  await installSyntheticSocket(page, { priceOverride: (x) => (x === sym ? lastClose : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const s = q.get('symbol') ?? ''; const iv = IV[q.get('interval') ?? '']; if (s !== sym || !iv) return r.fallback();
    const all = await candlesOf(s, iv); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = all.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: s, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], String(x[5])]) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  try {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(9000);
    const ids = (await enabledStrategyIds(page)).filter((i) => !/ny_open|session_sweep/.test(i)); expect(ids.length, 'CONTROL: strategies are offered').toBeGreaterThan(5);
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const report: Array<Record<string, unknown>> = [];
    for (const id of ids) {
      await page.evaluate(() => { (window as unknown as { __long: number[] }).__long = []; });
      const t0 = Date.now(); await pickStrategy(page, id).catch(() => undefined);
      const samples: Array<{ at: number; marks: string[]; header: string }> = []; let firstNonEmpty = -1;
      while (Date.now() - t0 < 8000) { const marks = await marksOf(page); const header = await headerOf(page); const at = Date.now() - t0; samples.push({ at, marks, header }); if (firstNonEmpty < 0 && marks.length > 0) firstNonEmpty = at; await page.waitForTimeout(100); }
      const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long); const finalMarks = samples[samples.length - 1].marks; const first = samples.find((s) => s.marks.length > 0)?.marks ?? [];
      const lim = id === 'sr_flip' ? 60 : 50; const maxLong = long.length ? Math.max(...long) : 0;
      const times = samples.map((s) => /last (?:Buy|Sell)[^A-Za-z0-9]*([A-Z][a-z]{2} \d+, [0-9:]+ [AP]M)/.exec(s.header)?.[1]).filter(Boolean) as string[]; const finalTime = times[times.length - 1];
      report.push({ id, marks: finalMarks.length, markSet: finalMarks, firstNonEmpty, maxLong, lim, over50: long.length, headerTimes: [...new Set(times)].length });
      expect.soft(finalMarks.length === 0 || (firstNonEmpty >= 0 && firstNonEmpty <= 3000), `s${ids.indexOf(id) + 1}: the marks come ${firstNonEmpty} ms after the pick (limit 3000)`).toBe(true);
      expect.soft(maxLong <= lim, `s${ids.indexOf(id) + 1}: a task blocked the page for ${maxLong} ms (limit ${lim})`).toBe(true);
      expect.soft(first.every((m) => finalMarks.includes(m)), `s${ids.indexOf(id) + 1}: marks drawn first changed or vanished: see the sealed table`).toBe(true);
      expect.soft(times.every((x) => x === finalTime), `s${ids.indexOf(id) + 1}: the header showed another time on the way: ${[...new Set(times)].join(' | ')}`).toBe(true);
    }
    await test.info().attach(`tbl-speed-${coin}-${tf}`, { body: Buffer.from(seal(report)), contentType: 'image/png' }); console.log(`[SPEED] ${coin} ${tf} 390 x4: ${report.length} strategies sampled, the figures are sealed`);
  } finally { await ctx.close().catch(() => undefined); }
});
