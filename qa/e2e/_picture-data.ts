/* Realistic picture data (QA, G10 of the #2875 design audit).
 * The owner-facing pictures must show values a customer would have: no "QA flow <timestamp>",
 * no "E2E fixture ... BOLA", no "QA stand-in". The fixture account's real rows carry those
 * strings, so a picture spec stubs the four list reads below (alerts, fired alerts, hypotheses, journal trades) and writes nothing.
 * Call installPictureData(ctx) AFTER the spec's own /api catch-all route so these win
 * (Playwright runs the most recently added matching route first). Read-only: GET only,
 * every other method falls through to the spec's own handler. */
import type { BrowserContext } from '@playwright/test';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const H = 3_600_000;
const D = 24 * H;

export const PICTURE_ALERTS = [
  { id: 801, coin: 'BTC', target_price: 67500, direction: 'above', label: 'Breakout retest', created_at: ago(2 * D) },
  { id: 802, coin: 'ETH', target_price: 3200, direction: 'below', label: 'Range low', created_at: ago(3 * D) },
  { id: 803, coin: 'SOL', target_price: 180, direction: 'above', label: 'Weekly high', created_at: ago(5 * D) },
];

export const PICTURE_FIRED = [
  { id: 901, coin: 'BTC', target_price: 66000, direction: 'below', label: 'Support sweep', triggered_at: ago(3 * H) },
  { id: 902, coin: 'ETH', target_price: 3500, direction: 'above', label: '', triggered_at: ago(1 * D) },
];

export const PICTURE_HYPOTHESES = [
  {
    id: 'h-1001', title: 'BTC holds 64k into the weekly close',
    hypothesis: 'Funding stays flat while open interest builds, so a retest of 64k should hold as support.',
    acceptance_criteria: ['Weekly close above 64,000', 'Funding stays under 0.02%'],
    status: 'active', grok_verdict: null, grok_reasoning: null, grok_evidence_assessment: null,
    grok_confidence: null, grok_next_check: null, grok_last_run: null,
    target_date: new Date(Date.now() + 4 * D).toISOString().slice(0, 10), created_at: ago(2 * D),
  },
];

export const PICTURE_TRADES = [
  { id: 't-2001', created_at: ago(1 * D), coin: 'BTC', direction: 'LONG', setup_type: 'Breakout', entry_price: 66800, exit_price: 68400, stop_loss: 65900, take_profit: 69000, position_size_usd: 5000, risk_usd: 67, leverage: 5, result: 'WIN', pnl_usd: 119.76, pnl_r: 1.8, notes: 'Breakout retest held, took profit into the high', session: 'New York' },
  { id: 't-2002', created_at: ago(2 * D), coin: 'ETH', direction: 'SHORT', setup_type: 'Range', entry_price: 3480, exit_price: 3525, stop_loss: 3520, take_profit: 3300, position_size_usd: 3000, risk_usd: 34, leverage: 3, result: 'LOSS', pnl_usd: -38.79, pnl_r: -1, notes: 'Faded the range high, stopped out on the wick', session: 'London' },
  { id: 't-2003', created_at: ago(3 * H), coin: 'SOL', direction: 'LONG', setup_type: 'Squeeze', entry_price: 172.4, exit_price: null, stop_loss: 168, take_profit: 184, position_size_usd: 2000, risk_usd: 51, leverage: 4, result: 'OPEN', pnl_usd: null, pnl_r: null, notes: 'Funding flipped negative, watching for the squeeze', session: 'Asia' },
];

const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

