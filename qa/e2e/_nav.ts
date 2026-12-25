import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

/* NAVIGATION CASES V1 to V12 (the owner's navigation test; plan: PM's navigation-plan-2026-12-25.md). The rule for every page: what a person picked, typed or opened stays until they change it; Back undoes one step, and only that step;
 * closing a window changes nothing behind it. Each case prints `[NAV] <case> <width>: PASS|FAIL <what happened>` and probes (`[NAV-PROBE]`) list what a page offers so a selector can be fixed from the log. Runner build, signed in as Pro (A) or Free (B),
 * paid-AI fence installed, nothing is written to the server except what a case names. Expectations are the plan's "Should" lines, NOT the page's output. */


/* Shared helpers of the navigation specs (nav-v-cases.spec.ts, nav-windows.spec.ts). Not a spec. */
export const WIDTHS: Array<[number, number]> = [[390, 844], [1280, 900]];
export const say = (c: string, w: number, ok: boolean, what: string) => console.log(`[NAV] ${c} ${w}: ${ok ? 'PASS' : 'FAIL'} ${what}`);
export const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

export async function open(browser: Browser, who: 'out' | 'a' | 'b', w: number, h: number, input?: 'touch' | 'mouse'): Promise<{ ctx: Awaited<ReturnType<Browser['newContext']>>; page: Page }> {
  const touch = input ? input === 'touch' : w < 700;   // a phone width taps by default; 'mouse' gives the same width with a pointer
  const ctx = who === 'out'
    ? await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch })
    : await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark', context: touch ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
