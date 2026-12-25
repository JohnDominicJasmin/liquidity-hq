/* QA: THE RENEWAL SENTENCE BEFORE THE PAY FORM AND ONE REFUND WORDING (PR #3567; app/(main)/upgrade/page.tsx, lib/labelDefaults.en.json, two held label migrations). Signed in as the FREE fixture (B), English, /upgrade.
 * Expected strings are the ones written in the PR text ("What changed on the Upgrade page", "How to test (QA)"), copied here, never read back from the page or the label file:
 *   renewal sentence, before the pay form, in the normal text colour, with the chosen plan's price and period:
 *     every 2 weeks  "Renews at $20 every 2 weeks until you cancel in Settings. You keep Pro until the paid time ends."
 *     monthly        "Renews at $49 every month until you cancel in Settings. You keep Pro until the paid time ends."
 *     yearly         "Renews at $490 every year until you cancel in Settings. You keep Pro until the paid time ends."
 *   the line under the email:  "You'll pay as {email}: Pro unlocks automatically, and Whop uses this email for receipts."   (no cancel sentence)
 *   the note under the form:   "Your subscription starts once your payment is recorded and runs for the period you chose. The Refund Policy covers cancellation, billing errors and the EU right of withdrawal."
 *                              (never "Payments are final")
 *   the checkout notes:  "Part-used billing periods aren't generally refunded. See our Refund Policy."  and  "You'll finish paying on Whop. Part-used billing periods aren't generally refunded - see our Refund Policy."
 *                              (never "All sales are final" anywhere on the page); which of the two is on screen depends on whether Whop's embedded form loads, so the ones that are present are checked.
 * NO PAYMENT IS SUBMITTED: plan buttons are clicked (they open the panel and nothing else), the pay form is never touched.
 *
 * CASES (3 widths 390 / 768 / 1280 x 2 themes = 6 tests, plus 2 Russian, plus 2 for Settings):
 *   R1 each offered plan (monthly, yearly, and every 2 weeks where this build offers it): the renewal sentence is EXACTLY the string above, and its price is the one on that plan's button;
 *   R2 the three sentences are different from each other (they change when the plan changes);
 *   R3 the sentence sits before the pay form (its bottom is above the top of the embedded form, the Pay button or the first checkout note) and is drawn in the page's normal text colour (the panel title's colour, not the grey of the notes);
 *   R4 the Whop email line equals the string above (the address shown as {email}) and has no "cancel";
 *   R5 the note under the form carries the new refund wording, and "Payments are final" is nowhere on the page;
 *   R6 the checkout note(s) present say "Part-used billing periods aren't generally refunded" in the PR's wording, at least one is present, and "All sales are final" is nowhere on the page;
 *   R7 nothing overflows sideways: document scrollWidth <= innerWidth (all widths; 390 is the one the PR names);
 *   RU1 (2 tests, dark and light, 390) the Russian renewal sentence per plan and the Russian email line (the PR's migration words), page really in ru, nothing sideways;
 *   S1 (2 tests, dark and light, 1280) Settings still shows the "Cancel subscription" button for a Whop subscriber (the subscription read is answered by a fixture, since fixture B is Free).
 * Prints `[RENEW3567] <w>x<h> <theme> <plan>: {...}` with every text found.
 *
 * PLANTED DEFECT (what turns what red), named from the PR diff:
 *   take the new `<p data-testid="checkout-method-renewal-note">` out of app/(main)/upgrade/page.tsx (or run on dev, which does not have it): R1, R2 and R3 go red (no sentence);
 *   put "You can cancel any time in Settings." back on UPGRADE_WHOP_EMAIL_SENTENCE: R4 goes red;
 *   put "Payments are final - the Refund Policy covers cancellation and the EU right of withdrawal." back on UPGRADE_PURCHASE_TERMS_NOTE: R5 goes red;
 *   put "All sales are final." back on UPGRADE_WHOP_FINAL_NOTE / UPGRADE_WHOP_CHECKOUT_NOTE (the PR says production still holds it): R6 goes red.
 *   On dev the code default for the two checkout notes already carries the new words, so R6 is red there only where the label row in the database still has the old ones; R1-R5 are red on dev. S1 is a control (green on both).
 * RUN (the lead dispatches it on the PR head and on dev, desktop project):
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=upgrade-renewal-refund-3567 -f project=desktop */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { answerAccountLanguage } from './_shippedLabels';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

const THEMES = ['dark', 'light'] as const;
const VPS: Array<[number, number]> = [[390, 844], [768, 1024], [1280, 900]];
const say = (s: string) => console.log(s);

