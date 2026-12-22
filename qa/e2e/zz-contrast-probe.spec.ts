/* THROWAWAY probe for Dev: the axe node data (foreground, background, ratio) of the colour-contrast failures seen as the Pro fixture. Not for merge. */
import { test } from '@playwright/test';
import { join } from 'node:path';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.skip(!process.env.QA_SWEEP, 'dispatch-only');
const AXE = join(process.cwd(), 'node_modules', 'axe-core', 'axe.min.js');
for (const theme of ['light', 'dark'] as const) for (const path of ['/', '/arena', '/alerts']) test(`CP ${theme} ${path}`, async ({ browser }) => {
  test.setTimeout(200_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme }); await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, path); await page.waitForTimeout(9000); await page.addScriptTag({ path: AXE });
    const res = await page.evaluate(async () => { const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: Array<{ id: string; nodes: Array<{ target: unknown[]; html: string; any: Array<{ data: Record<string, unknown> }> }> }> }> } }).axe; const r = await ax.run(document, { runOnly: ['color-contrast'], resultTypes: ['violations'] }); return r.violations.flatMap((v) => v.nodes.map((n) => ({ target: String(n.target.join(' ')).slice(0, 90), html: n.html.replace(/\s+/g, ' ').slice(0, 110), data: n.any[0]?.data ?? null }))); });
    console.log(`[CPROBE] ${theme} ${path}: ${JSON.stringify(res)}`);
  } finally { await ctx.close().catch(() => {}); }
});
