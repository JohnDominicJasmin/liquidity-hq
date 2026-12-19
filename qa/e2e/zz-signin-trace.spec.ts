/* THROWAWAY (QA, #2962 / bug 1): where does a signed-out visitor who picked a plan on /upgrade lose ?next=/upgrade?plan=X on the way back?
 * Runs on a runner build against the runner's own database with email confirmations ON and the mail captured (Mailpit). Nothing hosted, nothing real.
 * Each leg records every main-frame URL (history changes included) until it settles, and says where it ended. No secret is printed: the fixture password is never logged,
 * the new account's password is generated here. Emails are example.test. */
import { test, type Page, type Browser, type BrowserContext } from '@playwright/test';
import { signedInContext } from './_auth';

const BASE = 'http://localhost:3100';
const MAIL = process.env.QA_MAILPIT || 'http://127.0.0.1:54324';
const VIEWPORTS: Array<[string, { width: number; height: number }, boolean]> = [['desktop', { width: 1280, height: 900 }, false], ['phone', { width: 390, height: 844 }, true]];
const say = (s: string) => console.log(`[TRACE] ${s}`);
const short = (u: string) => u.replace(BASE, '').replace(/#access_token=[^&]+/, '#access_token=<hidden>').replace(/(refresh_token|token|code)=[^&]+/g, '$1=<hidden>').slice(0, 200);

function watch(page: Page) {
  const hops: string[] = [];
  const add = (u: string) => { const s = short(u); if (hops[hops.length - 1] !== s) hops.push(s); };
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) add(f.url()); });
  return { hops, poll: async (ms: number) => { const end = Date.now() + ms; while (Date.now() < end) { add(page.url()); await page.waitForTimeout(250); } } };
}

async function newCtx(browser: Browser, vp: { width: number; height: number }, touch: boolean): Promise<BrowserContext> {
  return browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, baseURL: BASE });
}

/* /upgrade signed out -> reveal the plans -> pick annual. Returns once the browser is on /login. */
async function pickAnnualSignedOut(page: Page) {
  await page.goto(`${BASE}/upgrade`, { waitUntil: 'load' });
  const reveal = page.getByTestId('upgrade-reveal-plans');
  await reveal.waitFor({ state: 'visible', timeout: 60_000 });
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="upgrade-reveal-plans"]') as HTMLButtonElement | null; return !!b && !b.disabled; }, null, { timeout: 60_000 });
  await reveal.click();
  await page.getByTestId('checkout-cta-annual').click();
  await page.waitForURL(/\/login/, { timeout: 30_000 });
}

async function describePage(page: Page, label: string) {
  const h1 = (await page.locator('h1').first().innerText({ timeout: 3000 }).catch(() => '(no h1)')).slice(0, 80);
  const embed = await page.getByTestId('whop-checkout-embed').count();
  const planAttr = embed ? await page.getByTestId('whop-checkout-embed').first().getAttribute('data-plan-id', { timeout: 1500 }) : null;
  const panel = await page.locator('[data-plan]').first().getAttribute('data-plan', { timeout: 1500 }).catch(() => null);
  const panelN = await page.getByTestId('checkout-method-panel').count();
  const banner = await page.getByTestId('upgrade-purchase-banner').first().getAttribute('data-state', { timeout: 1500 }).catch(() => null);
  const reveal = await page.getByTestId('upgrade-reveal-plans').count();
  const choices = await page.locator('#billing-choices').count();
  say(`${label}: url=${short(page.url())} h1="${h1}" checkout-embed=${embed ? 'open plan=' + planAttr : 'none'} method-panel=${panelN} (data-plan=${panel}) reveal-button=${reveal} plan-buttons-open=${choices} banner=${banner}`);
}