export async function installPictureData(ctx: BrowserContext): Promise<void> {
  await ctx.route((u) => u.pathname === '/api/price-alerts', (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const u = new URL(r.request().url());
    return r.fulfill(json(u.searchParams.get('fired') === '1' ? { fired: PICTURE_FIRED } : { alerts: PICTURE_ALERTS, truncated: false }));
  });
  /* The Journal reads trades straight from the database REST endpoint, not /api. GET only. */
  await ctx.route((u) => /\/rest\/v1\/lhq_(dev_)?trades$/.test(u.pathname), (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    return r.fulfill(json(PICTURE_TRADES));
  });
  /* The chart's live price pill and last bar read the server's Coinbase price, which on a runner is whatever the real market says (47.6k on 2026-12-12) while the stubbed socket says 68,000: the last bar then drops 30% in one candle. Every price read the chart makes is pinned to the same 68,000. */
  await ctx.route((u) => u.pathname === '/api/coinbase-price', (r) => r.fulfill(json({ price: 68000, usdtUsd: 1 })));
  /* The test account's stored account size is 1001776, which reads as a mistake in a picture. The real settings answer is fetched and only that one number is shown as 10,000; every other field stays as stored. GET only. */
  await ctx.route((u) => u.pathname === '/api/settings', async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const res = await r.fetch();
    let body: { settings?: Record<string, unknown> | null } = {};
    try { body = await res.json(); } catch { return r.fulfill({ response: res }); }
    if (body.settings && typeof body.settings === 'object') body.settings = { ...body.settings, account_size: 10000 };
    return r.fulfill({ response: res, body: JSON.stringify(body), headers: { ...res.headers(), 'content-type': 'application/json' } });
  });
  /* The settings page reads its own row straight from the database REST endpoint too (lib/settings.ts), so that read gets the same single-number change. GET only. */
  await ctx.route((u) => /\/rest\/v1\/lhq_(dev_)?user_settings$/.test(u.pathname), async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const res = await r.fetch();
    let body: unknown;
    try { body = await res.json(); } catch { return r.fulfill({ response: res }); }
    const fix = (row: unknown) => (row && typeof row === 'object' && 'account_size' in (row as object) ? { ...(row as Record<string, unknown>), account_size: 10000 } : row);
    const out = Array.isArray(body) ? body.map(fix) : fix(body);
    return r.fulfill({ response: res, body: JSON.stringify(out), headers: { ...res.headers(), 'content-type': res.headers()['content-type'] ?? 'application/json' } });
  });
  /* Every Arena chart in a picture draws the same believable BTC series: a seeded random walk built BACKWARDS from 47,600, the real market price the page itself shows (a different end price makes the last
     bar crash or spike against the live price pill). Downtrend, so the EMA lines and the liquidation tags have something to say. Other coins fall through to the server's own series. */
  await ctx.route((u) => u.pathname === '/api/market/klines', (r) => {
    const u = new URL(r.request().url());
    if (!/BTC/i.test(u.searchParams.get('symbol') ?? '')) return r.fallback();
    const iv = u.searchParams.get('interval') ?? u.searchParams.get('tf') ?? '';
    const table: Record<string, number> = { '1m': 60e3, '3m': 180e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3600e3, '2h': 7200e3, '4h': 14400e3, '6h': 21600e3, '12h': 43200e3, '1d': 86400e3, D: 86400e3, '1w': 604800e3, W: 604800e3, '1M': 2592000e3, M: 2592000e3 };
    const step = table[iv] ?? (/^\d+$/.test(iv) ? Number(iv) * 60e3 : 3600e3);
    const wk = step >= 604800e3;
    const n = 300;
    let seed = 20261212 + Math.round(step / 60e3);
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const closes: number[] = new Array(n);
    closes[n - 1] = 47_600;
    for (let i = n - 1; i > 0; i--) { const ret = (rnd() - (wk ? 0.47 : 0.54)) * (wk ? 0.12 : 0.012); closes[i - 1] = closes[i] / (1 + ret); }
    const t0 = Math.floor(Date.now() / step) * step - (n - 1) * step;
    const rows = closes.map((c, i) => {
      const o = i === 0 ? c * 0.99 : closes[i - 1];
      const hi = Math.max(o, c) * (1 + rnd() * (wk ? 0.03 : 0.004));
      const lo = Math.min(o, c) * (1 - rnd() * (wk ? 0.03 : 0.004));
      return [t0 + i * step, ...[o, hi, lo, c, 1000 + rnd() * 9000].map((x) => Math.round(x * 100) / 100)];
    });
    return r.fulfill(json(rows));
  });
  await ctx.route((u) => u.pathname === '/api/hypotheses', (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    return r.fulfill(json({ hypotheses: PICTURE_HYPOTHESES }));
  });
}

/* Call on every shot. Returns the offending strings (empty = clean); the spec must fail the shot,
 * not just print, when it is not empty. */
export const QA_STRINGS = /QA flow|E2E fixture|BOLA|QA stand-in|stand-in|owned by qa|qa\.user|\bqa\b|\$5,000,000|5,000,000/i;
export async function qaStringsOnPage(page: import('@playwright/test').Page): Promise<string[]> {
  const text = await page.evaluate(() => document.body.innerText + ' ' + Array.from(document.querySelectorAll('input, textarea')).map((e) => (e as HTMLInputElement).value).join(' ')).catch(() => '');
  const hits = new Set<string>();
  const re = new RegExp(QA_STRINGS.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) hits.add(m[0]);
  return [...hits];
}

/* The fixture account's own name and email carry "qa.user". A picture shows a realistic account instead: every text node and every
 * field value that holds one is rewritten before the shot is measured and taken. Display only; nothing is saved. */
export async function scrubIdentity(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    const re = /qa\.user[a-z0-9._-]*(@[a-z0-9.-]+)?/gi;
    const rep = 'alex.morgan@example.com';
    const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = t.nextNode(); n; n = t.nextNode()) { const v = n.textContent ?? ''; if (re.test(v)) { re.lastIndex = 0; n.textContent = v.replace(re, rep); } re.lastIndex = 0; }
    for (const el of Array.from(document.querySelectorAll('input, textarea')) as Array<HTMLInputElement>) { if (re.test(el.value)) el.value = el.value.replace(re, rep); re.lastIndex = 0; }
  }).catch(() => {});
}
