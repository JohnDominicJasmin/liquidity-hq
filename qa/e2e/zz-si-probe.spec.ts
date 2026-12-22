/* THROWAWAY probe for the signed-in audit follow-up (not for merge). */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only');
const init = () => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } };

test.describe('si probe', () => {
  test.describe.configure({ timeout: 300_000 });
  for (const who of ['a', 'b'] as const) {
    test(`ALERTS ${who} 390`, async ({ browser }) => {
      const ctx = await signedInContext(browser, who, { viewport: { width: 390, height: 844 }, theme: 'dark' }); await ctx.addInitScript(init);
      const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
      try {
        await gotoSignedIn(page, '/alerts'); await page.waitForTimeout(8000);
        const r = await page.evaluate(() => {
          const vw = innerWidth; const bad: string[] = [];
          for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const b = e.getBoundingClientRect(); if (b.width === 0 || b.right <= vw + 0.5) continue; if (getComputedStyle(e).position === 'fixed') continue; const kids = Array.from(e.children).some((c) => (c as HTMLElement).getBoundingClientRect().right > vw + 0.5); if (kids) continue; bad.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)} left=${Math.round(b.left)} right=${Math.round(b.right)} w=${Math.round(b.width)} "${(e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90)}"`); if (bad.length > 8) break; }
          const coins = Array.from(document.querySelectorAll('div,h4,h3,span')).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()).filter((t) => /^Alert Coins/.test(t) && t.length < 200).slice(0, 4);
          return { sw: document.documentElement.scrollWidth, vw, bad, coins };
        });
        console.log(`[SIPROBE] alerts ${who} 390: ${JSON.stringify(r)}`);
      } finally { await ctx.close().catch(() => {}); }
    });
    test(`PRO-WORDS ${who} 1280`, async ({ browser }) => {
      const ctx = await signedInContext(browser, who, { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(init);
      const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
      try {
        for (const path of ['/dashboard', '/arena', '/alerts', '/settings', '/briefing', '/news', '/liq', '/markets']) {
          await gotoSignedIn(page, path); await page.waitForTimeout(6000);
          const rows = await page.evaluate(() => { const out = new Set<string>(); for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (e.children.length > 2) continue; const t = (e.innerText ?? '').replace(/\s+/g, ' ').trim(); if (!t || t.length > 120) continue; if (!/\bPro\b|\bFree\b|locked|lock\b|upgrade|limit|unlock|\b\d+\/\d+\b|\bcap\b/i.test(t)) continue; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue; out.add(`${t}${e.closest('button,a') ? ' [control]' : ''}${e.getAttribute('aria-disabled') === 'true' || (e as HTMLButtonElement).disabled ? ' [disabled]' : ''}`); if (out.size >= 22) break; } return Array.from(out); });
          console.log(`[SIPROBE] words ${who} ${path}: ${JSON.stringify(rows)}`);
        }
      } finally { await ctx.close().catch(() => {}); }
    });
  }
});