async function mailFor(to: string, tries = 40): Promise<string | null> {
  for (let i = 0; i < tries; i++) {
    try {
      const list = (await (await fetch(`${MAIL}/api/v1/messages`)).json()) as { messages?: Array<{ ID: string; To: Array<{ Address: string }>; Subject: string }> };
      const hit = list.messages?.find((m) => m.To.some((t) => t.Address.toLowerCase() === to.toLowerCase()));
      if (hit) {
        const msg = (await (await fetch(`${MAIL}/api/v1/message/${hit.ID}`)).json()) as { HTML?: string; Text?: string };
        const body = `${msg.HTML ?? ''}\n${msg.Text ?? ''}`.replace(/&amp;/g, '&');
        const m = body.match(/https?:\/\/[^\s"'<>]*\/auth\/v1\/verify[^\s"'<>]*/);
        if (m) return m[0];
      }
    } catch { /* mail not up yet */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

const passwordTab = (page: Page) => page.locator('.login-pw-tab').first();
const signupTab = (page: Page) => page.locator('.login-pw-tab').nth(1);
async function openPasswordForm(page: Page) {
  const link = page.getByRole('button', { name: /use password instead/i });
  if (await link.count()) await link.first().click();
  await page.locator('#pw-email').waitFor({ state: 'visible', timeout: 30_000 });
}

for (const [vname, vp, touch] of VIEWPORTS) {
  test.describe(`sign-in trace on ${vname}`, () => {
    test.describe.configure({ timeout: 150_000, retries: 0 });

    test(`${vname} L0: CONTROL, already signed in, open /upgrade?plan=annual directly`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'b', { viewport: vp }); const page = await ctx.newPage(); const w = watch(page);
      try {
        await page.goto(`${BASE}/upgrade?plan=annual`, { waitUntil: 'load', timeout: 60_000 }); await w.poll(20_000);
        say(`${vname} L0 hops: ${w.hops.join('  ->  ')}`); await describePage(page, `${vname} L0 END +20s`);
      } finally { await ctx.close(); }
    });

    test(`${vname} L1: existing account, password sign-in`, async ({ browser }) => {
      const ctx = await newCtx(browser, vp, touch); const page = await ctx.newPage(); const w = watch(page);
      try {
        await pickAnnualSignedOut(page); say(`${vname} L1 after the pick: ${short(page.url())}`);
        await openPasswordForm(page); await passwordTab(page).click();
        await page.locator('#pw-email').fill(process.env.E2E_USER_B_EMAIL ?? '');
        await page.locator('input[autocomplete="current-password"]').fill(process.env.E2E_USER_B_PASSWORD ?? '');
        await page.getByRole('button', { name: /^sign in$/i }).last().click();
        await w.poll(12_000);
        say(`${vname} L1 hops: ${w.hops.join('  ->  ')}`);
        await describePage(page, `${vname} L1 +12s`);
        await w.poll(20_000); await describePage(page, `${vname} L1 END +32s`);
      } finally { await ctx.close(); }
    });

    test(`${vname} L2: new account, password sign-up with the confirmation email`, async ({ browser }) => {
      const ctx = await newCtx(browser, vp, touch); const page = await ctx.newPage(); const w = watch(page);
      const email = `trace-${vname}-${Date.now()}@example.test`;
      try {
        await pickAnnualSignedOut(page); say(`${vname} L2 after the pick: ${short(page.url())}`);
        await openPasswordForm(page); await signupTab(page).click();
        await page.locator('#pw-email').fill(email);
        await page.getByRole('button', { name: /^create account$/i }).last().click();
        await page.waitForTimeout(2500); await describePage(page, `${vname} L2 after the sign-up form`);
        const link = await mailFor(email);
        say(`${vname} L2 confirmation mail: ${link ? 'found, redirect_to=' + decodeURIComponent((link.match(/redirect_to=([^&]+)/) ?? [])[1] ?? '(none)').replace(/token[^&]*/g, '<hidden>') : 'NOT FOUND'}`);
        if (!link) return;
        await page.goto(link, { waitUntil: 'commit', timeout: 30_000 }).catch(() => {}); await w.poll(20_000); await describePage(page, `${vname} L2 after the mail link`);
        /* the first-password step: two boxes (new, confirm), one button */
        const boxes = page.locator('input[autocomplete="new-password"]');
        if (await boxes.count()) {
          const pw = 'Tr' + Math.random().toString(36).slice(2, 12) + 'Aa1!';
          for (let i = 0; i < await boxes.count(); i++) await boxes.nth(i).fill(pw);
          await page.locator('.login-email-btn').first().click({ timeout: 10_000 });
          await w.poll(20_000); await describePage(page, `${vname} L2 after the first password`);
        } else { say(`${vname} L2: no password boxes on ${short(page.url())}`); }
        say(`${vname} L2 hops: ${w.hops.join('  ->  ')}`);
        await describePage(page, `${vname} L2 END`);
      } finally { await ctx.close(); }
    });

    test(`${vname} L3: existing account, magic link`, async ({ browser }) => {
      const ctx = await newCtx(browser, vp, touch); const page = await ctx.newPage(); const w = watch(page);
      try {
        await pickAnnualSignedOut(page); say(`${vname} L3 after the pick: ${short(page.url())}`);
        await page.locator('#magic-email').fill(process.env.E2E_USER_B_EMAIL ?? '');
        await page.getByRole('button', { name: /send magic link/i }).first().click();
        await page.waitForTimeout(2500); await describePage(page, `${vname} L3 after asking for the link`);
        const link = await mailFor(process.env.E2E_USER_B_EMAIL ?? '');
        say(`${vname} L3 magic-link mail: ${link ? 'found, redirect_to=' + decodeURIComponent((link.match(/redirect_to=([^&]+)/) ?? [])[1] ?? '(none)').replace(/token[^&]*/g, '<hidden>') : 'NOT FOUND'}`);
        if (!link) return;
        await page.goto(link, { waitUntil: 'commit', timeout: 30_000 }).catch(() => {}); await w.poll(20_000);
        say(`${vname} L3 hops: ${w.hops.join('  ->  ')}`);
        await describePage(page, `${vname} L3 END`);
      } finally { await ctx.close(); }
    });
  });
}
