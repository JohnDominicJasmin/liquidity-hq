/* Send Magic Link, email empty (disabled): computed colours and contrast, 4 views, on the build of the ref. Prints [M] lines. */
import { test } from '@playwright/test';
const SIDE: string = 'staging';
test.describe.configure({ timeout: 300_000, retries: 0 });
const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
const lum = (r: number, g: number, b: number) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
for (const [width, theme] of [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']] as const) {
  test(`magic ${width} ${theme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: theme, serviceWorkers: 'block' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
    await ctx.route(/posthog|sentry|\/ingest|\/monitoring/, (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto('/login', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
    const btn = page.locator('body button:visible').filter({ hasText: /magic link/i }).first();
    const m = await btn.evaluate((e) => { const cs = getComputedStyle(e as HTMLElement); const card = getComputedStyle(document.body); return { cls: (e as HTMLElement).className, disabled: (e as HTMLButtonElement).disabled, color: cs.color, bg: cs.backgroundColor, opacity: cs.opacity, page: card.backgroundColor }; });
    const fg = parse(m.color), bg = parse(m.bg), pg = parse(m.page); const o = parseFloat(m.opacity);
    const mix = (a: number[], b: number[]) => a.slice(0, 3).map((v, i) => v * o + b[i] * (1 - o));
    const f = mix(fg, pg), bk = mix(bg, pg); const l1 = lum(f[0], f[1], f[2]), l2 = lum(bk[0], bk[1], bk[2]);
    console.log(`[M] ${SIDE} ${width} ${theme}: class "${m.cls}" disabled ${m.disabled}; color ${m.color}; background ${m.bg}; opacity ${m.opacity}; page ${m.page}; contrast as drawn ${((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)}`);
    await page.screenshot({ path: `qa/.shots/m-${SIDE}-${width}-${theme}.png` });
    await ctx.close();
  });
}
