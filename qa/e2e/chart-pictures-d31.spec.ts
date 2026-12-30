/* QA (31 Dec): the owner's chart pictures for CC1-CC7 (#3766), English, dark, 1280 and 390, with REAL exchange candles (public data) answered to the chart's and the page's candle requests, and the browser's clock set just after the last candle shown,
 * so timeframe borders and "last signal" times are right. Run once on the live version (main = before) and once on #3766's head (after); TAG below is the only difference. No signal is made up: the cases are the stored ones Dev named.
 *   CC7  BTC 4h on the real 4h candles (the strategy: EMA stack): name, lines, marks, box; then the same strategy on 1h (candles of Dec 2025): nothing changes there; 1h -> 4h -> 1h switched without a reload, a picture each time
 *   CC1-CC6  the stored cases: EMA stack with a target (ADA 1h) and without (BNB 15m), liquidity sweep (ADA 1h), NY open (ETH 15m), supply/demand (BTC 15m), Bollinger (ADA 15m), VWAP reclaim (ADA 1h), RSI divergence (ADA 1h); each at 12 candles after its signal;
 *        the EMA stack ADA case again 40 candles after (a finished box)
 * Prints what the strategy panel says (name, last signal) next to each picture. A fresh trial account on the runner's local database; no assert. */
