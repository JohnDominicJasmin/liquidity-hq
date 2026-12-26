/* ROW 55 (bug list: "tour and upgrade pop-ups cut off on short screens"), PROVEN ON THE RELEASE VERSION (PM, 26 Dec: run on the local stack against main 90af77429). 390 x 560, signed in on the runner's LOCAL stack, nothing sent to a real service.
 *   U) the upgrade window: pressing S/R on a locked coin as a Free account opens it; it fits the window or scrolls, and its last button can be reached inside the window
 *   T) the TOUR: fixture B is reset to a pre-onboarding state (the flags and answers are put back afterwards), the wizard is walked, and at EVERY tour step the card's top and bottom edge and each button (Next / Back / skip) are measured against the 560 px window.
 * Prints "[ROW55] ..." lines; asserts every measured edge is inside the window. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000, mode: 'serial' });
const W = 390, H = 560;
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const say = (s: string) => console.log(`[ROW55] ${s}`);

test('U) the upgrade window at 390 x 560: fits or scrolls, its last button is reachable', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'b', { viewport: { width: W, height: H }, theme: 'dark', hasTouch: true, isMobile: true } as never); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=tsla&tf=1h'); await page.waitForTimeout(5000); await setLayer(page, 'sr', true).catch(() => undefined);
    const dlg = page.locator('[role="dialog"][aria-modal="true"]').first(); await expect(dlg, 'the upgrade window did not open').toBeVisible({ timeout: 8000 });
    const info = await dlg.evaluate((d) => { let p: HTMLElement | null = d as HTMLElement; let sc: HTMLElement | null = null; while (p) { const oy = getComputedStyle(p).overflowY; if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) { sc = p; break; } p = p.parentElement; } const r = d.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight, scrolls: !!sc, canScrollBy: sc ? sc.scrollHeight - sc.clientHeight : 0 }; });
    const last = dlg.locator('button, a').last(); await last.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(300); const lb = await last.boundingBox();
    const reachable = !!lb && lb.y >= 0 && lb.y + lb.height <= H + 1; const fits = (info.top >= -1 && info.bottom <= info.vh + 1) || info.scrolls;
    say(`upgrade window ${W}x${H}: window ${info.top.toFixed(0)}..${info.bottom.toFixed(0)} of ${info.vh} px, ${info.scrolls ? `scrolls (${info.canScrollBy} px more)` : 'does not scroll'}; its last button ${lb ? `${lb.y.toFixed(0)}..${(lb.y + lb.height).toFixed(0)}` : 'not found'}: ${fits && reachable ? 'INSIDE the window' : 'OUTSIDE'}`);
    expect(fits && reachable, 'the upgrade window is cut off').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

const FLAGS = { tour_seen: false, profile_complete: false, checklist_telegram: false, checklist_price_alert: false, checklist_grok: false, checklist_coins: false };
const ANSWERS_RESET = { display_name: null, country: null, trading_experience: null, trading_style: null, trading_challenge: null, how_heard: null, account_size: 1000, default_tf: '15m', beginner_mode: true };
let uid = ''; let savedOb: Record<string, unknown> | null = null; let savedSt: Record<string, unknown> | null = null;
const rows = async (table: string) => ((await (await rest(`${P}${table}?user_id=eq.${uid}&select=*`)).json()) as Array<Record<string, unknown>>)[0] ?? null;
const patch = (table: string, body: Record<string, unknown>) => rest(`${P}${table}?user_id=eq.${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });

test('T) the tour at 390 x 560: at every step the card and its buttons are inside the window', async ({ browser }) => {
  uid = (await tokenOf('b')).user.id; savedOb = await rows('user_onboarding'); savedSt = await rows('user_settings');
  expect(savedOb && savedSt, 'CONTROL: fixture B has onboarding and settings rows on the local stack').toBeTruthy();
  const keep = (r: Record<string, unknown>, cols: string[]) => Object.fromEntries(cols.map((c) => [c, r[c]]));
  try {
    await patch('user_onboarding', { ...FLAGS, updated_at: new Date().toISOString() }); await patch('user_settings', ANSWERS_RESET);
    const ctx = await signedInContext(browser, 'b', { viewport: { width: W, height: H }, theme: 'dark', hasTouch: true, isMobile: true } as never); await ctx.addInitScript(init);
    const p: Page = await ctx.newPage(); await installPaidAiFence(p); await installSyntheticSocket(p);
    try {
      await p.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      await expect(p.locator('.obw-headline').first(), 'the wizard did not render').toBeVisible({ timeout: 60_000 });
      await p.getByPlaceholder('e.g. trader_alex').fill('QA Tour');
      await p.locator('button.obw-select').first().click(); await p.getByPlaceholder('Search country…').fill('Phil'); await p.locator('button').filter({ hasText: /philippines/i }).first().click();
      await p.locator('button').filter({ hasText: '$1k - $5k' }).first().click();
      const edge = async (loc: import('@playwright/test').Locator) => { const b = await loc.boundingBox(); return b ? { top: b.y, bottom: b.y + b.height } : null; };
      const wnext = p.locator('button.obw-btn-next'); say(`wizard step 1 Continue button: ${JSON.stringify(await edge(wnext))} of ${H}`); await wnext.click();
      await p.locator('button.obw-row').first().click(); await p.waitForTimeout(400); say(`wizard step 2 Continue button: ${JSON.stringify(await edge(p.locator('button.obw-btn-next')))} of ${H}`); await p.locator('button.obw-btn-next').click();
      const tour = p.locator('.tour-term-wrap[role="dialog"]'); await expect(tour, 'the tour did not open after the wizard').toBeVisible({ timeout: 30_000 });
      const bad: string[] = [];
      for (let step = 1; step <= 12; step++) {
        await p.waitForTimeout(900);
        const m = await tour.evaluate((root) => { const card = (root.firstElementChild as HTMLElement) ?? root; const r = card.getBoundingClientRect(); const btns = [...root.querySelectorAll('button')].map((b) => { const q = b.getBoundingClientRect(); return { t: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 18), top: Math.round(q.top), bottom: Math.round(q.bottom), vis: q.width > 0 && q.height > 0 }; }).filter((b) => b.vis); return { card: { top: Math.round(r.top), bottom: Math.round(r.bottom) }, btns, vh: innerHeight }; });
        const outside = [...(m.card.top < -1 || m.card.bottom > m.vh + 1 ? ['card'] : []), ...m.btns.filter((b) => b.top < -1 || b.bottom > m.vh + 1).map((b) => `button "${b.t}"`)];
        say(`tour step ${step}: card ${m.card.top}..${m.card.bottom} of ${m.vh}; buttons ${m.btns.map((b) => `"${b.t}" ${b.top}..${b.bottom}`).join(', ')}; ${outside.length ? 'OUTSIDE: ' + outside.join(', ') : 'all inside the window'}`);
        if (outside.length) bad.push(`step ${step}: ${outside.join(', ')}`);
        const next = tour.locator('button').filter({ hasText: /next|open arena|open the arena|finish|done/i }).last(); if (!(await next.isVisible().catch(() => false))) break;
        const isLast = /arena|finish|done/i.test((await next.innerText()).trim()); await next.click({ timeout: 5000 }).catch(() => {}); if (isLast) break;
      }
      expect(bad, 'a tour card or button is outside the 390 x 560 window').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  } finally {
    if (savedOb) await patch('user_onboarding', keep(savedOb, Object.keys(FLAGS)));
    if (savedSt) await patch('user_settings', keep(savedSt, Object.keys(ANSWERS_RESET)));
  }
});
