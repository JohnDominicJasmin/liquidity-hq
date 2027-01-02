/* ARENA LIST #1413, ROW A2, WHAT IS MISSING (QA, 28 Dec): "Every switch takes effect. Strategy, indicator, coin, timeframe, layer: the chart, the call box, the levels, the confluence score, the chat's answer and the sound follow at once; nothing of the old choice stays, also on QUICK SWITCHING."
 * The matrix and arena-strategy-marks-3596 switch one thing at a time and settle; this switches coin, timeframe and strategy back to back with NO wait between the clicks, then compares.
 *   E1 EQUIVALENCE: after a quick run of 13 switches (two different runs) the page holds exactly what a clean load of the final pick holds: the URL's coin and timeframe, the picked strategy, what the chart holds (coin, timeframe, strategy, the strategy marks as direction / past / forming / candles from the newest, the strategy box's entry / target / stop, the S/R lines), the call box (verdict word, reason), the verdict row's words and the confluence SCORE. Same recorded candles in both loads. Nothing of an earlier pick may remain.
 *   E2 THE AI AFTER QUICK SWITCHING (needs the AI stand-in, ai_standin=true, local build): after the same quick run the Quick read's request names the final coin, timeframe and strategy, and none of the strategies picked on the way in its strategy block; the chat's request after the run names the final coin, timeframe and strategy.
 *   E3 THE SOUND: with the sound switched on for the account and audio unlocked by a click, thirteen quick switches make no sound at all (an AudioContext spy counts the tones the page asks for; a control shows the spy counts a tone when one is asked for).
 * Strategy names are not printed in the log (PM, 28 Dec): s01-s16 (the key is in QA's private folder), no counts of signals. Dispatch-only; local build, local database, recorded candles, paid AI fenced (E2 uses the stand-in), nothing written except the account's sound setting in E3 (put back). */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, activeStrategy, enabledStrategyIds, setLayer, type ChartLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { clearSavedStrategyOfA } from './_accountState';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';
import { FIXTURES, SUPABASE_URL } from './_auth';
import { findStrategy } from '../../lib/strategies/index.ts';
import { TF_MS } from '../../lib/candles.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];
const NUM = (id: string) => `s${String(IDS.indexOf(id) + 1).padStart(2, '0')}`;
type Row = [number, string, string, string, string, string, number];
const REC: Record<string, Record<string, Row[]>> = {};
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['15m', '1h', '4h', '1d'];
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[]; }
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', D: '1d', '1h': '1h', '4h': '4h', '15m': '15m', '1d': '1d' };
const COINSYM: Record<string, string> = { btc: 'BTCUSDT', eth: 'ETHUSDT', sol: 'SOLUSDT' };

/** a quick run: [kind, value]; the last three kinds decide the final pick */
type Step = ['tf', string] | ['strategy', string] | ['coin', string];
const RUN_A: Step[] = [['tf', '1h'], ['strategy', 'ema_cross'], ['coin', 'eth'], ['tf', '4h'], ['strategy', 'range_bounce'], ['tf', '15m'], ['strategy', 'auto'], ['coin', 'sol'], ['strategy', 'vwap_reclaim'], ['tf', '1h'], ['coin', 'btc'], ['strategy', 'bb_squeeze'], ['tf', '4h']];   // ends: btc 4h bb_squeeze
const RUN_B: Step[] = [['strategy', 'rsi_divergence'], ['tf', '1d'], ['coin', 'sol'], ['strategy', 'fvg'], ['tf', '15m'], ['coin', 'eth'], ['strategy', 'supply_demand'], ['tf', '4h'], ['strategy', 'sr_flip'], ['coin', 'btc'], ['tf', '1h'], ['coin', 'eth'], ['strategy', 'rsi_divergence']];   // ends: eth 1h channel
const FINAL: Record<string, { coin: string; tf: string; strategy: string }> = { A: { coin: 'btc', tf: '4h', strategy: 'bb_squeeze' }, B: { coin: 'eth', tf: '1h', strategy: 'rsi_divergence' } };

