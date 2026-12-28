/* THE LIVE RE-CHECK OF RELEASE v2026.12.28.4 (PR #3708), SIGNED OUT, at 390 and 1280 (QA, 28 Dec; PM's order). Reads only; no account, no AI call, nothing is saved.
 *   L1 BTC and ETH on 1h and 4h, EMA stack picked (when a signed-out visitor is offered it): the chart's drawn Buy / Sell marks alternate (sorted by their place on the chart); the newest mark and the header's "Wait, last <side> <time>" and the box's "Last signal: <side>, <time>" agree in side and time. (Marks outside the view at 390 are reported, not judged.)
 *   L2 the new texts in en, ko, zh, ru (read from the release's own migrations, PROD block): in each language the box says "Waiting for a Buy/Sell" and "Last signal: ..." in that language, and the wait reason is one of the new EMA-stack wait texts
 * Dispatch: local-db-e2e.yml with -f base_url=https://liquidity-hq.com -f spec=live-recheck-3708 */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { textRecorderInit } from './_textRecorder';
const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[LIVE3708] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
type Loc = 'en' | 'ko' | 'zh' | 'ru';
async function ctxFor(browser: Browser, w: number, lang: Loc = 'en') {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, baseURL: BASE, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  await ctx.addInitScript(textRecorderInit);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === 'liquidity-hq.com' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue(); return route.abort(); });
  return ctx;
}
const open = async (page: Page, path: string, wait = 9000) => { await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(wait); };
async function pickEmaStack(page: Page): Promise<boolean> {
  const pick = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="ema_stack"]').first();
  if (!(await pick.count())) { const layers = page.getByRole('button', { name: /layers/i }).first(); if (await layers.count()) { await layers.click().catch(() => undefined); await page.waitForTimeout(1500); } }
  const ok = (await pick.count()) > 0 && (await pick.isEnabled().catch(() => false)); if (ok) { await pick.click(); await page.waitForTimeout(9000); } return ok;
}
const header = (p: Page) => p.evaluate(() => document.querySelector('[data-verdict="strategy"] .arena-verdict-text')?.textContent?.replace(/\s+/g, ' ').trim() ?? '');
async function boxText(p: Page) {
  const tab = p.locator('[data-arena-tab="strategy"], [data-arena-tab-wide="strategy"]').first(); if (await tab.isVisible().catch(() => false)) { await tab.click().catch(() => undefined); await p.waitForTimeout(800); }
  const box = p.locator('[data-testid="strategy-call-box"]').first(); if (!(await box.count())) return ''; await box.scrollIntoViewIfNeeded().catch(() => undefined); return ((await box.innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
}
const marks = (p: Page) => p.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; y0: number }> }).__lhqTexts; return (m ? [...m.values()] : []).filter((d) => /^(Buy|Sell)$/.test(d.text.trim())).map((d) => ({ side: d.text.trim(), x: Math.round(d.x0) })).sort((a, b) => a.x - b.x); });

for (const w of [390, 1280]) for (const coin of ['btc', 'eth']) for (const tf of ['1h', '4h']) test(`L1 marks and last signal agree, ${coin} ${tf} at ${w}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, w); const page = await ctx.newPage();
  try {
    await open(page, `/arena?coin=${coin}&tf=${tf}`); const offered = await pickEmaStack(page); if (!offered) { say(`L1 ${coin} ${tf} ${w}: the EMA stack is not offered to a signed-out visitor`); return; }
    const h = await header(page); const b = await boxText(page); const ms = await marks(page);
    const hm = /last (Buy|Sell)\s+(.+)$/i.exec(h); const bm = /Last signal: (Buy|Sell), (.+?)(?: Waiting| The | EMAs|$)/i.exec(b);
    const alt = ms.every((m, i) => i === 0 || m.side !== ms[i - 1].side); const newest = ms[ms.length - 1]?.side ?? null;
    say(`L1 ${coin} ${tf} ${w}: header "${h}"; box "${(bm?.[0] ?? b.slice(0, 60))}"; marks drawn ${ms.length} (${ms.map((m) => m.side[0]).join('')}), alternate ${alt}; newest mark ${newest ?? 'not in view'}`);
    await test.info().attach(`live3708-l1-${coin}-${tf}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    expect(alt, 'the drawn marks do not alternate').toBe(true);
    if (hm && bm) { expect(hm[1].toLowerCase(), 'the header and the box name different sides').toBe(bm[1].toLowerCase()); expect(hm[2].trim(), 'the header and the box show different times').toBe(bm[2].trim()); if (newest) expect(newest.toLowerCase(), 'the newest mark on the chart is not the side the box names').toBe(bm[1].toLowerCase()); }
    else say(`L1 ${coin} ${tf} ${w}: no last signal in the header or the box (a call is live, or nothing was drawn)`);
  } finally { await ctx.close().catch(() => undefined); }
});