const SUFFIX = ' until you cancel in Settings. You keep Pro until the paid time ends.';
const PLANS: Array<{ id: 'fortnightly' | 'monthly' | 'annual'; price: string; sentence: string }> = [
  { id: 'fortnightly', price: '$20', sentence: 'Renews at $20 every 2 weeks' + SUFFIX },
  { id: 'monthly', price: '$49', sentence: 'Renews at $49 every month' + SUFFIX },
  { id: 'annual', price: '$490', sentence: 'Renews at $490 every year' + SUFFIX },
];
const EMAIL_LINE = "You'll pay as {email}: Pro unlocks automatically, and Whop uses this email for receipts.";
const TERMS_NEW = "Your subscription starts once your payment is recorded and runs for the period you chose. The Refund Policy covers cancellation, billing errors and the EU right of withdrawal.";
const FINAL_NOTE = "Part-used billing periods aren't generally refunded. See our Refund Policy.";
const CHECKOUT_NOTE = "You'll finish paying on Whop. Part-used billing periods aren't generally refunded - see our Refund Policy.";
const PART_USED = "Part-used billing periods aren't generally refunded";

const norm = (s: string | null | undefined) => (s ?? '').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const text = async (page: Page, testid: string) => (await page.getByTestId(testid).count()) ? norm(await page.getByTestId(testid).first().innerText()) : null;

async function pickPlan(page: Page, id: string) {
  const cta = page.getByTestId(`checkout-cta-${id}`).first();
  await cta.scrollIntoViewIfNeeded().catch(() => {});
  await cta.click({ timeout: 15_000 });
  await expect(page.getByTestId('checkout-method-panel'), `the checkout panel did not switch to ${id}`).toHaveAttribute('data-plan', id, { timeout: 15_000 });
  await page.waitForTimeout(1500);
}