async function setup(browser: Parameters<typeof signedInContext>[0], opts: { sound?: boolean; fence?: boolean; who?: 'a' | 'b' } = {}) {
  const ctx = await signedInContext(browser, opts.who ?? 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  if (opts.sound) await ctx.addInitScript(() => { const w = window as unknown as { __tones: number[]; AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }; w.__tones = []; const AC = w.AudioContext ?? w.webkitAudioContext; if (!AC) return; const orig = AC.prototype.createOscillator; AC.prototype.createOscillator = function (...a: []) { w.__tones.push(Date.now()); return orig.apply(this, a); }; });
  const page = await ctx.newPage(); if (opts.fence !== false) await installPaidAiFence(page);   /* E2 reaches the AI stand-in, so no fence there */
  await installSyntheticSocket(page, {});
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const rows = iv && REC[symbol] ? REC[symbol][iv] : undefined;
    if (!rows) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  return { ctx, page };
}

async function apply(page: Page, s: Step) {
  if (s[0] === 'tf') await page.locator('[data-arena-part="chart-controls"] button').filter({ hasText: new RegExp(`^${s[1]}$`) }).first().click({ timeout: 8000 });
  else if (s[0] === 'strategy') await page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${s[1]}"]`).first().click({ timeout: 8000 });
  else { await page.locator('[data-testid="scanner-trigger"] button').first().click({ timeout: 8000 }); await page.getByTestId(`scanner-row-${s[1]}`).click({ timeout: 8000 }); }
}
/** thirteen quick switches: no wait between them (only the click's own); a strategy that is not offered for the current coin/timeframe is skipped (printed as the number) */
async function quickRun(page: Page, run: Step[]): Promise<string[]> {
  const skipped: string[] = [];
  for (const s of run) { try { await apply(page, s); } catch { skipped.push(`${s[0]}:${s[0] === 'strategy' ? NUM(s[1]) : s[1]}`); } }
  return skipped;
}

type Fp = { url: string; strategy: string | null; seam: unknown; callBox: unknown; verdictRow: string; score: string; chips: string[] };
async function fingerprint(page: Page, coin: string, tf: string): Promise<Fp> {
  const tfMs = TF_MS[tf]; const lastTs = REC[COINSYM[coin]][tf][REC[COINSYM[coin]][tf].length - 1][0];
  const seam = await page.evaluate(([step, last]) => {
    const s = ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as { coin: string; tf: string; strategy: string | null; candles: Array<{ timestamp: number }>; layers?: Record<string, unknown>; overlays: Array<{ name: string; groupId?: string | null; points?: Array<{ timestamp: number; value?: number }>; extendData?: { dir?: string; past?: boolean; forming?: boolean } }> } | null;
    if (!s) return null; const rel = (ts: number) => Math.round((ts - (last as number)) / (step as number));
    const marks = s.overlays.filter((o) => o.name === 'strategyMarker').map((o) => `${o.extendData?.dir}|${o.extendData?.past ? 'past' : 'live'}|${o.extendData?.forming ? 'forming' : 'closed'}|${rel(o.points?.[0]?.timestamp ?? NaN)}`).sort();
    const box = s.overlays.filter((o) => o.name === 'positionBox' && o.groupId === 'strategy_box').map((o) => (o.points ?? []).map((p) => Math.round((p.value ?? NaN) * 1e6) / 1e6).concat(rel(o.points?.[0]?.timestamp ?? NaN)));
    const sr = s.overlays.filter((o) => o.groupId === 'sr_levels').map((o) => Math.round((o.points?.[0]?.value ?? NaN) * 100) / 100).sort((a, b) => a - b);
    const indicators = ((s as unknown as { indicators?: Array<{ name: string }> }).indicators ?? []).map((i) => i.name).sort();
    const kinds: Record<string, number> = {}; for (const o of s.overlays) { const k = `${o.name}/${(o.groupId ?? '').replace(/overlay_\d+_\d+/g, 'overlay_#')}`;   /* a group id with a timestamp in it is one kind */ kinds[k] = (kinds[k] ?? 0) + 1; }
    return { coin: s.coin, tf: s.tf, strategy: s.strategy, layers: s.layers ?? null, indicators, kinds, candles: s.candles.length, newest: rel(s.candles[s.candles.length - 1]?.timestamp ?? NaN), marks, box, sr };
  }, [tfMs, lastTs] as const);
  const callBox = await page.evaluate(() => ({ strategy: document.querySelector('[data-testid="strategy-call-box"]')?.getAttribute('data-strategy') ?? null, verdict: document.querySelector('[data-testid="strategy-call-verdict"]')?.getAttribute('data-verdict') ?? null, reason: (document.querySelector('[data-testid="strategy-call-reason"]')?.textContent ?? '').replace(/\s+/g, ' ').trim(), noBox: !!document.querySelector('[data-testid="strategy-call-no-box"]') }));
  const verdictRow = ((await page.locator('[data-arena-part="verdict-row"]').first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
  const score = await page.evaluate(() => { const m = /Confluence Score[\s\S]{0,40}?([+-]?\d+)/.exec(document.body.innerText); return m ? m[1] : 'none'; });
  const chips = await page.evaluate(() => Array.from(document.querySelectorAll('[data-arena-part="chart-controls"] [aria-pressed="true"], .strat-layer-chip[aria-pressed="true"], .klc-tool-btn[aria-pressed="true"]')).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).sort());
  const u = new URL(page.url());
  return { chips, url: `${u.searchParams.get('coin')}/${u.searchParams.get('tf')}`, strategy: await activeStrategy(page).catch(() => null), seam, callBox, verdictRow, score };
}
const diff = (a: unknown, b: unknown, path = ''): string[] => {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) { const ka = new Set([...Object.keys(a as object), ...Object.keys(b as object)]); return [...ka].flatMap((k) => diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`)); }
  return [`${path}: ${JSON.stringify(a)?.slice(0, 90)} != ${JSON.stringify(b)?.slice(0, 90)}`];
};

for (const [name, run] of [['A', RUN_A], ['B', RUN_B]] as const) test(`E1 run ${name}: after 13 quick switches the page holds what a clean load of the final pick holds`, async ({ browser }) => {
  await clearSavedStrategyOfA(); const { ctx, page } = await setup(browser); const fin = FINAL[name];
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
    const skipped = await quickRun(page, run); await page.waitForTimeout(9000);
    const quick = await fingerprint(page, fin.coin, fin.tf);
    /* the final pick is the last step of each kind: what was asked for; a skipped step is printed (a strategy not offered on that coin and timeframe) */
    console.log(`[A2] E1 ${name}: skipped steps ${skipped.length ? skipped.join(', ') : 'none'}; final ${fin.coin}/${fin.tf}/${NUM(fin.strategy)}`);
    await clearSavedStrategyOfA(); await gotoSignedIn(page, `/arena?coin=${fin.coin}&tf=${fin.tf}`); await page.waitForTimeout(8000);
    if ((await enabledStrategyIds(page)).includes(fin.strategy)) await pickStrategy(page, fin.strategy); await page.waitForTimeout(9000);
    const clean = await fingerprint(page, fin.coin, fin.tf);
    const problems = diff(quick, clean);
    expect(quick.url, 'CONTROL: the quick run did not end on the final coin and timeframe').toBe(`${fin.coin}/${fin.tf}`); expect(quick.strategy, 'CONTROL: the strategy of the quick run is not the final pick').toBe((await enabledStrategyIds(page)).includes(fin.strategy) ? fin.strategy : quick.strategy);
    console.log(`[A2] E1 ${name}: ${problems.length} difference(s)${problems.length ? ': ' + problems.slice(0, 6).join(' | ') : ''}`);
    expect(problems, 'after quick switching the page differs from a clean load of the same pick (something of an old choice stays)').toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});

/* ---- E2: the AI after quick switching (stand-in) ---- */
const MODE_FILE = process.env.QA_AI_STANDIN_FILE || 'qa/.standin-mode.json', LOG_FILE = process.env.QA_AI_STANDIN_LOG || 'qa/.standin-requests.jsonl';
const LABELS = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const nameOf = (id: string) => LABELS[findStrategy(id)!.nameKey];
type Entry = { kind: string; path: string; body?: string };
const log = (): Entry[] => (existsSync(LOG_FILE) ? readFileSync(LOG_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Entry) : []);
const textOf = (e: Entry): string => { try { const j = JSON.parse(e.body ?? '{}') as { messages?: Array<{ content?: unknown }>; input?: unknown }; const m = j.messages ?? (Array.isArray(j.input) ? j.input as Array<{ content?: unknown }> : []); return m.map((x) => (typeof x.content === 'string' ? x.content : JSON.stringify(x.content))).join('\n'); } catch { return e.body ?? ''; } };
const count = () => log().filter((e) => e.kind === 'request').length;
async function nextRequest(before: number, ms = 120_000): Promise<Entry | null> { const t0 = Date.now(); while (Date.now() - t0 < ms) { const l = log().filter((e) => e.kind === 'request'); if (l.length > before) return l[l.length - 1]; await new Promise((r) => setTimeout(r, 1500)); } return null; }
const block = (t: string) => { const i = t.indexOf("=== THE TRADER'S STRATEGY ==="); return i >= 0 ? t.slice(i, i + 700) : ''; };

test('E2 the Quick read and the chat after 13 quick switches know the final pick and nothing of the way', async ({ browser }) => {
  test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON); test.skip(process.env.QA_AI_STANDIN !== '1', 'needs the AI stand-in: dispatch with ai_standin=true (local build)');
  writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); await clearSavedStrategyOfA();
  const uid = (await tokenOf('a')).user.id; const d = new Date().toISOString().slice(0, 10);
  await rest(`${P}grok_usage?on_conflict=user_id,date`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, date: d, quick_count: 3, deep_count: 3, chat_count: 3 }) }).catch(() => undefined);
  const { ctx, page } = await setup(browser, { fence: false }); const fin = FINAL.B; const bad: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
    await quickRun(page, RUN_B); await page.waitForTimeout(9000);
    const n0 = count(); await expect(page.locator('button.arena-quick-btn')).toBeEnabled({ timeout: 60_000 }); await page.locator('button.arena-quick-btn').click();
    const e = await nextRequest(n0); if (!e) bad.push('E2 CONTROL: no Quick request reached the stand-in'); else {
      const t = textOf(e), b = block(t);
      if (!/\beth\b/i.test(t)) bad.push('E2 the Quick request does not name the final coin'); if (!/\b1h\b/i.test(t)) bad.push('E2 the Quick request does not name the final timeframe');
      if (!b.includes(nameOf(fin.strategy))) bad.push(`E2 the strategy block does not name the final pick (${NUM(fin.strategy)})`);
      for (const id of IDS.filter((x) => x !== fin.strategy)) if (b.includes(nameOf(id))) bad.push(`E2 the strategy block names a strategy picked on the way (${NUM(id)})`);
    }
    await page.waitForTimeout(4000);
    await page.locator('[data-testid^="arena-ask-"]:visible').first().click({ timeout: 15_000 });
    const ta = page.locator('[data-testid="grok-panel"] textarea').first(); await ta.waitFor({ state: 'visible', timeout: 15_000 }); await ta.fill('What does the chart say right now?'); const n1 = count(); await page.locator('[data-testid="grok-panel"] .gchat-send').first().click();
    const c = await nextRequest(n1, 90_000); if (!c) bad.push('E2 CONTROL: the chat sent no request to the stand-in'); else { const t = textOf(c);
      if (!t.includes(nameOf(fin.strategy))) bad.push(`E2 the chat's request does not name the final pick (${NUM(fin.strategy)})`); if (!/\b1h\b/i.test(t)) bad.push('E2 the chat does not name the final timeframe'); if (!/\beth\b/i.test(t)) bad.push('E2 the chat does not name the final coin');
      for (const id of IDS.filter((x) => x !== fin.strategy)) if (t.includes(nameOf(id))) bad.push(`E2 the chat's request names a strategy picked on the way (${NUM(id)})`);
    }
    console.log(`[A2] E2: ${bad.length} finding(s)${bad.length ? ': ' + bad.join(' | ') : ''}`);
  } finally { await ctx.close().catch(() => undefined); writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); }
  expect(bad, 'the AI after quick switching').toEqual([]);
});

