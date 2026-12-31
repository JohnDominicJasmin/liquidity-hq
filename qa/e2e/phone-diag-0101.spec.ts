import { test, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* QA 1 Jan: DIAGNOSIS of arena-phone-layout at 360 px (run 52972783105): which fixed element makes the app bar "129 px high" (P13) and which element shifts the layout (P6-P7 b, 0.125 to 0.152). Prints every fixed or sticky element near the top (tag, class, test id, box, visibility, opacity, text) and every layout shift with its source nodes and when it happened. Reads only; changes nothing. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000 });
const TABS = ['ai-read', 'strategy', 'ribbon', 'signals', 'times', 'market', 'history'];
const dump = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
    const cs = getComputedStyle(e); if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    const r = e.getBoundingClientRect(); if (r.top > 200 || r.bottom <= 0 || r.width < 40) continue;
    out.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 60)} testid=${e.getAttribute('data-testid') ?? ''} part=${e.getAttribute('data-arena-part') ?? ''} pos=${cs.position} box=${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)} vis=${cs.visibility} op=${cs.opacity} disp=${cs.display} pe=${cs.pointerEvents} bg=${cs.backgroundColor} text="${(e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 60)}"`);
  }
  return out;
});
/** the elements that qualify as the app bar for the spec's topBarBottom(): fixed, wider than 60 % of the window, 20 to 140 px high, touching the top; printed with what they are, so a hidden or empty box is told from a bar */
const bars = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('body *') as NodeListOf<HTMLElement>).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed') return false; const r = e.getBoundingClientRect(); return r.width > innerWidth * 0.6 && r.height > 20 && r.height < 140 && r.top <= 2 && r.bottom > 0; }).map((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)} bottom=${Math.round(r.bottom)} h=${Math.round(r.height)} vis=${cs.visibility} op=${cs.opacity} bg=${cs.backgroundColor} pe=${cs.pointerEvents} text="${(e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 50)}"`; }));
for (const [who, theme] of [['a', 'dark']] as const) test(`phone diag ${who} ${theme} 360 (the red cells' own settings: 360x844, no touch, 15m)`, async ({ browser }) => {
  const ctx = await signedInContext(browser, who, { viewport: { width: 360, height: 844 }, theme });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ }
    const w = window as unknown as { __cls: Array<Record<string, unknown>>; __phase: string }; w.__cls = []; w.__phase = 'load';
    new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean; startTime: number; sources?: Array<{ node: Node | null; previousRect: DOMRect; currentRect: DOMRect }> }>) { if (e.hadRecentInput) continue; w.__cls.push({ phase: w.__phase, at: Math.round(e.startTime), value: Math.round(e.value * 1000) / 1000, sources: (e.sources ?? []).map((s) => { const n = s.node as HTMLElement | null; return `${n?.tagName?.toLowerCase() ?? '?'}.${String(n?.className ?? '').slice(0, 50)} ${Math.round(s.previousRect.top)}->${Math.round(s.currentRect.top)} h ${Math.round(s.previousRect.height)}->${Math.round(s.currentRect.height)}`; }) }); } }).observe({ type: 'layout-shift', buffered: true });
  });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, {});
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    await pickStrategy(page, 'cvd_absorption').catch((e) => console.log(`[PDIAG] strategy not picked: ${String(e).slice(0, 80)}`)); await page.waitForTimeout(4000);
    console.log(`[PDIAG] with CVD absorption picked, bar candidates: ${JSON.stringify(await bars(page))}`);
    console.log(`[PDIAG] ${who} ${theme} fixed or sticky near the top: ${JSON.stringify(await dump(page), null, 1)}`);
    const first = await page.evaluate(() => (window as unknown as { __cls: unknown[] }).__cls);
    console.log(`[PDIAG] ${who} ${theme} layout shifts during load (only 0.005 and over): ${JSON.stringify((first as Array<{ value: number }>).filter((x) => x.value >= 0.005))}`);
    for (const id of TABS) {
      await page.evaluate((p) => { (window as unknown as { __phase: string }).__phase = p; }, `tab ${id}`);
      await page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${id}"]`).first().click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(1500);
      console.log(`[PDIAG] ${who} ${theme} after the ${id} tab: bar candidates ${JSON.stringify(await bars(page))}`);
    }
    for (let i = 0; i < 5; i++) { await page.locator('button.arena-verdict').nth(i).click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(1200); console.log(`[PDIAG] ${who} ${theme} after verdict ${i}: bar candidates ${JSON.stringify(await bars(page))}`); }
    const all = await page.evaluate(() => (window as unknown as { __cls: Array<{ phase: string; value: number }> }).__cls);
    console.log(`[PDIAG] ${who} ${theme} layout shifts after the tab switches (only 0.005 and over): ${JSON.stringify((all as Array<{ value: number }>).filter((x) => x.value >= 0.005))}; total ${all.reduce((a, x) => a + x.value, 0).toFixed(3)}`);
    console.log(`[PDIAG] ${who} fixed or sticky near the top after the switches: ${JSON.stringify(await dump(page), null, 1)}`);
    await test.info().attach(`phone-diag-${who}-${theme}-360`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});
