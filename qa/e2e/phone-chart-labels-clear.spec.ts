/* PHONE CHART LABELS LIE ON NOTHING (PM, 2 Jan 2027): BTC 15m and 1h at 390 and 320 px, dark and light, the Liq layer ON, the EMA 9/20/50/100 + MA 200 strategy picked, a TRADE BOX OPEN (the recorded candles of 1 Jan 2027, the same set as marks-readable-383: the newest closed candle carries the EMA strategy's 14:00Z Sell, so its position box is drawn; the 1h chart is the same candles put together by the hour). The chart's drawn texts are read from the recorder (window.__lhqTexts) and judged by the matrix's own judge (qa/e2e/_labelOverlap.ts overlapProblems: glyph against glyph, an S/R tag covering what its padded box crosses, more than 1 px in both directions): NO Liq tag, strategy line name, S/R tag or box label lies on another. CONTROLS (each cell): the Liq layer is on (aria state read), the trade box is open (an Entry and a Stop label among the drawn texts, long or short form), at least 3 strategy line names are drawn. One picture per cell is attached, and the words found are printed by group. Dispatch-only, local build on the runner's stand-in exchange. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { textRecorderInit } from './_textRecorder';
import { overlapProblems, type Drawn } from './_labelOverlap';
import { psql, P, LOCAL, KEY } from './_pay3583';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { TF_MS } from '../../lib/candles.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_200_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[PHONE] ${s}`);
type Row = [number, string, string, string, string, string, number];
const BTC15: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-01/btcusdt-15m.json', 'utf8')) as Row[];
/** the 15m candles put together by the hour (first open, highest high, lowest low, last close, summed volume); a partial last hour is dropped */
const hourly = (rows: Row[]): Row[] => { const out: Row[] = []; const H = 3_600_000; let i = 0; while (i < rows.length) { const h0 = Math.floor(rows[i][0] / H) * H; const g = rows.filter((r) => Math.floor(r[0] / H) * H === h0); if (g.length === 4) out.push([h0, g[0][1], String(Math.max(...g.map((r) => +r[2]))), String(Math.min(...g.map((r) => +r[3]))), g[3][4], String(g.reduce((s, r) => s + +r[5], 0)), h0 + H - 1]); i += g.length; } return out; };
/** THE NEWEST CLOSED CANDLE IS CHOSEN SO THAT THE EMA STRATEGY HAS A CALL ON IT (its trade box is then open): the last row, scanning back, where the detector run in node on the candles up to it gives a Buy or a Sell that stands ON that candle */
const cutFor = (rows: Row[], tf: string): number => { const def = findStrategy('ema_stack')!; const tfMs = TF_MS[tf]; const cands = rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] })); for (let k = rows.length - 2; k > 60; k--) { const upTo = cands.slice(Math.max(0, k + 1 - candlesWanted(def, tfMs, Date.now())), k + 1); const r = def.detect(upTo, { coin: 'btc', tf, tfMs } as never); if (r.verdict !== 'wait' && r.signalTimestamp === rows[k][0]) return k; } return rows.length - 2; };
const SETS: Record<string, { rows: Row[]; iv: number; keys: string[]; cut?: number }> = { '15m': { rows: BTC15, iv: 900_000, keys: ['15m', '15'] }, '1h': { rows: hourly(BTC15), iv: 3_600_000, keys: ['1h', '60'] } };
async function install(page: Page, tf: string) {
  const S = SETS[tf]; S.cut = cutFor(S.rows, tf); const last = S.cut; say(`${tf}: the newest closed candle is row ${last} of ${S.rows.length}, opened ${new Date(S.rows[last][0]).toISOString().slice(0, 16)}Z`);
  const served = () => { const nowOpen = Math.floor(Date.now() / S.iv) * S.iv; const shift = nowOpen - S.iv - S.rows[last][0]; return [...S.rows.slice(0, last + 1).map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row), [nowOpen, S.rows[last][4], S.rows[last][4], S.rows[last][4], S.rows[last][4], '0', nowOpen + S.iv - 1] as Row]; };
  await installSyntheticSocket(page, { priceOverride: (sym: string) => (sym === 'BTCUSDT' ? S.rows[last][4] : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !S.keys.includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = served().filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
}
const LINE = /^(EMA ?(9|20|50|100)|MA ?200)(\s*[↑↓▲▼])?$/, TAG = /^[RS]\s?\$\d/, BOXLAB = /^(Entry|Stop|Target|Wrong|E|S|T)\b[^a-z]*[\d$]/, LIQ = /^(Liq|L)\b|liq/i;
for (const vp of [390, 320]) for (const theme of ['dark', 'light'] as const) for (const tf of ['15m', '1h']) test(`phone ${vp} ${theme} BTC ${tf}: Liq on, EMA strategy picked, trade box open: no chart label lies on another`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vp, height: 844 }, theme, context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage(); await installPaidAiFence(page); await install(page, tf); const problems: string[] = [];
  try {
    if (LOCAL && KEY) { psql(`delete from ${P}liq_events where usd >= 6660000 and usd < 6670000`); const c = +SETS[tf].rows[SETS[tf].cut!][4]; for (let i = 0; i < 60; i++) { const px = Math.round(c * (0.955 + (i / 59) * 0.09)); psql(`insert into ${P}liq_events (coin, side, usd, price, source, ts, per_token) values ('BTC', '${i % 2 ? 'buy' : 'sell'}', ${6_660_000 + i * 100}, ${px}, 'binance', ${Date.now() - i * 600_000}, false)`); } say(`${vp} ${tf}: 60 liquidation rows seeded around ${c}`); }
    await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(9000); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(5000);
    const where = await setLayer(page, 'liq', true); await page.waitForTimeout(1500);
    const tabs = await page.locator('[data-testid="arena-tabs"] [data-arena-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab'))); const other = tabs.find((t) => t && t !== 'strategy'); if (other) { await page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${other}"]`).first().click().catch(() => undefined); await page.waitForTimeout(800); }
    await page.evaluate(() => (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts?.clear()); await page.waitForTimeout(5000);   // the record holds what is on the screen now
    const texts = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, Drawn> }).__lhqTexts; return m ? [...m.values()].map((d) => ({ text: d.text, x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1 })) : []; });
    const seen = new Set<string>(); const items = texts.filter((t) => { const k = `${t.text}|${Math.round(t.x0)}|${Math.round(t.y0)}`; if (seen.has(k)) return false; seen.add(k); return true; });
    const by = { lines: items.filter((t) => LINE.test(t.text.trim())), tags: items.filter((t) => TAG.test(t.text.trim())), box: items.filter((t) => BOXLAB.test(t.text.trim())), liq: items.filter((t) => LIQ.test(t.text.trim())) };
    say(`${vp} ${theme} ${tf}: Liq layer set from the ${where}; drawn texts ${items.length}: line names ${by.lines.length} ${JSON.stringify(by.lines.map((t) => t.text.trim()))}, S/R tags ${by.tags.length}, box labels ${by.box.length} ${JSON.stringify(by.box.map((t) => t.text.trim()).slice(0, 6))}, Liq words ${by.liq.length} ${JSON.stringify(by.liq.map((t) => t.text.trim()).slice(0, 6))}`);
    const liqOn = await page.evaluate(() => Array.from(document.querySelectorAll('.strat-layer-chip, .klc-tool-btn')).filter((e) => /^\s*Liq/i.test((e as HTMLElement).innerText || '')).map((e) => e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked')));
    if (by.lines.length < 3) problems.push(`CONTROL: only ${by.lines.length} strategy line names drawn`); if (!by.box.some((t) => /^(Entry|E)\b/.test(t.text.trim())) || !by.box.some((t) => /^(Stop|S)\b/.test(t.text.trim()) && !TAG.test(t.text.trim()))) problems.push('CONTROL: no trade box open (no Entry and Stop label drawn)');
    say(`${vp} ${theme} ${tf}: the Liq switches read ${JSON.stringify(liqOn)}`); if (liqOn.length && !liqOn.includes('true')) problems.push('CONTROL: the Liq layer is not on (' + JSON.stringify(liqOn) + ')');
    const ov = overlapProblems(items.filter((t) => !/^[\d,.]+[KMB]?$/.test(t.text.trim()) && !/^\d{1,2}[-:/]\d{2}/.test(t.text.trim()))); say(`${vp} ${theme} ${tf}: overlaps ${JSON.stringify(ov)}`); for (const p of ov) problems.push(p);
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); if (o.sw > o.cw + 1) problems.push(`the page is ${o.sw} px wide in a ${o.cw} px window`);
    await test.info().attach(`phone-${vp}-${theme}-${tf}`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { if (LOCAL && KEY) psql(`delete from ${P}liq_events where usd >= 6660000 and usd < 6670000`); await ctx.close().catch(() => undefined); }
  expect(problems, problems.join('\n')).toEqual([]);
});