/* ---- E3: the sound ---- */
test('E3 thirteen quick switches make no sound; the spy counts a tone when one is asked for', async ({ browser }) => {
  test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
  const uid = (await tokenOf('a')).user.id; const prev = await rest(`${P}user_settings?user_id=eq.${uid}&select=arena_sound`).then((r) => r.json() as Promise<Array<{ arena_sound?: boolean | null }>>).catch(() => []);
  const had = Array.isArray(prev) && prev.length > 0; const was = had ? prev[0].arena_sound ?? null : null;
  await rest(`${P}user_settings?on_conflict=user_id`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, arena_sound: true }) });
  await clearSavedStrategyOfA(); const { ctx, page } = await setup(browser, { sound: true });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
    /* CONTROL: the page itself says the sound is ON for this account (the settings loaded and arena_sound is true), or zero tones would prove nothing */
    await expect(page.getByText(/^Sound on/i).first(), 'CONTROL: the Arena does not show the sound as on for the account').toBeVisible({ timeout: 30_000 });
    await page.mouse.click(640, 120); await page.waitForTimeout(800);   /* the gesture that unlocks the audio */
    const ctl0 = await page.evaluate(() => (window as unknown as { __tones: number[] }).__tones.length);
    await page.evaluate(() => { const AC = window.AudioContext; const c = new AC(); const o = c.createOscillator(); void o; });
    const ctl1 = await page.evaluate(() => (window as unknown as { __tones: number[] }).__tones.length);
    expect(ctl1 - ctl0, 'CONTROL: the spy did not count a tone that was asked for').toBe(1);
    const before = ctl1; await quickRun(page, RUN_A); await page.waitForTimeout(12_000);
    const after = await page.evaluate(() => (window as unknown as { __tones: number[] }).__tones.length);
    console.log(`[A2] E3: tones asked for during the 13 quick switches and 12 s of settling: ${after - before}`);
    expect(after - before, 'a quick run of switches made the page ask for a tone').toBe(0);
  } finally {
    await ctx.close().catch(() => undefined);
    if (had) await rest(`${P}user_settings?user_id=eq.${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ arena_sound: was }) }).catch(() => undefined);
    else await rest(`${P}user_settings?user_id=eq.${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ arena_sound: false }) }).catch(() => undefined);
  }
});

