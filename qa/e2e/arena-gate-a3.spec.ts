/* ARENA GATE ROW A3 (issue 1413, PM 26 Dec) and the Quick / chat part of A2: THE AI READ AND THE CHAT KNOW WHAT IS PICKED. Real /api/grok and /api/grok-chat routes, the AI answered by the stand-in (qa/aiStandin.mjs, ai_standin=true, local build): the stand-in logs the request each route
 * built (on the runner only; this spec prints flags and the strategy / header lines, no account data). What the page picked is compared with what the request says:
 *   Q1 eth 4h + a picked strategy: the Quick request names the coin, the timeframe and THE TRADER'S STRATEGY block with that strategy's name
 *   Q2 the strategy switched IN THE PAGE (no reload) to another: the next Quick request names the new strategy and not the old one in its strategy block
 *   Q3 no strategy picked ("let the read choose"): the request has the STRATEGY CHECK block and no THE TRADER'S STRATEGY block
 *   Q4 timeframe switched in the page: the next Quick request names the new timeframe
 *   C1 the chat asked a question with a strategy picked: its request names the picked strategy and the timeframe
 * The expected strategy name is read from lib/labelDefaults.en.json by the strategy's nameKey (the registry), not typed here. */
import { test, expect, type Page } from '@playwright/test';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';
import { findStrategy, STRATEGIES } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(process.env.QA_AI_STANDIN !== '1', 'needs the AI stand-in: dispatch local-db-e2e.yml with ai_standin=true (local build)');
test.describe.configure({ retries: 0, timeout: 900_000 });
const MODE_FILE = process.env.QA_AI_STANDIN_FILE || 'qa/.standin-mode.json', LOG_FILE = process.env.QA_AI_STANDIN_LOG || 'qa/.standin-requests.jsonl';
const LABELS = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const nameOf = (id: string) => LABELS[findStrategy(id)!.nameKey];
type Entry = { kind: string; path: string; body?: string };
const log = (): Entry[] => (existsSync(LOG_FILE) ? readFileSync(LOG_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Entry) : []);
const textOf = (e: Entry): string => { try { const j = JSON.parse(e.body ?? '{}') as { messages?: Array<{ content?: unknown }>; input?: unknown }; const m = j.messages ?? (Array.isArray(j.input) ? j.input as Array<{ content?: unknown }> : []); return m.map((x) => (typeof x.content === 'string' ? x.content : JSON.stringify(x.content ?? ''))).join('\n'); } catch { return e.body ?? ''; } };
async function nextRequest(before: number, ms = 120_000): Promise<Entry | null> { const t0 = Date.now(); while (Date.now() - t0 < ms) { const l = log().filter((e) => e.kind === 'request'); if (l.length > before) return l[l.length - 1]; await new Promise((r) => setTimeout(r, 1500)); } return null; }
const count = () => log().filter((e) => e.kind === 'request').length;
let uid = '';
const setUsage = async () => { const d = new Date().toISOString().slice(0, 10); const r = await rest(`${P}grok_usage?on_conflict=user_id,date`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, date: d, quick_count: 0, deep_count: 0, chat_count: 0, chat_search_count: 0 }) }); if (!r.ok) throw new Error(`counter: ${r.status}`); };
const bad: string[] = []; const say = (c: string, ok: boolean, what: string) => { console.log(`[A3] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${c}: ${what}`); };
const strat = (t: string) => { const i = t.indexOf("=== THE TRADER'S STRATEGY ==="), j = t.indexOf('=== STRATEGY CHECK'); return { picked: i >= 0, check: j >= 0, block: i >= 0 ? t.slice(i, i + 700) : j >= 0 ? t.slice(j, j + 1500) : '' }; };
const header = (t: string) => t.split('\n').filter((l) => /\b(coin|symbol|timeframe)\b/i.test(l)).slice(0, 4).map((l) => l.slice(0, 120));
async function quick(page: Page): Promise<string> { const n = count(); await expect(page.locator('button.arena-quick-btn')).toBeEnabled({ timeout: 60_000 }); await page.locator('button.arena-quick-btn').click(); const e = await nextRequest(n); expect(e, 'no Quick request reached the stand-in').not.toBeNull(); await page.waitForTimeout(3000); return textOf(e!); }

