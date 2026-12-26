/* ROW 211 (#3636): the onboarding wizard's Continue button stays inside a short window. On the runner's LOCAL stack, signed in as fixture B reset to a pre-onboarding state (flags and answers are put back afterwards); nothing is sent to a real service.
 * For 390 x 560, 390 x 844, 1280 x 720 and 1280 x 800, in dark and in light:
 *   S1 step 1: the Continue button sits inside the window at the top of the content (no scrolling), and the button row is `position: sticky` only on windows 760 px tall or less
 *   S2 step 1 scrolled to the end: the last field's bottom is at or above the button row's top (nothing is hidden behind it)
 *   S3 Tab through step 1: every focused control ends up above the button row, never under it
 *   S4 step 2: Continue inside the window
 *   S5 the same measurements are printed for the tall windows so a run on dev and a run on the PR head can be compared line by line ("nothing may change at 844 / 800")
 *   L  the LANDING page (signed out, "/") per size and theme: a layout fingerprint (the rounded boxes of its headings, links, buttons and sections) is printed; the same spec on dev and on the head must print the same fingerprints
 * Prints "[OB211] ..." lines; pictures go into the run's report. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { signedInContext, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });   /* not serial: the landing test must run even when the wizard test is red (it is, on dev, on purpose) */
const SIZES: Array<[number, number]> = [[390, 560], [390, 844], [1280, 720], [1280, 800]]; const THEMES = ['dark', 'light'] as const;
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const say = (s: string) => console.log(`[OB211] ${s}`);
const FLAGS = { tour_seen: false, profile_complete: false, checklist_telegram: false, checklist_price_alert: false, checklist_grok: false, checklist_coins: false };
const ANSWERS_RESET = { display_name: null, country: null, trading_experience: null, trading_style: null, trading_challenge: null, how_heard: null, account_size: 1000, default_tf: '15m', beginner_mode: true };
let uid = ''; let savedOb: Record<string, unknown> | null = null; let savedSt: Record<string, unknown> | null = null;
const rows = async (table: string) => ((await (await rest(`${P}${table}?user_id=eq.${uid}&select=*`)).json()) as Array<Record<string, unknown>>)[0] ?? null;
const patch = (table: string, body: Record<string, unknown>) => rest(`${P}${table}?user_id=eq.${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
const bad: string[] = [];
const check = (cell: string, ok: boolean, what: string) => { say(`${cell}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${cell}: ${what}`); };
const r1 = (n: number) => Math.round(n * 10) / 10;

test.afterAll(async () => { const keep = (r: Record<string, unknown>, cols: string[]) => Object.fromEntries(cols.map((c) => [c, r[c]])); if (savedOb) await patch('user_onboarding', keep(savedOb, Object.keys(FLAGS))); if (savedSt) await patch('user_settings', keep(savedSt, Object.keys(ANSWERS_RESET))); });

async function shot(page: Page, name: string) { const b = await page.screenshot().catch(() => null); if (b) await test.info().attach(name, { body: b, contentType: 'image/png' }); }
async function fillStep1(p: Page) {
  await p.getByPlaceholder('e.g. trader_alex').fill('QA Tour');
  await p.locator('button.obw-select').first().click(); await p.getByPlaceholder('Search country…').fill('Phil'); await p.locator('button').filter({ hasText: /philippines/i }).first().click();
  await p.locator('button').filter({ hasText: '$1k - $5k' }).first().click();
}

test('S) the wizard at four window sizes, dark and light', async ({ browser }) => {
  uid = (await tokenOf('b')).user.id; savedOb = await rows('user_onboarding'); savedSt = await rows('user_settings'); expect(savedOb && savedSt, 'CONTROL: fixture B has onboarding and settings rows on the local stack').toBeTruthy();
  for (const [W, H] of SIZES) for (const theme of THEMES) {
    const tag = `${W}x${H} ${theme}`;
    await patch('user_onboarding', { ...FLAGS, updated_at: new Date().toISOString() }); await patch('user_settings', ANSWERS_RESET);
    const ctx = await signedInContext(browser, 'b', { viewport: { width: W, height: H }, theme, hasTouch: W < 800, isMobile: W < 800 } as never); await ctx.addInitScript(init);
    const p: Page = await ctx.newPage(); await installPaidAiFence(p); await installSyntheticSocket(p);
    try {
      await p.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      await expect(p.locator('.obw-headline').first(), `${tag}: the wizard did not render`).toBeVisible({ timeout: 60_000 }); await p.waitForTimeout(1200);
      const nav = p.locator('.obw-nav').first(), cont = p.locator('button.obw-btn-next').first();
      const m1 = async () => p.evaluate(() => { const nv = document.querySelector('.obw-nav') as HTMLElement; const c = document.querySelector('button.obw-btn-next') as HTMLElement; const nr = nv.getBoundingClientRect(), cr = c.getBoundingClientRect(); const root = document.querySelector('.obw-root') as HTMLElement | null;
        return { navTop: nr.top, navBottom: nr.bottom, cTop: cr.top, cBottom: cr.bottom, pos: getComputedStyle(nv).position, rootScroll: root ? { top: root.scrollTop, h: root.scrollHeight, ch: root.clientHeight } : null, vh: innerHeight }; });
      const a = await m1(); say(`S5 ${tag} step 1 at the top: nav ${r1(a.navTop)}..${r1(a.navBottom)}, Continue ${r1(a.cTop)}..${r1(a.cBottom)} of ${a.vh}, position ${a.pos}, content ${a.rootScroll ? `${a.rootScroll.h} px high in a ${a.rootScroll.ch} px window` : 'no .obw-root'}`);
      await shot(p, `ob211-step1-top-${W}x${H}-${theme}`);
      check(`S1 ${tag}`, a.cBottom <= H + 1 && a.cTop >= -1, `step 1 Continue ${r1(a.cTop)}..${r1(a.cBottom)} of ${H} without scrolling`);
      check(`S1b ${tag}`, (a.pos === 'sticky') === (H <= 760), `the button row is ${a.pos} at a ${H} px window (sticky only on windows 760 px tall or less)`);
      await fillStep1(p); await p.waitForTimeout(300);
      /* S2: scrolled to the end, nothing hidden behind the row */
      await p.evaluate(() => { const root = document.querySelector('.obw-root') as HTMLElement | null; if (root) root.scrollTop = root.scrollHeight; window.scrollTo(0, document.documentElement.scrollHeight); }); await p.waitForTimeout(400);
      const e = await p.evaluate(() => { const nv = (document.querySelector('.obw-nav') as HTMLElement).getBoundingClientRect(); const els = [...document.querySelectorAll('.obw-root input, .obw-root button.obw-select, .obw-root button.obw-chip, .obw-root button.obw-opt, .obw-root .obw-field, .obw-root label')] as HTMLElement[];
        const bottoms = els.map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0 && r.top < nv.top + 4).map((r) => r.bottom); return { navTop: nv.top, last: bottoms.length ? Math.max(...bottoms) : null, n: els.length }; });
      say(`S2 ${tag} scrolled to the end: the lowest field above the row ends at ${e.last == null ? 'n/a' : r1(e.last)}, the row starts at ${r1(e.navTop)}`); await shot(p, `ob211-step1-end-${W}x${H}-${theme}`);
      check(`S2 ${tag}`, e.last == null || e.last <= e.navTop + 1, `nothing hidden behind the button row (lowest field ${e.last == null ? 'n/a' : r1(e.last)} vs row ${r1(e.navTop)})`);
      /* S3: Tab through the step */
      await p.evaluate(() => { const root = document.querySelector('.obw-root') as HTMLElement | null; if (root) root.scrollTop = 0; (document.activeElement as HTMLElement | null)?.blur?.(); }); await p.locator('.obw-headline').first().click({ position: { x: 4, y: 4 } }).catch(() => {});
      const hid: string[] = [];
      for (let i = 0; i < 14; i += 1) { await p.keyboard.press('Tab'); await p.waitForTimeout(120); const f = await p.evaluate(() => { const el = document.activeElement as HTMLElement | null; const nv = (document.querySelector('.obw-nav') as HTMLElement).getBoundingClientRect(); if (!el || el === document.body) return null; const r = el.getBoundingClientRect(); const inNav = !!el.closest('.obw-nav'); return { tag: el.tagName.toLowerCase() + (el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : '') + (el.textContent ? ` "${el.textContent.trim().slice(0, 24)}"` : ''), top: r.top, bottom: r.bottom, navTop: nv.top, navBottom: nv.bottom, inNav, vh: innerHeight }; });
        if (!f || f.inNav) continue; /* UNDER the row = the control and the row overlap on the screen (a control below the row in the page, or above it, is not hidden by it) */
        if (f.top < f.navBottom - 1 && f.bottom > f.navTop + 1) hid.push(`${f.tag} ${r1(f.top)}..${r1(f.bottom)} under the row ${r1(f.navTop)}..${r1(f.navBottom)}`); }
      check(`S3 ${tag}`, hid.length === 0, hid.length ? `focused under the button row: ${hid.slice(0, 3).join('; ')}` : 'every focused control ends up above the button row');
      await p.evaluate(() => { const root = document.querySelector('.obw-root') as HTMLElement | null; if (root) root.scrollTop = 0; });
      await cont.click(); await p.locator('button.obw-row').first().click(); await p.waitForTimeout(500);
      const b2 = await p.evaluate(() => { const c = document.querySelector('button.obw-btn-next') as HTMLElement; const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight }; }); say(`S5 ${tag} step 2: Continue ${r1(b2.top)}..${r1(b2.bottom)} of ${b2.vh}`); await shot(p, `ob211-step2-${W}x${H}-${theme}`);
      check(`S4 ${tag}`, b2.bottom <= H + 1 && b2.top >= -1, `step 2 Continue ${r1(b2.top)}..${r1(b2.bottom)} of ${H}`);
      void nav;
    } finally { await ctx.close().catch(() => {}); }
  }
  expect(bad, 'the wizard at a small window').toEqual([]);
});

test('L) the landing page: the layout fingerprint per size and theme (compare a run on dev with a run on the head)', async ({ browser }) => {
  for (const [W, H] of SIZES) for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme, hasTouch: W < 800, isMobile: W < 800, reducedMotion: 'reduce' }); await ctx.addInitScript(init); await ctx.addInitScript((th) => { try { localStorage.setItem('lhq_theme_v1', th); localStorage.setItem('theme', th); } catch { /* private */ } }, theme);
    const p = await ctx.newPage(); await installPaidAiFence(p);
    try {
      await p.goto('/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(6000);
      const fp = await p.evaluate(() => { const els = [...document.querySelectorAll('h1,h2,h3,a[href],button,section,header,footer,nav')].slice(0, 220) as HTMLElement[]; return { h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, boxes: els.map((x) => { const r = x.getBoundingClientRect(); return `${x.tagName}:${Math.round(r.left)}:${Math.round(r.top + scrollY)}:${Math.round(r.width)}:${Math.round(r.height)}`; }) }; });
      const hash = createHash('sha1').update(JSON.stringify(fp)).digest('hex').slice(0, 12); say(`L ${W}x${H} ${theme}: page ${fp.w} x ${fp.h}, ${fp.boxes.length} boxes, fingerprint ${hash}`); await shot(p, `ob211-landing-${W}x${H}-${theme}`);
    } finally { await ctx.close().catch(() => {}); }
  }
});
