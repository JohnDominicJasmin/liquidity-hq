/* ROW 388 (owner's complaint, 2 Jan 2027): the switch "EMA ribbon: fewer, stricter signals" does nothing visible. With the EMA strategy picked the chart draws only that strategy's marks and never read the switch. Pro account (A), BTC, FIXED recorded candles (qa/fixtures/btc-klines-2027-01-02, re-timed to now: on them the strict and the default rule give DIFFERENT marks, 54 against 24 on 15m in the K7 cell), 15m and the coarser timeframes built from the same candles (30m, 1h, 2h, 4h: each bar the open, high, low, close and volume of its 15m bars). One run per strategy: no strategy (Let the read choose) and the EMA strategy.
 *   S1  press the switch ON: the marks on the chart change within 2 s, no reload; the box, the top row and the last signal name the same side as the newest mark on the chart; press it OFF: the first marks are back (same candle times and sides); ON again and reload: the switch and the marks stay
 *   S2  another strategy picked (VWAP reclaim): its marks do NOT change with the switch, and the one line beside the switch is there (its words are printed; the line is judged by being present only with another strategy picked)
 *   CONTROL in every case: the two rules really give different marks on these candles when no strategy is picked (else a cell that sees "no change" would be the candles, not the page)
 * RED on today's dev: with the EMA strategy picked the marks do not change at all (S1 for ema_stack), and there is no line beside the switch with another strategy (S2). Not covered here: ETH and SOL and 5m, 1d, 1w (no recorded candles of them in the repo; the cell prints what it could not test, it never claims them). Dispatch-only, local-database workflow or a hosted test site. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[S388] ${s}`);
type Row = [number, string, string, string, string, string, number];
const REC: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-02/btcusdt-15m-2027-01-02.json', 'utf8')) as Row[];
const IV15 = 900_000, CUT = REC.findIndex((r) => r[0] === Date.UTC(2027, 0, 2, 1, 0));
const base15 = () => { const nowOpen = Math.floor(Date.now() / IV15) * IV15; const shift = nowOpen - IV15 - REC[CUT][0]; return { shift, rows: REC.slice(0, CUT + 2).map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row) }; };
const TFS: Record<string, { ms: number; bn: string; by: string }> = { '15m': { ms: IV15, bn: '15m', by: '15' }, '30m': { ms: 2 * IV15, bn: '30m', by: '30' }, '1h': { ms: 4 * IV15, bn: '1h', by: '60' }, '2h': { ms: 8 * IV15, bn: '2h', by: '120' }, '4h': { ms: 16 * IV15, bn: '4h', by: '240' } };
function served(tf: string, end = Infinity, limit = 1000): { shift: number; rows: Row[] } {
  const { shift, rows } = base15(); const iv = TFS[tf].ms; if (iv === IV15) return { shift, rows: rows.filter((x) => x[0] <= end).slice(-limit) };
  const by = new Map<number, Row>(); for (const r of rows) { const k = Math.floor(r[0] / iv) * iv; const a = by.get(k); if (!a) by.set(k, [k, r[1], r[2], r[3], r[4], r[5], k + iv - 1]); else { a[2] = String(Math.max(Number(a[2]), Number(r[2]))); a[3] = String(Math.min(Number(a[3]), Number(r[3]))); a[4] = r[4]; a[5] = String(Number(a[5]) + Number(r[5])); } }
  return { shift, rows: [...by.values()].sort((p, q) => p[0] - q[0]).filter((x) => x[0] <= end).slice(-limit) };
}
type Snap = { overlays: Array<{ name: string; extendData?: { word?: string; dir?: string; forming?: boolean } }> };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? { overlays: [] })) as Promise<Snap>;
type Mark = { n: string; dir: string; t: string | null };
const key = (m: Mark) => `${m.n}|${m.dir}|${m.t}`;
const sideOf = (dir: string) => (/long|buy|bull/i.test(dir) ? 'Buy' : /short|sell|bear/i.test(dir) ? 'Sell' : '?');
const norm = (t: string) => t.replace(/\s+/g, ' ').trim();
const problems: string[] = [];
async function visit(browser: import('@playwright/test').Browser, tf: string, strategy: string) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  let shift = 0; const page = await ctx.newPage(); page.setDefaultTimeout(8000); await installPaidAiFence(page); const lastClose = () => { const r = served(tf).rows; return Number(r[r.length - 1][4]); };
  await installSyntheticSocket(page, { priceOverride: (sym: string) => (sym === 'BTCUSDT' ? String(lastClose()) : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = q.get('interval') ?? ''; const hit = Object.entries(TFS).find(([, v]) => v.bn === iv || v.by === iv); if (q.get('symbol') !== 'BTCUSDT' || !hit) return r.fallback();
    const s = served(hit[0], q.get('end') ? Number(q.get('end')) : Infinity, Number(q.get('limit') ?? 1000)); shift = s.shift;
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: s.rows.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(s.rows) });
  });
  const marks = async (): Promise<Mark[]> => (await snap(page)).overlays.filter((o) => /Marker|emaSignal/.test(o.name) && o.extendData?.forming !== true).map((o) => { const p = (o as unknown as { points?: Array<{ timestamp?: number }> }).points?.[0]?.timestamp; return { n: o.name, dir: o.extendData?.dir ?? '?', t: p == null ? null : new Date(p - shift).toISOString().slice(0, 16) + 'Z' }; });
  const sw = () => page.getByRole('switch', { name: /fewer, stricter (EMA )?signals/i }).filter({ visible: true }).first();
  await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(9000); await pickStrategy(page, strategy); await page.waitForTimeout(6000);
  return { ctx, page, marks, sw };
}
const oneText = async (page: Page, sel: string) => ((await page.locator(sel).count().catch(() => 0)) > 0 ? norm((await page.locator(sel).first().innerText({ timeout: 1000 }).catch(() => '')) || '') : '');   /* with no strategy there is no call box: count first, a missing element costs no wait */
const texts = async (page: Page) => ({ strip: await oneText(page, '[data-verdict="strategy"] .arena-verdict-text'), box: await oneText(page, '[data-testid="strategy-call-box"]') });
const newest = (ms: Mark[]) => ms.filter((m) => m.t && sideOf(m.dir) !== '?').sort((a, b) => (a.t as string).localeCompare(b.t as string)).pop();
async function setSwitch(page: Page, sw: () => ReturnType<Page['getByRole']>, on: boolean) { const now = (await sw().getAttribute('aria-checked', { timeout: 3000 })) === 'true'; if (now !== on) await sw().click({ timeout: 5000 }); }
async function within2s(marks: () => Promise<Mark[]>, differentFrom: Set<string>) {
  /* the time of the FIRST change (a list that differs from the one before, an empty one counts), the list to compare = non-empty and the same twice 400 ms apart, and how long the chart stood without any mark in between */
  const t0 = Date.now(); let firstChange: number | null = null; let emptyFrom: number | null = null; let gap = 0; let prev: { k: string; at: number } | null = null; let stable: Mark[] | null = null; let last: Mark[] = [];
  while (Date.now() - t0 < 9000) {
    const cur = await marks(); const now = Date.now() - t0; last = cur; const k = JSON.stringify(cur.map(key).sort());
    if ((cur.length !== differentFrom.size || cur.some((x) => !differentFrom.has(key(x)))) && firstChange == null) firstChange = now;
    if (cur.length === 0) { if (emptyFrom == null) emptyFrom = now; } else if (emptyFrom != null) { gap += now - emptyFrom; emptyFrom = null; }
    if (cur.length > 0 && firstChange != null) { if (prev && prev.k === k && now - prev.at >= 400) { stable = cur; break; } if (!prev || prev.k !== k) prev = { k, at: now }; }
    else if (cur.length > 0 && firstChange == null && now >= 3000) { stable = cur; break; }   /* nothing changed in 3 s: the list stands */
    await new Promise((r) => setTimeout(r, 100));
  }
  return { m: stable ?? last, ms: firstChange ?? 9000, gap: gap + (emptyFrom != null ? Date.now() - t0 - emptyFrom : 0), changed: firstChange != null };
}
/** a list to compare: non-empty and the same twice, 400 ms apart (up to 10 s; the last read when it never settles) */
async function stableMarks(marks: () => Promise<Mark[]>): Promise<Mark[]> {
  const t0 = Date.now(); let prev: { k: string; at: number } | null = null; let last: Mark[] = [];
  while (Date.now() - t0 < 10_000) { const cur = await marks(); last = cur; const k = JSON.stringify(cur.map(key).sort()); const now = Date.now() - t0; if (cur.length > 0) { if (prev && prev.k === k && now - prev.at >= 400) return cur; if (!prev || prev.k !== k) prev = { k, at: now }; } await new Promise((r) => setTimeout(r, 150)); }
  return last;
}

