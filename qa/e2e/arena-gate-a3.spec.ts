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
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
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
    const A = 'fvg', B = 'sr_flip';   /* 1 Jan: 'channel' is no longer a strategy the picker offers */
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
