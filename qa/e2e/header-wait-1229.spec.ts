/* THE ARENA HEADER WITH THE LONGEST REAL WAIT TEXT (PM, 29 Dec; #3707 changes the header fit). BTC 1h on the real candles of 28 Dec, EMA stack picked, the Strategy cell reads "Wait, last Sell <time>"; the time is moved (the whole candle set is shifted by whole hours) so that it is the LONGEST time text of the language: en/ru 28 Sep 22:45, ko/zh 28 Dec 22:45. Languages en, ko, zh, ru; widths 320, 360, 390, 768, 981, 1024, 1280, 1440; Pro (a) and Free (b).
 * Each cell loads once and measures twice: BASE (no strategy picked: the Strategy cell is Auto) and WAIT (the phrase shown). Measured, as numbers only: the header's box, every text leaf of it (box, cut = text wider than its box), the verdict row's cells. Judged: nothing runs out of the window, no two leaves overlap, no text is cut, no sideways scroll. One line per cell: [HDRFIT] <json>. The BASE lines of two builds are compared offline (nothing may move or get shorter when no strategy waits). */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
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
const WIDTHS = [320, 360, 390, 768, 981, 1024, 1280, 1440]; const TARGET: Record<string, number> = { en: Date.UTC(2026, 8, 28, 22, 45), ru: Date.UTC(2026, 8, 28, 22, 45), ko: Date.UTC(2026, 11, 28, 22, 45), zh: Date.UTC(2026, 11, 28, 22, 45) };
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const TSFILE = 'qa/.hdr-realts.json';   /* a failed cell restarts the worker and drops module variables: the probe's answer lives in a file */
const realTsNow = () => (existsSync(TSFILE) ? Number(JSON.parse(readFileSync(TSFILE, 'utf8')).ts) : 0);
test('probe: the newest mark of the EMA stack on BTC 1h (unshifted)', async ({ browser }) => {
  const { ctx, page } = await openCell(browser, 'a', 'en', 1280, 0);
  try { expect(await enabledStrategyIds(page)).toContain('ema_stack'); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(9000); const realTs = await newestMarkTs(page); writeFileSync(TSFILE, JSON.stringify({ ts: realTs })); console.log(`[HDRFIT] probe: the newest mark is at ${new Date(realTs).toISOString()}`); expect(realTs, 'CONTROL: the strategy has a mark').toBeGreaterThan(0); } finally { await ctx.close().catch(() => undefined); }
});
for (const who of ['a', 'b'] as const) for (const loc of ['en', 'ko', 'zh', 'ru']) for (const w of WIDTHS) test(`header ${who === 'a' ? 'Pro' : 'Free'} ${loc} ${w}`, async ({ browser }) => {
  const realTs = realTsNow(); test.skip(realTs === 0, 'the probe did not run first');
  const shift = Math.round((TARGET[loc] - realTs) / IVMS) * IVMS; const { ctx, page } = await openCell(browser, who, loc, w, shift);
  try {
    const base = await measure(page); const offered = (await enabledStrategyIds(page)).includes('ema_stack'); let wait: Awaited<ReturnType<typeof measure>> = null;
    if (offered) { await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(9000); wait = await measure(page); }
    if (base && /last|послед|마지막|最近|最后/i.test(base.strategyText ?? '')) console.log(`[HDRFIT-ISSUES] CONTROL ${who} ${loc} ${w}: the BASE state already shows a last-signal phrase: "${base.strategyText}"`);
    console.log(`[HDRFIT] ${JSON.stringify({ who, loc, w, offered, shiftDays: Math.round(shift / 86_400_000), base, wait })}`);
    const issues: string[] = []; for (const [name, m] of [['base', base], ['wait', wait]] as const) { if (!m) continue; if (m.outside.length) issues.push(`${name}: runs out of the window ${JSON.stringify(m.outside)}`); if (m.overlaps.length) issues.push(`${name}: covers ${JSON.stringify(m.overlaps)}`); const newCut = name === 'wait' && base ? m.cut.filter((c) => !base.cut.includes(c)) : m.cut; if (newCut.length) issues.push(`${name}: ${name === 'wait' ? 'newly ' : ''}cut ${JSON.stringify(newCut)}`); if (m.sideways) issues.push(`${name}: sideways scroll`); }
    console.log(`[HDRFIT-ISSUES] ${who} ${loc} ${w}: ${issues.length ? issues.join('; ') : 'none'}`);
    if (wait && !(/last|послед|마지막|最近|最后/i.test(wait.strategyText ?? ''))) console.log(`[HDRFIT-ISSUES] CONTROL ${who} ${loc} ${w}: the Strategy cell does not show a last-signal phrase: "${wait.strategyText}"`);
  } finally { await ctx.close().catch(() => undefined); }
});
