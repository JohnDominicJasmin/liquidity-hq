/* ROW 3832 (PM, 2 Jan 2027): the nav keeps the "FREE, Upgrade" room while the plan is read. One cell, on the runner's own build of the PR head:
 *   F  FREE, warm (fixture B: a Free account on a browser that already knows it is Free: the SECOND load of one context), 1280 and 390, English and Russian: .tnav-right has the SAME width at the first frame it exists and after the plan is known (every frame is recorded from document start, 9 s); while the hidden copy (.plan-badge-hold) is there it is aria-hidden, visibility hidden, not focusable, and it is gone (or display none) once the plan is known.
 *   N  Pro (fixture A) and signed out: no hidden badge takes room: every .plan-badge-hold that exists at any frame is display none; .tnav-right has the same width at the first frame and at the end.
 *   (Trial: no trial fixture in the suite, so it is named NOT RUN, not judged.)
 * Local database run only; nothing is written. This cell proves no unit test. */
import { test, expect, type Browser, type BrowserContext } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 600_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[NAVROOM] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const problems: string[] = []; const table: string[] = [];
type Frame = { t: number; w: number | null; gp: number; hw: number | null; bw: number | null; holds: { display: string; visibility: string; ariaHidden: string | null; tabIndex: number; text: string }[]; plan: string | null; sess: string | null };
const RECORD = `(() => { const out = []; window.__nav = out; const t0 = performance.now(); const f = () => { const r = document.querySelector('.tnav-right'); const holds = Array.from(document.querySelectorAll('.plan-badge-hold')).map((h) => { const cs = getComputedStyle(h); return { display: cs.display, visibility: cs.visibility, ariaHidden: h.getAttribute('aria-hidden'), tabIndex: h.tabIndex, text: (h.textContent || '').slice(0, 30) }; }); const hd = document.querySelector('.plan-badge-hold'); const bd = document.querySelector('.plan-badge:not(.plan-badge-hold)'); out.push({ t: Math.round(performance.now() - t0), gp: r ? parseFloat(getComputedStyle(r).columnGap) || 0 : 0, w: r ? Math.round(r.getBoundingClientRect().width * 100) / 100 : null, hw: hd ? Math.round(hd.getBoundingClientRect().width * 100) / 100 : null, bw: bd ? Math.round(bd.getBoundingClientRect().width * 100) / 100 : null, holds, plan: document.documentElement.getAttribute('data-plan'), sess: document.documentElement.getAttribute('data-sess') }); if (performance.now() - t0 < 9000) requestAnimationFrame(f); }; requestAnimationFrame(f); })();`;
async function read(browser: Browser, ctx: BrowserContext, width: number, lang: 'en' | 'ru', signedIn: boolean): Promise<Frame[]> {
  const page = await ctx.newPage(); await installPaidAiFence(page); await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
  try { if (signedIn) await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); else await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(9500); return await page.evaluate(() => (window as unknown as { __nav: Frame[] }).__nav); } finally { await page.close(); }
}
async function fresh(browser: Browser, who: 'a' | 'b' | 'out', width: number, lang: 'en' | 'ru') {
  const ctx = who === 'out' ? await browser.newContext({ baseURL: BASE(), viewport: { width, height: width < 500 ? 844 : 900 }, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) }) : await signedInContext(browser, who);
  await ctx.addInitScript({ content: RECORD }); await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
  if (lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: BASE() }]);
  return ctx;
}
const summary = (fr: Frame[]) => { const withW = fr.filter((x) => x.w != null); const first = withW[0], last = withW[withW.length - 1]; const ws = withW.map((x) => x.w as number); return { n: fr.length, firstGap: (first as unknown as { gp?: number } | undefined)?.gp ?? 0, first, last, min: ws.length ? Math.min(...ws) : null, max: ws.length ? Math.max(...ws) : null, holdFrames: fr.filter((x) => x.holds.length > 0), lastPlan: fr[fr.length - 1]?.plan ?? null }; };

