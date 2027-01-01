import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { textRecorderInit } from './_textRecorder';

/* ROWS 341 and 344 (#3783 draft), BUILT CASES: the strategy line names never lie on a Buy or Sell mark's word (344) and never on each other (341). The runner's own candles never produced such a case (both builds had 0 overlaps in 30 cells), so the candles here are BUILT: 24 deterministic 1h BTC series (seeded random walks that switch between up trend, down trend and chop every 25 to 60 bars), each read at 1280 and 390 with the EMA stack and the EMA cross picked, dark. Every cell prints its counts; a cell with an overlap prints the pair and saves a picture into qa/pictures.
 * Run on the base (staging) and on the draft's head: an overlap on the base that is gone on the head is the row's fix; no overlap anywhere says the series do not reach the case. Text boxes come from the matrix's drawn-text recorder (window.__lhqTexts). Dispatch-only. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_800_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const WORDS = new Set([EN.CHART_EMA_MARK_BUY, EN.CHART_EMA_MARK_SELL]);
const TFMS = 3_600_000;
type C = { open: number; high: number; low: number; close: number; volume: number };
function series(seed: number): C[] {
  let a = seed * 2654435761 >>> 0; const rnd = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out: C[] = []; let p = 60000, left = 0, drift = 0;
  for (let i = 0; i < 1000; i++) {   /* the EMA stack needs 601 candles and reads up to 1,000 (lib/strategies/emaStack.ts, PM 1 Jan) */
    if (left <= 0) { left = 25 + Math.floor(rnd() * 36); const r = rnd(); drift = r < 0.35 ? 35 : r < 0.7 ? -35 : 0; }
    left--; const o = p, c = o + drift + (rnd() - 0.5) * 140; p = c;
    out.push({ open: o, high: Math.max(o, c) + rnd() * 40, low: Math.min(o, c) - rnd() * 40, close: c, volume: 1000 });
  }
  return out;
}
async function install(page: Page, cs: C[]) {
  const n = cs.length; const lastOpen = Math.floor(Date.now() / TFMS) * TFMS - TFMS; const lastClose = String(cs[n - 1].close);
  const rows = cs.map((x, i) => [lastOpen - (n - 1 - i) * TFMS, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), lastOpen - (n - 1 - i) * TFMS + TFMS - 1] as const);
  await installSyntheticSocket(page, { priceOverride: (s) => (s === 'BTCUSDT' ? lastClose : undefined) });
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {
    let subscribed = false;
    ws.onMessage((m) => {
      const text = typeof m === 'string' ? m : m.toString();
      if (/"op":"ping"/.test(text)) { try { ws.send(JSON.stringify({ op: 'pong' })); } catch { /* closed */ } return; }
      const topic = text.match(/"(kline\.[^"]+)"/)?.[1];
      if (subscribed || !/"op":"subscribe"/.test(text) || !topic) return;
      subscribed = true; try { ws.send(JSON.stringify({ op: 'subscribe', success: true })); } catch { /* closed */ }
      const lc = Number(lastClose);
      const emit = () => { const start = Math.floor(Date.now() / TFMS) * TFMS; try { ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{ start, end: start + TFMS - 1, interval: topic.split('.')[1] ?? '60', open: lastClose, close: lastClose, high: String(lc + 8), low: String(lc - 8), volume: '10', turnover: '1000', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    });
  });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['60', '1h'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '1000']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
}
type Rec = { text: string; x0: number; x1: number; y0: number; y1: number };
const texts = (page: Page) => page.evaluate(() => [...((window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts?.values() ?? [])]) as Promise<Rec[]>;
const meet = (a: Rec, b: Rec) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 2;
const isName = (t: string) => /^(EMA|MA|SMA|WMA|VWAP)\b/i.test(t) && t.length <= 24 && !/^from strategy/i.test(t);
const IDS = ['ema_stack'];

for (let g = 0; g < 4; g++) test(`N3 (341, 344) built series ${g * 5 + 1} to ${g * 5 + 5}: line names keep off the marks' words and off each other`, async ({ browser }) => {
  const all: string[] = []; const problems: string[] = []; let cells = 0, withMarks = 0;
  for (let s = g * 5 + 1; s <= g * 5 + 5; s++) for (const [w, h] of [[390, 844]] as const) {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', context: w < 500 ? { hasTouch: true, isMobile: true } : undefined });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    await ctx.addInitScript(textRecorderInit);
    const page = await ctx.newPage(); await installPaidAiFence(page); await install(page, series(s));
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(12000);
      const enabled = new Set(await enabledStrategyIds(page));
      for (const id of IDS) {
        if (!enabled.has(id)) continue;
        await pickStrategy(page, id); await page.waitForTimeout(8000); cells++;
        const rec = await texts(page); const names = rec.filter((r) => isName(r.text)), marks = rec.filter((r) => WORDS.has(r.text));
        if (marks.length) withMarks++;
        const bad: string[] = [];
        for (const n of names) for (const m of marks) if (meet(n, m)) bad.push(`name "${n.text}" lies on the mark word "${m.text}" (${Math.round(n.x0)},${Math.round(n.y0)} and ${Math.round(m.x0)},${Math.round(m.y0)})`);
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (names[i].text !== names[j].text && meet(names[i], names[j])) bad.push(`name "${names[i].text}" lies on the name "${names[j].text}"`);
        const nc = await page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: unknown[]; overlays: Array<{ name: string }> } | null } }).__LHQ_QA_CHART__?.get()) ?? null).then((v) => (v ? `${v.candles.length} candles, ${v.overlays.filter((o) => o.name === 'strategyMarker').length} strategy marks` : 'no chart seam'));
        all.push(`s${s} ${w} ${id}: [${nc}] ${rec.length} texts, ${names.length} names, ${marks.length} words, ${bad.length} overlaps`);
        if (bad.length) { const p = `${DIR}/names-seed${s}-${id}-${w}.png`; await page.screenshot({ path: p }); problems.push(`seed ${s} ${w} ${id}: ${bad.slice(0, 3).join('; ')} (picture ${p})`); }
      }
    } finally { await ctx.close(); }
  }
  console.log(`[NSEEDS] group ${g}: ${cells} cells, ${withMarks} with mark words; ${all.join(' | ')}`);
  console.log(`[NSEEDS] group ${g}: problems: ${problems.length ? problems.join(' || ') : 'none'}`);
  expect(problems, problems.join('\n')).toEqual([]);
});
