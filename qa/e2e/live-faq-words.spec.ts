/* V5 OF THE LIVE CHECK (PM, 2 Jan 2027): the FAQ holds the new rule's words (label FAQ_Q_BUYSELL_SIGNAL_A2) in en, ko, zh and ru. Read-only, signed out. The FAQ answers are FOLDED until tapped: every folded question is opened first, and a phrase counts only when it is VISIBLE on the page. The phrases come from qa/live-faq-phrases.json (one per language; a language without a phrase fails, so silence is never a pass). The language is set in this browser only (localStorage; signed out nothing is saved). */
import { test, expect } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set');
test.describe.configure({ retries: 0, timeout: 300_000 });
const PHRASES: Record<string, string> = existsSync('qa/live-faq-phrases.json') ? (JSON.parse(readFileSync('qa/live-faq-phrases.json', 'utf8')) as Record<string, string>) : {};
for (const lang of ['en', 'ko', 'zh', 'ru']) test(`V5 the FAQ words in ${lang}`, async ({ browser }) => {
  const phrase = PHRASES[lang]; expect(phrase, 'a phrase is supplied for ' + lang).toBeTruthy();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, baseURL: process.env.E2E_BASE_URL, colorScheme: 'dark' }); await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  const page = await ctx.newPage();
  try {
    await page.goto('/faq', { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(8000);
    const folded = page.locator('main [aria-expanded="false"], [aria-expanded="false"]'); const n = await folded.count(); let opened = 0;
    for (let i = 0; i < Math.min(n, 60); i++) { const b = page.locator('[aria-expanded="false"]').first(); if (!(await b.count())) break; await b.scrollIntoViewIfNeeded().catch(() => undefined); await b.click({ timeout: 4000 }).catch(() => undefined); opened += 1; }
    await page.waitForTimeout(1500); const where = page.getByText(phrase, { exact: false }).first(); const found = (await where.count()) > 0; const visible = found && (await where.isVisible().catch(() => false));
    console.log('[LIVE] V5 ' + lang + ': folded answers opened ' + opened + '; phrase ' + (found ? 'in the page' : 'NOT in the page') + ', visible ' + visible + ': ' + JSON.stringify(phrase.slice(0, 50)));
    expect(visible, 'the phrase is visible in the ' + lang + ' FAQ after opening every answer').toBe(true);
  } finally { await ctx.close().catch(() => undefined); }
});
