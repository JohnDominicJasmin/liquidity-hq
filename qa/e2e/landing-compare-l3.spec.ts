/* QA (31 Dec): LANDING COMPARISON, BUILD AGAINST BUILD, for list 3 (Z5 touches components/AppShell.tsx, a landing file). The same spec runs on two builds (dev, then list 3's head) and once more on dev (the NOISE control: the same build
 * twice must give equal pictures, or a difference means nothing). Signed out, / and /ko, dark and light, 390 and 1280: a picture of the first screen and of the whole page; printed per cell: the JavaScript the page loaded
 * (files and bytes), console errors and unhandled rejections, the Ask AI launcher (where, how big) and what a tap on it does, the final address after the language redirect (a Korean browser on /), the consent bar's text, a hash of every link.
 * Nothing outside localhost is reached (blocked), motion is off, so two runs of one build give the same picture. No account. */
import { test, type Page, type TestInfo } from '@playwright/test';
import { createHash } from 'node:crypto';
const TAG = 'dev-b';
const say = (s: string) => console.log(`[LANDCMP] ${TAG}: ${s}`);
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const hostOk = (u: string) => /^(http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/|data:|blob:)/.test(u);
async function cell(browser: import('@playwright/test').Browser, ti: TestInfo, path: string, theme: 'dark' | 'light', w: number, locale = 'en-US') {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: theme, reducedMotion: 'reduce', locale, ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.route((u) => !hostOk(u.toString()), (r) => r.abort());
  await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
  const page: Page = await ctx.newPage(); const errors: string[] = []; const js = new Map<string, number>();
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 140)); }); page.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message).slice(0, 140)}`));
  page.on('response', async (r) => { const u = r.url(); if (/\.js(\?|$)/.test(u) && hostOk(u)) { const b = await r.body().catch(() => null); if (b) js.set(u.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, ''), b.length); } });
  try {
    await page.goto(path, { waitUntil: 'load', timeout: 90_000 }); await page.waitForTimeout(6000);
    const name = `land-${path.replace(/\W/g, '') || 'root'}-${theme}-${w}-${locale.slice(0, 2)}`;
    const facts = await page.evaluate(() => {
      const fab = document.querySelector<HTMLElement>('.gchat-fab, [data-testid="grok-launcher"]'); const r = fab?.getBoundingClientRect();
      const consent = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [class*="consent" i], [class*="cookie" i]')).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 100)).filter(Boolean);
      const links = Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')).sort();
      return { url: location.pathname, fab: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), tag: fab!.tagName, testid: fab!.getAttribute('data-testid') } : null, consent, nLinks: links.length, links, sideways: document.documentElement.scrollWidth > window.innerWidth };
    });
    const jsTotal = [...js.values()].reduce((a, b) => a + b, 0);
    if (locale.startsWith('en')) {
      await ti.attach(`${name}-first-${TAG}`, { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      await ti.attach(`${name}-full-${TAG}`, { body: await page.screenshot({ fullPage: true, animations: 'disabled' }), contentType: 'image/png' });
    }
    say(`${name}: ${JSON.stringify({ url: facts.url, fab: facts.fab, consent: facts.consent, nLinks: facts.nLinks, linksHash: createHash('sha256').update(JSON.stringify(facts.links)).digest('hex').slice(0, 10), sideways: facts.sideways, jsFiles: js.size, jsBytes: jsTotal, jsHash: createHash('sha256').update([...js.keys()].sort().join('|')).digest('hex').slice(0, 10), errors })}`);
    if (facts.fab && locale.startsWith('en') && path === '/' && theme === 'dark') {
      const before = await page.evaluate(() => document.querySelectorAll('[class*="gchat"]').length);
      await page.locator('.gchat-fab, [data-testid="grok-launcher"]').first().click({ timeout: 8000 }).catch((e) => say(`${name}: tap on the launcher failed: ${String(e).slice(0, 80)}`)); await page.waitForTimeout(4000);
      const after = await page.evaluate(() => ({ n: document.querySelectorAll('[class*="gchat"]').length, input: !!document.querySelector('[class*="gchat"] textarea, [class*="gchat"] input'), failed: !!document.querySelector('[data-testid="grok-load-failed"]') }));
      say(`${name}: after a tap on Ask AI: gchat nodes ${before} -> ${after.n}, input ${after.input}, failed-line ${after.failed}`);
      await ti.attach(`${name}-after-tap-${TAG}`, { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
    }
  } finally { await ctx.close().catch(() => undefined); }
}
for (const path of ['/', '/ko']) for (const theme of ['dark', 'light'] as const) for (const w of [390, 1280]) test(`landing ${path} ${theme} ${w}`, async ({ browser }, ti) => { await cell(browser, ti, path, theme, w); });
test('language redirect: a Korean browser on / and an English one', async ({ browser }, ti) => { await cell(browser, ti, '/', 'dark', 1280, 'ko-KR'); });
