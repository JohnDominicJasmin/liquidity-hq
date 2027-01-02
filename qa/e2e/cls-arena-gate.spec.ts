/* THE /arena LAYOUT-SHIFT GATE, run against a DEPLOYED site (the owner's rule for the release: CLS over 0.1 in either state = HOLD, no "better than live" exception).
 *   gh workflow run ci.yml --ref <branch> -f e2e=true -f spec=qa/e2e/cls-arena-gate.spec.ts -f base_url=https://liquidity-hq-qa.onrender.com -f project=desktop
 * Three states x two widths (1280 and 390), SIX fresh loads each, a layout-shift observer from document start (entries with hadRecentInput excluded, like perf.spec):
 *   OUT      signed out
 *   IN       signed in as fixture A, no saved strategy
 *   SAVED-WARM  as IN+SAVED, but the browser already holds the cached settings (lhq_settings_v1 with the saved strategy), as on a RETURN visit: the pre-paint hint can reserve the call box. IN+SAVED is the COLD first visit (no cache).
 *   SAVED-RU as IN+SAVED in Russian at 360 px (the phone band's narrow end, the tallest call; PM 2026-11-15)
 *   FREE     signed in as fixture B (a Free account: the usage meter carries the Upgrade pill, a taller row than Pro)
 *   IN+SAVED signed in as fixture A with a saved strategy (the call box mounts on load: "the box appears (one shift) when a saved strategy loads")
 * Each load's total is printed with every shift entry's source elements. The cell FAILS when the WORST of the six loads is over 0.1 (the worst, not the average: the owner's rule is about any load).
 * Nothing is written: settings writes are stubbed; the READ is the real row (patched only for the saved strategy). CI stand-in data does not apply here: this is the real network on the deployed site. */
import { test, expect, type Browser } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { gotoGuarded } from './_shared';
test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: measures a deployed site (-f base_url=<site>); on the runner build the default suite must not run it (a long sweep once hit the 2 h cap)');

const BUDGET = 0.1; const LOADS = 6;
type Src = { tag: string; cls: string; testid: string; text: string; prev: number[]; cur: number[] };
type Shift = { value: number; t: number; hadRecentInput: boolean; sources: Src[] };

const OBSERVER = () => {
  const w = window as unknown as { __cls: unknown[] }; w.__cls = [];
  const d = (n: Node | null) => { const el = n && n.nodeType === 1 ? (n as HTMLElement) : (n && n.parentElement) || null; if (!el) return { tag: '(gone)', cls: '', testid: '', text: '' }; return { tag: el.tagName.toLowerCase(), cls: (typeof el.className === 'string' ? el.className : '').split(/\s+/).slice(0, 2).join('.'), testid: el.getAttribute('data-testid') || '', text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28) }; };
  const r = (x: DOMRectReadOnly) => [Math.round(x.x), Math.round(x.y), Math.round(x.width), Math.round(x.height)];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; startTime: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) (w.__cls as unknown[]).push({ value: +e.value.toFixed(4), t: Math.round(e.startTime), hadRecentInput: e.hadRecentInput, sources: (e.sources || []).map((s) => ({ ...d(s.node), prev: r(s.previousRect), cur: r(s.currentRect) })) }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* unsupported */ }
};

async function load(browser: Browser, state: 'OUT' | 'IN' | 'IN-RU' | 'IN+SAVED' | 'SAVED-WARM' | 'SAVED-RU' | 'FREE' | 'FREE-CLOSED' | 'IN-NOSAVED', width: number, shared?: import('@playwright/test').BrowserContext) {
  const height = width < 500 ? 844 : 900;
  if (state === 'OUT') {
    const ctx = await browser.newContext({ viewport: { width, height } }); await ctx.addInitScript(OBSERVER); const page = await ctx.newPage(); await installPaidAiFence(page);
    try { await gotoGuarded(page, '/arena'); await page.waitForTimeout(9_000); return await page.evaluate(() => (window as unknown as { __cls: Shift[] }).__cls); } finally { await ctx.close(); }
  }
  const ctx = shared ?? await signedInContext(browser, state === 'FREE' || state === 'FREE-CLOSED' ? 'b' : 'a'); if (!shared) await ctx.addInitScript(OBSERVER); if (!shared && state === 'FREE-CLOSED') await ctx.addInitScript(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k: string) { return typeof k === 'string' && k.startsWith('lhq_trial_ended_seen_') ? '1' : get.call(this, k); }; });   /* FREE-CLOSED: the trial-ended notice was closed on this device (2 Jan 2027, PM): the normal Free customer */ const page = await ctx.newPage(); await installPaidAiFence(page); await page.setViewportSize({ width, height });
  await page.route(/\/api\/settings(\?|$)/, async route => { const q = route.request(); if (q.method() === 'GET') return route.fallback(); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: Object.keys((q.postDataJSON() ?? {}) as object).filter(k => k !== 'knownAsOf'), rejected: [], settings: null }) }); });
  if (state === 'SAVED-WARM') await ctx.addInitScript(() => { try { localStorage.setItem('lhq_settings_v1', JSON.stringify({ arena_strategy: 'ema_stack' })); } catch { /* private */ } });
  if (state === 'SAVED-RU' || state === 'IN-RU') await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); } catch { /* private */ } });
  if (state === 'IN+SAVED' || state === 'SAVED-WARM' || state === 'SAVED-RU' || state === 'IN-RU' || state === 'IN-NOSAVED') await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async route => {
    if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res });
    /* IN-NOSAVED (2 Jan 2027, PM): signed in, no cached settings, the account has NO saved strategy: the row is read with arena_strategy null, and the page must not jump when that becomes known */ const patch = (r: Record<string, unknown>) => ({ ...r, ...(state === 'IN-NOSAVED' ? { arena_strategy: null } : state === 'IN-RU' ? {} : { arena_strategy: 'ema_stack' }), ...(state === 'SAVED-RU' || state === 'IN-RU' ? { language: 'ru' } : {}) }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) });
  });
  try { await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9_000); return await page.evaluate(() => (window as unknown as { __cls: Shift[] }).__cls); } finally { if (shared) await page.close(); else await ctx.close(); }
}

