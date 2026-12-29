/* QA (29 Dec, PM's order for #3730): the set-up steps and the tour's last step in four languages at 390 and 1280, on the runner's build. The runner has no account with an unfinished set-up, so the read of the account's onboarding row is STOOD IN
 * (the browser is told: profile not complete, tour not seen; every write to that table is answered and not kept): the fixture account is only signed in, nothing is saved anywhere.
 *   S  the wizard, step by step: a picture of every step (the first is the profile step: "Your name is optional"; the style step shows "Still learning" / "Not sure yet"); the required answers are filled with the first choice to go on
 *   T  right after the last wizard step (the button that launches the dashboard) the tour starts: clicked through to its last step, a picture of every step (the last step's title is read from the label table of the language)
 * Pictures are attached for every step. */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { signedInContext, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
const say = (s: string) => console.log(`[LOOK3730] ${s}`);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const LANGS = ['en', 'ko', 'zh', 'ru'] as const;
async function stub(page: Page, row: Record<string, unknown>) {
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_onboarding/, async (route) => {
    const req = route.request();
    if (req.method() !== 'GET') return route.fulfill({ status: req.method() === 'POST' ? 201 : 204, body: '' });
    const single = /vnd\.pgrst\.object/.test(req.headers()['accept'] ?? '');
    return route.fulfill({ status: 200, contentType: single ? 'application/vnd.pgrst.object+json' : 'application/json', body: JSON.stringify(single ? row : [row]) });
  });
  await page.route(/\/api\/settings(\?|$)/, async (route) => { if (route.request().method() === 'GET') return route.fallback(); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: [], rejected: [], settings: null }) }); });
}
async function open(browser: Browser, lang: string, width: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark', context: width < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  return ctx;
}
for (const lang of LANGS) for (const width of [390, 1280]) test(`S+T wizard and tour ${lang} ${width}`, async ({ browser }) => {
  const ctx = await open(browser, lang, width); const page = await ctx.newPage();
  await stub(page, { user_id: 'stub', profile_complete: false, tour_seen: false, checklist_telegram: false, checklist_price_alert: false, checklist_grok: false, checklist_coins: false });
  /* the account's own saved settings decide the language: the read is patched (nothing is written) */
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, language: lang }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  const labels = (await (await ctx.request.get(`/api/labels?locale=${lang}`)).json().catch(() => ({}))) as Record<string, unknown>; const table = (labels.labels && typeof labels.labels === 'object' ? labels.labels : labels) as Record<string, string>;
  const want = table.SPOTLIGHT_TOUR_STEP5_TITLE ?? ''; say(`${lang}: the tour's last step title in the label table: "${want}"`);
  try {
    await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000);
    const next = page.locator('.obw-btn-next').first(); expect(await next.count(), 'the set-up wizard did not open (the stubbed row was not used)').toBeGreaterThan(0);
    for (let step = 1; step <= 2; step++) {
      await page.waitForTimeout(500);
      const t = ((await page.locator('[class*="obw"]').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 200); say(`${lang} ${width} wizard step ${step}: ${t}`);
      if (lang !== 'en') expect(t, `the wizard shows ${lang}, not English: ${t.slice(0, 60)}`).not.toMatch(/Step \d of \d|Set up your profile|How do you mainly trade/);
      await test.info().attach(`look3730-wizard-${lang}-${width}-step${step}`, { body: await page.screenshot(), contentType: 'image/png' });
      /* the required answers: the first account range (step 1) and the first style row (step 2) */
      const range = page.locator('button').filter({ hasText: /^\$1k/ }).first(); if (await range.count()) await range.click().catch(() => undefined);
      const row = page.locator('.obw-row, button[class*="obw-row"]').first(); if (await row.count()) await row.click().catch(() => undefined);
      await page.waitForTimeout(300);
      if (!(await next.isEnabled().catch(() => false))) { say(`${lang} ${width} step ${step}: the button stays off after the first choices`); break; }
      await next.click().catch(() => undefined); await page.waitForTimeout(1200);
      if (!(await page.locator('.obw-btn-next').count())) { say(`${lang} ${width}: the wizard closed after step ${step}`); break; }
      if (step >= 2) break;
    }
    await page.waitForTimeout(2500);
    for (let i = 1; i <= 8; i++) {
      const tour = page.locator('div[style*="backdrop-filter"]').first(); if (!(await tour.count())) { say(`${lang} ${width}: no tour on screen at look ${i}`); break; }
      await test.info().attach(`look3730-tour-${lang}-${width}-step${i}`, { body: await page.screenshot(), contentType: 'image/png' });
      const txt = ((await tour.innerText().catch(() => '')) || '').replace(/\s+/g, ' '); say(`${lang} ${width} tour ${i}: ${txt.slice(0, 160)}`);
      if (want && txt.includes(want)) { say(`${lang} ${width}: the last step is on screen at look ${i}`); break; }
      await tour.locator('button').last().click().catch(() => undefined); await page.waitForTimeout(900);
    }
  } finally { await ctx.close().catch(() => undefined); }
});