for (const theme of THEMES) for (const [w, h] of VPS) {
  test(`${w}x${h} ${theme}: renewal sentence per plan, email line, refund wording, no overflow`, async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: h }, theme, context: w <= 430 ? { hasTouch: true, isMobile: true } : {} });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage();
    try {
      await gotoSignedIn(page, '/upgrade');
      const reveal = page.getByTestId('upgrade-reveal-plans');
      await expect(reveal, 'no "Get Pro" button: the fixture B account is not Free, or checkout is not configured on this build').toBeEnabled({ timeout: 60_000 });
      await reveal.click();
      await expect(page.locator('#billing-choices')).toBeVisible({ timeout: 15_000 });
      const offered: typeof PLANS = [];
      for (const p of PLANS) if (await page.getByTestId(`checkout-cta-${p.id}`).count()) offered.push(p);
      const missing = PLANS.filter((p) => !offered.includes(p)).map((p) => p.id);
      expect(offered.some((p) => p.id === 'monthly') && offered.some((p) => p.id === 'annual'), `the monthly and yearly buttons must both be offered on this build (found: ${offered.map((p) => p.id).join(', ') || 'none'})`).toBe(true);
      if (missing.length) test.info().annotations.push({ type: 'not-offered-on-this-build', description: `${missing.join(', ')}: its sentence could NOT be checked here` });
      const seen: Record<string, string | null> = {};
      for (const p of offered) {
        await pickPlan(page, p.id);
        const panel = page.getByTestId('checkout-method-panel');
        const renewal = await text(page, 'checkout-method-renewal-note');
        seen[p.id] = renewal;
        // the pieces of the panel, read from the page
        const emailEl = page.locator('p[data-testid="checkout-method-whop-email-note"][data-prefilled="1"]');
        const emailRaw = (await emailEl.count()) ? norm(await emailEl.first().innerText()) : null;
        const addr = (await page.getByTestId('checkout-method-whop-email-line').count()) ? norm(await page.getByTestId('checkout-method-whop-email-line').first().innerText()) : '';
        const emailLine = emailRaw && addr ? emailRaw.split(addr).join('{email}') : emailRaw;   // the address is never printed
        const terms = norm(await page.locator('p', { hasText: 'Your subscription starts once' }).first().innerText().catch(() => ''));
        const finalNote = await text(page, 'checkout-method-whop-final-note');
        const checkoutNote = await text(page, 'checkout-method-whop-checkout-note');
        const body = norm(await page.locator('body').innerText());
        const ctaText = norm(await page.getByTestId(`checkout-cta-${p.id}`).first().innerText());
        const geom = await page.evaluate(() => {
          const q = (s: string) => document.querySelector(s) as HTMLElement | null;
          const renewal = q('[data-testid="checkout-method-renewal-note"]');
          const title = q('#checkout-method-title');
          const form = q('[data-testid="checkout-method-panel"] iframe') ?? q('[data-testid="checkout-method-whop"]') ?? q('[data-testid="checkout-method-whop-final-note"]') ?? q('[data-testid="checkout-method-whop-checkout-note"]');
          const finalEl = q('[data-testid="checkout-method-whop-final-note"]') ?? q('[data-testid="checkout-method-whop-checkout-note"]');
          return {
            renewalBottom: renewal ? renewal.getBoundingClientRect().bottom : null, formTop: form ? form.getBoundingClientRect().top : null,
            renewalColor: renewal ? getComputedStyle(renewal).color : null, titleColor: title ? getComputedStyle(title).color : null, noteColor: finalEl ? getComputedStyle(finalEl).color : null,
            scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
          };
        });
        say(`[RENEW3567] ${w}x${h} ${theme} ${p.id}: ${JSON.stringify({ renewal, emailLine, terms, finalNote, checkoutNote, ctaText, geom })}`);

        // R1 the exact sentence, and its price is the one on the plan's own button
        expect(renewal, `R1 (${p.id}): no renewal sentence before the pay form`).not.toBeNull();
        expect(renewal, `R1 (${p.id}): the sentence is not the PR's`).toBe(p.sentence);
        expect(ctaText, `R1 (${p.id}): the plan's button does not show ${p.price}`).toContain(p.price);
        // R3 before the pay form, in the normal text colour
        expect(geom.renewalBottom, 'R3: sentence has no box').not.toBeNull();
        expect(geom.formTop, 'R3: found nothing that is the pay form').not.toBeNull();
        expect(geom.renewalBottom!, `R3 (${p.id}): the sentence (bottom ${geom.renewalBottom}) is not above the pay form (top ${geom.formTop})`).toBeLessThanOrEqual(geom.formTop! + 1);
        expect(geom.renewalColor, `R3 (${p.id}): the sentence is not in the normal text colour (title ${geom.titleColor}, sentence ${geom.renewalColor})`).toBe(geom.titleColor);
        expect(geom.renewalColor, `R3 (${p.id}): the sentence has the grey of the notes (${geom.noteColor})`).not.toBe(geom.noteColor);
        // R4 the email line
        expect(emailLine, `R4 (${p.id}): the Whop email line is not on screen`).not.toBeNull();
        expect(emailLine, `R4 (${p.id}): the email line is not the PR's`).toBe(EMAIL_LINE);
        expect(/cancel/i.test(emailLine ?? ''), `R4 (${p.id}): the email line still has a cancel sentence`).toBe(false);
        // R5 the note under the form
        expect(terms, `R5 (${p.id}): the note under the form is not the PR's new wording`).toContain(TERMS_NEW);
        expect(body.toLowerCase(), `R5 (${p.id}): "Payments are final" is on the page`).not.toContain('payments are final');
        // R6 the checkout notes
        expect(finalNote !== null || checkoutNote !== null, `R6 (${p.id}): neither checkout note is on screen`).toBe(true);
        if (finalNote !== null) expect(finalNote, `R6 (${p.id}): the note near the pay button is not the PR's`).toBe(FINAL_NOTE);
        if (checkoutNote !== null) expect(checkoutNote, `R6 (${p.id}): the hosted-link note is not the PR's`).toBe(CHECKOUT_NOTE);
        expect(body, `R6 (${p.id}): "${PART_USED}" is not on the page`).toContain(PART_USED);
        expect(body.toLowerCase(), `R6 (${p.id}): "All sales are final" is on the page`).not.toContain('all sales are final');
        // R7 sideways scroll
        expect(geom.scrollWidth, `R7 (${p.id}): the page scrolls sideways (${geom.scrollWidth} > ${geom.innerWidth})`).toBeLessThanOrEqual(geom.innerWidth);
        await panel.waitFor({ state: 'visible' });
      }
      // R2 the sentences differ from plan to plan
      const sentences = offered.map((p) => seen[p.id]);
      expect(new Set(sentences).size, `R2: the sentence did not change when the plan changed (${JSON.stringify(sentences)})`).toBe(offered.length);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* RU1 (2 tests, dark and light, 390x844): the PR says all four sentences exist in Korean, Chinese, Russian and Arabic; Russian is the one that runs here. The words are the Russian rows of the PR's own migration 20261224e (copied here), not read from the page.
 * The page must really be in Russian (a signed-in account's saved language wins over localStorage, so the page's own settings read is answered with ru: nothing is written) and the renewal sentence per plan, and the email line, must be those words, with nothing sideways. */
const RU_TAIL = ', пока вы не отмените подписку в настройках. Pro сохраняется до конца оплаченного срока.';
const RU_PLANS: Array<{ id: 'fortnightly' | 'monthly' | 'annual'; price: string; sentence: string }> = [
  { id: 'fortnightly', price: '$20', sentence: 'Продлевается за $20 каждые 2 недели' + RU_TAIL },
  { id: 'monthly', price: '$49', sentence: 'Продлевается за $49 каждый месяц' + RU_TAIL },
  { id: 'annual', price: '$490', sentence: 'Продлевается за $490 каждый год' + RU_TAIL },
];
const RU_EMAIL_LINE = 'Вы платите как {email}: Pro включится автоматически, а Whop использует этот адрес для чеков.';
for (const theme of THEMES) {
  test(`RU1 390x844 ${theme}: the renewal sentence per plan and the email line are the migration's Russian words, nothing sideways`, async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await signedInContext(browser, 'b', { viewport: { width: 390, height: 844 }, theme, context: { hasTouch: true, isMobile: true } });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage();
    try {
      await answerAccountLanguage(page, 'ru');
      await gotoSignedIn(page, '/upgrade');
      const reveal = page.getByTestId('upgrade-reveal-plans');
      await expect(reveal, 'no "Get Pro" button: the fixture B account is not Free, or checkout is not configured on this build').toBeEnabled({ timeout: 60_000 });
      await reveal.click();
      await expect(page.locator('#billing-choices')).toBeVisible({ timeout: 15_000 });
      const stored = await page.evaluate(() => { try { return localStorage.getItem('lhq_lang_v1'); } catch { return null; } });
      expect(stored, 'RU1: the page is not in Russian (stored language ' + stored + ')').toBe('ru');
      const offered: typeof RU_PLANS = [];
      for (const p of RU_PLANS) if (await page.getByTestId(`checkout-cta-${p.id}`).count()) offered.push(p);
      expect(offered.some((p) => p.id === 'monthly') && offered.some((p) => p.id === 'annual'), 'RU1: the monthly and yearly buttons must both be offered').toBe(true);
      const seen: Array<string | null> = [];
      for (const p of offered) {
        await pickPlan(page, p.id);
        const renewal = await text(page, 'checkout-method-renewal-note');
        seen.push(renewal);
        const emailEl = page.locator('p[data-testid="checkout-method-whop-email-note"][data-prefilled="1"]');
        const emailRaw = (await emailEl.count()) ? norm(await emailEl.first().innerText()) : null;
        const addr = (await page.getByTestId('checkout-method-whop-email-line').count()) ? norm(await page.getByTestId('checkout-method-whop-email-line').first().innerText()) : '';
        const emailLine = emailRaw && addr ? emailRaw.split(addr).join('{email}') : emailRaw;
        const geom = await page.evaluate(() => { const r = document.querySelector('[data-testid="checkout-method-renewal-note"]') as HTMLElement | null; const b = r?.getBoundingClientRect(); return { right: b ? b.right : null, left: b ? b.left : null, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }; });
        say(`[RENEW3567] ru 390x844 ${theme} ${p.id}: ${JSON.stringify({ renewal, emailLine, geom })}`);
        expect(renewal, `RU1 (${p.id}): the Russian renewal sentence is not the migration's`).toBe(p.sentence);
        expect(emailLine, `RU1 (${p.id}): the Russian email line is not the migration's`).toBe(RU_EMAIL_LINE);
        expect(geom.scrollWidth, `RU1 (${p.id}): the page scrolls sideways (${geom.scrollWidth} > ${geom.innerWidth})`).toBeLessThanOrEqual(geom.innerWidth);
        expect(geom.right ?? 0, `RU1 (${p.id}): the sentence runs past the window`).toBeLessThanOrEqual(geom.innerWidth);
      }
      expect(new Set(seen).size, 'RU1: the sentence did not change when the plan changed').toBe(offered.length);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const theme of THEMES) {
  test(`S1 1280x900 ${theme}: Settings still shows the Cancel subscription button for a Whop subscriber`, async ({ browser }) => {
    test.setTimeout(180_000);
    const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 }, theme });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage();
    try {
      // fixture B is Free, so the subscription read is answered by hand with the shape the Settings panel reads for a renewing Whop subscriber (a read; nothing is sent)
      await page.route('**/api/subscription', (r) => r.request().method() === 'GET'
        ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'pro', lsStatus: null, currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000).toISOString(), hasSubscription: false, canCancel: true, canResume: false, provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null, plan: 'monthly', testMode: false, paymentFailed: false }) })
        : r.continue());
      await gotoSignedIn(page, '/settings');
      const btn = page.getByRole('button', { name: /^cancel subscription$/i });
      await expect(btn.first(), 'S1: the Cancel subscription button is not on the Settings page').toBeVisible({ timeout: 60_000 });
      say(`[RENEW3567] settings ${theme}: ${JSON.stringify({ cancelButton: norm(await btn.first().innerText()) })}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
