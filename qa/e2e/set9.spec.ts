/* Picture set 2 for the owner's page (QA): 390 light and 1280 dark, English. SIDE before = staging, after = release/rest-group. DEV-project fixture A; every write is answered by the test,
 * states that need data are answered by the test, Whop and AI are never contacted. Files in qa/.shots: <pr>-<state>-<side>-<width>.png. Prints [PIC] lines. */
import { test, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = '*';
const SIDE: string = 'after4';
const PR_ONLY: string = '3007';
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
        await page.waitForTimeout(1_200);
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
          const fabEl = document.querySelector('.gchat-fab'); const fabCs = fabEl ? getComputedStyle(fabEl) : null; const fab = fabEl ? { cls: (fabEl as HTMLElement).className.toString().replace(/\s+/g, ' ').slice(0, 60), op: fabCs!.opacity, pe: fabCs!.pointerEvents, r: (() => { const b = fabEl.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; })() } : null;
          return { vw, scroll: document.documentElement.scrollWidth, fab, small: small.slice(0, 8), nSmall: small.length, covered: covered.slice(0, 6) };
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
scene('G1', '2977', 'email', {}, async (page, shot) => { await go(page, '/settings'); await shot('settings', '[data-testid="change-email"]'); });
scene('G1', '2981', 'alerts', {}, async (page, shot) => { await go(page, '/alerts'); await shot('top'); });
scene('G1', '2984', 'push', { init: () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'denied' }); Notification.requestPermission = async () => 'denied'; } catch { /* no Notification */ } } }, async (page, shot) => {
  await go(page, '/settings'); const toggle = page.locator('[aria-label="Push Notifications"]').first(); await toggle.scrollIntoViewIfNeeded(); page.on('dialog', (d) => { console.log(`[PIC] 2984 ${SIDE}: browser box "${d.message().slice(0, 60)}"`); void d.dismiss(); });
  await toggle.click(); await page.waitForTimeout(1_200); await shot('denied');
});
scene('G1', '2989', 'alert-price', {}, async (page, shot) => { await go(page, '/alerts', 8_000); await shot('alert-form', 'button:has-text("+ Add Alert")'); });
scene('G1', '2989', 'arena-form', {}, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1h', 12_000); const b = page.locator('button:visible').filter({ hasText: /^\s*Set alert\s*$/i }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(1_500); } const box = page.locator('input[type="number"]:visible').first(); console.log('[PIC] 2989 arena form: set-alert button ' + (await b.count()) + '; first number box value=' + JSON.stringify(await box.inputValue().catch(() => null)) + ' placeholder=' + JSON.stringify(await box.getAttribute('placeholder').catch(() => null))); await shot('arena-form'); });
scene('G1', '2989', 'journal-price', {}, async (page, shot) => { await go(page, '/journal', 8_000); await shot('journal-form', 'input[type="number"]'); });
scene('G1', '2991', 'limit', { extra: async (route, path, m) => { if (m === 'POST' && path === '/api/price-alerts') { await json(route, 400, { error: 'ALERT_LIMIT' }); return true; } return false; } }, async (page, shot) => {
  await go(page, '/alerts', 8_000); const price = page.locator('input[type="number"]').first(); await price.scrollIntoViewIfNeeded(); await price.fill('95000'); await button(page, '+ Add Alert').click(); await page.waitForTimeout(1_500); await shot('limit', 'button:has-text("+ Add Alert")');
});
scene('G1', '3007', 'telegram', { extra: async (route, path, m) => {
  if (m !== 'GET' || !/(user_settings|\/api\/settings)$/.test(path)) return false;
  const res = await route.fetch().catch(() => null); const body = res ? await res.json().catch(() => null) : null; if (!body) return false;
  const add = (r: Record<string, unknown>) => ({ ...r, telegram_chat_id: '100000001' });
  await json(route, 200, Array.isArray(body) ? body.map(add) : body.settings ? { ...body, settings: add(body.settings) } : add(body)); return true;
} }, async (page, shot) => {
  await go(page, '/alerts', 8_000); const d = button(page, 'Disconnect'); await d.scrollIntoViewIfNeeded(); await shot('connected'); page.on('dialog', (x) => void x.dismiss()); await d.click(); await page.waitForTimeout(900); await shot('disconnect');
});

/* G2: Arena, chart and chat */
scene('G2', '3003', 'chat', { extra: async (route, path, m) => { if (m === 'POST' && path === '/api/grok-chat') { await json(route, 502, { error: 'The answer did not come through.' }); return true; } return false; } }, async (page, shot) => {
  await go(page, '/learn', 5_000); await page.locator('[data-testid="grok-launcher"]').first().click(); await page.locator('textarea.gchat-input').fill('What is open interest?'); await page.locator('textarea.gchat-input').press('Enter'); await page.waitForTimeout(3_000); await shot('failed');
});
scene('G2', '3013', 'clear-drawings', {}, async (page, shot) => {
  await go(page, '/arena', 12_000);
  const tools = page.locator('button[aria-label="Drawing tools"], button[title="Drawing tools"]').first(); await tools.scrollIntoViewIfNeeded(); await tools.click();
  await page.locator('button.klc-draw-item:not(.klc-draw-clear)').first().click();
  const canvas = page.locator('canvas').first(); const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.4); await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.6); await page.waitForTimeout(800); await shot('drawn');
  await tools.click(); await page.locator('button.klc-draw-clear').first().click(); await page.waitForTimeout(800); await shot('cleared');
});