const PART: string = 'b'; const PART_TFS: string[] = ['1h', '2h', '4h'];   /* split so that each run stays under 25 minutes: a = 15m 30m, b = 1h 2h 4h, c = the other-strategy line and the sound */
for (const tf of PART_TFS) for (const strategy of ['auto', 'ema_stack']) test(`S1. BTC ${tf}, ${strategy === 'auto' ? 'Let the read choose' : 'the EMA strategy'}: the switch changes the marks within 2 s, box, top row and last signal agree, OFF brings them back, ON survives a reload`, async ({ browser }) => {
  const { ctx, page, marks, sw } = await visit(browser, tf, strategy); const label = `${tf} ${strategy}`;
  try {
    if ((await sw().count()) === 0) { problems.push(`S1 ${label}: the strict switch is not on the page`); return; }
    await setSwitch(page, sw, false); await page.waitForTimeout(3500); const off = await stableMarks(marks); const offKeys = new Set(off.map(key)); const offTx = await texts(page);
    await sw().click({ timeout: 5000 }); const on = await within2s(marks, offKeys); const onKeys = new Set(on.m.map(key)); const onTx = await texts(page); const switched = (await sw().getAttribute('aria-checked', { timeout: 3000 })) === 'true';
    const nOn = newest(on.m); say(`${label}: OFF ${off.length} marks (newest ${JSON.stringify(newest(off))}); ON ${on.m.length} marks, first change after ${on.ms} ms, the chart stood ${on.gap} ms without any mark in between (newest ${JSON.stringify(nOn)}); switch ${switched}; strip OFF ${JSON.stringify(offTx.strip.slice(0, 60))} ON ${JSON.stringify(onTx.strip.slice(0, 60))}; box ON ${JSON.stringify(onTx.box.slice(0, 80))}`);
    if (!switched) problems.push(`S1 ${label}: the switch did not turn on`);
    const differs = [...onKeys].some((k) => !offKeys.has(k)) || [...offKeys].some((k) => !onKeys.has(k)); const noMarksAtAll = off.length === 0 && on.m.length === 0;   /* this fixture has no mark under EITHER rule (4h): nothing can be judged there; the words of the page are printed below */
    if (on.m.length === 0) { const words = `${onTx.strip} | ${onTx.box}`; say(`${label}: ON with 0 marks on the chart: top row ${JSON.stringify(onTx.strip)}, box ${JSON.stringify(onTx.box.slice(0, 160))}`); const named = /\b(Buy|Sell)\b/.exec(words); if (off.length > 0 && named) problems.push(`S1 ${label}: with the switch ON and no mark on the chart the top row / box name a last ${named[1]} as if it stood: ${JSON.stringify(words.slice(0, 160))}`); if (noMarksAtAll) say(`${label}: NOT JUDGED (no mark under either rule on this fixture); the page names no old signal: ${named ? 'NO, it says ' + named[1] : 'yes'}`); if (noMarksAtAll && named) problems.push(`S1 ${label}: no mark under either rule, and the page names a last ${named[1]}: ${JSON.stringify(words.slice(0, 160))}`); }
    if (!differs && !noMarksAtAll) problems.push(`S1 ${label}: the marks did not change within 2 s of pressing the switch (${off.length} marks before and after)`); else if (on.ms > 2000 && !noMarksAtAll) problems.push(`S1 ${label}: the marks changed after ${on.ms} ms (more than 2 s)`);
    if (nOn) { const side = sideOf(nOn.dir); for (const [where, tx] of [['top row', onTx.strip], ['box', onTx.box]] as Array<[string, string]>) { const said = /\b(Buy|Sell)\b/.exec(tx)?.[1]; if (said && said !== side) problems.push(`S1 ${label}: the ${where} says ${said}, the newest mark on the chart is a ${side}`); } }
    await sw().click({ timeout: 5000 }); const back = await stableMarks(marks); if (JSON.stringify([...new Set(back.map(key))].sort()) !== JSON.stringify([...offKeys].sort())) problems.push(`S1 ${label}: pressing the switch OFF again did not bring the first marks back`);
    await sw().click({ timeout: 5000 }); await page.waitForTimeout(3000); await page.reload({ timeout: 30_000, waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000); const re = await stableMarks(marks); const reOn = (await sw().getAttribute('aria-checked', { timeout: 3000 }).catch(() => '?')) === 'true';
    if (!reOn) problems.push(`S1 ${label}: after a reload the switch is not on`); if (JSON.stringify([...new Set(re.map(key))].sort()) !== JSON.stringify([...onKeys].sort())) problems.push(`S1 ${label}: after a reload the marks are not the strict ones`);
    /* CONTROL: only meaningful once, for no strategy: the rules differ on these candles */
    if (strategy === 'auto' && !differs && !(off.length === 0 && on.m.length === 0)) problems.push(`S1 ${label}: CONTROL: the two rules give the same marks on these candles, the cell cannot judge this timeframe`);
  } finally { await ctx.close().catch(() => undefined); }
});
if (PART === 'c') test('S2. another strategy picked (VWAP reclaim): its marks do not change with the switch and the one line beside the switch is there', async ({ browser }) => {
  const a = await visit(browser, '15m', 'auto'); let lineAuto = ''; try { lineAuto = norm(await a.sw().locator('xpath=ancestor::*[self::div or self::label or self::section][1]').innerText({ timeout: 1500 }).catch(() => '')); } finally { await a.ctx.close().catch(() => undefined); }
  const { ctx, page, marks, sw } = await visit(browser, '15m', 'vwap_reclaim');
  try {
    if ((await sw().count()) === 0) { problems.push('S2: the strict switch is not on the page with another strategy'); return; }
    await setSwitch(page, sw, false); await page.waitForTimeout(3000); const off = new Set((await marks()).map(key)); await sw().click({ timeout: 5000 }); await page.waitForTimeout(3500); const on = new Set((await marks()).map(key));
    const line = norm(await sw().locator('xpath=ancestor::*[self::div or self::label or self::section][1]').innerText({ timeout: 1500 }).catch(() => '')); say(`S2: the switch's own block with VWAP reclaim picked: ${JSON.stringify(line.slice(0, 200))}; with no strategy: ${JSON.stringify(lineAuto.slice(0, 200))}`);
    if (JSON.stringify([...off].sort()) !== JSON.stringify([...on].sort())) problems.push('S2: the marks of the other strategy changed with the strict switch');
    const OTHER = /This switch changes only the EMA ribbon and the EMA strategy/i; const pageTx = await page.evaluate(() => document.body.innerText); if (!OTHER.test(pageTx)) problems.push('S2: the line "This switch changes only the EMA ribbon and the EMA strategy" (ARENA_STRICT_SWITCH_OTHER_STRATEGY) is not on the page with another strategy picked'); else if (/The chart shows \{strategy\}/.test(pageTx)) problems.push('S2: the line shows the raw {strategy} placeholder');
    if (line.length <= lineAuto.length && !OTHER.test(pageTx)) problems.push('S2: no extra line beside the switch with another strategy picked (its block is no longer than with no strategy)');
  } finally { await ctx.close().catch(() => undefined); }
});
/* S3: THE SOUND (PM, 2 Jan): signal sounds on, press the switch: no ping (a press gives the other rule's marks and must start a new baseline, not ring as a new signal). The page's AudioContext is replaced by a counting stand-in; the press is the only thing done after the audio was unlocked by a first click. CONTROL: the stand-in was really used (a context was created). */
for (const strategy of PART === 'c' ? ['auto', 'ema_stack'] : []) test(`S3. sounds on, ${strategy === 'auto' ? 'no strategy' : 'the EMA strategy'}: pressing the switch does not ring`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    const w = window as unknown as { __pings: number; __ctxs: number; AudioContext: unknown; webkitAudioContext: unknown }; w.__pings = 0; w.__ctxs = 0;
    const node = (): unknown => new Proxy(function () { /* stub */ }, { get: (_t, k) => (k === 'start' ? () => { w.__pings++; } : k === 'state' ? 'running' : k === 'currentTime' ? 0 : k === 'resume' ? () => Promise.resolve() : typeof k === 'symbol' ? undefined : node()), set: () => true, apply: () => node(), construct: () => node() as object });
    const AC = function () { w.__ctxs++; return node(); } as unknown; w.AudioContext = AC; w.webkitAudioContext = AC; });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); await installPaidAiFence(page); let shift = 0; const lastClose = () => { const r = served('15m').rows; return Number(r[r.length - 1][4]); };
  await installSyntheticSocket(page, { priceOverride: (sym: string) => (sym === 'BTCUSDT' ? String(lastClose()) : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => { const q = new URL(r.request().url()).searchParams; const iv = q.get('interval') ?? ''; const hit = Object.entries(TFS).find(([, v]) => v.bn === iv || v.by === iv); if (q.get('symbol') !== 'BTCUSDT' || !hit) return r.fallback(); const sv = served(hit[0], q.get('end') ? Number(q.get('end')) : Infinity, Number(q.get('limit') ?? 1000)); shift = sv.shift; if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: sv.rows.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) }); else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sv.rows) }); });
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (r) => { if (r.request().method() !== 'GET') return r.fallback(); const res = await r.fetch(); const body = await res.json().catch(() => null); if (body == null) return r.fulfill({ response: res }); const patch = (x: Record<string, unknown>) => ({ ...x, arena_sound: true }); return r.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  try {
    void shift; await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000); await pickStrategy(page, strategy); await page.waitForTimeout(6000);
    const sw = page.getByRole('switch', { name: /fewer, stricter (EMA )?signals/i }).filter({ visible: true }).first(); if ((await sw.count()) === 0) { problems.push('S3: the strict switch is not on the page'); return; }
    if ((await sw.getAttribute('aria-checked', { timeout: 3000 })) === 'true') { await sw.click({ timeout: 5000 }); await page.waitForTimeout(4000); }
    await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => undefined); await page.waitForTimeout(3000);   // the first click unlocks the audio
    const ctxs = await page.evaluate(() => (window as unknown as { __ctxs: number }).__ctxs); const before = await page.evaluate(() => (window as unknown as { __pings: number }).__pings);
    await sw.click({ timeout: 5000 }); await page.waitForTimeout(7000); const after = await page.evaluate(() => (window as unknown as { __pings: number }).__pings);
    say(`S3 ${strategy}: audio contexts created ${ctxs}, pings before the press ${before}, after ${after}`);
    if (!ctxs) problems.push(`S3 ${strategy}: CONTROL: the page never created an audio context (sounds not on, or not unlocked): the cell cannot judge the press`);
    else if (after > before) problems.push(`S3 ${strategy}: pressing the switch rang ${after - before} time(s)`);
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
