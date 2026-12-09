/* Picture set 2 for the owner's page (QA): 390 light and 1280 dark, English. SIDE before = staging, after = release/rest-group. DEV-project fixture A; every write is answered by the test,
 * states that need data are answered by the test, Whop and AI are never contacted. Files in qa/.shots: <pr>-<state>-<side>-<width>.png. Prints [PIC] lines. */
import { test, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = 'P3';
const SIDE: string = 'after2';
const PR_ONLY: string = '3095';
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
/* PAGE 3, round 2: #3021 after-load error (the QA flag), #3024 Try again link, #3095 confirmation, #2978 stale flow (real stub, long timeline) and its forced-line picture. */
const ERR_JS = `(() => { const b = document.body, h = document.documentElement; const cs = getComputedStyle(b); const btn = Array.from(document.querySelectorAll('button')).map((e) => (e.textContent || '').trim().slice(0, 18) + ':' + Math.round(e.getBoundingClientRect().height)); const links = Array.from(document.querySelectorAll('a')).map((e) => (e.textContent || '').trim().slice(0, 18) + ':' + Math.round(e.getBoundingClientRect().height)); return { dataTheme: h.getAttribute('data-theme'), bg: cs.backgroundColor, color: cs.color, btn: btn.slice(0, 4), links: links.slice(0, 4), text: (b.innerText || '').replace(/\\s+/g, ' ').slice(0, 120) }; })()`;
scene('P3', '3021', 'after-load', {}, async (page, shot) => {
  await go(page, '/about', 7_000);
  await page.evaluate(() => { (window as unknown as { __LHQ_QA_FORCE_GLOBAL_ERROR__?: boolean }).__LHQ_QA_FORCE_GLOBAL_ERROR__ = true; });
  await page.waitForTimeout(4_000);
  console.log('[E] 3021 after-load ' + JSON.stringify(await page.evaluate(ERR_JS)));
  await shot('after-load');
});
scene('P3', '3024', 'offline', {}, async (page, shot) => {
  await go(page, '/offline', 5_000);
  const link = page.getByRole('link', { name: /try again/i }).first(); const tb = await link.boundingBox().catch(() => null);
  console.log('[E] 3024 try-again link ' + JSON.stringify(tb ? { w: Math.round(tb.width), h: Math.round(tb.height) } : null));
  await shot('offline');
});
scene('P3', '3095', 'confirmation', {}, async (page, shot) => {
  await go(page, '/upgrade?status=succeeded&payment=pay_QAstandin1', 10_000);
  const b = await page.evaluate(() => Array.from(document.querySelectorAll('main button, main a')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).slice(0, 4).map((e) => (e.textContent || '').trim().slice(0, 22) + ':' + Math.round(e.getBoundingClientRect().height)));
  console.log('[E] 3095 controls ' + JSON.stringify(b));
  await shot('confirmation', 'main');
});
scene('P3', '2978', 'stale-flow', { extra: async (route, path, m) => { if (m === 'POST' && path === '/api/grok') { await json(route, 400, { error: 'This page is out of date. Reload and try again.', code: 'STALE_CLIENT' }); return true; } return false; } }, async (page, shot) => {
  await go(page, '/arena?coin=btc&tf=1h', 12_000);
  let loads = 0; page.on('load', () => { loads++; });
  const quick = page.locator('button:visible').filter({ hasText: /Quick Research/i }).first();
  const t0 = Date.now(); const seen: string[] = [];
  await quick.click({ timeout: 5_000 }).catch(() => {});
  for (let i = 0; i < 24; i++) { await page.waitForTimeout(1_000); const t = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' '); seen.push(Math.round((Date.now() - t0) / 1000) + 's:' + (/new version is ready/i.test(t) ? 'STALE-LINE' : '-') + (/Run again/i.test(t) ? '+RUN-AGAIN' : '') + '/loads' + loads); }
  console.log('[E] 2978 flow ' + seen.join(' '));
  await shot('stale-flow');
});
scene('P3', '2978', 'stale-forced', { init: () => { (window as unknown as { __LHQ_QA_FORCE_ARENA_STALE__?: boolean }).__LHQ_QA_FORCE_ARENA_STALE__ = true; } }, async (page, shot) => {
  await go(page, '/arena?coin=btc&tf=1h', 12_000);
  const t = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
  console.log('[E] 2978 forced line ' + /new version is ready/i.test(t) + ' run-again ' + /Run again/i.test(t));
  const ra = page.getByRole('button', { name: /run again/i }).first(); const b = await ra.boundingBox().catch(() => null);
  console.log('[E] 2978 forced run-again ' + JSON.stringify(b ? { w: Math.round(b.width), h: Math.round(b.height) } : null));
  await shot('stale-forced', 'text=/new version is ready/i');
});
