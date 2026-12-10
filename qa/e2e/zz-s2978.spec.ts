/* Picture set 2 for the owner's page (QA): 390 light and 1280 dark, English. SIDE before = staging, after = release/rest-group. DEV-project fixture A; every write is answered by the test,
 * states that need data are answered by the test, Whop and AI are never contacted. Files in qa/.shots: <pr>-<state>-<side>-<width>.png. Prints [PIC] lines. */
import { test, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = 'S1';
const SIDE: string = 'after';
const PR_ONLY: string = '2978';
test.describe.configure({ timeout: 420_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');

type World = { extra?: (route: Route, path: string, method: string) => Promise<boolean>; init?: () => void; hold?: RegExp };
type Shot = (name: string, focus?: string) => Promise<void>;
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

function scene(group: string, pr: string, state: string, world: World, drive: (page: Page, shot: Shot) => Promise<void>) {
  if (GROUP !== '*' && GROUP !== group) return;
  if (PR_ONLY && PR_ONLY !== pr) return;
  test(`${pr} ${state}`, async ({ browser }) => {
    for (const [width, theme] of [[390, 'dark'], [390, 'light'], [360, 'dark'], [360, 'light'], [1280, 'dark']] as const) {
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
      await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
      if (world.init) await ctx.addInitScript(world.init);
      await ctx.route(/whop\.com/, (route) => route.abort());
      await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
        const u = new URL(route.request().url()); const m = route.request().method(); const path = u.pathname;
        if (world.extra && await world.extra(route, path, m)) return;
        if (path.endsWith('/auth/v1/token')) return route.fallback();
        if (['GET', 'HEAD', 'OPTIONS'].includes(m)) {
          if (isPaidAiPath(path + u.search)) return json(route, 503, {});
          if (world.hold?.test(path)) return; /* never answered: the page stays in its waiting state */
          return route.fallback();
        }
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      });
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
      const shot: Shot = async (name, focus) => {
        if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded().catch(() => {});
        await page.waitForTimeout(500);
        await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (/@/.test(n.textContent ?? '')) n.textContent = (n.textContent ?? '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'user@example.test'); }).catch(() => {});
        await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-${width}-${theme}.png` });
        const m = await page.evaluate(() => {
          const vw = window.innerWidth, vh = window.innerHeight;
          const R = (e: Element) => { const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), t: Math.round(b.top), l: Math.round(b.left) }; };
          const visible = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && b.bottom > 0 && b.top < vh; };
          const controls = Array.from(document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch], [role=checkbox]')).filter(visible);
          const inlineLink = (e: Element) => e.tagName === 'A' && !!e.closest('p, li, span, .st-desc, .dlg-body') && ((e.parentElement?.textContent ?? '').trim().length > (e.textContent ?? '').trim().length + 6);
          const small = controls.filter((c) => !inlineLink(c) && !c.closest('[aria-hidden=true]') && R(c).h < 44 && R(c).h > 0).map((c) => ((c.getAttribute('aria-label') ?? c.textContent ?? c.tagName) as string).replace(/\s+/g, ' ').trim().slice(0, 22) + ':' + R(c).w + 'x' + R(c).h);
          const fixed = Array.from(document.querySelectorAll('body *')).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed') return false; if (parseFloat(cs.opacity) < 0.1 || cs.pointerEvents === 'none') return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.width < vw * 0.9 && b.height < vh * 0.4 && !e.closest('.dlg-sheet, [role=dialog]'); });
          const covered: string[] = [];
          for (const f of fixed) { const fb = f.getBoundingClientRect(); for (const c of controls) { if (f.contains(c) || c.contains(f)) continue; const cb = c.getBoundingClientRect(); const ix = Math.max(0, Math.min(fb.right, cb.right) - Math.max(fb.left, cb.left)), iy = Math.max(0, Math.min(fb.bottom, cb.bottom) - Math.max(fb.top, cb.top)); if (ix * iy > 0.2 * cb.width * cb.height) covered.push(((f.getAttribute('aria-label') ?? (f as HTMLElement).className ?? 'fixed') as string).toString().slice(0, 18) + ' over ' + ((c.getAttribute('aria-label') ?? c.textContent ?? c.tagName) as string).replace(/\s+/g, ' ').trim().slice(0, 18)); } }
          return { vw, scroll: document.documentElement.scrollWidth, small: small.slice(0, 8), nSmall: small.length, covered: covered.slice(0, 6) };
        }).catch(() => null);
        console.log(`[M] ${pr} ${name} ${SIDE} ${width} ${theme} ${JSON.stringify(m)}`);
      };
      try { await drive(page, shot); }
      catch (e) { console.log(`[PIC] ${pr} ${state} ${SIDE} ${width}: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 300)}`); await shot(`${state}-stopped`).catch(() => {}); }
      await ctx.close();
    }
    console.log(`[PIC] ${pr} ${state} ${SIDE}: done`);
  });
}
const go = async (page: Page, path: string, wait = 6_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();

/* G1: Settings and Alerts */
scene('S1', '2978', 'rerun', { extra: async (route, path, m) => { if (m === 'POST' && path === '/api/grok') { await json(route, 400, { error: 'This page is out of date. Reload and try again.', code: 'STALE_CLIENT' }); return true; } return false; } }, async (page, shot) => {
  let posts = 0; page.on('request', (rq) => { if (rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/grok') posts++; });
  page.on('console', (m) => { const tx = m.text(); if (tx.includes('[arena]') || m.type() === 'error' || m.type() === 'warning') console.log('[R] console(' + m.type() + '): ' + tx.slice(0, 200)); });
  page.on('pageerror', (e) => console.log('[R] PAGEERROR ' + String(e.message).slice(0, 200)));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('[R] NAVIGATED ' + f.url().slice(0, 80)); });
  page.on('close', () => console.log('[R] PAGE CLOSED'));
  page.on('crash', () => console.log('[R] PAGE CRASHED'));
  let kn = 0, kr = 0;
  page.on('request', (rq) => { if (/klines/i.test(rq.url())) { kn++; const u = new URL(rq.url()); console.log('[R] candle request #' + kn + ' ' + u.search.slice(0, 70)); } });
  page.on('response', (rs) => { if (/klines/i.test(rs.url())) { kr++; console.log('[R] candle response #' + kr + ' ' + rs.status()); } });
  page.on('requestfailed', (rq) => { if (/klines/i.test(rq.url())) console.log('[R] candle request FAILED ' + (rq.failure()?.errorText ?? '')); });
  await go(page, '/arena', 12_000);   /* the page's own saved coin and timeframe, so the re-run's "same coin and timeframe" condition holds */
  const probe = async (label: string) => console.log('[R] ' + label + ' ' + JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.search, rerun: sessionStorage.getItem('lhq_arena_stale_rerun_v1'), reloaded: sessionStorage.getItem('lhq_arena_stale_reloaded_v1'), keys: Object.keys(sessionStorage).filter((k) => /stale|rerun|reload/i.test(k)), buttons: Array.from(document.querySelectorAll('button')).filter((b) => /Quick Research|Deep Research/i.test(b.textContent || '')).map((b) => (b.textContent || '').trim().slice(0, 14) + ':' + ((b as HTMLButtonElement).disabled ? 'disabled' : 'enabled')), text: (document.body.innerText || '').replace(/\s+/g, ' ').match(/new version[^.]{0,60}/i)?.[0] ?? null }))) + ' posts ' + posts);
  await probe('before click');
  const quick = page.locator('button:visible').filter({ hasText: /Quick Research/i }).first();
  await quick.click({ timeout: 5_000 }).catch(() => {});
  await page.waitForTimeout(700); await probe('0.7 s after click');
  await page.waitForTimeout(6_000); await probe('6.7 s after click');
  await page.waitForTimeout(8_000); await probe('14.7 s after click'); await page.waitForTimeout(16_000); await probe('30.7 s after click');
  await shot('rerun');
});
scene('S2', '3075', 'forced', { init: () => { (window as unknown as { __LHQ_QA_FORCE_ARENA_STALE__?: boolean }).__LHQ_QA_FORCE_ARENA_STALE__ = true; } }, async (page, shot) => {
  await go(page, '/arena?coin=btc&tf=1h', 12_000);
  const t = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
  console.log('[R] 3075 forced line ' + JSON.stringify(t.match(/new version[^.]{0,70}.?[^.]{0,50}/i)?.[0] ?? null) + ' update-now ' + /Update now/i.test(t));
  const b = page.getByRole('button', { name: /update now|run again/i }).first(); const bb = await b.boundingBox().catch(() => null);
  console.log('[R] 3075 button ' + JSON.stringify(bb ? { w: Math.round(bb.width), h: Math.round(bb.height) } : null));
  await shot('forced');
});