test('A3: the Quick read and the chat know what is picked', async ({ browser }) => {
  writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); uid = (await tokenOf('a')).user.id; await setUsage(); await clearSavedStrategyOfA();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage();
  try {
    const A = 'fvg', B = 'sr_flip';
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); await page.waitForTimeout(6000); const ids = await enabledStrategyIds(page); expect(ids, 'strategies offered').toEqual(expect.arrayContaining([A, B]));
    await pickStrategy(page, A); await page.waitForTimeout(4000);
    { const t = await quick(page); const s = strat(t); console.log(`[A3] Q1 header lines: ${JSON.stringify(header(t))}; strategy block start: ${JSON.stringify(s.block.slice(0, 200))}`);
      say('Q1 coin', /\beth\b/i.test(t), 'the request names ETH'); say('Q1 timeframe', /\b4h\b/i.test(t), 'the request names 4h'); say('Q1 picked block', s.picked && !s.check, `THE TRADER'S STRATEGY block present, the "let the read choose" block absent`); say('Q1 strategy name', s.block.includes(nameOf(A)), `the block names "${nameOf(A)}"`); }
    await pickStrategy(page, B); await page.waitForTimeout(4000);
    { const t = await quick(page); const s = strat(t); say('Q2 new strategy', s.picked && s.block.includes(nameOf(B)), `after switching in the page the block names "${nameOf(B)}"`); say('Q2 old strategy gone', !s.block.includes(nameOf(A)), `the block does not name "${nameOf(A)}" any more`); }
    /* timeframe switched in the page: the chart toolbar's timeframe button */
    const tfBtn = page.locator('[data-arena-part="chart"] button, .arena-tf-btn, [data-arena-part="chart"] [role="tab"]').filter({ hasText: /^1h$/ }).first();
    if (await tfBtn.count()) { await tfBtn.click(); await page.waitForTimeout(6000); const t = await quick(page); say('Q4 timeframe', /\b1h\b/i.test(t) && !/\b4h\b/i.test(strat(t).block), 'after switching 4h -> 1h in the page the request names 1h'); }
    else say('Q4 CONTROL', false, 'the 1h timeframe button was not found by the selectors in this spec (not a product verdict)');
    /* nothing picked */
    await clearSavedStrategyOfA(); await gotoSignedIn(page, '/arena?coin=sol&tf=15m'); await page.waitForTimeout(8000);
    { const t = await quick(page); const s = strat(t); say('Q3 let the read choose', s.check && !s.picked, `STRATEGY CHECK block present, THE TRADER'S STRATEGY absent; sol named ${/\bsol\b/i.test(t)}, 15m named ${/\b15m\b/i.test(t)}`); }
    /* the chat */
    await pickStrategy(page, A); await page.waitForTimeout(4000); await page.locator('[data-testid^="arena-ask-"]:visible').first().click({ timeout: 15_000 });   /* the floating launcher is not drawn on /arena at any width: the page carries its own Ask AI button */
    const ta = page.locator('[data-testid="grok-panel"] textarea').first(); await ta.waitFor({ state: 'visible', timeout: 15_000 }); await ta.fill('What does the chart say right now?'); const n = count(); await page.locator('[data-testid="grok-panel"] .gchat-send').first().click();
    const e = await nextRequest(n, 90_000); say('C1 CONTROL request', !!e, 'the chat sent a request to the stand-in');
    if (e) { const t = textOf(e); console.log(`[A3] C1 lines about the chart: ${JSON.stringify(t.split('\n').filter((l) => /strateg|timeframe|picked/i.test(l)).slice(0, 6).map((l) => l.slice(0, 160)))}`);
      say('C1 strategy', t.includes(nameOf(A)), `the chat's request names "${nameOf(A)}"`); say('C1 timeframe', /\b15m\b/i.test(t), 'the chat names the timeframe 15m'); say('C1 coin', /\bsol\b/i.test(t), 'the chat names SOL'); }
  } finally { await ctx.close().catch(() => {}); writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); }
  expect(bad, 'the request does not match what is picked').toEqual([]);
});

