import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* THE OWNER'S PICTURES FOR #3596 (new PM, 25 Dec): REAL BTC candles recorded ONCE (Binance futures, 15m / 1h / 4h / 1d, closed candles only, qa/fixtures/btc-klines-2026-12-25), the SAME recording for the dev build and the #3596 build, the test price feed starting at the last close of the recording,
 * dark, 1280 and 390, the CHART AREA ONLY, the same zoom in both. Pictures:
 *   P1  BTC 1h with VWAP reclaim
 *   P2  BTC 4h with the first strategy that has two or more PAST marks in view (the id is printed)
 *   P3  BTC 1h Range bounce, scrolled to where its marks stand closest together
 *   P4  a LIVE or FORMING mark, only if the recording has one on some strategy (printed otherwise: "none", nothing is made up)
 * Run the same file on dev and on #3596; every picture name carries the commit. Dispatch-only. Pictures land in qa/pictures. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const SHA = (() => { try { return execFileSync('git', ['rev-parse', '--short=9', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
type Row = [number, string, string, string, string, string, number];
const REC: Record<string, Row[]> = {};
for (const iv of ['15m', '1h', '4h', '1d']) REC[iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/btcusdt-${iv}.json`, 'utf8')) as Row[];
const LAST_CLOSE = (iv: string) => REC[iv][REC[iv].length - 1][4];
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];

type Ov = { name: string; extendData?: { past?: boolean; forming?: boolean; dir?: string }; pixels: Array<{ x: number | null; y: number | null }> };
type Snap = { strategy: string | null; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;
const marks = (s: Snap) => s.overlays.filter((o) => o.name === 'strategyMarker');
const ribbon = (s: Snap) => s.overlays.filter((o) => o.name === 'emaSignal').length;

async function open(browser: Parameters<typeof signedInContext>[0], w: number, h: number, iv: string) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await installSyntheticSocket(page, { priceOverride: (sym) => (sym === 'BTCUSDT' ? LAST_CLOSE(iv) : undefined) });
  /* the recording answers every candle request the chart and the strategies make: the same rows for any build */
  const seenStub = new Set<string>(); const seen = new Set<string>(); page.on('request', (rq) => { const u = rq.url().replace(/^https?:\/\/[^/]+/, ''); if (/kline|candle|ohlc/i.test(u)) { const k = u.replace(/(end|start)=\d+/g, '$1=N').slice(0, 150); if (!seen.has(k) && seen.size < 14) { seen.add(k); console.log(`[PIC] S request ${k}`); } } });
  /* THE CHART ASKS OUR OWN SERVER (/api/market/klines), and mostly for Bybit: source=bybit with numeric intervals (60 = 1h, 240 = 4h, 15, D), the answer shaped as Bybit's own body (result.list, NEWEST FIRST); Binance and Binance futures answer arrays, oldest first. The recording answers both shapes for BTCUSDT. */
  const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', D: '1d', '1h': '1h', '4h': '4h', '15m': '15m', '1d': '1d' };
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const ivKey = IV[q.get('interval') ?? ''] ?? ''; const rows = REC[ivKey]; const source = q.get('source') ?? '';
    const ours = !!rows && (q.get('symbol') ?? '') === 'BTCUSDT';
    if (seenStub.size < 12) { const k = `${source}/${q.get('interval')}/${ours ? 'recording' : 'passed on'}`; if (!seenStub.has(k)) { seenStub.add(k); console.log(`[PIC] S klines stub: ${k} limit ${q.get('limit')} end ${q.get('end')}`); } }
    if (!ours) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const limit = Number(q.get('limit') ?? 500);
    const slice = rows.filter((x) => x[0] <= end).slice(-limit);
    if (source === 'bybit') {
      const list = slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']);
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list }, retExtInfo: {}, time: Date.now() }) });
    } else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  return { ctx, page };
}
const tryPick = async (page: Page, id: string, log: (s: string) => void) => { try { await pickStrategy(page, id); return true; } catch (e) { log(`could not pick ${id}: ${String(e).split('\n')[0].slice(0, 90)}`); return false; } };
const shot = async (page: Page, name: string) => { await page.locator('[data-arena-part="chart"]').first().screenshot({ path: `${DIR}/${name}-${SHA}.png` }); };
async function canvasBox(page: Page) { const b = await page.locator('.klc-canvas').first().boundingBox(); return b!; }
const inView = (m: Ov, w: number) => { const x = m.pixels[0]?.x; return typeof x === 'number' && x >= 0 && x <= w; };

for (const [w, h] of [[1280, 900], [390, 844]] as const) test(`PICTURES ${w}: real BTC candles, same for both builds (${SHA})`, async ({ browser }) => {
  const log = (s: string) => console.log(`[PIC] S ${w} ${SHA}: ${s}`);
  /* P1 + P3 + P4 on 1h */
  const one = await open(browser, w, h, '1h');
  try {
    await gotoSignedIn(one.page, '/arena?coin=btc&tf=1h'); await one.page.waitForTimeout(9000);
    const en1 = new Set(await enabledStrategyIds(one.page)); log(`enabled on 1h: ${[...en1].join(',')}`);
    if (en1.has('vwap_reclaim')) { await pickStrategy(one.page, 'vwap_reclaim'); await one.page.waitForTimeout(3500); const s = (await snap(one.page))!; log(`P1 vwap_reclaim 1h: ribbon marks ${ribbon(s)}, strategy marks ${marks(s).length} (${marks(s).filter((m) => inView(m, w)).length} in view)`); await shot(one.page, `s1-btc-1h-${w}-vwap_reclaim`); }
    /* P3: the strategy whose marks stand closest together (3 or more), scrolled to that stretch */
    {
      const xsOf = (sn: Snap) => marks(sn).map((m) => m.pixels[0]?.x).filter((x): x is number => typeof x === 'number').sort((a, b) => a - b);
      const densest = (xs: number[]) => { let best = { n: 0, c: NaN, span: Infinity }; for (let i = 0; i < xs.length; i++) { const grp = xs.filter((x) => x >= xs[i] && x <= xs[i] + 160); const span = grp.length > 1 ? grp[grp.length - 1] - grp[0] : Infinity; if (grp.length > best.n || (grp.length === best.n && span < best.span)) best = { n: grp.length, c: (grp[0] + grp[grp.length - 1]) / 2, span }; } return best; };
      let pick = { id: '', n: 0, span: Infinity };
      for (const id of IDS) { if (!en1.has(id)) continue; if (!(await tryPick(one.page, id, log))) continue; await one.page.waitForTimeout(2500); const d = densest(xsOf((await snap(one.page))!)); log(`P3 scan ${id}: ${marks((await snap(one.page))!).length} marks, densest stretch ${d.n} marks over ${Number.isFinite(d.span) ? Math.round(d.span) : '-'} px`); if (d.n > pick.n || (d.n === pick.n && d.span < pick.span)) pick = { id, n: d.n, span: d.span }; }
      if (pick.n >= 3 && (await tryPick(one.page, pick.id, log))) {
        await one.page.waitForTimeout(3000); let s = (await snap(one.page))!; const box = await canvasBox(one.page);
        for (let pass = 0; pass < 3; pass++) {
          const d = densest(xsOf(s)); if (!Number.isFinite(d.c)) break; const dx = box.width / 2 - d.c; if (Math.abs(dx) < 40) break;
          const y = box.y + box.height * 0.4; await one.page.mouse.move(box.x + box.width / 2, y); await one.page.mouse.down(); await one.page.mouse.move(box.x + box.width / 2 + dx, y, { steps: 25 }); await one.page.mouse.up(); await one.page.waitForTimeout(1500); s = (await snap(one.page))!;
        }
        const inV = marks(s).filter((m) => inView(m, w)); const xs = inV.map((m) => m.pixels[0]!.x as number).sort((a, b) => a - b); const gaps = xs.slice(1).map((x, i) => Math.round(x - xs[i]));
        log(`P3 ${pick.id} 1h: ${marks(s).length} marks held, ${inV.length} in view, gaps between those in view ${JSON.stringify(gaps)} px`);
        await shot(one.page, `s3-btc-1h-${w}-${pick.id}`);
      } else log('P3 no strategy has 3 or more marks close together on the 1h recording');
    }
    /* P4: a live or forming mark on any enabled strategy (1h), else say none */
    let live = '';
    for (const id of IDS) { if (live || !en1.has(id)) continue; if (!(await tryPick(one.page, id, log))) continue; await one.page.waitForTimeout(3000); const s = (await snap(one.page))!; if (marks(s).some((m) => !m.extendData?.past)) { live = id; log(`P4 live/forming mark on 1h: ${id} (strategy marks ${marks(s).length}, ribbon marks ${ribbon(s)})`); await shot(one.page, `s4-btc-1h-${w}-live-${id}`); } }
    if (!live) log('P4 no strategy has a live or forming mark on the 1h recording');
  } finally { await one.ctx.close().catch(() => {}); }
  /* P2 (+ P4 again) on 4h */
  const four = await open(browser, w, h, '4h');
  try {
    await gotoSignedIn(four.page, '/arena?coin=btc&tf=4h'); await four.page.waitForTimeout(9000);
    const en4 = new Set(await enabledStrategyIds(four.page)); log(`enabled on 4h: ${[...en4].join(',')}`);
    let done = ''; let live4 = '';
    for (const id of IDS) {
      if (!en4.has(id) || (done && live4)) continue;
      if (!(await tryPick(four.page, id, log))) continue; await four.page.waitForTimeout(3000); const s = (await snap(four.page))!; const inV = marks(s).filter((m) => inView(m, w));
      const past = inV.filter((m) => m.extendData?.past).length;
      if (!done && past >= 2) { done = id; log(`P2 ${id} 4h: ${past} past mark(s) in view, ${marks(s).length} held, ribbon marks ${ribbon(s)}`); await shot(four.page, `s2-btc-4h-${w}-${id}`); }
      if (!live4 && marks(s).some((m) => !m.extendData?.past)) { live4 = id; log(`P4 live/forming mark on 4h: ${id}`); await shot(four.page, `s4-btc-4h-${w}-live-${id}`); }
    }
    if (!done) log('P2 no strategy has two or more past marks in view on the 4h recording');
    if (!live4) log('P4 no strategy has a live or forming mark on the 4h recording');
    expect(true).toBe(true);
  } finally { await four.ctx.close().catch(() => {}); }
});
