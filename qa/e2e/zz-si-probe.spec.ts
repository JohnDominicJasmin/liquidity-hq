/* THROWAWAY probe: Dev asked for the offenders (2026-12-22). Not for merge. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only');
const init = () => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } };
const chain = (e0: Element | null) => { const out: string[] = []; let e: Element | null = e0; for (let i = 0; i < 6 && e && e !== document.body; i++, e = e.parentElement) { const r = (e as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(e as HTMLElement); out.push(`${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 40)} left=${Math.round(r.left)} right=${Math.round(r.right)} w=${Math.round(r.width)} ox=${cs.overflowX} disp=${cs.display}`); } return out; };

test.describe('si probe 2', () => {
  test.describe.configure({ timeout: 300_000 });
  test('ALERTS-OFFENDERS a 390', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' }); await ctx.addInitScript(init);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await gotoSignedIn(page, '/alerts'); await page.waitForTimeout(9000);
      const r = await page.evaluate((chainSrc) => {
        const chainFn = new Function('e0', `return (${chainSrc})(e0)`) as (e: Element | null) => string[];
        const vw = innerWidth; const out: Array<{ el: string; chain: string[] }> = [];
        for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
          const b = e.getBoundingClientRect(); if (b.width === 0 || b.right <= vw + 0.5) continue; const cs = getComputedStyle(e); if (cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
          let p: HTMLElement | null = e.parentElement, cut = false; while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'hidden' || o === 'auto' || o === 'scroll' || o === 'clip') { cut = true; break; } if (getComputedStyle(p).position === 'fixed') { cut = true; break; } p = p.parentElement; } if (cut) continue;
          out.push({ el: `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)} right=${Math.round(b.right)} w=${Math.round(b.width)} "${(e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)}"`, chain: chainFn(e) }); if (out.length >= 8) break;
        }
        return { scrollWidth: document.documentElement.scrollWidth, vw, offenders: out };
      }, chain.toString());
      console.log(`[SIPROBE2] alerts a 390: ${JSON.stringify(r)}`);
    } finally { await ctx.close().catch(() => {}); }
  });
  test('PCE-ELLIPSIS a 390', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' }); await ctx.addInitScript(init);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await gotoSignedIn(page, '/dashboard'); await page.waitForTimeout(9000);
      const r = await page.evaluate((chainSrc) => {
        const chainFn = new Function('e0', `return (${chainSrc})(e0)`) as (e: Element | null) => string[];
        const hits = (Array.from(document.querySelectorAll('span,div,a,p')) as HTMLElement[]).filter((e) => e.children.length === 0 && /Personal Consumption Expenditures/.test(e.textContent ?? ''));
        return hits.slice(0, 3).map((e) => { const cs = getComputedStyle(e); return { el: `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)}`, scrollW: e.scrollWidth, clientW: e.clientWidth, textOverflow: cs.textOverflow, overflow: cs.overflow, whiteSpace: cs.whiteSpace, text: (e.textContent ?? '').trim().slice(0, 60), chain: chainFn(e) }; });
      }, chain.toString());
      console.log(`[SIPROBE2] pce a 390: ${JSON.stringify(r)}`);
    } finally { await ctx.close().catch(() => {}); }
  });
});
