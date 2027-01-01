/* ROW 359 (PM, 1 Jan 2027): the pictures of Draw Structure on the built chart. Runner build of feature/draw-structure-more-patterns, Pro fixture account A, the chart's klines routed to the RECORDED candles (row359-recorded-candles.json, moved so the last recorded candle is the last closed one), the real /api/draw-structure route (no AI call), the real finder. Nothing written.
 * Cells: BTC 1d, ETH 1d, SOL 1d, PEPE 1d, BTC 4h, BTC 1w; each at 1860x1007, 1440x900 and 390x844, dark and light. Per cell: Draw Structure pressed, the answer read (shapes, names, tooFew), a picture with the menu open and one after Escape (shapes stay).
 * Prints "[DS359] ..." lines with the answer; attaches the pictures. Dispatch-only. */
import { test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[DS359] ${s}`);
type Cndl = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const REC = (JSON.parse(readFileSync('qa/data/row359-recorded-candles.json', 'utf8')) as { candles: Record<string, Record<string, Cndl[]>> }).candles;
const TFMS: Record<string, number> = { '4h': 14_400_000, '1d': 86_400_000, '1w': 604_800_000 };
const TF_OF: Record<string, string> = { '4h': '4h', '240': '4h', '1d': '1d', D: '1d', '1w': '1w', W: '1w' };

function moved(sym: string, tf: string, factor: number): Cndl[] {
  const a = REC[sym][tf]; const ms = TFMS[tf]; const last = a[a.length - 1].timestamp; const k = Math.floor((Date.now() - last) / ms); const shift = Math.max(0, k - 1) * ms;
  return a.map((c) => ({ timestamp: c.timestamp + shift, open: c.open * factor, high: c.high * factor, low: c.low * factor, close: c.close * factor, volume: c.volume }));
}
async function install(page: Page, sym: string, tf: string) {
  const lastClose = moved(sym, tf, 1)[moved(sym, tf, 1).length - 1].close;
  await installSyntheticSocket(page, { priceOverride: (s) => (s.replace(/^1000/, '') === sym ? String(s.startsWith('1000') ? lastClose * 1000 : lastClose) : undefined) });
  const asked: string[] = [];
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const reqSym = q.get('symbol') ?? ''; const itv = TF_OF[q.get('interval') ?? ''];
    if (reqSym.replace(/^1000/, '') !== sym || !itv) return r.fallback();
    asked.push(`${reqSym} ${q.get('interval')} ${q.get('source') ?? ''}`);
    const factor = reqSym.startsWith('1000') ? 1000 : 1; const all = moved(sym, itv, factor); const end = q.get('end') ? Number(q.get('end')) : Infinity;
    const slice = all.filter((c) => c.timestamp <= end).slice(-Number(q.get('limit') ?? 1000)); const ms = TFMS[itv];
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: reqSym, list: slice.slice().reverse().map((c) => [String(c.timestamp), String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), '1000']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((c) => [c.timestamp, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), c.timestamp + ms - 1])) });
  });
  return asked;
}
const CELLS: Array<[string, string, string]> = [['btc', 'BTCUSDT', '1d'], ['eth', 'ETHUSDT', '1d'], ['sol', 'SOLUSDT', '1d'], ['pepe', 'PEPEUSDT', '1d'], ['btc', 'BTCUSDT', '4h'], ['btc', 'BTCUSDT', '1w']];
for (const [coin, sym, tf] of CELLS) test(`DS ${coin} ${tf}: Draw Structure on the recorded candles, 3 sizes, dark and light`, async ({ browser }) => {
  for (const [w, h] of [[1860, 1007], [1440, 900], [390, 844]] as const) for (const theme of ['dark', 'light'] as const) {
    const tag = `${coin}-${tf}-${w}-${theme}`;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); const asked = await install(page, sym, tf);
    let answer: { shapes?: Array<{ kind?: string; type?: string; name?: string }>; tooFew?: boolean; error?: string } | null = null; let status = 0; let sentCandles = 0;
    page.on('request', (rq) => { if (new URL(rq.url()).pathname === '/api/draw-structure' && rq.method() === 'POST') { try { sentCandles = (JSON.parse(rq.postData() ?? '{}') as { candles?: unknown[] }).candles?.length ?? 0; } catch { /* ignore */ } } });
    page.on('response', async (rs) => { if (new URL(rs.url()).pathname === '/api/draw-structure') { status = rs.status(); answer = await rs.json().catch(() => null); } });
    try {
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(7000);
      /* the timeframe is chosen on the chart itself (the address does not set it) */
      const tfBtn = page.getByRole('button', { name: new RegExp(`^${tf}$`) }).first(); if (await tfBtn.count()) { await tfBtn.click({ timeout: 10_000 }).catch(() => undefined); } else { await page.locator('.klc-tf-btn', { hasText: new RegExp(`^${tf}$`) }).first().click({ timeout: 10_000 }).catch(() => undefined); }
      await page.waitForTimeout(7000);
      const activeTf = (await page.locator('.klc-tf-btn.on').allInnerTexts()).join(',');
      /* up to 640 px the Layers list holds Draw Structure */
      let btn = page.locator('.klc-draw-btn').first();
      if (w <= 640 || !(await btn.count())) { const more = page.locator('.klc-layers-btn').first(); if (await more.isVisible().catch(() => false)) { await more.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(800); } btn = page.getByRole('button', { name: /Draw Structure/i }).first(); }
      const there = await btn.count();
      if (!there) { say(`${tag}: no Draw Structure button on the page`); const s0 = await page.screenshot(); await test.info().attach(`ds359-${tag}-nobutton`, { body: s0, contentType: 'image/png' }); continue; }
      await btn.scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => undefined); await btn.click({ timeout: 10_000 });
      await page.waitForResponse((rs) => new URL(rs.url()).pathname === '/api/draw-structure', { timeout: 40_000 }).catch(() => undefined); await page.waitForTimeout(2500);
      const a = answer as { shapes?: Array<Record<string, unknown>>; tooFew?: boolean; error?: string } | null;
      const names = (a?.shapes ?? []).map((s) => String(s.kind ?? s.type ?? s.name ?? '?'));
      const menuText = ((await page.locator('.klc-draw-menu').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 260);
      say(`${tag}: active tf [${activeTf}]; klines asked ${asked.length} (${[...new Set(asked)].join(' / ')}); status ${status}; candles sent ${sentCandles}; shapes ${names.length} [${names.join(', ')}]; tooFew ${a?.tooFew ?? 'n/a'}; error ${a?.error ?? 'none'}; menu: ${menuText}`);
      const s1 = await page.screenshot(); await test.info().attach(`ds359-${tag}-menu`, { body: s1, contentType: 'image/png' });
      await page.keyboard.press('Escape'); await page.waitForTimeout(1200);
      const s2 = await page.screenshot(); await test.info().attach(`ds359-${tag}-shapes`, { body: s2, contentType: 'image/png' });
    } finally { await ctx.close().catch(() => {}); }
  }
});