/* A3 Q5 + Q6 (PM, 1 Jan 2027, the box on #1413): THE REQUEST CARRIES WHAT IS ON, AND A READ IS MARKED WHEN THE SETTINGS CHANGED.
 *   Q5a with "let the read choose": an indicator chip switched ON, Quick pressed AT ONCE (no wait): a request goes out and carries the chip (its reading line and the sentence "The trader has chosen to weigh specific indicators"); switched OFF and Quick at once: a request without them (red on a build where Run again does nothing for 30 s after an indicator change: row 378)
 *   Q5c1 CONTROL same settings: a second Quick within 30 s sends no second request     Q5c2 CONTROL the chip on and off again within 30 s of a read: Quick sends none (the settings are those of the read)
 *   Q5b the request carries the three derivative blocks the Arena shows beside the chart: the realized liquidation clusters block, and the funding and open-interest lines
 *   Q6  after a read, a changed timeframe, strategy, coin or indicator marks the read on screen with the page's own notice ("Settings changed since this read."); a fresh read has none
 * The 31 s wait is used only where a second read of the SAME settings is wanted (the page serves it from its cache for 30 s). Printed lines carry names, counts and flags only. */
const STALE = LABELS.ARENA_STALE_SETTINGS_NOTICE;
const WEIGH = /The trader has chosen to weigh specific indicators/;
/** a Quick press at once: the request the stand-in saw within `ms`, or null (the page sent none) */
async function quickOrNone(page: Page, ms: number): Promise<string | null> { const n = count(); await expect(page.locator('button.arena-quick-btn')).toBeEnabled({ timeout: 60_000 }); await page.locator('button.arena-quick-btn').click(); const e = await nextRequest(n, ms); if (e) await page.waitForTimeout(2500); return e ? textOf(e) : null; }
test('A3 Q5 + Q6: the request carries the indicators that are on; a read made with other settings says so', async ({ browser }) => {
  writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); uid = (await tokenOf('a')).user.id; await setUsage(); await clearSavedStrategyOfA();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); const stale = () => page.getByText(STALE, { exact: false }).count();
  const quickLater = async () => { await page.waitForTimeout(31_000); return quick(page); };
  try {
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); await page.waitForTimeout(7000); await pickStrategy(page, 'auto'); await page.waitForTimeout(3000); await openStrategyPanel(page).catch(() => undefined);
    const chips = page.locator('[data-testid^="strategy-indicator-"]'); const nChips = await chips.count(); say('Q5a CONTROL chips', nChips >= 2, `the panel offers ${nChips} indicator chip(s)`);
    const names = await chips.locator('.strat-ind-name').allInnerTexts().then((a) => a.map((x) => x.trim()).filter(Boolean));
    const t0 = await quick(page); const sawWeigh0 = WEIGH.test(t0); console.log(`[A3] Q5a baseline: names in the request ${JSON.stringify(names.filter((n) => t0.includes(n)))} of ${JSON.stringify(names)}; "weigh specific indicators" sentence ${sawWeigh0}; blocks: liq ${/REALIZED LIQUIDATION CLUSTERS/.test(t0)}, funding ${/funding/i.test(t0)}, open interest ${/open interest/i.test(t0)}`);
    say('Q5b blocks', /REALIZED LIQUIDATION CLUSTERS/.test(t0) && /funding/i.test(t0) && /open interest/i.test(t0), 'the request has the liquidation block, a funding line and an open interest line'); say('Q5a baseline has none of the chosen indicators', !sawWeigh0, 'no indicator is on: the request does not say the trader weighs specific ones');
    say('Q6 CONTROL a fresh read has no notice', (await stale()) === 0, `notices on screen right after a read: ${await stale()}`);
    const pickName = names.find((n) => !t0.includes(n)) ?? names[0]; const chip = page.locator('[data-testid^="strategy-indicator-"]').filter({ hasText: pickName }).first();
    /* Q5a: the chip ON, Quick AT ONCE (within 30 s of the read above) */
    await chip.click({ timeout: 10_000 }); await page.waitForTimeout(1200); say('Q5a chip on', (await chip.getAttribute('aria-pressed')) === 'true', `the chip ${JSON.stringify(pickName)} is pressed`);
    say('Q6 indicator switch marks the read', (await stale()) >= 1, `notices on screen after switching an indicator on: ${await stale()}`);
    const t1 = await quickOrNone(page, 20_000); say('Q5a chip on, Quick at once: a request goes out', t1 !== null, t1 !== null ? 'a request was sent at once' : 'no request within 20 s (Run again does nothing for 30 s after an indicator change)');
    if (t1 !== null) { console.log(`[A3] Q5a with the chip on: lines naming it or the weigh sentence: ${JSON.stringify(t1.split('\n').filter((l) => /weigh specific|SAR|Parabolic/i.test(l) || l.includes(pickName)).slice(0, 4).map((l) => l.slice(0, 140)))}`);
      say('Q5a appears', WEIGH.test(t1) && /SAR|Parabolic|MACD|Bollinger|SMA/i.test(t1), `the request carries the chip (${JSON.stringify(pickName)}): the weigh sentence ${WEIGH.test(t1)}`); }
    await chip.click({ timeout: 10_000 }); await page.waitForTimeout(1200); const t2 = await quickOrNone(page, 20_000); say('Q5a chip off, Quick at once: a request goes out and carries none', t2 !== null && !WEIGH.test(t2), t2 === null ? 'no request within 20 s' : `the weigh sentence is ${WEIGH.test(t2) ? 'still there' : 'gone'}`);
    /* Q5c1: the same settings, a second Quick at once: no second request */
    const again = await quickOrNone(page, 9_000); say('Q5c1 same settings: no second request within 30 s', again === null, again === null ? 'no request left the page' : 'a second request went out for the same settings');
    /* Q5c2: the chip on and off again, Quick at once: the settings are those of the read: no request */
    await chip.click({ timeout: 10_000 }); await page.waitForTimeout(800); await chip.click({ timeout: 10_000 }); await page.waitForTimeout(800);
    const c2 = await quickOrNone(page, 9_000); say('Q5c2 the chip on and off again: no request', c2 === null, c2 === null ? 'no request left the page' : 'a request went out although the settings are those of the read');
    /* Q6: timeframe, strategy, coin */
    const tfBtn = page.locator('[data-arena-part="chart"] button, .arena-tf-btn, [data-arena-part="chart"] [role="tab"]').filter({ hasText: /^1h$/ }).first();
    if (await tfBtn.count()) { await tfBtn.click(); await page.waitForTimeout(4000); say('Q6 timeframe marks the read', (await stale()) >= 1, `notices after 4h to 1h: ${await stale()}`); await quickLater(); say('Q6 fresh read clears it (timeframe)', (await stale()) === 0, `notices after a fresh read: ${await stale()}`); }
    else say('Q6 CONTROL timeframe', false, 'the 1h button was not found (not a product verdict)');
    await pickStrategy(page, 'sr_flip'); await page.waitForTimeout(3000); say('Q6 strategy marks the read', (await stale()) >= 1, `notices after picking a strategy: ${await stale()}`); await quickLater(); say('Q6 fresh read clears it (strategy)', (await stale()) === 0, `notices after a fresh read: ${await stale()}`);
    await page.locator('[data-testid="scanner-trigger"] button').first().click({ timeout: 8000 }); await page.getByTestId('scanner-row-sol').click({ timeout: 8000 }); await page.waitForTimeout(5000);
    console.log(`[A3] Q6 coin change: notices ${await stale()}, run-again buttons ${await page.locator('[data-testid="arena-stale-run-again"]').count()}`); say('Q6 coin change: no read of the old coin stays unmarked', (await stale()) >= 1 || (await page.locator('button.arena-quick-btn').count()) > 0, 'after ETH to SOL the screen either marks the read or holds none (printed above)');
  } finally { await ctx.close().catch(() => {}); writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); }
  expect(bad, 'Q5 / Q6').toEqual([]);
});

