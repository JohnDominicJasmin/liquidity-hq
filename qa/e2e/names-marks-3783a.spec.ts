import { test, expect } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { textRecorderInit } from './_textRecorder';

/* ROWS 341 and 344 (#3783 draft): THE STRATEGY LINE NAMES NEVER LIE ON A BUY OR SELL MARK'S WORD (344) AND NEVER ON EACH OTHER (341). Runner build, local database, Pro fixture A, the runner's synthetic BTC candles, the matrix's drawn-text recorder (window.__lhqTexts: every canvas text with its box).
 * For each strategy that draws named lines, on 15m, 1h and 4h, at 1280 and 390, dark: the names (EMA / MA / VWAP / band words, not the "From strategy" caption), the Buy and Sell words, and every pair of them that overlaps by 2 px or more. Each cell prints its counts, so a pass on a chart with no marks is visible as one. Dispatch-only.
 * The same spec runs on the base (staging) and on the draft's head: red there and green here is the row's fix; green on both says the synthetic candles did not reach the case. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_800_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const WORDS = new Set([EN.CHART_EMA_MARK_BUY, EN.CHART_EMA_MARK_SELL]);
const IDS = ['ema_stack', 'ema_cross', 'vwap_reclaim', 'bb_squeeze', 'sr_flip'];
type Rec = { text: string; x0: number; x1: number; y0: number; y1: number };
const texts = (page: import('@playwright/test').Page) => page.evaluate(() => [...((window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts?.values() ?? [])]) as Promise<Rec[]>;
const meet = (a: Rec, b: Rec) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 2;
const isName = (t: string) => /^(EMA|MA|SMA|WMA|VWAP|BB|Upper|Lower|Mid)\b/i.test(t) && t.length <= 24 && !/^from strategy/i.test(t);

for (const [w, h] of [[1280, 900], [390, 844]] as const) for (const tf of ['15m', '1h', '4h']) test(`N1-N2 (341, 344) ${w} ${tf}: line names keep off the marks' words and off each other`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', context: w < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const problems: string[] = []; const rows: string[] = [];
  try {
    await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(9000);
    const enabled = new Set(await enabledStrategyIds(page));
    for (const id of IDS) {
      if (!enabled.has(id)) { rows.push(`${id}: not offered on btc ${tf}`); continue; }
      await pickStrategy(page, id); await page.waitForTimeout(6000);
      const all = await texts(page); const names = all.filter((r) => isName(r.text)), marks = all.filter((r) => WORDS.has(r.text));
      const bad: string[] = [];
      for (const n of names) for (const m of marks) if (meet(n, m)) bad.push(`name "${n.text}" lies on the mark word "${m.text}" (${Math.round(n.x0)},${Math.round(n.y0)} and ${Math.round(m.x0)},${Math.round(m.y0)})`);
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (names[i].text !== names[j].text && meet(names[i], names[j])) bad.push(`name "${names[i].text}" lies on the name "${names[j].text}" (${Math.round(names[i].x0)},${Math.round(names[i].y0)} and ${Math.round(names[j].x0)},${Math.round(names[j].y0)})`);
      rows.push(`${id}: ${names.length} name(s) [${[...new Set(names.map((n) => n.text))].slice(0, 6).join('|')}], ${marks.length} mark word(s), ${bad.length} overlap(s)`);
      if (bad.length) { problems.push(`${id}: ${bad.slice(0, 4).join('; ')}`); const p = `${DIR}/names-${id}-${tf}-${w}.png`; await page.screenshot({ path: p }); console.log(`[NAMES] picture ${p}`); }
      else if (id === 'ema_stack') await page.screenshot({ path: `${DIR}/names-${id}-${tf}-${w}-ok.png` });
    }
  } finally { await ctx.close(); }
  console.log(`[NAMES] ${w} ${tf}: ${rows.join(' || ')}`);
  console.log(`[NAMES] ${w} ${tf}: problems: ${problems.length ? problems.join(' || ') : 'none'}`);
  expect(problems, problems.join('\n')).toEqual([]);
});
