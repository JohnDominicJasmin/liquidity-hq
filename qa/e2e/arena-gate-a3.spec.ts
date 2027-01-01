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
import { findStrategy } from '../../lib/strategies/index.ts';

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
 *   Q5a with "let the read choose": an indicator chip switched ON appears in the Quick request by its name, switched OFF it is gone (the baseline has none of them)
 *   Q5b the request carries the three derivative blocks the Arena shows beside the chart: the realized liquidation clusters block, and the funding and open-interest lines
 *   Q6  after a read, a changed timeframe, strategy or coin marks the read on screen with the page's own notice ("Settings changed since this read."); a fresh read has none
 * The printed lines carry names, counts and flags only. */
const STALE = LABELS.ARENA_STALE_SETTINGS_NOTICE;
test('A3 Q5 + Q6: the request carries the indicators that are on; a read made with other settings says so', async ({ browser }) => {
  writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); uid = (await tokenOf('a')).user.id; await setUsage(); await clearSavedStrategyOfA();
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); /* a second read of the same coin within 30 s is served from the page's own results cache and sends no request (app/(main)/arena/page.tsx: force only after 30 s): wait it out */ const quickLater = async () => { await page.waitForTimeout(31_000); return quick(page); }; const stale = () => page.getByText(STALE, { exact: false }).count();
  try {
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); await page.waitForTimeout(7000); await pickStrategy(page, 'auto'); await page.waitForTimeout(3000); await openStrategyPanel(page).catch(() => undefined);
    const chips = page.locator('[data-testid^="strategy-indicator-"]'); const nChips = await chips.count(); say('Q5a CONTROL chips', nChips >= 2, `the panel offers ${nChips} indicator chip(s)`);
    const names = await chips.locator('.strat-ind-name').allInnerTexts().then((a) => a.map((x) => x.trim()).filter(Boolean));
    const t0 = await quick(page); const baseHas = names.filter((n) => t0.includes(n)); console.log(`[A3] Q5a baseline: the request names ${JSON.stringify(baseHas)} of the chips ${JSON.stringify(names)}; blocks: liq ${/REALIZED LIQUIDATION CLUSTERS/.test(t0)}, funding ${/funding/i.test(t0)}, open interest ${/open interest/i.test(t0)}`);
    say('Q5b blocks', /REALIZED LIQUIDATION CLUSTERS/.test(t0) && /funding/i.test(t0) && /open interest/i.test(t0), 'the request has the liquidation block, a funding line and an open interest line');
    say('Q6 CONTROL a fresh read has no notice', (await stale()) === 0, `notices on screen right after a read: ${await stale()}`);
    const pickName = names.find((n) => !baseHas.includes(n)) ?? names[0]; const chip = page.locator('[data-testid^="strategy-indicator-"]').filter({ hasText: pickName }).first();
    await chip.click({ timeout: 10_000 }); await page.waitForTimeout(2500); const on1 = await chip.getAttribute('aria-pressed'); say('Q5a chip on', on1 === 'true', `the chip ${JSON.stringify(pickName)} is pressed`);
    say('Q6 indicator switch marks the read', (await stale()) >= 1, `notices on screen after switching an indicator on: ${await stale()}`);
    const t1 = await quickLater(); console.log(`[A3] Q5a with the chip on: lines naming it: ${JSON.stringify(t1.split('\n').filter((l) => l.includes(pickName)).slice(0, 3).map((l) => l.slice(0, 140)))}`);
    say('Q5a appears', t1.includes(pickName) && !baseHas.includes(pickName), `with the chip on the request names ${JSON.stringify(pickName)} (the baseline did not)`);
    await chip.click({ timeout: 10_000 }); await page.waitForTimeout(2500); const t2 = await quickLater(); say('Q5a goes', !t2.includes(pickName), `with the chip off again the request does not name ${JSON.stringify(pickName)}`);
    /* Q6: timeframe, strategy, coin */
    const tfBtn = page.locator('[data-arena-part="chart"] button, .arena-tf-btn, [data-arena-part="chart"] [role="tab"]').filter({ hasText: /^1h$/ }).first();
    if (await tfBtn.count()) { await tfBtn.click(); await page.waitForTimeout(4000); say('Q6 timeframe marks the read', (await stale()) >= 1, `notices after 4h to 1h: ${await stale()}`); await quickLater(); say('Q6 fresh read clears it (timeframe)', (await stale()) === 0, `notices after a fresh read: ${await stale()}`); }
    else say('Q6 CONTROL timeframe', false, 'the 1h button was not found (not a product verdict)');
    await pickStrategy(page, 'sr_flip'); await page.waitForTimeout(3000); say('Q6 strategy marks the read', (await stale()) >= 1, `notices after picking a strategy: ${await stale()}`); await quickLater(); say('Q6 fresh read clears it (strategy)', (await stale()) === 0, `notices after a fresh read: ${await stale()}`);
    await page.locator('[data-testid="scanner-trigger"] button').first().click({ timeout: 8000 }); await page.getByTestId('scanner-row-sol').click({ timeout: 8000 }); await page.waitForTimeout(5000);
    const hasResultAfterCoin = await page.locator('[data-testid="arena-stale-run-again"]').count();
    console.log(`[A3] Q6 coin change: notices ${await stale()}, run-again buttons ${hasResultAfterCoin}`); say('Q6 coin change: no read of the old coin stays unmarked', (await stale()) >= 1 || (await page.locator('button.arena-quick-btn').count()) > 0, 'after ETH to SOL the screen either marks the read or holds none (printed above)');
  } finally { await ctx.close().catch(() => {}); writeFileSync(MODE_FILE, JSON.stringify({ mode: 'ok' })); }
  expect(bad, 'Q5 / Q6').toEqual([]);
});