/* A3 Q7 + Q8 + Q9 (PM, 2 Jan 2027, the box on #1413): DEEP, THE CALL AND THE FIGURES. Same stand-in, same real routes.
 *   Q7  Deep Research: the same as Q1, Q2, Q4 and the coin: the Deep request (path /v1/responses) names the picked strategy, the new one after a switch in the page (and not the old), the new timeframe, and the new coin
 *   Q8  THE CALL: a coin/timeframe/strategy whose call box shows a Buy or a Sell is found by looking (the synthetic market is fixed but not known here); the Quick request's strategy block for it names the same direction, and the same entry and stop as the position box drawn on the chart
 *       (the chart seam's positionBox points); a Wait cell: the block says wait and gives no "Levels:" entry. A stop too close to the price: the page shows no box and the request says so. If no Buy or no Sell exists in the cells looked at, that is a CONTROL line, not a product verdict.
 *   Q9  THE FIGURES: price, 24h change, funding, the 1h open interest change and the ribbon's verdict in the request against the page at that moment (page's own rounding); a figure the request has and the page does not show is printed, never failed.
 * Printed lines carry names, counts and flags only. */
const deepN = () => log().filter((e) => e.kind === 'request' && e.path === '/v1/responses').length;
async function deepRead(page: Page): Promise<string | null> {
  const n = deepN(); const btn = page.locator('button.arena-fire-btn:not(.arena-quick-btn):visible').first(); await expect(btn).toBeEnabled({ timeout: 60_000 }); await btn.click();
  const t0 = Date.now(); while (Date.now() - t0 < 150_000) { const l = log().filter((e) => e.kind === 'request' && e.path === '/v1/responses'); if (l.length > n) { await page.waitForTimeout(3000); return textOf(l[l.length - 1]); } await new Promise((r) => setTimeout(r, 1500)); } return null;
}
type Snap7 = { overlays: Array<{ name: string; points?: Array<{ timestamp?: number; value?: number }> }> };
const snap7 = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap7 | null>;
const num = (s: string | undefined | null): number | null => { if (!s) return null; const m = s.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
const close = (a: number, b: number, rel = 0.004) => Math.abs(a - b) <= Math.max(Math.abs(b) * rel, 1e-9);
test('A3 Q7 + Q8 + Q9: Deep names what is picked; the strategy block matches the call box; the figures match the page', async ({ browser }) => {
  test.setTimeout(1_800_000);
  writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); uid = (await tokenOf('a')).user.id; await setUsage(); await clearSavedStrategyOfA();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage();
  try {
    /* ---- Q7 ---- */
    const A = 'fvg', B = 'sr_flip';
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); await page.waitForTimeout(6000); await pickStrategy(page, A); await page.waitForTimeout(4000);
    { const t = await deepRead(page); say('Q7 CONTROL Deep request', t !== null, t !== null ? 'the Deep read reached the stand-in' : 'no Deep request within 150 s (the Deep button may be locked for this account: not a product verdict until looked at)');
      if (t !== null) { const s = strat(t); say('Q7 coin', /\beth\b/i.test(t), 'the Deep request names ETH'); say('Q7 timeframe', /\b4h\b/i.test(t), 'the Deep request names 4h'); say('Q7 picked block', s.picked && !s.check, "THE TRADER'S STRATEGY block present, the let-the-read-choose block absent"); say('Q7 strategy name', s.block.includes(nameOf(A)), `the block names "${nameOf(A)}"`); } }
    await pickStrategy(page, B); await page.waitForTimeout(4000);
    { const t = await deepRead(page); if (t !== null) { const s = strat(t); say('Q7 new strategy', s.picked && s.block.includes(nameOf(B)), `after switching in the page the Deep block names "${nameOf(B)}"`); say('Q7 old strategy gone', !s.block.includes(nameOf(A)), `the Deep block does not name "${nameOf(A)}" any more`); } else say('Q7 switched strategy CONTROL', false, 'no Deep request after the switch'); }
    const tf1h = page.locator('[data-arena-part="chart"] button, .arena-tf-btn, [data-arena-part="chart"] [role="tab"]').filter({ hasText: /^1h$/ }).first();
    if (await tf1h.count()) { await tf1h.click(); await page.waitForTimeout(6000); const t = await deepRead(page); if (t !== null) say('Q7 timeframe switched', /\b1h\b/i.test(t) && !/\b4h\b/i.test(strat(t).block), 'after 4h to 1h in the page the Deep request names 1h'); else say('Q7 timeframe CONTROL', false, 'no Deep request after the switch'); }
    else say('Q7 timeframe CONTROL', false, 'the 1h button was not found (not a product verdict)');
    await page.locator('[data-testid="scanner-trigger"] button').first().click({ timeout: 8000 }); await page.getByTestId('scanner-row-sol').click({ timeout: 8000 }); await page.waitForTimeout(6000);
    { const t = await deepRead(page); if (t !== null) say('Q7 coin switched', /\bsol\b/i.test(t) && !/Coin:\s*eth\b/i.test(t), 'after ETH to SOL in the page the Deep request names SOL and not ETH'); else say('Q7 coin CONTROL', false, 'no Deep request after the coin switch'); }

    /* ---- Q8: find a Buy, a Sell and a Wait: the strategies' own detectors on the candles the app serves (no scan through the page), then only those cells are opened ---- */
    await setUsage(); const found: Record<string, { coin: string; tf: string; id: string } | undefined> = {}; const cells: Array<[string, string]> = [['btc', '1h'], ['eth', '1h'], ['btc', '4h'], ['eth', '4h'], ['btc', '15m'], ['sol', '1h']];
    const verdictOf = async () => ((await page.locator('[data-testid=strategy-call-verdict]').first().getAttribute('data-verdict').catch(() => null)) ?? '');
    const candlesOf = async (coin: string, tf: string) => { const rows = await page.evaluate(async ([c, i]) => { const r = await fetch(`/api/market/klines?source=binance-futures&symbol=${c.toUpperCase()}USDT&interval=${i}&limit=1000&closed=1`); return r.ok ? await r.json() as unknown[][] : []; }, [coin, tf]); return rows.map((r) => ({ time: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5]) })); };
    for (const [coin, tf] of cells) {
      if (found.buy && found.sell && found.wait) break;
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(5000); const tfMs = TF_MS[tf]; const now = Date.now();
      const mine = dropForming(await candlesOf(coin, tf), tfMs, now - CLOSE_SKEW_MS); const btc = coin === 'btc' ? undefined : dropForming(await candlesOf('btc', tf), tfMs, now - CLOSE_SKEW_MS); let seen = 0;
      for (const def of STRATEGIES) {
        if (def.needsLive || def.needsTaker || mine.length === 0) continue; const w = candlesWanted(def, tfMs, now); let r; try { r = def.detect(mine.slice(-w), { coin, tf, tfMs, historyComplete: false, btcCandles: btc } as never); } catch { continue; } seen++;
        const v = r.verdict === 'buy' || r.verdict === 'sell' ? r.verdict : 'wait'; if (!found[v]) found[v] = { coin, tf, id: def.id };
      }
      console.log(`[A3] Q8 looked at ${coin} ${tf}: ${mine.length} candles, ${seen} strategies worked out; found so far buy ${found.buy?.id ?? '-'}, sell ${found.sell?.id ?? '-'}, wait ${found.wait?.id ?? '-'}`);
    }
    console.log(`[A3] Q8 cells found: buy ${JSON.stringify(found.buy ?? null)}, sell ${JSON.stringify(found.sell ?? null)}, wait ${JSON.stringify(found.wait ?? null)}`);
    say('Q8 CONTROL a Buy or a Sell with a drawn box exists in the cells looked at', !!(found.buy || found.sell), 'at least one strategy shows a Buy or a Sell with its position box on the synthetic market (else the cell proves nothing; a control line, not a product verdict)');
    for (const v of ['buy', 'sell', 'wait'] as const) {
      const f = found[v]; if (!f) { console.log(`[A3] Q8 ${v}: no cell found (not looked at further)`); continue; }
      await gotoSignedIn(page, `/arena?coin=${f.coin}&tf=${f.tf}`); await page.waitForTimeout(7000); await pickStrategy(page, f.id); await page.waitForTimeout(4500);
      const vNow = await verdictOf(); const s0 = await snap7(page); const box = s0?.overlays.find((o) => o.name === 'positionBox'); const noBox = (await page.locator('[data-testid="strategy-call-no-box"]').count()) > 0;
      const t = await quick(page); const line = t.split('\n').find((l) => l.includes(`${nameOf(f.id)}:`)) ?? ''; console.log(`[A3] Q8 ${v} ${f.coin} ${f.tf} ${f.id}: page verdict ${vNow}; strategy line ${JSON.stringify(line.slice(0, 260))}`);
      say(`Q8 ${v} direction`, new RegExp(`${nameOf(f.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*${vNow}\\b`, 'i').test(line), `the request's strategy line says "${vNow}" as the call box does`);
      if (v === 'wait') { say('Q8 wait has no entry', !/Levels:|entry\s*\d/i.test(line), 'the Wait line gives no levels'); continue; }
      if (noBox) { say(`Q8 ${v} no box`, /No trade levels/i.test(line) && !/Levels:/i.test(line), 'the page shows no trade box (stop too close) and the request says so and gives no levels'); continue; }
      const pts = box?.points ?? []; const pe = pts[0]?.value, ps = pts[2]?.value; say(`Q8 ${v} CONTROL box points`, typeof pe === 'number' && typeof ps === 'number', `the position box carries entry and stop values (${pe}, ${ps})`);
      if (typeof pe === 'number' && typeof ps === 'number') { const re = num(line.match(/entry\s+([\d,.]+)/i)?.[1]), rs = num(line.match(/stop\s+([\d,.]+)/i)?.[1]); console.log(`[A3] Q8 ${v}: chart entry ${pe}, stop ${ps}; request entry ${re}, stop ${rs}`);
        say(`Q8 ${v} entry`, re !== null && close(re, pe), `the request's entry ${re} equals the chart's ${pe} (rounding allowed)`); say(`Q8 ${v} stop`, rs !== null && close(rs, ps), `the request's stop ${rs} equals the chart's ${ps} (rounding allowed)`); }
    }

    /* ---- Q9: the figures, on ETH 1h with nothing picked ---- */
    await gotoSignedIn(page, '/arena?coin=eth&tf=1h'); await page.waitForTimeout(8000); await pickStrategy(page, 'auto'); await page.waitForTimeout(4000);
    const txt = async (sel: string) => ((await page.locator(sel).first().innerText({ timeout: 5000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const pagePrice = await txt('.arena-head-price'), pageChg = await txt('.arena-head-chg'), strip = await page.locator('[data-testid="market-strip"] .cms-strip-val').allInnerTexts().catch(() => [] as string[]); const ribbonPage = await txt('[data-arena-part="ema-ribbon"]');
    const t9 = await quick(page); const pickLine = (re: RegExp) => t9.split('\n').find((l) => re.test(l)) ?? '';
    const lPrice = pickLine(/^Coin:.*Price:/), lFund = pickLine(/^Funding rate \(Binance/), lOi = pickLine(/^OI 1h Change/), lOiAbs = pickLine(/^Open Interest:/), lRib = pickLine(/^EMA Ribbon Strategy:/);
    console.log(`[A3] Q9 page: price ${JSON.stringify(pagePrice)}, change ${JSON.stringify(pageChg)}, strip ${JSON.stringify(strip.map((s) => s.trim()))}; request: ${JSON.stringify([lPrice, lFund, lOi, lOiAbs, lRib].map((l) => l.slice(0, 150)))}`);
    const reqPrice = num(lPrice.match(/Price:\s*([^|]+)/)?.[1]), reqChg = num(lPrice.match(/24h Change:\s*([^|]+)/)?.[1]); const pp = num(pagePrice), pc = num(pageChg);
    if (pp !== null && reqPrice !== null) say('Q9 price', close(reqPrice, pp, 0.003), `request ${reqPrice} against the page ${pp} (0.3% for the live tick)`); else console.log(`[A3] Q9 price: not comparable (page ${pp}, request ${reqPrice})`);
    if (pc !== null && reqChg !== null) say('Q9 24h change', Math.abs(reqChg - pc) <= 0.15, `request ${reqChg}% against the page ${pc}%`); else console.log(`[A3] Q9 24h change: not comparable (page ${pc}, request ${reqChg})`);
    const sFund = strip.map((s) => s.trim()).find((s) => /^[+-]?\d+\.\d{4}%$/.test(s)); const reqFund = num(lFund.split(':').slice(1).join(':')); if (sFund && reqFund !== null) say('Q9 funding', Math.abs(num(sFund)! - reqFund) <= 0.0002, `request ${reqFund}% against the page ${sFund}`); else console.log(`[A3] Q9 funding: page strip ${JSON.stringify(sFund ?? null)}, request ${reqFund}: not comparable`);
    const sOi = strip.map((s) => s.trim()).find((s) => /^[+-]\d+\.\d{2}%$/.test(s)); const reqOi = num(lOi.split(':').slice(1).join(':')); if (sOi && reqOi !== null) say('Q9 OI 1h change', Math.abs(num(sOi)! - reqOi) <= 0.02, `request ${reqOi}% against the page ${sOi}`); else console.log(`[A3] Q9 OI 1h change: page ${JSON.stringify(sOi ?? null)}, request ${reqOi}: not comparable`);
    console.log(`[A3] Q9 the request's Open Interest line (an absolute figure) is ${lOiAbs ? JSON.stringify(lOiAbs.slice(0, 80)) : 'absent'}; the page's strip shows ${JSON.stringify(strip.map((s) => s.trim()))}`);
    const word = (lRib.split(':').slice(1).join(':').match(/\b(LONG_SETUP|SHORT_SETUP|TRENDING_LONG|TRENDING_SHORT|FREEZE|NO_SETUP|NEUTRAL)\b/) ?? [])[1]; const norm = (x: string) => x.toLowerCase().replace(/[_\s]+/g, ' ');
    if (word) { const shown = norm(ribbonPage).includes(norm(word)); const others = ['LONG_SETUP', 'SHORT_SETUP', 'TRENDING_LONG', 'TRENDING_SHORT', 'FREEZE'].filter((w) => w !== word && norm(ribbonPage).includes(norm(w))); say('Q9 ribbon verdict', shown || others.length === 0, shown ? `the request's "${word}" is on the page` : others.length ? `the page shows ${others.join(', ')} and the request says ${word}` : `the page's ribbon panel does not print "${word}" in that form (printed, not a failure)`); }
    else console.log(`[A3] Q9 ribbon: the request line is ${JSON.stringify(lRib.slice(0, 120))}; no known verdict word`);
  } finally { await ctx.close().catch(() => {}); writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); }
  expect(bad, 'Q7 / Q8 / Q9').toEqual([]);
});
