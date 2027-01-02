/* THE MACRO CARD, PICTURES FOR THE OWNER (PM, 2 Jan 2027): Pro account, the dev test site (ci.yml base_url), 1280 and 390. Only pictures, no heights: the whole first screen, and at 390 the page scrolled so that the Market Read and the macro card are both on the screen. The account's name and address are masked where the page shows them; nothing is added to the page. Files: qa/pictures/macro-owner-*.png, attached to the run. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set to the dev test site');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[MACROPIC] ${s}`);
const problems: string[] = [];
async function masks(page: Page) { const sel = ['[data-testid*="user" i]', '[data-testid*="account" i]', '[class*="avatar" i]', '[class*="user-email" i]', '[class*="usermenu" i]', 'header [class*="email" i]']; return sel.map((s) => page.locator(s)); }
async function save(page: Page, name: string, shot: Buffer) { writeFileSync(`${DIR}/macro-owner-${name}.png`, shot); await test.info().attach(`macro-owner-${name}`, { body: shot, contentType: 'image/png' }); say(`picture macro-owner-${name}.png ${shot.length} bytes`); }
for (const [w, h, phone] of [[1280, 900, false], [390, 844, true]] as Array<[number, number, boolean]>) test(`macro card pictures, Pro at ${w}`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', ...(phone ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage();
  try {
    await gotoSignedIn(page, '/dashboard'); const card = page.locator('.macro-main-card').first(); await card.waitFor({ state: 'attached', timeout: 40_000 }).catch(() => problems.push(`${w}: the macro card is not in the page`));
    await page.waitForFunction(() => { const s = document.querySelector('.macro-main-card')?.getAttribute('data-state'); return !!s && s !== 'loading'; }, undefined, { timeout: 40_000 }).catch(() => undefined); await page.waitForTimeout(6000);
    const state = await card.getAttribute('data-state').catch(() => null); say(`${w}: card state ${state}`); if (state !== 'ready') problems.push(`${w}: the card's state is "${state}", wanted ready (no numbers on the site?)`);
    const m = await masks(page);
    await save(page, `first-screen-${w}`, await page.screenshot({ mask: m, maskColor: '#888' }));
    if (phone) { await page.locator('section.mr').first().evaluate((e) => (e as HTMLElement).scrollIntoView({ block: 'start' })); await page.waitForTimeout(1500); await save(page, `market-read-and-card-${w}`, await page.screenshot({ mask: m, maskColor: '#888' })); }
    const el = await card.screenshot({ mask: m, maskColor: '#888' }).catch(() => null); if (el) await save(page, `card-${w}`, el);
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