/* ---- E4: layers switched quickly (the layer part of "every switch takes effect"): after a quick run of layer presses on a picked strategy the page holds what a clean load with the same final layers holds (layer flags, every overlay kind and its count, the marks, the box, the call box, the score) ---- */
const LAYER_RUN: Array<[ChartLayer, boolean]> = [['sr', true], ['structure', true], ['rsi', true], ['ema', false], ['sr', false], ['structure', false], ['liq', true], ['rsi', false], ['sr', true], ['ema', true], ['liq', false], ['structure', true], ['sr', false]];
test('E4 thirteen quick layer presses end on what a clean load with the same final layers shows', async ({ browser }) => {
  await clearSavedStrategyOfA(); const { ctx, page } = await setup(browser); const fin: Partial<Record<ChartLayer, boolean>> = {}; for (const [l, on] of LAYER_RUN) fin[l] = on;
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000); await pickStrategy(page, 'range_bounce'); await page.waitForTimeout(5000);
    const where: string[] = []; for (const [l, on] of LAYER_RUN) where.push(await setLayer(page, l, on)); await page.waitForTimeout(9000);
    const quick = await fingerprint(page, 'btc', '1h');
    await clearSavedStrategyOfA(); await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000); await pickStrategy(page, 'range_bounce'); await page.waitForTimeout(5000);
    for (const l of Object.keys(fin) as ChartLayer[]) await setLayer(page, l, fin[l]!); await page.waitForTimeout(9000);
    const clean = await fingerprint(page, 'btc', '1h');
    const problems = diff(quick, clean); const locked = where.filter((w) => w === 'disabled').length;
    console.log(`[A2] E4: ${LAYER_RUN.length} presses (${locked} disabled); final layers ${JSON.stringify((quick.seam as { layers?: unknown } | null)?.layers ?? null)}; ${problems.length} difference(s)${problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''}`);
    expect(locked, 'CONTROL: layer presses were refused, so the quick run proved nothing').toBeLessThan(LAYER_RUN.length / 2);
    expect(problems, 'after quick layer presses the page differs from a clean load with the same final layers').toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});