/* G3: the rest */
scene('G3', '2990', 'contact', {}, async (page, shot) => { await go(page, '/contact'); await shot('contact'); });
scene('G3', '2990', 'help', {}, async (page, shot) => { await go(page, '/help'); await shot('help'); });
scene('G3', '2992', 'country', { extra: async (route, path, m) => {
  if (m !== 'GET' || !/user_onboarding$/.test(path)) return false;
  const one = (route.request().headers().accept ?? '').includes('vnd.pgrst.object'); const row = { profile_complete: false, tour_seen: false };
  await json(route, 200, one ? row : [row]); return true;
} }, async (page, shot) => { await go(page, '/dashboard', 9_000); await shot('wizard'); });
scene('G3', '2995', 'margin', { extra: async (route, path, m) => { if (m === 'GET' && path === '/api/market/maintenance-margin') { await json(route, 200, { pct: 0.4, source: 'bybit', tier: 'first' }); return true; } return false; } }, async (page, shot) => {
  await go(page, '/calc', 8_000); await shot('calculator', '[data-testid="mmr-source"], input[placeholder="0.5"]');
});
scene('G3', '2997', 'calc', {}, async (page, shot) => { await go(page, '/calc', 1_500); await shot('calc-first-screen'); });
scene('G3', '2997', 'econ', {}, async (page, shot) => { await go(page, '/econ-calendar', 1_500); await shot('econ-first-screen'); });
scene('G3', '2998', 'funding', { hold: /\/api\/(market|funding|macro)/ }, async (page, shot) => { await go(page, '/funding', 4_000); await shot('funding-waiting'); });
scene('G3', '2998', 'correlation', { hold: /\/api\/(market|correlation|macro)/ }, async (page, shot) => { await go(page, '/correlation', 4_000); await shot('correlation-waiting'); });
scene('G3', '3000', 'tracker', { hold: /\/api\/market/ }, async (page, shot) => { await go(page, '/scanner', 4_000); await shot('waiting', '.card:has-text("Accumulation")'); });
scene('G3', '3008', 'strong', {}, async (page, shot) => {
  await go(page, '/scanner', 10_000); const b = button(page, /Strong Setups Only/); await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(1_500); await shot('strong-only', '[data-testid="scanner-show-all"]');
  console.log(`[PIC] 3008 ${SIDE}: show-all offered ${await page.locator('[data-testid="scanner-show-all"]').count()}`);
});
