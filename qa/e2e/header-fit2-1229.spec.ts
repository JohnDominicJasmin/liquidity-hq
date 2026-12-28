/* THE PHONE ROW AFTER #3706 a6e44139f (PM, 29 Dec): the verdict row (and at desktop the header) with and without a strategy, in en, ko, zh, ru. For each cell: A = no strategy (settled height, compared offline with the release), B = a strategy picked by a TAP: the row's height every 150 ms for 10 s (how many distinct heights, in what order: the row may go up at most once and never down), C = the strategy already SAVED (first load): the row's height every 100 ms from the first paint for 12 s. Also the fit attributes data-fit-k / data-fit-h of the verdict row, and the ghost copy .arena-vghost-l. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000 });
const T_END = Date.UTC(2026, 11, 28, 11, 0, 0); const IVMS = 3_600_000;
type Row = [number, string, string, string, string, string, number];
let rows: Row[] | null = null;
async function candles(): Promise<Row[]> {
  if (rows) return rows; const get = async (end: number, limit: number): Promise<Row[]> => { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=${limit}&endTime=${end}`, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`klines ${r.status}`); return (await r.json()) as Row[]; };
  const a = await get(T_END - 1, 1000); const b = await get(a[0][0] - 1, 500); rows = [...b, ...a].filter((x) => x[6] < T_END); return rows;
}
type Seam = { overlays: Array<{ name: string; points: Array<{ timestamp?: number }>; extendData: unknown }> } | null;
const newestMarkTs = (p: Page) => p.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() as Seam | undefined; const ts = (g?.overlays ?? []).filter((o) => o.name === 'strategyMarker' || /ema.?signal/i.test(o.name)).map((o) => o.points[0]?.timestamp ?? 0); return ts.length ? Math.max(...ts) : 0; });
async function openCell(browser: import('@playwright/test').Browser, who: 'a' | 'b', loc: string, w: number, shiftMs: number) {
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark', context: w < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [loc]);
  const page = await ctx.newPage(); await installPaidAiFence(page); const all = await candles(); const lastClose = all[all.length - 1][4];
  /* the account's own saved settings decide the language and the picked strategy, so the READ of them is patched (language, no strategy) and the WRITE is stubbed (a pick must not be saved to the account) */
  await page.route(/\/api\/settings(\?|$)/, async (route) => { const req = route.request(); if (req.method() === 'GET') return route.fallback(); const body = (req.postDataJSON() ?? {}) as Record<string, unknown>; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: Object.keys(body).filter((k) => k !== 'knownAsOf'), rejected: [], settings: null }) }); });
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, arena_strategy: null, strategy_selection: [], language: loc }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  await page.clock.install({ time: new Date(T_END + shiftMs + 40_000) });
  await page.routeWebSocket(/bybit\.com/, () => { /* held silent */ });
  await installSyntheticSocket(page, { priceOverride: (x) => (x === 'BTCUSDT' ? lastClose : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const s = q.get('symbol') ?? ''; if (s !== 'BTCUSDT' || (q.get('interval') !== '1h' && q.get('interval') !== '60')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) - shiftMs : Infinity; const slice = all.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500)).map((x) => [x[0] + shiftMs, x[1], x[2], x[3], x[4], x[5], x[6] + shiftMs] as Row);
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: s, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], String(x[5])]) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000);
  await page.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('div, aside, section'))) { if (/^Setup \d\/\d/.test((el.innerText ?? '').trim()) && el.innerText.length < 80) el.style.display = 'none'; } });
  return { ctx, page };
}
const measure = (p: Page) => p.evaluate(() => {
  const head = document.querySelector<HTMLElement>('.arena-head'); const vw = window.innerWidth; if (!head) return null; const hr = head.getBoundingClientRect(); const R = (e: Element) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const leaves = Array.from(head.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => ({ k: e.className.toString().slice(0, 24), x: (e.textContent ?? '').trim().slice(0, 40), ...R(e), cut: e.scrollWidth > e.clientWidth + 1 }));
  const cells = Array.from(document.querySelectorAll<HTMLElement>('[data-arena-part="verdict-row"] [data-verdict]')).map((e) => ({ id: e.getAttribute('data-verdict') ?? '', ...R(e) })); const row = document.querySelector('[data-arena-part="verdict-row"]');
  const out: string[] = []; for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) { const a = leaves[i], b = leaves[j]; const ox = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), oy = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t); if (ox > 2 && oy > 2) out.push(`${a.k}|${a.x} x ${b.k}|${b.x}`); }
  const outside = leaves.filter((l) => l.l + l.w > vw + 1 || l.l < -1).map((l) => `${l.k}|${l.x}`);
  return { vw, head: R(head), row: row ? R(row) : null, cells, cut: leaves.filter((l) => l.cut).map((l) => `${l.k}|${l.x}`), overlaps: out.slice(0, 6), outside: outside.slice(0, 6), sideways: document.documentElement.scrollWidth > vw + 1, strategyText: document.querySelector('[data-verdict="strategy"] .arena-verdict-text')?.textContent?.trim() ?? null, headBottom: Math.round(hr.bottom) };
});
const TARGET: Record<string, number> = { en: Date.UTC(2026, 8, 28, 22, 45), ru: Date.UTC(2026, 8, 28, 22, 45), ko: Date.UTC(2026, 11, 28, 22, 45), zh: Date.UTC(2026, 11, 28, 22, 45) };
const sample = (p: Page) => p.evaluate(() => { const row = document.querySelector<HTMLElement>('[data-arena-part="verdict-row"]'); const host = document.querySelector<HTMLElement>('.arena-verdicts'); return { h: row ? Math.round(row.getBoundingClientRect().height) : -1, k: host?.getAttribute('data-fit-k') ?? row?.getAttribute('data-fit-k') ?? null, fh: host?.getAttribute('data-fit-h') ?? row?.getAttribute('data-fit-h') ?? null, ghost: !!document.querySelector('.arena-vghost-l'), vrow: host ? getComputedStyle(host).getPropertyValue('--vrow-h').trim() : '', text: document.querySelector('[data-verdict="strategy"] .arena-verdict-text')?.textContent?.trim() ?? '' }; });
const steps = (xs: number[]) => xs.filter((v, i) => i === 0 || v !== xs[i - 1]);
const CELLS: Array<[number, string]> = []; for (const w of [320, 360, 390]) for (const l of ['en', 'ko', 'zh', 'ru']) CELLS.push([w, l]); for (const w of [981, 1024, 1280, 1440]) for (const l of ['en', 'ru']) CELLS.push([w, l]);
let realTs = 0; const TSFILE = 'qa/.hdr2-realts.json';
test('probe: the newest mark of the EMA stack on BTC 1h (unshifted)', async ({ browser }) => {
  const { ctx, page } = await openCell(browser, 'a', 'en', 1280, 0);
  try { expect(await enabledStrategyIds(page)).toContain('ema_stack'); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(9000); realTs = await newestMarkTs(page); writeFileSync(TSFILE, JSON.stringify({ ts: realTs })); expect(realTs).toBeGreaterThan(0); } finally { await ctx.close().catch(() => undefined); }
});
for (const [w, loc] of CELLS) test(`row ${loc} ${w}`, async ({ browser }) => {
  const ts = existsSync(TSFILE) ? Number(JSON.parse(readFileSync(TSFILE, 'utf8')).ts) : 0; test.skip(ts === 0, 'no probe');
  const shift = Math.round((TARGET[loc] - ts) / IVMS) * IVMS;
  const { ctx, page } = await openCell(browser, 'a', loc, w, shift);
  try {
    const A = await sample(page); const Am = await measure(page);
    await pickStrategy(page, 'ema_stack'); const B: Array<Awaited<ReturnType<typeof sample>>> = []; for (let i = 0; i < 66; i++) { B.push(await sample(page)); await page.waitForTimeout(150); }
    const Bm = await measure(page);
    console.log(`[ROW] ${JSON.stringify({ loc, w, A: { h: A.h, k: A.k, fh: A.fh, ghost: A.ghost, vrow: A.vrow }, Bsteps: steps(B.map((s) => s.h)), Bfinal: { h: B[B.length - 1].h, k: B[B.length - 1].k, fh: B[B.length - 1].fh, ghost: B[B.length - 1].ghost, vrow: B[B.length - 1].vrow, text: B[B.length - 1].text }, Bfit: B.map((s) => String(s.fh)).filter((v, i, a) => i === 0 || v !== a[i - 1]), Aoverflow: Am ? { out: Am.outside, ov: Am.overlaps, sw: Am.sideways, cut: Am.cut } : null, Boverflow: Bm ? { out: Bm.outside, ov: Bm.overlaps, sw: Bm.sideways, cut: Bm.cut } : null })}`);
  } finally { await ctx.close().catch(() => undefined); }
  /* C: the strategy already saved: first load */
  const ctx2 = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: 'dark', context: w < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx2.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [loc]);
  const p2 = await ctx2.newPage(); await installPaidAiFence(p2); const all = await candles(); const lastClose = all[all.length - 1][4];
  await p2.clock.install({ time: new Date(T_END + shift + 40_000) }); await p2.routeWebSocket(/bybit\.com/, () => { /* held silent */ }); await installSyntheticSocket(p2, { priceOverride: (x) => (x === 'BTCUSDT' ? lastClose : undefined) });
  await p2.route(/\/api\/settings(\?|$)/, async (route) => { const req = route.request(); if (req.method() === 'GET') return route.fallback(); const body = (req.postDataJSON() ?? {}) as Record<string, unknown>; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: Object.keys(body).filter((k) => k !== 'knownAsOf'), rejected: [], settings: null }) }); });
  await p2.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, arena_strategy: 'ema_stack', strategy_selection: [], language: loc }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  await p2.route(/\/api\/market\/klines\?/, async (r) => { const q = new URL(r.request().url()).searchParams; if ((q.get('symbol') ?? '') !== 'BTCUSDT' || (q.get('interval') !== '1h' && q.get('interval') !== '60')) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) - shift : Infinity; const slice = all.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500)).map((x) => [x[0] + shift, x[1], x[2], x[3], x[4], x[5], x[6] + shift] as Row); if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], String(x[5])]) }, retExtInfo: {}, time: Date.now() }) }); else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) }); });
  try {
    const C: Array<Awaited<ReturnType<typeof sample>>> = []; const t0 = Date.now(); await p2.goto('/arena?coin=btc&tf=1h', { waitUntil: 'commit' }); while (Date.now() - t0 < 12_000) { try { C.push(await sample(p2)); } catch { /* navigating */ } await p2.waitForTimeout(100); }
    const hs = C.map((s) => s.h).filter((h) => h > 0);
    console.log(`[ROWC] ${JSON.stringify({ loc, w, Csteps: steps(hs), Cfinal: C[C.length - 1] ?? null })}`);
  } finally { await ctx2.close().catch(() => undefined); }
});