export async function go(page: Page, who: 'out' | 'a' | 'b', path: string) {
  if (who === 'out') await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await gotoSignedIn(page, path);
  await page.waitForTimeout(2500);
}
/** the first internal link on the page body that is not `not` (a real click: client-side navigation) */
export async function internalLink(page: Page, not: RegExp) {
  const links = page.locator('main a[href^="/"], a[href^="/"]');
  const n = await links.count();
  for (let i = 0; i < n; i++) {
    const a = links.nth(i); const href = (await a.getAttribute('href').catch(() => null)) ?? '';
    if (!href || href === '#' || not.test(href) || /^\/(api|logout|login)/.test(href)) continue;
    if (await a.isVisible().catch(() => false)) return { a, href };
  }
  return null;
}
/** what the page holds that a person picked or typed: every visible input/textarea/select value, every pressed/selected/expanded/checked state, a 'on|active|selected' class, keyed by tag, label and its order among the same label. Scroll is read separately. */
/** position in the Back stack: the Navigation API's current entry index (Chromium); history.length is the fallback and is only exact when nothing is taken back */
/** A window that stays in the page while closed (the menu drawer, the Ask AI panel) is OPEN only when it carries its open class and is neither inert nor aria-hidden. isVisible() is true for a closed one that is only moved off screen. */
export const windowOpen = (loc: Page['locator'] extends (...a: never[]) => infer L ? L : never) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); const cls = String((e as HTMLElement).className); return /(^|\s)(open|gchat-open)(\s|$)/.test(cls) && !e.hasAttribute('inert') && e.getAttribute('aria-hidden') !== 'true' && r.right > 0 && r.left < window.innerWidth; }).catch(() => false);
export const stackPos = (page: Page) => page.evaluate(() => { const n = (window as unknown as { navigation?: { currentEntry?: { index: number } } }).navigation; return n?.currentEntry ? n.currentEntry.index : history.length; });
export async function snap(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const lab = (e: Element) => ((e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('data-testid') || (e as HTMLElement).innerText || e.getAttribute('name') || '').trim().replace(/\s+/g, ' ')).slice(0, 30);
    const out: Record<string, string> = {}; const seen: Record<string, number> = {};
    for (const e of document.querySelectorAll('main input, main textarea, main select, main button, main [role=tab], main [role=switch], main details')) {
      if (!vis(e) && e.tagName !== 'DETAILS') continue;
      const tag = e.tagName.toLowerCase(); const type = (e as HTMLInputElement).type;
      if (/password/.test(type)) continue;                       // a password is never read
      const k0 = tag + ':' + lab(e); const n = (seen[k0] = (seen[k0] ?? 0) + 1); const k = k0 + '#' + n;
      const cls = (e as HTMLElement).className && typeof (e as HTMLElement).className === 'string' ? ((e as HTMLElement).className.match(/\b(on|active|selected|open|is-active|pressed)\b/g) ?? []).join('+') : '';
      const v = [(e as HTMLInputElement).value ?? '', e.getAttribute('aria-pressed') ?? '', e.getAttribute('aria-selected') ?? '', e.getAttribute('aria-expanded') ?? '', e.getAttribute('aria-checked') ?? '', (e as HTMLInputElement).checked ? 'checked' : '', (e as HTMLDetailsElement).open ? 'open' : '', cls].join('|');
      if (tag === 'button' && !/[a-z0-9]/i.test(v.replace(/\|/g, '')) ) continue;
      if (tag === 'button' && v.replace(/\|/g, '') === '') continue;
      out[k] = v;
    }
    return out;
  });
}
export const diffSnap = (a: Record<string, string>, b: Record<string, string>) => { const d: string[] = []; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if ((a[k] ?? '(gone)') !== (b[k] ?? '(gone)')) d.push(`${k}: "${a[k] ?? '(gone)'}" -> "${b[k] ?? '(gone)'}"`); return d; };
/** open the page's nav (drawer at phone width, 'Scanners'/'Tools' menus on desktop) until a link to `href` is visible, then click it */
export async function clickNav(page: Page, href: string) {
  /* phone: the menu drawer (a dialog) is opened first and its tile is clicked; desktop: the top bar item, or the Scanners / Tools menu that holds it. A link that merely exists in the page (a drawer kept off screen) is never used. */
  const phone = (page.viewportSize()?.width ?? 1280) < 700; let link;
  if (phone) {
    await page.getByRole('button', { name: /open navigation menu/i }).first().click(); await page.waitForTimeout(700);
    link = page.locator(`[role="dialog"] a[href="${href}"]`).first();
  } else {
    link = page.locator(`nav.tnav-items a[href="${href}"]`).first();
    if (!(await link.isVisible().catch(() => false))) for (const m of [/^Scanners/i, /^Tools/i, /^More/i]) { const b = page.getByRole('button', { name: m }).first(); if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(400); if (await link.isVisible().catch(() => false)) break; } }
  }
  await expect(link, `no visible nav link to ${href}`).toBeVisible({ timeout: 10_000 });
  await link.click(); await page.waitForTimeout(2500);
}
/** the generic V case: make a pick, leave by a nav link, press Back, compare what the page holds */
export async function pickLeaveBack(page: Page, w: number, id: string, pick: () => Promise<void>, leaveTo = '/dashboard') {
  await pick(); await page.waitForTimeout(600);
  const before = await snap(page); const y0 = await page.evaluate(() => Math.round(scrollY));
  const url0 = new URL(page.url()).pathname + new URL(page.url()).search;
  await clickNav(page, leaveTo); const left = new URL(page.url()).pathname;
  await page.goBack(); await page.waitForTimeout(3000);
  const after = await snap(page); const d = diffSnap(before, after); const y1 = await page.evaluate(() => Math.round(scrollY));
  const back = new URL(page.url()).pathname + new URL(page.url()).search;
  const ok = d.length === 0 && back.split('?')[0] === url0.split('?')[0];
  say(id, w, ok, `left to ${left}, Back at ${back} (was ${url0}); scrollY ${y0} -> ${y1}; changed: ${d.slice(0, 8).join(' ; ') || 'nothing'}`);
  expect(d, `${id}: after leaving and Back the page holds different picks: ${d.slice(0, 8).join(' ; ')}`).toEqual([]);
  expect(back.split('?')[0], `${id}: Back did not return to the page (${back})`).toBe(url0.split('?')[0]);
}
export async function revealPlans(page: Page) {
  const cta = page.locator('[data-testid="checkout-cta-monthly"]').first();
  if (await cta.isVisible().catch(() => false)) return;
  const reveal = page.getByRole('button', { name: /^upgrade to pro$/i }).first();
  if (await reveal.isVisible().catch(() => false)) { await reveal.click(); await page.waitForTimeout(800); }
}
export async function probe(page: Page, name: string) {
  const items = await page.evaluate(() => {
    const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const lab = (e: Element) => ((e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('placeholder') || e.getAttribute('data-testid') || '').trim().replace(/\s+/g, ' ')).slice(0, 36);
    return [...document.querySelectorAll('button, [role=tab], input, textarea, select, a[href]')].filter(vis).slice(0, 60).map((e) => `${e.tagName.toLowerCase()}${(e as HTMLAnchorElement).getAttribute('href') ? '[' + (e as HTMLAnchorElement).getAttribute('href') + ']' : ''}:${lab(e)}`);
  });
  console.log(`[NAV-PROBE] ${name}: ${items.join(' | ')}`);
}

