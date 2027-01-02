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
type Frame = { t: number; w: number | null; holds: { display: string; visibility: string; ariaHidden: string | null; tabIndex: number; text: string }[]; plan: string | null; sess: string | null };
const RECORD = `(() => { const out = []; window.__nav = out; const t0 = performance.now(); const f = () => { const r = document.querySelector('.tnav-right'); const holds = Array.from(document.querySelectorAll('.plan-badge-hold')).map((h) => { const cs = getComputedStyle(h); return { display: cs.display, visibility: cs.visibility, ariaHidden: h.getAttribute('aria-hidden'), tabIndex: h.tabIndex, text: (h.textContent || '').slice(0, 30) }; }); out.push({ t: Math.round(performance.now() - t0), w: r ? Math.round(r.getBoundingClientRect().width * 100) / 100 : null, holds, plan: document.documentElement.getAttribute('data-plan'), sess: document.documentElement.getAttribute('data-sess') }); if (performance.now() - t0 < 9000) requestAnimationFrame(f); }; requestAnimationFrame(f); })();`;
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
const summary = (fr: Frame[]) => { const withW = fr.filter((x) => x.w != null); const first = withW[0], last = withW[withW.length - 1]; const ws = withW.map((x) => x.w as number); return { n: fr.length, first, last, min: ws.length ? Math.min(...ws) : null, max: ws.length ? Math.max(...ws) : null, holdFrames: fr.filter((x) => x.holds.length > 0), lastPlan: fr[fr.length - 1]?.plan ?? null }; };

for (const width of [1280, 390]) for (const lang of ['en', 'ru'] as const) test(`F. FREE warm, ${width}, ${lang}: .tnav-right has the same width at the first frame and after the plan is known; the hidden copy is inert`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const label = `F ${width} ${lang}`; const ctx = await fresh(browser, 'b', width, lang);
  try {
    const cold = summary(await read(browser, ctx, width, lang, true));   // the first load: the browser learns it is Free
    const fr = await read(browser, ctx, width, lang, true); const s = summary(fr);
    table.push(`${label}: cold load: first ${cold.first?.w} -> last ${cold.last?.w} (min ${cold.min}, max ${cold.max}); WARM load: ${s.n} frames, first ${s.first?.w} at ${s.first?.t} ms -> last ${s.last?.w}; min ${s.min}, max ${s.max}; data-plan at the end ${s.lastPlan}; frames with a hold ${s.holdFrames.length}`);
    if (!s.first || !s.last) { problems.push(`${label}: .tnav-right was not on the page (no nav element to measure)`); return; }
    if (Math.abs((s.first.w as number) - (s.last.w as number)) > 0.5) problems.push(`${label}: .tnav-right is ${s.first.w} px at its first frame and ${s.last.w} px after the plan is known (warm load)`);
    if ((s.max as number) - (s.min as number) > 0.5) problems.push(`${label}: .tnav-right changed width during the load (${s.min} to ${s.max} px)`);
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
    if (s.first && s.last && Math.abs((s.first.w as number) - (s.last.w as number)) > 0.5) problems.push(`${label}: .tnav-right is ${s.first.w} px at its first frame and ${s.last.w} px at the end`);
    if (!s.first) problems.push(`${label}: .tnav-right was not on the page`);
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT NAV', async () => { say('TABLE:\n' + table.join('\n')); say('Trial: NOT RUN (no trial fixture in the suite)'); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
