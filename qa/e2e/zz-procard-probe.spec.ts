/* THROWAWAY probe: the With-Pro card (pro-inline-card) on the phone PR build: tap area, contrast, links. Not for merge. */
import { test } from '@playwright/test';
import { join } from 'node:path';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.skip(!process.env.QA_SWEEP, 'dispatch-only');
const AXE = join(process.cwd(), 'node_modules', 'axe-core', 'axe.min.js');
for (const [w, h] of [[390, 844], [1440, 864]] as const) for (const theme of ['dark', 'light'] as const) test(`PC b ${w} ${theme}`, async ({ browser }) => {
  test.setTimeout(200_000);
  const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: h }, theme }); await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(12_000);
    if (w < 981) { await page.locator('[data-arena-part="verdict-row"] [data-verdict="confluence"]').first().click().catch(() => {}); await page.waitForTimeout(1200); }
    const card = page.getByTestId('pro-inline-card'); const present = await card.count();
    if (!present) { console.log(`[PCPROBE] b ${w} ${theme}: NO pro-inline-card on the page`); return; }
    await page.addScriptTag({ path: AXE });
    const r = await page.evaluate(async () => {
      const c = document.querySelector('[data-testid="pro-inline-card"]') as HTMLElement; const box = (e: Element) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
      const els = Array.from(c.querySelectorAll('a,button')).map((e) => ({ tag: e.tagName.toLowerCase(), text: (e.textContent ?? '').trim().slice(0, 24), size: box(e), href: (e as HTMLAnchorElement).getAttribute('href'), h: Math.round(e.getBoundingClientRect().height) }));
      const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: Array<{ id: string; impact: string; nodes: Array<{ target: unknown[]; any: Array<{ data: Record<string, unknown> }> }> }> }> } }).axe;
      const res = await ax.run(c, { runOnly: ['color-contrast'] }); return { els, contrast: res.violations.flatMap((v) => v.nodes.map((n) => ({ t: String(n.target.join(' ')).slice(0, 50), fg: n.any[0]?.data?.fgColor, bg: n.any[0]?.data?.bgColor, ratio: n.any[0]?.data?.contrastRatio }))), card: box(c) };
    });
    console.log(`[PCPROBE] b ${w} ${theme}: ${JSON.stringify(r)}`);
  } finally { await ctx.close().catch(() => {}); }
});
