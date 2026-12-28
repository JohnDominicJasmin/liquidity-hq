/* THE NEW CORRELATION PAGE, NORMAL AND ITS FOUR STATES, AT THREE WIDTHS IN BOTH THEMES (QA, 28 Dec; PM's order for #3688). Prices are served by a route from a repeatable pseudo-random walk (no network, no real market data): every coin follows one common factor plus its own noise, so the page has real structure to draw. States: normal; loading (a part of the coins answer, the rest never do: "Reading prices: n of 50 coins"); failed (every read refused); too few (only four coins answer: fewer than five can be compared with the picked one); missing coin (the picked coin, BTC, is refused, the others answer). One picture of the whole page each, plus the measured facts: the state line the page shows and whether the page scrolls sideways (row 248). Dispatch-only, local build; the Pro fixture signs in; writes nothing. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
type State = 'normal' | 'loading' | 'failed' | 'few' | 'missing';
const STATES: State[] = ['normal', 'loading', 'failed', 'few', 'missing'];
const FEW_OK = new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']);
function rng(seed: number): () => number { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 - 0.5; }; }
const mix = (i: number): number => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296 - 0.5; };   // a well mixed number per candle index (the LCG's first output is nearly linear in its seed, which made the common factor a trend)
const hash = (x: string) => [...x].reduce((a, ch) => (Math.imul(a, 31) + ch.charCodeAt(0)) >>> 0, 7);
/* one common factor per candle index (so every coin shares it), plus the coin's own noise; the last row is the forming candle */
function rowsFor(symbol: string, ms: number, limit: number, nowMs: number): Array<[number, string, string, string, string, string, number]> {
  const lastOpen = Math.floor(nowMs / ms) * ms; const own = rng(hash(symbol)); const beta = (hash(symbol) % 13 === 0 ? -0.6 : 0.3 + (hash(symbol) % 100) / 90); let c = 50 + (hash(symbol) % 5000); const out: Array<[number, string, string, string, string, string, number]> = [];
  for (let i = 0; i < limit; i++) { const t = lastOpen - (limit - 1 - i) * ms; const common = mix(Math.floor(t / ms)); const prev = c; c = c * (1 + beta * 0.02 * common * 2 + own() * 0.008); out.push([t, String(prev), String(Math.max(prev, c)), String(Math.min(prev, c)), String(c), '1000', t + ms - 1]); }
  return out;
}
const IVMS: Record<string, number> = { '1h': 3_600_000, '60': 3_600_000, '4h': 14_400_000, '240': 14_400_000 };
for (const vw of [1280, 768, 390]) for (const theme of ['dark', 'light'] as const) for (const state of STATES) test(`correlation ${state} ${vw} ${theme}`, async ({ browser }) => {
  const vh = vw >= 1000 ? 900 : vw >= 700 ? 1024 : 844;
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vh }, theme, context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const seen = new Set<string>(); let answered = 0;
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const symbol = q.get('symbol') ?? ''; const ms = IVMS[q.get('interval') ?? '']; if (!ms) return r.fallback();
    seen.add(symbol); const limit = Number(q.get('limit') ?? 100); const bybit = q.get('source') === 'bybit';
    if (state === 'failed' || (state === 'missing' && symbol === 'BTCUSDT') || (state === 'few' && !FEW_OK.has(symbol))) return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Upstream unavailable' }) });
    if (state === 'loading') { answered++; if (answered > 24) return new Promise<void>(() => undefined); }   // the first 24 reads answer, the rest never do
    const rows = rowsFor(symbol, ms, limit, Date.now());
    if (bybit) await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: rows.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
  try {
    await gotoSignedIn(page, '/correlation'); await page.waitForTimeout(state === 'loading' ? 3500 : state === 'normal' ? 12000 : 9000);
    const line = ((await page.locator('main').first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ');
    const stateLine = state === 'loading' ? /Reading prices: \d+ of \d+ coins\.?/.exec(line)?.[0] : state === 'failed' ? /Couldn.t [^.]*\./.exec(line)?.[0] : state === 'few' ? /[^.]*(Not enough|too few|fewer)[^.]*\./i.exec(line)?.[0] : state === 'missing' ? /[^.]*(no prices|No prices)[^.]*\./.exec(line)?.[0] : null;
    await page.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('div, aside, section'))) { if (/^Setup \d\/\d/.test((el.innerText ?? '').trim()) && el.innerText.length < 80) el.style.display = 'none'; } });   // the fixture account's set-up hint covers the grid in the pictures
    const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    console.log(`[CORRSTATE] ${state} ${vw} ${theme}: state line "${String(stateLine ?? '').slice(0, 120)}"; page width ${over.sw} of ${over.iw}; coins asked ${seen.size}`);
    await test.info().attach(`corr-${state}-${vw}-${theme}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    if (state === 'normal' && vw < 981) { for (const s of await page.locator('summary').all()) await s.click().catch(() => undefined); await page.waitForTimeout(1500); await test.info().attach(`corr-normal-open-${vw}-${theme}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' }); }
    expect(over.sw, 'the page scrolls sideways').toBeLessThanOrEqual(over.iw);
    expect(seen.size, 'CONTROL: the page asked for coin prices at all').toBeGreaterThan(0);
  } finally { await ctx.close().catch(() => undefined); }
});
