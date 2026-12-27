/* #3657 words that changed, AFTER build only, 390, dark (PM, 27 Dec): the Markets signal tooltip, the accumulation tooltip, the setup scanner badge for PEPE. Prints "[TIPS3657] ..." and attaches pictures. Local stack only; dispatch-only; AI fenced; nothing is written. */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (s: string) => console.log(`[TIPS3657] ${s}`);
const INIT = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

async function tipBy(page: import('@playwright/test').Page, scope: RegExp, label: string) {
  const idx = await page.evaluate((src) => { const re = new RegExp(src, 'i'); const icons = [...document.querySelectorAll('.tip-icon')]; for (let i = 0; i < icons.length; i++) { let p: HTMLElement | null = icons[i] as HTMLElement; for (let d = 0; d < 4 && p; d++, p = p.parentElement) if (re.test((p.innerText || '').slice(0, 120))) return i; } return -1; }, scope.source);
  say(`${label}: ${idx >= 0 ? `tip icon number ${idx} found` : 'no tip icon found for ' + scope}`); if (idx < 0) return null;
  const icon = page.locator('.tip-icon').nth(idx); await icon.scrollIntoViewIfNeeded().catch(() => undefined); await icon.hover({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(800); if (!(await page.getByText(/last closed hour/i).first().isVisible().catch(() => false))) { await icon.click({ timeout: 3_000 }).catch(() => undefined); await page.waitForTimeout(800); }
  const labels = await page.evaluate(() => [...document.querySelectorAll('.tip-icon')].map((e) => e.getAttribute('aria-label') || '').filter((s) => /last closed hour/i.test(s)).map((s) => s.slice(0, 260))); say(`${label}: tip icons whose text names the last closed hour: ${JSON.stringify(labels)}`);
  const hit = page.getByText(/last closed hour/i).first(); if (!(await hit.isVisible().catch(() => false))) { const lbl = page.locator('.tip-icon').nth(idx).locator('xpath=..'); await lbl.hover({ timeout: 4_000 }).catch(() => undefined); await page.keyboard.press('Tab').catch(() => undefined); await page.waitForTimeout(600); }
  const dump = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => /last closed hour/i.test((e as HTMLElement).innerText || '')).slice(-3).map((e) => `${e.tagName.toLowerCase()}.${(e as HTMLElement).className || ''}`.slice(0, 50)));
  say(`${label}: elements holding the words ${JSON.stringify(dump)}`);
  const box = await page.evaluate(() => { const els = [...document.querySelectorAll('body *')].filter((e) => /last closed hour/i.test((e as HTMLElement).innerText || '') && ((e as HTMLElement).innerText || '').length < 400).sort((a, b) => ((a as HTMLElement).innerText.length) - ((b as HTMLElement).innerText.length)); const e = els[0] as HTMLElement | undefined; if (!e) return null; const r = e.getBoundingClientRect(); return { text: ((e as HTMLElement).innerText || '').trim().slice(0, 200), x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, vw: window.innerWidth }; });
  say(`${label}: tooltip ${box ? `"${box.text}" at ${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.w)}x${Math.round(box.h)}; right edge ${Math.round(box.right)} of ${box.vw} px` : 'NOT shown'}`);
  if (box) { const clip = { x: 0, y: Math.max(0, box.y - 60), width: 390, height: Math.min(844 - Math.max(0, box.y - 60), box.h + 140) }; const shot = await page.screenshot({ clip }).catch(() => null); if (shot) await test.info().attach(label.replace(/\W+/g, '-'), { body: shot, contentType: 'image/png' }); }
  return box;
}
test('TIPS 390: the Markets signal tooltip', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' }); await ctx.addInitScript(INIT); const page = await ctx.newPage(); await installPaidAiFence(page);
  try { await gotoSignedIn(page, '/markets'); await page.waitForTimeout(12_000); const b = await tipBy(page, /^\s*signal/, 'markets-signal-tooltip'); const full = await page.screenshot().catch(() => null); if (full) await test.info().attach('markets-390-page', { body: full, contentType: 'image/png' }); expect(b, 'the Markets signal tooltip is shown').not.toBeNull(); }
  finally { await ctx.close().catch(() => {}); }
});
test('TIPS 390: the accumulation tooltip and the setup scanner badge for PEPE (/scanner)', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' }); await ctx.addInitScript(INIT); const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    await gotoSignedIn(page, '/scanner'); await page.waitForTimeout(12_000); const url = new URL(page.url()).pathname; const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    say(`/scanner on this build: final path ${url}; page names the scanners: ${/Setup Scanner|Accumulation/i.test(body)}`);
    if (!/Setup Scanner|Accumulation/i.test(body)) { say('the scanner page is not reachable on this build (hidden page): unit check only'); return; }
    await tipBy(page, /accumulation/, 'accumulation-tooltip');
    const hits = await page.evaluate(() => [...document.querySelectorAll('.scan-badge')].map((e) => ({ text: (e as HTMLElement).innerText.trim(), row: ((e as HTMLElement).closest('tr, .scan-row, li, div') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 80) ?? '' })).filter((x) => /Net flow/i.test(x.text)).slice(0, 12));
    say(`setup scanner badges naming net flow: ${JSON.stringify(hits)}`); const shot = await page.screenshot().catch(() => null); if (shot) await test.info().attach('scanner-390-page', { body: shot, contentType: 'image/png' });
  } finally { await ctx.close().catch(() => {}); }
});
