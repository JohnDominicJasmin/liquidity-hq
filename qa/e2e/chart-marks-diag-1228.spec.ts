/* OWNER PICTURES OF THE NEW SIGNAL RULES (QA, 28 Dec; PM's order): a local build of the new-rules branch on the runner, REAL candles recorded on 28 Dec 2026 06:04 UTC from Binance (qa/fixtures/real-2026-12-28, public market data), served to the page by a route, the browser clock held at that moment so the chart, the marks and the "Last signal" time are the real ones. Dark, English, 1280 and 390. The market strip and the Market tab (funding / open interest / VWAP come from the runner's stand-in) are hidden in the pictures; the price in the header is the last real close. File names say "recorded 2026-12-28".
 * Pictures: BTC 15m EMA 20/50/100/200, SOL 15m Golden / death cross, ETH 15m CVD absorption, ETH 1h Support / resistance flip, BTC 15m Fair value gap, BTC 4h EMA 20/50/100/200, BTC 15m the ribbon alone. Each: the chart screen and the strategy box. The box's text goes into a sealed table (public key, QA's private folder) so QA can read it; the pictures are the evidence. Dispatch-only, no AI. */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createCipheriv, publicEncrypt, randomBytes, constants } from 'node:crypto';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { clearSavedStrategyOfA } from './_accountState';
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
const DIR = 'qa/fixtures/real-2026-12-28';
const FILE: Record<string, string> = { 'BTCUSDT 5m': 'BTCUSDT-5m', 'BTCUSDT 15m': 'BTCUSDT-15m', 'BTCUSDT 1h': 'BTCUSDT-1h', 'BTCUSDT 4h': 'BTCUSDT-4h', 'SOLUSDT 15m': 'SOLUSDT-15m', 'ETHUSDT 15m': 'ETHUSDT-15m', 'ETHUSDT 1h': 'ETHUSDT-1h', 'FUT ETHUSDT 15m': 'fut-ETHUSDT-15m' };
const load = (k: string) => JSON.parse(readFileSync(`${DIR}/${FILE[k]}.json`, 'utf8')) as Array<[number, string, string, string, string, string, number, ...string[]]>;
const IV: Record<string, string> = { '5': '5m', '5m': '5m', '60': '1h', '240': '4h', '15': '15m', '1h': '1h', '4h': '4h', '15m': '15m' };
const SHOTS: Array<{ name: string; coin: string; sym: string; tf: string; strategy: string | null }> = [
  { name: 'btc-15m-ema-stack', coin: 'btc', sym: 'BTCUSDT', tf: '15m', strategy: 'ema_stack' },
  { name: 'sol-15m-golden-death-cross', coin: 'sol', sym: 'SOLUSDT', tf: '15m', strategy: 'ema_cross' },
  { name: 'eth-15m-cvd-absorption', coin: 'eth', sym: 'ETHUSDT', tf: '15m', strategy: 'cvd_absorption' },
  { name: 'eth-1h-sr-flip', coin: 'eth', sym: 'ETHUSDT', tf: '1h', strategy: 'sr_flip' },
  { name: 'btc-15m-fair-value-gap', coin: 'btc', sym: 'BTCUSDT', tf: '15m', strategy: 'fvg' },
  { name: 'btc-4h-ema-stack', coin: 'btc', sym: 'BTCUSDT', tf: '4h', strategy: 'ema_stack' },
  { name: 'btc-5m-ema-stack', coin: 'btc', sym: 'BTCUSDT', tf: '5m', strategy: 'ema_stack' },
  { name: 'btc-5m-ribbon-alone', coin: 'btc', sym: 'BTCUSDT', tf: '5m', strategy: null },
  { name: 'btc-15m-ribbon-alone', coin: 'btc', sym: 'BTCUSDT', tf: '15m', strategy: null },
];
const HIDE = '[data-arena-part="market-strip"], .cms-strip { visibility: hidden !important; }';
const RUNCLOCK = new Set(['btc-15m-ema-stack', 'btc-4h-ema-stack', 'btc-15m-fair-value-gap']);
for (const SHOT of SHOTS.filter((x) => RUNCLOCK.has(x.name))) for (const vw of [1280]) for (const clock of ['fixed', 'run']) test(`chart marks diag ${SHOT.name} ${vw}${clock === 'run' ? ' runclock' : ''}`, async ({ browser }) => {
  const table: unknown[] = [];
  for (const s of [SHOT]) {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vw < 500 ? 844 : 900 }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
    await ctx.addInitScript(() => { const w = window as unknown as { __clr: { n: Map<number, number>; seq: number } }; w.__clr = { n: new Map(), seq: 0 }; const orig = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (this: CanvasRenderingContext2D, ...a: [number, number, number, number]) { try { const c = this.canvas as HTMLCanvasElement & { __qaid?: number }; if (!c.__qaid) c.__qaid = ++w.__clr.seq; w.__clr.n.set(c.__qaid, (w.__clr.n.get(c.__qaid) ?? 0) + 1); } catch { /* ignore */ } return orig.apply(this, a); }; });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const rows = load(`${s.sym} ${s.tf}`); const last = rows[rows.length - 1]; const lastClose = last[4];
    if (clock === 'fixed') await page.clock.setFixedTime(new Date(last[0] + 40_000));   // the moment the candles were recorded: 40 s into the newest candle
    /* THE CHART'S OWN LIVE FEED (found 28 Dec, run 52254172035): the chart opens a socket to the exchange for its newest candle; Binance sockets are fed by installSyntheticSocket (frames the chart cannot read), but a Bybit socket reached the REAL exchange from the runner and drew a candle two hours newer than the recorded ones, at the real price of that moment (about 47,9xx) under a header price of 48,422. The recorded candles and the price fed are one moment; the Bybit socket is held silent so the chart keeps the recorded newest candle. */
    await page.routeWebSocket(/bybit\.com/, () => { /* connected, never answers */ });
    await installSyntheticSocket(page, { priceOverride: (x) => (x === s.sym ? lastClose : undefined) });
    await page.route(/\/api\/market\/klines\?/, async (r) => {
      const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; const iv = IV[q.get('interval') ?? ''];
      const key = q.get('source') === 'binance-futures' && sym === 'ETHUSDT' && iv === '15m' ? 'FUT ETHUSDT 15m' : `${sym} ${iv}`;
      if (!iv || !FILE[key]) { console.log(`[PICS] klines NOT served from the recorded files: ${r.request().url().replace(/^.*\/api\//, '/api/').slice(0, 200)}`); return r.fallback(); }
      const all = load(key); const end = q.get('end') ? Number(q.get('end')) : Infinity; const closedOnly = q.get('closed') === '1'; const nowMs = last[0] + 40_000;
      const slice = all.filter((x) => x[0] <= end && (!closedOnly || x[6] < nowMs)).slice(-Number(q.get('limit') ?? 500));
      if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: nowMs }) });
      else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
    });
    await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
    const t0 = Date.now(); const errs: string[] = []; page.on('pageerror', (e) => errs.push(`${Date.now() - t0}ms pageerror ${e.name}: ${e.message.slice(0, 160)} | ${String(e.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim().slice(0, 90)).join(' <- ')}`)); page.on('console', (m) => { if (m.type() === 'error') errs.push(`${Date.now() - t0}ms console.error ${m.text().slice(0, 200)}`); });
    const answers: string[] = []; page.on('response', async (resp) => { try { const u = new URL(resp.url()); if (!/\/api\/(market|proxy)\//.test(u.pathname)) return; const body = await resp.text().catch(() => ''); const m = /\[(\d{13}),/.exec(body); if (m && Number(m[1]) > last[0] + 3_600_000) answers.push(`${u.pathname}?${u.search.slice(1, 160)} first-row time ${m[1]}`); } catch { /* ignore */ } });
    try {
      if (!s.strategy) await clearSavedStrategyOfA();
      await gotoSignedIn(page, `/arena?coin=${s.coin}&tf=${s.tf}`); await page.waitForTimeout(9000);
      if (s.strategy) { if (!(await enabledStrategyIds(page)).includes(s.strategy)) { table.push({ name: s.name, vw, offered: false }); continue; } await pickStrategy(page, s.strategy); }
      await page.waitForTimeout(9000); await page.addStyleTag({ content: HIDE });
      const tag = `${s.name}-recorded-2026-12-28-${vw}${clock === 'run' ? '-runclock' : ''}`;
      const holds = async (when: string) => { const h = await page.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { strategy: string | null; overlays: Array<{ name: string; groupId: string | null; points: Array<{ timestamp?: number }>; extendData: Record<string, unknown> | null; visible: boolean }> } | null } }).__LHQ_QA_CHART__?.get(); if (!g) return null; const c: Record<string, number> = {}; const marks: string[] = []; for (const o of g.overlays) { const k = `${o.name}|${o.groupId ?? '-'}`; c[k] = (c[k] ?? 0) + 1; const e = o.extendData ?? {}; if (/marker|signal|mark/i.test(o.name) && marks.length < 14) marks.push(`${o.name}:${String(e.dir ?? e.verdict ?? '?')}@${o.points[0]?.timestamp ? new Date(o.points[0].timestamp).toISOString().slice(5, 16) : '-'}${o.visible ? '' : '(hidden)'}`); } return { strategy: g.strategy, counts: c, marks }; }); const raf = await page.evaluate(() => new Promise<number>((res) => { let n = 0; const loop = () => { n++; requestAnimationFrame(loop); }; requestAnimationFrame(loop); setTimeout(() => res(n), 1000); })); const cv = await page.evaluate(() => { const w = window as unknown as { __clr: { n: Map<number, number> } }; const dpr = window.devicePixelRatio || 1; return [...document.querySelectorAll<HTMLCanvasElement & { __qaid?: number }>('canvas')].filter((c) => c.clientWidth > 200 && c.clientHeight > 100).map((c) => `#${c.__qaid ?? 0} ${c.width}x${c.height} vs ${Math.round(c.clientWidth * dpr)}x${Math.round(c.clientHeight * dpr)} clears ${w.__clr.n.get(c.__qaid ?? -1) ?? 0}`); }); console.log(`[CANVAS] ${tag} ${when}: ${JSON.stringify(cv)}`);
      console.log(`[HOLDS] ${tag} ${when}: ${JSON.stringify(h)}; animation frames in 1 s: ${raf}; errors so far ${errs.length}: ${JSON.stringify(errs.slice(0, 6))}`); };
      await holds('at the picture');
      /* THE CANDLES AND THE LIVE PRICE MUST BELONG TOGETHER (PM, 28 Dec): the chart's newest candle is compared with the recorded one and with the price the page is fed; a picture whose chart was squeezed by a price from another source is a failed picture, not a result */
      const chartLast = await page.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number }> } | null } }).__LHQ_QA_CHART__?.get(); return g?.candles.slice(-2) ?? null; });
      console.log(`[PICS] ${tag}: answers with a candle newer than the recorded ones: ${JSON.stringify([...new Set(answers)].slice(0, 6))}`);
      console.log(`[PICS] ${tag}: chart newest candles ${JSON.stringify(chartLast)}; recorded newest ${JSON.stringify(rows.slice(-2).map((r) => [r[0], r[1], r[2], r[3], r[4]]))}; price fed ${lastClose}`);
      expect(chartLast && Math.abs(chartLast[chartLast.length - 1].close - Number(lastClose)) / Number(lastClose), `${tag}: the chart's newest close is not the price the page is fed`).toBeLessThan(0.003);
      await page.waitForTimeout(30000); await holds('+30 s'); await page.locator('.klc-canvas').first().hover({ position: { x: 300, y: 200 } }).catch(() => undefined); await page.mouse.move(420, 300); await page.waitForTimeout(1500); await holds('after a mouse move');
      /* DOES THE CANVAS REPAINT AT ALL? a signature of every canvas (its pixels as a data URL); the S/R layer is switched off and on, then the window is resized by one pixel and back; a picture is attached after each step */
      const sig = () => page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => { try { const u = c.toDataURL(); return `${u.length}:${u.slice(-30)}`; } catch { return 'x'; } }).join('|'));
      const att = async (n: string) => test.info().attach(`diag-${n}-${tag}`, { body: await page.screenshot(), contentType: 'image/png' });
      const s0 = await sig(); const where = await setLayer(page, 'sr', false); await page.waitForTimeout(2500); const s1 = await sig(); await att('4-sr-off'); console.log(`[REPAINT] ${tag}: S/R layer off (${where}): the canvas changed ${s0 !== s1}`);
      await setLayer(page, 'sr', true); await page.waitForTimeout(2500); const s2 = await sig(); console.log(`[REPAINT] ${tag}: S/R layer on again: the canvas changed ${s1 !== s2}`); await att('5-sr-on');
      const vp = page.viewportSize()!; await page.setViewportSize({ width: vp.width, height: vp.height + 1 }); await page.waitForTimeout(1500); await page.setViewportSize(vp); await page.waitForTimeout(2500); const s3 = await sig(); console.log(`[REPAINT] ${tag}: after a resize of one pixel and back: the canvas changed ${s2 !== s3}`); await att('6-after-resize'); await holds('after the resize');
      /* the chart screen */
      await page.locator('.klc-canvas').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
      await test.info().attach(`chart-${tag}`, { body: await page.screenshot(), contentType: 'image/png' });
      /* the strategy box (on a phone it lives in the Strategy tab) */
      const tab = page.locator('[data-arena-tab="strategy"], [data-arena-tab-wide="strategy"]').first(); if (await tab.isVisible().catch(() => false)) { await tab.click().catch(() => undefined); await page.waitForTimeout(800); }
      const box = page.locator('[data-testid="strategy-call-box"]').first(); let text: string | null = null;
      if (await box.isVisible().catch(() => false)) { await box.scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(500); text = (await box.innerText().catch(() => null)); await test.info().attach(`box-${tag}`, { body: await box.screenshot(), contentType: 'image/png' }); await test.info().attach(`boxscreen-${tag}`, { body: await page.screenshot(), contentType: 'image/png' }); }
      table.push({ name: s.name, vw, offered: true, verdict: await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null), box: text });
    } finally { await ctx.close().catch(() => undefined); }
  }
  await test.info().attach(`tbl-diag-${SHOT.name}-${vw}${clock}`, { body: Buffer.from(seal(table)), contentType: 'image/png' });
  console.log(`[PICS] ${vw}: pictures taken`);
  expect(table.length).toBeGreaterThan(0);
});
