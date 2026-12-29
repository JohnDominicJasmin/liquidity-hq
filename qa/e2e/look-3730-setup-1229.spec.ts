/* QA (29 Dec, PM's order for #3730): the set-up steps and the tour's last step in four languages at 390 and 1280, on the runner's build. The runner has no account with an unfinished set-up, so the read of the account's onboarding row is STOOD IN
 * (the browser is told: profile not complete, tour not seen; every write to that table is answered and not kept): the fixture account is only signed in, nothing is saved anywhere.
 *   S  the wizard, step by step: a picture of every step (the first is the profile step: "Your name is optional"; the style step shows "Still learning" / "Not sure yet"); the required answers are filled with the first choice to go on
 *   T  the tour on the dashboard, clicked through to its last step (its title is read from the live label table of the language: SPOTLIGHT_TOUR_STEP5_TITLE)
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
for (const lang of LANGS) for (const width of [390, 1280]) test(`S wizard ${lang} ${width}`, async ({ browser }) => {
  const ctx = await open(browser, lang, width); const page = await ctx.newPage();
  await stub(page, { user_id: 'stub', profile_complete: false, tour_seen: false, checklist_telegram: false, checklist_price_alert: false, checklist_grok: false, checklist_coins: false });
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, language: lang }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  try {
    await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(7000);
    const next = page.locator('.obw-btn-next').first(); expect(await next.count(), 'the set-up wizard did not open (the stubbed row was not used)').toBeGreaterThan(0);
    for (let step = 0; step < 7; step++) {
      await page.waitForTimeout(600); const t = ((await page.locator('.obw-card, .obw, [class*="obw"]').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 160); say(`${lang} ${width} step ${step + 1}: ${t}`);
      await test.info().attach(`look3730-wizard-${lang}-${width}-step${step + 1}`, { body: await page.screenshot(), contentType: 'image/png' });
      if (!(await next.isVisible().catch(() => false))) break;
      /* the required answers: the first choice of every group of options and of every list */
      for (const sel of await page.locator('.obw select').all()) { const v = await sel.evaluate((e) => { const o = Array.from((e as HTMLSelectElement).options).find((x) => x.value); return o?.value ?? ''; }); if (v) await sel.selectOption(v).catch(() => undefined); }
      for (const g of await page.locator('.obw [role="radiogroup"], .obw-options').all()) { const first = g.locator('button, [role="radio"], label').first(); if (await first.count()) await first.click().catch(() => undefined); }
      const label = (await next.innerText().catch(() => '')).trim(); if (!(await next.isEnabled().catch(() => false))) { for (const b of await page.locator('.obw button:not(.obw-btn)').all().then((x) => x.slice(0, 6))) { await b.click().catch(() => undefined); if (await next.isEnabled().catch(() => false)) break; } }
      if (!(await next.isEnabled().catch(() => false))) { say(`${lang} ${width} step ${step + 1}: the button "${label}" stays off after the first choices`); break; }
      await next.click().catch(() => undefined);
    }
  } finally { await ctx.close().catch(() => undefined); }
});
for (const lang of LANGS) for (const width of [390, 1280]) test(`T tour last step ${lang} ${width}`, async ({ browser }) => {
  const ctx = await open(browser, lang, width); const page = await ctx.newPage();
  await stub(page, { user_id: 'stub', profile_complete: true, tour_seen: false, checklist_telegram: false, checklist_price_alert: false, checklist_grok: false, checklist_coins: false });
  const labels = (await (await ctx.request.get(`/api/labels?locale=${lang}`)).json().catch(() => ({}))) as Record<string, unknown>; const table = (labels.labels && typeof labels.labels === 'object' ? labels.labels : labels) as Record<string, string>;
  const want = table.SPOTLIGHT_TOUR_STEP5_TITLE ?? ''; say(`${lang}: the last step's title in the label table: "${want}"`);
  try {
    await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000);
    for (let i = 0; i < 9; i++) {
      await test.info().attach(`look3730-tour-${lang}-${width}-step${i + 1}`, { body: await page.screenshot(), contentType: 'image/png' });
      const body = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); if (want && body.includes(want)) { say(`${lang} ${width}: the last step is on screen at click ${i}`); break; }
      const nxt = page.locator('[class*="tour"] button, [role="dialog"] button').filter({ hasText: /./ }).last(); if (!(await nxt.count())) break; await nxt.click().catch(() => undefined); await page.waitForTimeout(900);
    }
  } finally { await ctx.close().catch(() => undefined); }
});
