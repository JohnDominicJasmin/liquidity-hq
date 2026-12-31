import { test, expect } from '@playwright/test';

/* THE LANDING'S TRIAL LINE UNDER THE PRICES (QA, 1 Jan, #3779): signed out, / and /ko /zh /ru /ar at 390 and 1440, dark. Pictures named owner-n7-landing-trial-LANG-WIDTH-TAG. TAG below. Checked on the AFTER build only: the line (testid landing-new-account-trial) is on the page exactly once, not empty, not cut. */
const TAG = 'before' as string;
const AFTER = TAG === 'after';
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[LAND] ${TAG}: ${s}`);
const PATHS: Record<string, string> = { en: '/', ko: '/ko', zh: '/zh', ru: '/ru', ar: '/ar' };
for (const lang of ['en', 'ko', 'zh', 'ru', 'ar']) for (const w of lang === 'en' ? [390, 1440] : [390]) test(`landing trial line ${lang} ${w}`, async ({ browser }, ti) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: 'dark', locale: lang === 'ar' ? 'ar' : lang === 'ko' ? 'ko-KR' : lang === 'zh' ? 'zh-CN' : lang === 'ru' ? 'ru-RU' : 'en-US', timezoneId: 'UTC', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, lang);
  try {
    const page = await ctx.newPage(); await page.goto(PATHS[lang], { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000);
    const n = await page.getByTestId('landing-new-account-trial').count(); const m = n ? await page.getByTestId('landing-new-account-trial').first().evaluate((e) => ({ text: (e as HTMLElement).innerText, cut: e.scrollHeight > e.clientHeight + 1, right: Math.round(e.getBoundingClientRect().right), docW: document.documentElement.scrollWidth })) : null; say(`${lang} ${w}: line count ${n}; ${JSON.stringify(m)}`);
    if (AFTER) { expect(n, 'the trial line is not on the landing exactly once').toBe(1); expect(m?.text.trim().length ?? 0, 'the trial line is empty').toBeGreaterThan(5); expect(m?.cut, 'the trial line is cut').toBe(false); expect(m!.docW, 'sideways scroll').toBeLessThanOrEqual(w + 1); }
    if (n) await page.getByTestId('landing-new-account-trial').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(900);
    await ti.attach(`owner-n7-landing-trial-${lang}-${w}-${TAG}`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});
