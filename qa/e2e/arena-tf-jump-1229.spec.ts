/* QA (29 Dec, PM's measurement): which timeframe does the Arena chart show from opening /arena (no tf in the address) to 5 s after, and how many candle reads go out for a timeframe that is then left?
 *   case 1  signed out, /arena
 *   case 2  the Free fixture (account B), /arena, its own saved settings
 *   case 3  the Free fixture with the trading style Scalp saved (the settings read is patched in the browser; nothing is written; the style's default timeframe is 5m)
 * Per case: the timeline of the pressed timeframe chip (".klc-tf-btn.on", sampled every 20 ms from the start of the navigation, in ms), how long each one stood, whether a person could have SEEN it (stood 100 ms or more),
 * every candle read (klines / kline-batch routes) with its interval and its ms, and how many of them were for a timeframe that is not the one shown at 5 s. The price reads are answered by a stub in the browser (the runner has
 * no live prices), so the reads' timing is the page's own decisions, not the exchanges'. Nothing is written anywhere. Pictures: the chart at 1 s and at 5 s. */
import { test } from '@playwright/test';
import { signedInContext, AUTH_READY } from './_auth';
import { walkRows } from './_corr3688';
const say = (s: string) => console.log(`[TFJUMP] ${s}`);
test.describe.configure({ retries: 0, timeout: 120_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const MS: Record<string, number> = { '1m': 60e3, '3m': 180e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3.6e6, '2h': 7.2e6, '4h': 14.4e6, '1d': 86.4e6, '1w': 604.8e6, '1M': 2592e6, '60': 3.6e6, '240': 14.4e6, '1': 60e3, '5': 300e3, '15': 900e3, '30': 1800e3, '120': 7.2e6, 'D': 86.4e6, 'W': 604.8e6 };
type Read = { ms: number; interval: string; source: string; route: string };
async function measure(page: import('@playwright/test').Page, tag: string, ti: import('@playwright/test').TestInfo, width: number) {
  const reads: Read[] = []; let t0 = 0;
  await page.route(/\/api\/market\/(klines|kline-batch)\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const interval = q.get('interval') ?? ''; const source = q.get('source') ?? 'binance'; const symbol = q.get('symbol') ?? 'BTCUSDT'; const ms = MS[interval]; const route = new URL(r.request().url()).pathname.split('/').pop() ?? '';
    reads.push({ ms: Date.now() - t0, interval, source, route }); if (!ms || route !== 'klines') return r.fallback();
    const rows = walkRows(symbol, ms, Number(q.get('limit') ?? 200), Date.now());
    if (source === 'bybit') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: rows.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __tf: Array<{ t: number; tf: string }> }; w.__tf = []; let last = '#';
    const tick = () => { const on = document.querySelector('.klc-tf-btn.on'); const tf = on ? (on.textContent ?? '').trim() : '-'; if (tf !== last) { last = tf; w.__tf.push({ t: Date.now(), tf }); } };
    setInterval(tick, 20); document.addEventListener('DOMContentLoaded', tick);
  });
  t0 = Date.now(); await page.goto('/arena', { waitUntil: 'commit', timeout: 60_000 });
  await page.waitForTimeout(1000); await ti.attach(`tfjump-${tag}-${width}-1s`, { body: await page.screenshot(), contentType: 'image/png' });
  await page.waitForTimeout(4000); await ti.attach(`tfjump-${tag}-${width}-5s`, { body: await page.screenshot(), contentType: 'image/png' });
  await page.waitForTimeout(3000);
  const line = await page.evaluate((t) => (window as unknown as { __tf?: Array<{ t: number; tf: string }> }).__tf?.map((e) => ({ ms: e.t - t, tf: e.tf })) ?? null, t0);
  if (!line) { say(`${tag} ${width}: the sampler did not run (page reloaded?)`); return; }
  const states = line.map((e, i) => ({ ...e, stood: (line[i + 1]?.ms ?? 8000) - e.ms }));
  const at5 = [...states].reverse().find((s) => s.ms <= 5000)?.tf ?? '-'; const final = states[states.length - 1]?.tf ?? '-';
  const seen = states.filter((s) => s.tf !== '-' && s.stood >= 100).map((s) => s.tf);
  const iv = (x: string) => ({ '60': '1h', '240': '4h', '1': '1m', '5': '5m', '15': '15m', '30': '30m', '120': '2h', D: '1d', W: '1w' }[x] ?? x);
  const left = reads.filter((r) => r.route === 'klines' && iv(r.interval) !== at5);
  say(`${tag} ${width}: chip timeline ${JSON.stringify(states.map((s) => `${s.tf}@${s.ms}ms stood ${s.stood}ms`))}`);
  say(`${tag} ${width}: shown at 5 s: ${at5}; at 8 s: ${final}; stood 100 ms or more (a person could see): ${JSON.stringify(seen)}; shown for less than 100 ms: ${JSON.stringify(states.filter((s) => s.tf !== '-' && s.stood < 100).map((s) => `${s.tf} ${s.stood}ms`))}`);
  say(`${tag} ${width}: candle reads ${reads.filter((r) => r.route === 'klines').length} (kline-batch ${reads.filter((r) => r.route === 'kline-batch').length}); for a timeframe other than ${at5}: ${left.length} ${JSON.stringify(left.slice(0, 10).map((r) => `${iv(r.interval)} ${r.source} @${r.ms}ms`))}`);
  say(`${tag} ${width}: all reads ${JSON.stringify(reads.slice(0, 16).map((r) => `${r.route}:${iv(r.interval)}@${r.ms}`))}`);
}
const init = (l: string) => ([lang]: [string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } };
for (const width of [1280, 390]) {
  test(`case 1 signed out ${width}`, async ({ browser }, ti) => {
    const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: 'dark', ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) }); await ctx.addInitScript(init('en'), ['en'] as [string]);
    try { await measure(await ctx.newPage(), 'signed-out', ti, width); } finally { await ctx.close().catch(() => undefined); }
  });
  test(`case 2 Free ${width}`, async ({ browser }, ti) => {
    test.skip(!AUTH_READY, 'no fixture accounts here');
    const ctx = await signedInContext(browser, 'b', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark', context: width < 500 ? { hasTouch: true, isMobile: true } : undefined }); await ctx.addInitScript(init('en'), ['en'] as [string]);
    try { await measure(await ctx.newPage(), 'free', ti, width); } finally { await ctx.close().catch(() => undefined); }
  });
  test(`case 3 Free with Scalp ${width}`, async ({ browser }, ti) => {
    test.skip(!AUTH_READY, 'no fixture accounts here');
    const ctx = await signedInContext(browser, 'b', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark', context: width < 500 ? { hasTouch: true, isMobile: true } : undefined }); await ctx.addInitScript(init('en'), ['en'] as [string]);
    const page = await ctx.newPage();
    await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, trading_style: 'scalp' }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
    await page.route(/\/api\/settings(\?|$)/, async (route) => { if (route.request().method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: [], rejected: [], settings: null }) }); const res = await route.fetch(); const body = (await res.json().catch(() => null)) as Record<string, unknown> | null; if (!body) return route.fulfill({ response: res }); if (body.settings && typeof body.settings === 'object') (body.settings as Record<string, unknown>).trading_style = 'scalp'; else body.trading_style = 'scalp'; return route.fulfill({ response: res, json: body }); });
    try { await measure(page, 'free-scalp', ti, width); } finally { await ctx.close().catch(() => undefined); }
  });
}