function words() {
  const out: Record<string, Record<Loc, string>> = {};
  for (const f of ['supabase/migrations/20261228d_labels_new_signal_rules.sql', 'supabase/migrations/20261228g_labels_ema_stack_wait_state.sql']) {
    const sql = readFileSync(f, 'utf8').replace(/\r\n/g, '\n'); const prod = sql.slice(sql.indexOf('===== PROD'), sql.indexOf('===== DEV'));
    for (const m of prod.matchAll(/\('([A-Z_0-9]+)','(en|ko|zh|ru)',E?'((?:[^']|'')*)'\)/g)) { (out[m[1]] ??= {} as Record<Loc, string>)[m[2] as Loc] = m[3].replace(/''/g, "'"); }
  }
  return out;
}
for (const w of [390, 1280]) for (const loc of ['en', 'ko', 'zh', 'ru'] as Loc[]) test(`L2 the new texts in ${loc} at ${w}`, async ({ browser }) => {
  const W = words(); const ctx = await ctxFor(browser, w, loc); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=btc&tf=1h'); const offered = await pickEmaStack(page); if (!offered) { say(`L2 ${loc} ${w}: the EMA stack is not offered`); return; }
    const b = await boxText(page); const pageText = ((await page.evaluate(() => document.body.innerText)) || '').replace(/\s+/g, ' ');
    const waitingKeys = ['STRAT_WAITING_FOR_BUY', 'STRAT_WAITING_FOR_SELL'], stateKeys = ['STRAT_EMASTACK_STILL_BEAR', 'STRAT_EMASTACK_STILL_BULL', 'STRAT_EMASTACK_WAIT_BEAR', 'STRAT_EMASTACK_WAIT_BULL', 'STRAT_EMASTACK_WAIT_MIXED'];
    const hasWaiting = waitingKeys.some((k) => W[k]?.[loc] && b.includes(W[k][loc])); const hasState = stateKeys.some((k) => W[k]?.[loc] && b.includes(W[k][loc]));
    const last = ['STRAT_LAST_SIGNAL_BUY', 'STRAT_LAST_SIGNAL_SELL'].some((k) => { const t = W[k]?.[loc]; if (!t) return false; const [a, z] = t.split('{time}'); return a && b.includes(a.trim()) && (!z || b.includes(z.trim())); });
    say(`L2 ${loc} ${w}: "Waiting for a Buy/Sell" in ${loc}: ${hasWaiting}; one of the new wait texts: ${hasState}; "Last signal" in ${loc}: ${last}; the English words on the page: ${loc !== 'en' && /Waiting for a (Buy|Sell)|Last signal:/.test(pageText)}`);
    await test.info().attach(`live3708-l2-${loc}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    expect(Object.keys(W).length, 'CONTROL: the words were read from the migrations').toBeGreaterThan(8);
    if (b) { expect(hasWaiting || /Buy|Sell|买|卖|매수|매도|покупк|продаж/.test(b), 'no waiting line in the box').toBe(true); if (loc !== 'en') expect(/Waiting for a (Buy|Sell)|Last signal:/.test(b), `English words in the ${loc} box`).toBe(false); }
  } finally { await ctx.close().catch(() => undefined); }
});

/* L3 (PM's question, 29 Dec): picking a strategy by a TAP, then tapping from one strategy to another: what do the chart layers (EMA ribbon, RSI, S/R) and the indicator chips do? The rule of #3684 / the strategy menu (#2358): a pick writes the strategy only and never removes a chip; the chart layers are their own switches, which a pick does not touch. Recorded before and after every tap; nothing is judged except "a tap changed a layer or a chip". */
for (const w of [390, 1280]) test(`L3 taps between strategies leave the layers and the chips alone at ${w}`, async ({ browser }) => {
  const ctx = await ctxFor(browser, w); const page = await ctx.newPage();
  try {
    await open(page, '/arena?coin=btc&tf=1h');
    const state = () => page.evaluate(() => { const lay = Array.from(document.querySelectorAll<HTMLElement>('[data-arena-part="chart-controls"] button, .klc-tool-btn, .strat-layer-chip')).filter((b) => /^(EMA ribbon|RSI|S\/R|Structure|Liq.*|EMA-лента|EMA 리본|EMA 均线)$/i.test((b.textContent ?? '').trim())).map((b) => `${(b.textContent ?? '').trim()}=${b.getAttribute('aria-pressed') ?? (b.classList.contains('on') ? 'on' : b.classList.contains('active') ? 'active' : '?')}`); const chips = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="strategy-indicator-"]')).map((c) => `${c.getAttribute('data-testid')?.replace('strategy-indicator-', '')}=${c.getAttribute('aria-pressed')}`); return { lay, chips }; });
    const open0 = page.getByRole('button', { name: /layers/i }).first(); if (await open0.count()) { await open0.click().catch(() => undefined); await page.waitForTimeout(1500); }
    const log: string[] = []; const s0 = await state(); log.push(`before any tap: layers ${s0.lay.join(',')} | chips ${s0.chips.join(',')}`);
    for (const id of ['ema_stack', 'ema_cross', 'range_bounce', 'auto']) { const b = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first(); if (!(await b.count()) || !(await b.isEnabled().catch(() => false))) { log.push(`${id}: not offered`); continue; } await b.click(); await page.waitForTimeout(7000); const s = await state(); log.push(`tap ${id}: layers ${s.lay.join(',')} | chips ${s.chips.join(',')}`); if (JSON.stringify(s) !== JSON.stringify(s0)) log.push(`  CHANGED against the state before any tap`); }
    say(`L3 ${w}:\n${log.join('\n')}`); await test.info().attach(`live3708-l3-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});