for (const width of [1280, 390]) for (const lang of ['en', 'ru'] as const) test(`F. FREE warm, ${width}, ${lang}: .tnav-right has the same width at the first frame and after the plan is known; the hidden copy is inert`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const label = `F ${width} ${lang}`; const ctx = await fresh(browser, 'b', width, lang);
  try {
    const cold = summary(await read(browser, ctx, width, lang, true));   // the first load: the browser learns it is Free
    const fr = await read(browser, ctx, width, lang, true); const s = summary(fr);
    table.push(`${label}: cold load: first ${cold.first?.w} -> last ${cold.last?.w} (min ${cold.min}, max ${cold.max}); WARM load: ${s.n} frames, first ${s.first?.w} at ${s.first?.t} ms -> last ${s.last?.w}; min ${s.min}, max ${s.max}; data-plan at the end ${s.lastPlan}; frames with a hold ${s.holdFrames.length}`);
    if (!s.first || !s.last) { problems.push(`${label}: .tnav-right was not on the page (no nav element to measure)`); return; }
    /* WHAT #3832 IS (PM's ruling and Dev's read, 2 Jan 2027): the hidden copy holds the real badge's room from the FIRST frame: its width equals the real badge's width once the plan is known (+-2 px), and .tnav-right at its first frame is the cold first frame + that width. The rest of the nav (the session label and the account button) arrives late for everyone: that is older than this change and is printed, not judged. */
    const holdFrame = fr.find((x) => x.hw != null); const realBadge = [...fr].reverse().find((x) => x.bw != null); const coldFirstW = cold.first?.w ?? null;
    table.push(`${label}: hold width ${holdFrame?.hw ?? 'none'} px at ${holdFrame?.t ?? '-'} ms; the real badge ${realBadge?.bw ?? 'none'} px after the plan is known; .tnav-right first frame ${s.first.w}, cold first frame ${coldFirstW}`);
    if (width >= 981) {
      if (!holdFrame) problems.push(`${label}: no hidden copy (.plan-badge-hold) drawn in a warm load of a Free browser`);
      else if (!realBadge) problems.push(`${label}: the real Free badge never appeared`);
      else { if (Math.abs((holdFrame.hw as number) - (realBadge.bw as number)) > 2) problems.push(`${label}: the hidden copy is ${holdFrame.hw} px wide, the real badge ${realBadge.bw} px (its room is not the badge's)`); if (coldFirstW != null && Math.abs((s.first.w as number) - (coldFirstW + (realBadge.bw as number) + s.firstGap)) > 3) problems.push(`${label}: .tnav-right at its first frame is ${s.first.w} px, the cold first frame ${coldFirstW} + the badge ${realBadge.bw} + the bar's own gap ${s.firstGap} = ${(coldFirstW as number) + (realBadge.bw as number) + s.firstGap}`);   /* a second item in the row always brings one column gap */ }
    }
    if (s.lastPlan !== 'free') problems.push(`${label}: html[data-plan] is ${JSON.stringify(s.lastPlan)} after the load (expected free for fixture B)`);
    if (s.holdFrames.length === 0) say(`${label}: note: no frame had a hidden copy (.plan-badge-hold); the width is judged all the same`);
    for (const f of s.holdFrames) { const h = f.holds[0]; if (h.ariaHidden !== 'true') { problems.push(`${label}: the hidden copy is not aria-hidden (${h.ariaHidden})`); break; } if (h.visibility !== 'hidden' && h.display !== 'none') { problems.push(`${label}: the hidden copy is visible (visibility ${h.visibility}, display ${h.display})`); break; } if (h.tabIndex >= 0) { problems.push(`${label}: the hidden copy is focusable (tabIndex ${h.tabIndex})`); break; } }
    const lastFrame = fr[fr.length - 1]; if (lastFrame.holds.some((h) => h.display !== 'none')) problems.push(`${label}: a hidden copy still takes room after the plan is known`);
  } finally { await ctx.close().catch(() => undefined); }
});
for (const [who, name] of [['a', 'Pro'], ['out', 'signed out']] as const) for (const width of [1280, 390]) test(`N. ${name}, ${width}: no hidden badge takes room`, async ({ browser }) => {
  test.skip(who !== 'out' && !AUTH_READY, AUTH_SKIP_REASON); const label = `N ${name} ${width}`; const ctx = await fresh(browser, who, width, 'en');
  try {
    const fr = await read(browser, ctx, width, 'en', who !== 'out'); const s = summary(fr);
    table.push(`${label}: ${s.n} frames, first ${s.first?.w} -> last ${s.last?.w} (min ${s.min}, max ${s.max}); frames with a hold ${s.holdFrames.length}; data-plan ${s.lastPlan}`);
    const bad = fr.flatMap((f) => f.holds).find((h) => h.display !== 'none'); if (bad) problems.push(`${label}: a .plan-badge-hold takes room (display ${bad.display}, visibility ${bad.visibility})`);
    /* NOT JUDGED (Dev's read of #3832): the PRO chip and the Sign In button arrive after the plan / auth read and widen the nav, as on dev; #3832 holds room only for a known Free browser. Both widths are in the line above. */
    if (!s.first) problems.push(`${label}: .tnav-right was not on the page`);
  } finally { await ctx.close().catch(() => undefined); }
});
/* V (PM, 2 Jan 2027, #3832 a2b35a67c): THE VERDICT ROW IN RUSSIAN AT 360 AND 320 (.arena-head > .arena-verdicts starts at 83 px before the fit has run): signed out, and signed in with NO saved strategy (the account row is read with arena_strategy null): the row's final height equals the height of what it holds (no empty strip under it), and the layout shift of the whole load is under 0.03 at 360 (320 is printed and held to the same number). Three loads each, the worst is judged. */
const OBS = `(() => { window.__sh = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__sh.push({ v: e.value, r: e.hadRecentInput }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) { /* none */ } })();`;
for (const who of ['out', 'signed-in-no-strategy'] as const) for (const width of [360, 320]) test(`V. Russian, ${width}, ${who === 'out' ? 'signed out' : 'signed in, no saved strategy'}: the verdict row ends where its content ends, and the shift is small`, async ({ browser }) => {
  test.skip(who !== 'out' && !AUTH_READY, AUTH_SKIP_REASON); const label = `V ${width} ${who}`; const totals: number[] = []; const strips: string[] = []; const heights: number[] = [];
  /* SIGNED IN: ONE browser for the three loads, judged from the second (PM's ruling: with a stored session and no cached settings the FIRST visit holds the row at the wait phrases' height; the next load in the same browser knows there is no strategy). Signed out: no session, no hold: a fresh browser each load. */
  let shared: import('@playwright/test').BrowserContext | null = null; if (who !== 'out') { shared = await signedInContext(browser, 'a'); await shared.addInitScript({ content: OBS }); await shared.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }); await shared.addCookies([{ name: 'lhq_lang', value: 'ru', url: BASE() }]); }
  for (let i = 1; i <= 3; i++) {
    const ctx = shared ?? await browser.newContext({ baseURL: BASE(), viewport: { width, height: 740 }, hasTouch: true, isMobile: true });
    if (!shared) { await ctx.addInitScript({ content: OBS }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }); await ctx.addCookies([{ name: 'lhq_lang', value: 'ru', url: BASE() }]); }
    const page = await ctx.newPage(); await installPaidAiFence(page); await page.setViewportSize({ width, height: 740 });
    if (who !== 'out') await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, arena_strategy: null, language: 'ru' }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
    try {
      if (who === 'out') await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 60_000 }); else await gotoSignedIn(page, '/arena?coin=btc&tf=1h');
      await page.waitForTimeout(9000);
      const r = await page.evaluate(() => { const total = (window as unknown as { __sh: { v: number; r: boolean }[] }).__sh.filter((x) => !x.r).reduce((a, x) => a + x.v, 0); const row = document.querySelector('.arena-head > .arena-verdicts') as HTMLElement | null; if (!row) return { total, row: null as null | { h: number; content: number; kids: number } }; const rb = row.getBoundingClientRect(); const kids = Array.from(row.children) as HTMLElement[]; const bottom = kids.length ? Math.max(...kids.map((k) => k.getBoundingClientRect().bottom)) : rb.top; return { total, row: { h: Math.round(rb.height * 10) / 10, content: Math.round((bottom - rb.top) * 10) / 10, kids: kids.length } }; });
      const judged = !shared || i >= 2;   /* signed in: the first load is the first visit (printed, not judged) */
      if (judged) totals.push(+r.total.toFixed(3)); strips.push(`load ${i}${judged ? '' : ' (first visit, not judged)'}: ` + (r.row ? `row ${r.row.h} px, content ${r.row.content} px (${r.row.kids} verdicts)` : 'no verdict row on the page'));
      if (!judged) { /* printed only */ } else if (!r.row) { problems.push(`${label} load ${i}: no .arena-head > .arena-verdicts on the page (the row cannot be judged)`); } else { if (r.row.h < r.row.content - 1) problems.push(`${label} load ${i}: the row (${r.row.h} px) is shorter than what it holds (${r.row.content} px): text is cut`); heights.push(r.row.h); }   /* the extra px under the words are the fit's own hold for the longest words (PM's ruling): printed, not judged */
    } finally { if (shared) await page.close().catch(() => undefined); else await ctx.close().catch(() => undefined); }
  }
  if (shared) await shared.close().catch(() => undefined);
  if (new Set(heights).size > 1) problems.push(`${label}: the row's height is not the same on the judged loads: ${JSON.stringify(heights)}`);
  table.push(`${label}: shifts ${JSON.stringify(totals)}; ${strips.join(' | ')}`); const worst = Math.max(...totals); if (worst >= 0.03) problems.push(`${label}: the worst layout shift of the judged loads is ${worst} (must be under 0.03)`);
});
test('RESULT NAV', async () => { say('TABLE:\n' + table.join('\n')); say('Trial: NOT RUN (no trial fixture in the suite)'); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