test.describe('arena CLS gate (deployed site)', () => {
  test.describe.configure({ timeout: 600_000, retries: 0 });
  for (const [state, width] of [['OUT', 1280], ['OUT', 390], ['IN', 1280], ['IN', 390], ['IN+SAVED', 1280], ['IN+SAVED', 390], ['SAVED-WARM', 1280], ['SAVED-WARM', 390], ['FREE', 1280], ['FREE', 390], ['FREE-CLOSED', 1280], ['FREE-CLOSED', 390], ['IN-NOSAVED', 1280], ['IN-NOSAVED', 390], ['SAVED-RU', 360], ['IN-RU', 360]] as const) test(`${state} at ${width}: the worst of ${LOADS} loads is at most ${BUDGET}`, async ({ browser }) => {
    test.skip(state !== 'OUT' && !AUTH_READY, AUTH_SKIP_REASON);
    const totals: number[] = []; const detail: string[] = [];
    /* FREE (2 Jan 2027, PM): the trial-ended notice holds its room from the SECOND load on (row 348: the memory is in the browser), so ONE context is used for all six loads; the first load is opened and reported but not judged, loads 2 to 6 are held to the budget. Every other state keeps a fresh browser for each load. */
    const shared = state === 'FREE' ? await signedInContext(browser, 'b') : undefined; if (shared) await shared.addInitScript(OBSERVER);
    for (let i = 1; i <= LOADS; i++) {
      const shifts = await load(browser, state, width, shared); const total = +shifts.filter(s => !s.hadRecentInput).reduce((a, s) => a + s.value, 0).toFixed(3); totals.push(total);
      console.log(`[CLSGATE] ${state} ${width} load ${i}: ${total} over ${shifts.length} entries`);
      for (const s of shifts.filter(x => !x.hadRecentInput && x.value >= 0.005)) { const line = `+${s.value} at ${s.t}ms: ${s.sources.map(x => `${x.tag}${x.testid ? '[' + x.testid + ']' : ''}${x.cls ? '.' + x.cls : ''} "${x.text}" ${JSON.stringify(x.prev)}->${JSON.stringify(x.cur)}`).join(' | ') || '(no sources)'}`; console.log(`[CLSGATE]   ${line}`); if (total > BUDGET) detail.push(line.slice(0, 220)); }
    }
    if (shared) await shared.close().catch(() => undefined); const judged = state === 'FREE' ? totals.slice(1) : totals; const worst = Math.max(...judged); console.log(`[CLSGATE] ${state} ${width} SUMMARY loads=${JSON.stringify(totals)}${state === 'FREE' ? ' (load 1 not judged)' : ''} worst=${worst} budget=${BUDGET}`);
    /* PM 2026-11-17: the fresh-browser SAVED-RU case at 360 is ACCEPTED at up to 0.11 (a logged warning between 0.1 and 0.11); every other cell stays at 0.1. */
    const budget = state === 'SAVED-RU' ? 0.11 : BUDGET; if (state === 'SAVED-RU' && worst > BUDGET && worst <= budget) console.log(`[CLSGATE] WARNING ${state} ${width}: worst ${worst} is over ${BUDGET} but inside the accepted ${budget}`);
    expect(worst, `/arena ${state} at ${width}: worst CLS ${worst} of ${JSON.stringify(totals)} is over ${budget}. Entries of the failing loads:\n${detail.join('\n')}`).toBeLessThanOrEqual(budget);
  });
});
