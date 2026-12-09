/* Picture set 3 for the owner's page (QA): 390 light and 1280 dark, English. #3020 upgrade return screens, #3021 site-wide error screen, #3024 offline screen. Writes are answered by the test;
 * Whop and AI are never contacted. Files in qa/.shots: <pr>-<state>-<side>-<width>.png. Prints [PIC] lines. */
import { test, type Browser, type Page, type Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = 'D';
const SIDE: string = 'after';
test.describe.configure({ timeout: 420_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
type World = { extra?: (route: Route, path: string, method: string) => Promise<boolean>; init?: () => void; hold?: RegExp };
type Shot = (name: string, focus?: string) => Promise<void>;
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

const RETURN = '/upgrade?status=succeeded&payment=pay_QAstandin1';
/** who: 'a' Pro fixture, 'b' Free fixture, null signed out */
function visit(group: string, pr: string, state: string, who: 'a' | 'b' | null, drive: (page: Page, shot: Shot) => Promise<void>) {
  if (GROUP !== group) return;
  test(`${pr} ${state}`, async ({ browser }: { browser: Browser }) => {
    for (const [width, theme] of [[390, 'light'], [1280, 'dark']] as const) {
      const viewport = { width, height: width < 500 ? 844 : 900 };
      const ctx = who ? await signedInContext(browser, who, { viewport, theme }) : await browser.newContext({ viewport, colorScheme: theme });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
      await ctx.route(/whop\.com/, (route) => route.abort());
      await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
        const u = new URL(route.request().url()); const m = route.request().method();
        if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
        if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      });
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
      const shot: Shot = async (name) => {
        await page.waitForTimeout(500);
        await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (/\S@\S/.test(n.textContent ?? '')) n.textContent = (n.textContent ?? '').replace(/\S+@\S+/g, 'account@example.com'); });
        await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-${width}.png`, fullPage: pr === '3020' });
        if (pr === '3020') console.log(`[PIC] ${pr} ${name} ${SIDE} ${width}: buy-area buttons ${await page.locator('[data-testid="upgrade-reveal-plans"]:visible').count()}, page buttons ${JSON.stringify(await page.locator('main button:visible, main a[class*="btn"]:visible').allInnerTexts().then((l) => l.map((x) => x.replace(/s+/g, ' ').trim()).filter(Boolean).slice(0, 12)))}`);
      };
      try { await drive(page, shot); }
      catch (e) { console.log(`[PIC] ${pr} ${state} ${SIDE} ${width}: STOPPED ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 300)}`); await shot(`${state}-stopped`).catch(() => {}); }
      console.log(`[PIC] ${pr} ${state} ${SIDE} ${width}: "${(await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 260)}"`);
      await ctx.close();
    }
  });
}
const go = async (page: Page, path: string, wait = 6_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };

visit('P', '3020', 'pro-on', 'a', async (page, shot) => { await go(page, RETURN, 9_000); await shot('pro-on'); });
visit('P', '3020', 'waiting', 'b', async (page, shot) => { await go(page, RETURN, 9_000); await shot('waiting'); });
visit('P', '3020', 'signed-out', null, async (page, shot) => { await go(page, RETURN, 9_000); await shot('signed-out'); });
visit('D', '3024', 'offline', null, async (page, shot) => { await go(page, '/offline', 5_000); await shot('offline'); });
/* The site-wide error screen only appears when the whole app has failed, so its own file is rendered here with the app's stylesheets. */
visit('D', '3021', 'error', null, async (page, shot) => {
  await go(page, '/offline', 4_000);
  const links = await page.evaluate(() => Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => (l as HTMLLinkElement).href));
  const ts = require('typescript'); const React = require('react'); const { renderToStaticMarkup } = require('react-dom/server');
  const js = ts.transpileModule(readFileSync('app/global-error.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  /* The screen picks its theme and language after mounting, so its two effects are run here with the saved choice this width uses. */
  const saved = (page.viewportSize()?.width ?? 0) < 500 ? 'light' : 'dark';
  const state: unknown[] = []; let at = 0; const effects: (() => void)[] = [];
  const shim = { ...React, useState: (init: unknown) => { const i = at++; if (!(i in state)) state[i] = init; return [state[i], (v: unknown) => { state[i] = v; }]; }, useEffect: (f: () => void) => { effects.push(f); } };
  const req = (name: string) => (name === 'react' ? shim : require(name));
  const mod: { exports: { default?: (p: unknown) => unknown } } = { exports: {} };
  const storage = { getItem: (k: string) => (k === 'theme' ? saved : k === 'lhq_lang_v1' ? 'en' : null) };
  new Function('require', 'module', 'exports', 'React', 'localStorage', 'window', js)(req, mod, mod.exports, shim, storage, { matchMedia: () => ({ matches: false }), location: { reload() {} } });
  const props = { error: new Error('x'), reset: () => {} };
  mod.exports.default!(props); effects.splice(0).forEach((f) => { try { f(); } catch { /* reporting call */ } }); at = 0;
  const html: string = renderToStaticMarkup(mod.exports.default!(props));
  const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await page.setContent(html.replace(/<html([^>]*)>/, `<html$1 data-theme="${theme ?? 'dark'}" data-design="terminal"><head><meta name="viewport" content="width=device-width, initial-scale=1">${links.map((h) => `<link rel="stylesheet" href="${h}">`).join('')}</head>`), { waitUntil: 'load' });
  await shot('error');
});
