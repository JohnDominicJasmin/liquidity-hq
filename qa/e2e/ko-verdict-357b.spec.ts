import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';
import { textRecorderInit } from './_textRecorder';

/* ROW 357 (#3789): the Arena confluence verdict in Korean at 360 px. Runner build, Pro fixture account, 15m stand-in candles, ko, dark and light: every visible text that holds "컨플루언스" stands whole (not cut, inside the window, meets no other text), the page does not scroll sideways. Prints [KO357] lines and attaches pictures. Dispatch-only. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const WORDS = new Set([EN.CHART_EMA_MARK_BUY, EN.CHART_EMA_MARK_SELL]);
type C = { open: number; high: number; low: number; close: number; volume: number };
function series(seed: number): C[] {
  let a = seed * 2654435761 >>> 0; const rnd = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out: C[] = []; let p = 60000, left = 0, drift = 0;
  for (let i = 0; i < 1000; i++) {
    if (left <= 0) { left = 25 + Math.floor(rnd() * 36); const r = rnd(); drift = r < 0.35 ? 35 : r < 0.7 ? -35 : 0; }
    left--; const o = p, c = o + drift + (rnd() - 0.5) * 140; p = c;
    out.push({ open: o, high: Math.max(o, c) + rnd() * 40, low: Math.min(o, c) - rnd() * 40, close: c, volume: 1000 });
  }
  return out;
}
const mirror = (c: C[]): C[] => c.map((x) => ({ ...x, open: 120000 - x.open, close: 120000 - x.close, high: 120000 - x.low, low: 120000 - x.high }));
function edgeSeries(): C[] {
  const base = series(1).slice(0, 750); let p = base[base.length - 1].close; const out = [...base];
  for (let i = 0; i < 250; i++) { const open = p; const close = open + 40 + ((i * 7919) % 13 - 6) * 6; out.push({ open, close, high: Math.max(open, close) + 20, low: Math.min(open, close) - 20, volume: 1000 }); p = close; }
  return out;
}
async function install(page: Page, cs: C[], tfMs: number, intervals: string[]) {
  const n = cs.length; const lastOpen = Math.floor(Date.now() / tfMs) * tfMs - tfMs; const lastClose = String(cs[n - 1].close);
  const rows = cs.map((x, i) => [lastOpen - (n - 1 - i) * tfMs, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), lastOpen - (n - 1 - i) * tfMs + tfMs - 1] as const);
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
      const emit = () => { const start = Math.floor(Date.now() / tfMs) * tfMs; try { ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{ start, end: start + tfMs - 1, interval: topic.split('.')[1] ?? intervals[0], open: lastClose, close: lastClose, high: String(lc + 8), low: String(lc - 8), volume: '10', turnover: '1000', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    });
  });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !intervals.includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '1000']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
}
const say = (s: string) => console.log(`[KO357] ${s}`);
for (const theme of ['dark', 'light'] as const) for (const w of [360, 390]) test(`KO357 ko ${w} ${theme}: the confluence verdict stands whole`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: 800 }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'ko'); } catch { /* private */ } });
  const base = test.info().project.use.baseURL; if (base) await ctx.addCookies([{ name: 'lhq_lang', value: 'ko', url: base }]);
  const page = await ctx.newPage(); await installPaidAiFence(page); await install(page, series(1), 900_000, ['15', '15m']);
  const L = await serveShippedWords(page, 'ko'); await answerAccountLanguage(page, 'ko');
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await expect(page.locator('[data-arena-part="verdict-row"]').first()).toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(12000);
    say(`ko ${w} ${theme}: the shipped words: ARENA_VERDICT_CONFLUENCE=${L.ARENA_VERDICT_CONFLUENCE}; strong bull=${L.CONFLUENCE_SCORE_VERDICT_STRONG_BULL}; strong bear=${L.CONFLUENCE_SCORE_VERDICT_STRONG_BEAR}; header row: ${(await page.locator('[data-arena-part="verdict-row"]').first().innerText()).replace(/\s+/g, ' ')}`);
    const m = await page.evaluate(() => {
      const vis = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0'; };
      const leaves: { el: HTMLElement; text: string; r: DOMRect }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) { const p = n.parentElement; const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim(); if (p && t && vis(p) && !p.closest('script,style')) { const rg = document.createRange(); rg.selectNodeContents(n); const r = rg.getBoundingClientRect(); if (r.width > 0) leaves.push({ el: p, text: t, r }); } }
      const hits = leaves.filter((l) => l.text.includes('컨플루언스'));
      const out = hits.map((h) => {
        const others = leaves.filter((o) => o !== h && !o.el.contains(h.el) && !h.el.contains(o.el) && Math.min(o.r.right, h.r.right) - Math.max(o.r.left, h.r.left) >= 2 && Math.min(o.r.bottom, h.r.bottom) - Math.max(o.r.top, h.r.top) >= 2).map((o) => o.text.slice(0, 30));
        return { text: h.text.slice(0, 80), x: Math.round(h.r.left), right: Math.round(h.r.right), y: Math.round(h.r.top), sw: h.el.scrollWidth, cw: h.el.clientWidth, meets: others };
      });
      return { out, docW: document.documentElement.scrollWidth, vw: window.innerWidth };
    });
    for (const o of m.out) say(`ko ${w} ${theme}: ${JSON.stringify(o)}`);
    say(`ko ${w} ${theme}: ${m.out.length} visible text(s) with 컨플루언스; page width ${m.docW} over window ${m.vw}`);
    const shot = await page.screenshot({ fullPage: false }); await test.info().attach(`ko357-${w}-${theme}`, { body: shot, contentType: 'image/png' });
    const problems: string[] = [];
    if (m.out.length === 0) problems.push('no visible text with 컨플루언스 (case not reached)');
    for (const o of m.out) { if (o.right > m.vw + 0.5 || o.x < -0.5) problems.push(`outside the window: ${o.text}`); if (o.sw > o.cw + 1) problems.push(`cut: ${o.text}`); if (o.meets.length) problems.push(`meets other text: ${o.text} / ${o.meets.join(', ')}`); }
    if (m.docW > m.vw + 1) problems.push(`the page scrolls sideways: ${m.docW} over ${m.vw}`);
    expect(problems, problems.join('\n')).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