import { test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { signedInContext, SUPABASE_URL, openStrategyPanel, pickStrategy } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
const TAG = 'after';
const say = (s: string) => console.log(`[CHARTPICS] ${TAG}: ${s}`);
test.describe.configure({ retries: 0, timeout: 2_400_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const fx = (f: string) => JSON.parse(readFileSync(join(process.cwd(), 'qa/fixtures/chart', f), 'utf8'));
type Row = [number, number, number, number, number, number];
const CASES = fx('cases.json') as Record<string, { sym: string; tf: string; signal: string; rows: Row[] }>;
const REAL4H = fx('btc-4h-real.json') as Row[];
const BTC1H = fx('btc-1h-dev.json') as Row[];   /* real BTC 1h candles that end 2 Jan 2026: the only real 1h set there is; the 1h look of the 4h case shows an OLD market (the label says so) */
const MS: Record<string, number> = { '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '2h': 72e5, '4h': 144e5, '1d': 864e5, '1w': 6048e5 };
async function account(): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-chart-${stamp}@example.test`; const password = `Chart-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string }; if (!r.ok || !j.id) throw new Error(`account ${r.status}`);
  await new Promise((res) => setTimeout(res, 1500)); psql(`insert into ${P}user_onboarding (user_id, profile_complete, tour_seen) values ('${j.id}', true, true) on conflict (user_id) do update set profile_complete = true, tour_seen = true`);
  return { id: j.id, email, password };   /* the sign-up trigger's own 14-day trial: every strategy is open */
}
/** answers the chart's candle requests: the dataset of the picked coin/interval, rows up to the clock only (the last row is the candle that just closed) */
const seenReq = new Set<string>();
async function candles(page: Page, rowsFor: (interval: string) => Row[], nowMs: () => number) {
  await page.route('**/api/market/klines**', (r) => {
    const q = new URL(r.request().url()).searchParams; const interval = q.get('interval') ?? '1h'; const ms = MS[interval] ?? 36e5; const limit = Number(q.get('limit') ?? 500); const source = q.get('source') ?? 'binance'; const symbol = q.get('symbol') ?? 'BTCUSDT';
    const rows = rowsFor(interval).filter((x) => x[0] + ms <= nowMs()).slice(-limit);
    const key = `${source}/${symbol}/${interval}`; if (!seenReq.has(key)) { seenReq.add(key); say(`klines ${key} limit ${limit}: serving ${rows.length} rows, last ${rows.length ? new Date(rows[rows.length - 1][0]).toISOString() : 'none'}, clock ${new Date(nowMs()).toISOString()}`); }
    if (source === 'bybit') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: rows.slice().reverse().map((x) => [String(x[0]), String(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), '0']) } }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows.map((x) => [x[0], String(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), x[0] + ms - 1, '0', 0, '0', '0', '0'])) });
  });
}
const pic = async (page: Page, ti: TestInfo, name: string, w: number) => { await page.waitForTimeout(900); await ti.attach(`chart-${name}-${w}-${TAG}`, { body: await page.screenshot(), contentType: 'image/png' }); };
const panelFacts = (page: Page) => page.evaluate(() => { const t = (s: string) => (document.querySelector(s) as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim().slice(0, 140) ?? ''; return { strat: t('.arena-strat-active, [data-arena-part="strategy-panel"] h2, [data-arena-part="strategy-panel"]'), head: t('.arena-head') }; });
async function shotCase(browser: import('@playwright/test').Browser, acc: OwnAccount, ti: TestInfo, w: number, name: string, opts: { coin: string; tf: string; strategy: string; rowsFor: (i: string) => Row[]; clock: number; extraTf?: string[] }) {
  const ctx = await signedInContext(browser, { email: acc.email, password: acc.password }, { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark', context: { ...(w < 500 ? { hasTouch: true, isMobile: true } : {}), locale: 'en-US' } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  seenReq.clear(); const page = await ctx.newPage(); page.on('request', (rq) => { const u = rq.url(); if (/binance|bybit|\/api\/proxy|kline/i.test(u) && !/api\/market\/klines/.test(u)) { const k = u.replace(/[?&](limit|startTime|endTime)=[^&]*/g, '').slice(0, 150); if (!seenReq.has(k)) { seenReq.add(k); say(`other candle-ish request: ${k}`); } } }); await page.clock.install({ time: new Date(opts.clock) }); await candles(page, opts.rowsFor, () => Date.now());
  try {
    await page.goto(`/arena?coin=${opts.coin}&tf=${opts.tf}`, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000);
    await openStrategyPanel(page).catch(() => say(`${name}: panel did not open`)); await pickStrategy(page, opts.strategy).catch((e) => say(`${name}: strategy ${opts.strategy} not picked: ${String(e).slice(0, 80)}`)); await page.waitForTimeout(4000);
    say(`${name} ${w}: ${JSON.stringify(await panelFacts(page))}`); await pic(page, ti, name, w);
    for (const tf of opts.extraTf ?? []) { await page.locator('.klc-tf-btn').filter({ hasText: new RegExp(`^${tf}$`) }).first().click({ timeout: 6000 }).catch(() => say(`${name}: no ${tf} chip`)); await page.waitForTimeout(3500); say(`${name} ${w} on ${tf}: ${JSON.stringify(await panelFacts(page))}`); await pic(page, ti, `${name}-on-${tf}`, w); }
  } finally { await ctx.close().catch(() => undefined); }
}
for (const w of [1280, 390]) test(`chart pictures ${w}`, async ({ browser }, ti) => {
  const acc = await account();
  try {
    const t4 = REAL4H[REAL4H.length - 1][0] + MS['4h'] + 5 * 60_000;
    /* CC7: BTC 4h real candles, the EMA stack; then 1h (Dec 2025 candles of the stored case) and back, without a reload */
    await shotCase(browser, acc, ti, w, 'cc7-btc-4h-ema-stack', { coin: 'btc', tf: '4h', strategy: 'ema_stack', rowsFor: (i) => (i === '4h' ? REAL4H : BTC1H), clock: t4, extraTf: ['1h', '4h'] });   /* on 1h the candles are the old real ones (end 2 Jan 2026) */
    for (const [id, c] of Object.entries(CASES)) {
      const ms = MS[c.tf]; const sig = Date.parse(c.signal); const strategy = id.startsWith('ema_stack') ? 'ema_stack' : id;
      await shotCase(browser, acc, ti, w, `case-${id}`, { coin: c.sym.replace('USDT', '').toLowerCase(), tf: c.tf, strategy, rowsFor: () => c.rows, clock: sig + 12 * ms + 5 * 60_000 });
    }
    const c = CASES.ema_stack_target; await shotCase(browser, acc, ti, w, 'case-ema_stack_target-finished-box', { coin: 'ada', tf: c.tf, strategy: 'ema_stack', rowsFor: () => c.rows, clock: Date.parse(c.signal) + 40 * MS[c.tf] + 5 * 60_000 });
  } finally { await dropOwnAccount(acc).catch(() => undefined); }
});
