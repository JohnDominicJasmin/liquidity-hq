/* THROWAWAY probe for the accessibility audit follow-up: what the ring-less focused div is, and whether REAL menus and dialogs close on Escape (clicked open, not Enter on a disclosure). Not for merge. */
import { test, type Page } from '@playwright/test';

const DEPLOYED = !!process.env.E2E_BASE_URL;
test.skip(!DEPLOYED && !process.env.QA_SWEEP, 'dispatch-only');
const WHO = (process.env.AUDIT_WHO || (DEPLOYED ? 'out' : 'a')) as 'out' | 'a';
const DIALOGISH = '[role="dialog"],[role="menu"],[role="listbox"],[aria-modal="true"],.nav-drawer.open,.nav-drawer[data-open="true"],[class*="drawer"][class*="open"],[class*="popover"],[class*="dropdown"]';
const TRIGGERS = ['.tnav-mmore', '.lang-nav-btn', '[class*="account"] button', '.gchat-fab', '.arena-ask', '.arena-strat-layers', '.cms-trigger', '.ph-replay', '.mr-override-btn', '.klc-draw-btn', '.klc-clear', '[aria-haspopup]'];

async function open(browser: import('@playwright/test').Browser, width: number) {
  const viewport = { width, height: width < 500 ? 844 : 900 };
  const ctx = WHO === 'out' ? await browser.newContext({ viewport }) : await (await import('./_auth')).signedInContext(browser, 'a', { viewport, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); if (WHO !== 'out') { await (await import('./_no-paid-ai')).installPaidAiFence(page); await (await import('./_fixtures')).installSyntheticSocket(page); }
  return { ctx, page };
}
const go = async (page: Page, path: string) => { if (WHO === 'out') await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await (await import('./_auth')).gotoSignedIn(page, path); await page.waitForTimeout(8000); };

test.describe('a11y probe', () => {
  test.describe.configure({ timeout: 300_000 });
  for (const path of ['/', '/arena', '/login']) test(`RING ${WHO} ${path}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 1280);
    try {
      await go(page, path); const found: string[] = [];
      for (let i = 0; i < 60 && found.length < 3; i++) { await page.keyboard.press('Tab'); const s = await page.evaluate(() => { const e = document.activeElement as HTMLElement | null; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none' && cs.boxShadow !== ''); if (ring || e.tagName !== 'DIV') return null; const chain: string[] = []; let p: HTMLElement | null = e; for (let k = 0; k < 4 && p; k++, p = p.parentElement) chain.push(`${p.tagName.toLowerCase()}.${String(p.className).slice(0, 30)}`); return { html: e.outerHTML.slice(0, 200), role: e.getAttribute('role'), tabindex: e.getAttribute('tabindex'), aria: e.getAttribute('aria-label'), chain, outline: cs.outlineStyle + ' ' + cs.outlineWidth, rect: [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)] }; }); if (s) found.push(JSON.stringify(s)); }
      console.log(`[A11YPROBE] ring ${WHO} ${path}: ${JSON.stringify(found)}`);
    } finally { await ctx.close().catch(() => {}); }
  });
  for (const width of [390, 1280]) for (const path of ['/', '/arena', '/dashboard']) test(`ESC ${WHO} ${path} ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width); const rows: string[] = [];
    try {
      await go(page, path);
      for (const sel of TRIGGERS) {
        const loc = page.locator(sel).filter({ visible: true }).first(); if (!(await loc.count())) continue;
        const label = await loc.evaluate((e) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 24)} "${((e as HTMLElement).innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 22)}"`).catch(() => sel);
        if (/delete|remove|sign out|log out|buy|pay|upgrade|subscribe/i.test(label)) continue;
        try {
          const before = await page.evaluate((d) => document.querySelectorAll(d).length, DIALOGISH);
          await loc.click({ timeout: 5000 }); await page.waitForTimeout(700);
          const mid = await page.evaluate(([d, s]) => { const t = document.querySelector(s as string) as HTMLElement | null; const vis = Array.from(document.querySelectorAll(d as string)).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).length; return { vis, expanded: t?.getAttribute('aria-expanded') ?? null, active: document.activeElement?.tagName.toLowerCase() + '.' + String((document.activeElement as HTMLElement | null)?.className ?? '').slice(0, 24) }; }, [DIALOGISH, sel]);
          await page.keyboard.press('Escape'); await page.waitForTimeout(700);
          const after = await page.evaluate(([d, s]) => { const t = document.querySelector(s as string) as HTMLElement | null; const vis = Array.from(document.querySelectorAll(d as string)).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).length; return { vis, expanded: t?.getAttribute('aria-expanded') ?? null, focusOnTrigger: document.activeElement === t || !!t?.contains(document.activeElement), active: document.activeElement?.tagName.toLowerCase() + '.' + String((document.activeElement as HTMLElement | null)?.className ?? '').slice(0, 24) }; }, [DIALOGISH, sel]);
          rows.push(`${label}: before ${before}, open ${JSON.stringify(mid)}, after Escape ${JSON.stringify(after)}`);
          if (after.vis > before || after.expanded === 'true') await page.reload({ waitUntil: 'domcontentloaded' }).then(() => page.waitForTimeout(5000)).catch(() => {});
        } catch (e) { rows.push(`${label}: ${String(e).split('\n')[0].slice(0, 80)}`); }
      }
      console.log(`[A11YPROBE] esc ${WHO} ${path} ${width}: ${JSON.stringify(rows)}`);
    } finally { await ctx.close().catch(() => {}); }
  });
});
