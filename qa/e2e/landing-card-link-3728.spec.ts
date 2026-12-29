/* QA: #3728 (PM, 29 Dec): the home page Telegram card leads to /alerts, not /settings, at both sizes, in all four languages; the six feature cards lead to /arena, /alerts, /briefing, /news, /liq, /hours in that order; no card leads to /settings. Signed out, reads only. */
import { test, expect } from '@playwright/test';
const PAGES: Record<string, string> = { en: '/', ko: '/ko', zh: '/zh', ru: '/ru' };
test.describe.configure({ retries: 0, timeout: 120_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
for (const width of [390, 1280]) for (const lang of Object.keys(PAGES)) test(`telegram card link ${lang} ${width}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: 'dark', ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  const page = await ctx.newPage();
  try {
    await page.goto(PAGES[lang], { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(3000);
    const cards = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.lpt-feature-card, .lp-feature-card')).filter((e) => e.getBoundingClientRect().width > 0).map((e) => { const a = (e.tagName === 'A' ? e : e.closest('a') ?? e.querySelector('a')) as HTMLAnchorElement | null; return { href: a?.getAttribute('href') ?? '', text: (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50) }; }));
    console.log(`[CARDLINK] ${lang} ${width}: ${JSON.stringify(cards)}`);
    expect(cards.map((c) => c.href), 'the six feature cards lead to these places, in this order').toEqual(['/arena', '/alerts', '/briefing', '/news', '/liq', '/hours']);
    expect(cards.some((c) => /settings/.test(c.href)), 'a feature card still leads to /settings').toBe(false);
    expect(/Telegram|텔레그램/.test(cards[1]?.text ?? ''), `the second card is the Telegram card: ${cards[1]?.text}`).toBe(true);
    const rect = await page.evaluate(() => { const a = document.querySelector<HTMLElement>('a[href="/alerts"].lpt-feature-card, a[href="/alerts"].lp-feature-card'); a?.scrollIntoView({ block: 'center' }); const r = a?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; });
    expect(rect, 'the Telegram card has a box').not.toBeNull();
    await test.info().attach(`cardlink-${lang}-${width}`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});