/* ---- E5 (PM, 28 Dec, row 243): a strategy that switches chips on (Bollinger squeeze switches its bands on) must take them off again when ANOTHER strategy is picked. Run C passes through that strategy in the MIDDLE and ends on another one, for Pro (account A) and Free (account B); the page must equal a clean load of the final pick (the chips pressed, the indicators the chart holds, every overlay kind). Expected RED on the live code (row 243) and green once #3671 is in. ---- */
const RUN_C: Step[] = [['strategy', 'range_bounce'], ['strategy', 'bb_squeeze'], ['tf', '1h'], ['strategy', 'ema_cross'], ['strategy', 'bb_squeeze'], ['strategy', 'sr_flip']];   // ends: btc 1h sr_flip, with bb_squeeze twice in the middle
async function clearSavedOf(who: 'a' | 'b') {
  if (who === 'a') { await clearSavedStrategyOfA(); return; }
  const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''; const prefix = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_';
  const g = await (await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.bEmail, password: FIXTURES.bPassword }) })).json() as { access_token?: string; user?: { id?: string } };
  if (!g.access_token || !g.user?.id) throw new Error('account B could not sign in to reset its saved strategy');
  await fetch(`${SUPABASE_URL}/rest/v1/${prefix}user_settings?user_id=eq.${g.user.id}`, { method: 'PATCH', headers: { apikey: ANON, Authorization: `Bearer ${g.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ arena_strategy: null, strategy_selection: null, strategy_params: null }) });
}
for (const who of ['a', 'b'] as const) test(`E5 run C (${who === 'a' ? 'Pro' : 'Free'}): a strategy that switches chips on, passed in the middle of a run, leaves nothing behind`, async ({ browser }) => {
  await clearSavedOf(who); const { ctx, page } = await setup(browser, { who });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(8000);
    const offered = await enabledStrategyIds(page); const skipped: string[] = [];
    for (const s of RUN_C) { if (s[0] === 'strategy' && !offered.includes(s[1])) { skipped.push(NUM(s[1])); continue; } try { await apply(page, s); } catch { skipped.push(`${s[0]}:${s[0] === 'strategy' ? NUM(s[1]) : s[1]}`); } }
    await page.waitForTimeout(9000);
    const quick = await fingerprint(page, 'btc', '1h');
    await clearSavedOf(who); await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000);
    if ((await enabledStrategyIds(page)).includes('sr_flip')) await pickStrategy(page, 'sr_flip'); await page.waitForTimeout(9000);
    const clean = await fingerprint(page, 'btc', '1h');
    const problems = diff(quick, clean);
    console.log(`[A2] E5 ${who === 'a' ? 'Pro' : 'Free'}: offered ${offered.includes('bb_squeeze') ? 'bb_squeeze offered' : 'bb_squeeze NOT offered'}; skipped steps ${skipped.length ? skipped.join(', ') : 'none'}; chips after the run ${JSON.stringify(quick.chips)}, clean ${JSON.stringify(clean.chips)}; ${problems.length} difference(s)${problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''}`);
    expect(offered.includes('bb_squeeze'), 'CONTROL: the strategy that switches chips on is not offered to this account, the run proved nothing').toBe(true);
    expect(problems, 'after a run through a chip-switching strategy the page differs from a clean load of the final pick').toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});
