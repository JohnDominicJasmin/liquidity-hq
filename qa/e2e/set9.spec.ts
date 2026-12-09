/* Picture set 2 for the owner's page (QA): 390 light and 1280 dark, English. SIDE before = staging, after = release/rest-group. DEV-project fixture A; every write is answered by the test,
 * states that need data are answered by the test, Whop and AI are never contacted. Files in qa/.shots: <pr>-<state>-<side>-<width>.png. Prints [PIC] lines. */
import { test, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = 'P4';
const SIDE: string = 'after2';
const PR_ONLY: string = '3144';
test.describe.configure({ timeout: 420_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');

type World = { out?: boolean; extra?: (route: Route, path: string, method: string) => Promise<boolean>; init?: () => void; hold?: RegExp };
type Shot = (name: string, focus?: string) => Promise<void>;
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

function scene(group: string, pr: string, state: string, world: World, drive: (page: Page, shot: Shot) => Promise<void>) {
  if (GROUP !== '*' && GROUP !== group) return;
  if (PR_ONLY && PR_ONLY !== pr) return;
  test(`${pr} ${state}`, async ({ browser }) => {
    for (const [width, theme] of [[390, 'dark'], [390, 'light'], [360, 'dark'], [360, 'light'], [1280, 'dark']] as const) {
      const ctx = world.out ? await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme, serviceWorkers: 'block' }) : await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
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
/* PAGE 4 shots (QA): #3061 disabled buttons, #3063 sign-in polish, #3067 stuck security check, #3130 Research tools, #3144 econ-calendar heads, #3147 price feed note, #3148 signal words, #3149 static page titles, #3115 EMA lines on 1w/1M. */
const LUM = `(c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }`;
const DISABLED_JS = `(() => { const lum = ${LUM}; const parse = (s) => { const m = /rgba?\\(([^)]+)\\)/.exec(s); if (!m) return null; const p = m[1].split(',').map((x) => parseFloat(x)); return { c: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
  const under = (e) => { let el = e.parentElement; while (el) { const b = parse(getComputedStyle(el).backgroundColor); if (b && b.a > 0.99) return b.c; el = el.parentElement; } return [255, 255, 255]; };
  const out = []; for (const e of document.querySelectorAll('button:disabled, [aria-disabled="true"]')) { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden') continue; const base = under(e); const bg = parse(cs.backgroundColor) || { c: base, a: 0 }; const fill = bg.c.map((x, i) => Math.round(x * bg.a + base[i] * (1 - bg.a))); const tc = parse(cs.color); if (!tc) continue; const txt = tc.c.map((x, i) => Math.round(x * tc.a + fill[i] * (1 - tc.a))); const L1 = lum(txt), L2 = lum(fill); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); out.push((e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 22) + ' ' + ratio.toFixed(2) + ' op' + cs.opacity); }
  return out.slice(0, 10); })()`;
scene('P4', '3061', 'disabled', {}, async (page, shot) => {
  for (const p of ['/arena?coin=btc&tf=1h', '/alerts', '/settings']) { await go(page, p, 9_000); console.log('[D] 3061 ' + p + ' ' + JSON.stringify(await page.evaluate(DISABLED_JS))); }
  await go(page, '/arena?coin=btc&tf=1h', 9_000); await shot('arena');
});
scene('P4', '3063', 'signin', { out: true }, async (page, shot) => {
  await page.context().clearCookies();
  await go(page, '/login', 9_000); await shot('login');
});
scene('P4', '3130', 'research', {}, async (page, shot) => { await go(page, '/research', 10_000); await shot('research'); });
scene('P4', '3144', 'econ', {}, async (page, shot) => {
  await go(page, '/econ-calendar', 12_000);
  const o = await page.evaluate(() => { const words = new Set(['time', 'country', 'event', 'previous', 'consensus', 'actual', 'delta', 'impact', 'prev', 'cons', 'act']); const hs = Array.from(document.querySelectorAll('main *')).filter((e) => e.children.length === 0 && words.has((e.textContent || '').trim().toLowerCase())).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); const rects = hs.map((e) => { const r = e.getBoundingClientRect(); return { t: (e.textContent || '').trim(), l: r.left, r: r.right, tp: r.top, b: r.bottom }; }); const overlaps: string[] = []; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l), iy = Math.min(a.b, b.b) - Math.max(a.tp, b.tp); if (ix > 1 && iy > 1) overlaps.push(a.t + ' x ' + b.t); } return { heads: rects.map((r) => r.t + '@' + Math.round(r.l) + '-' + Math.round(r.r)), overlaps }; });
  console.log('[D] 3144 ' + JSON.stringify(o));
  await shot('econ', 'main');
});
scene('P4', '3147', 'foot', {}, async (page, shot) => { await go(page, '/dashboard', 12_000); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shot('dashboard-foot'); await go(page, '/arena?coin=btc&tf=1h', 12_000); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shot('arena-foot'); });
scene('P4', '3148', 'markets', {}, async (page, shot) => {
  await go(page, '/markets', 12_000);
  const o = await page.evaluate(() => { const bad: string[] = []; for (const e of Array.from(document.querySelectorAll('main td, main span, main div'))) { if (e.children.length) continue; const t = (e.textContent || '').trim(); if (!/^[A-Za-z]{3,12}$/.test(t)) continue; const r = e.getBoundingClientRect(); if (r.width < 1) continue; const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3; if (r.height > lh * 1.6) bad.push(t + ':' + Math.round(r.height) + 'h/' + Math.round(lh)); } return bad.slice(0, 10); });
  console.log('[D] 3148 words taller than a line: ' + JSON.stringify(o));
  await shot('markets');
});
scene('P4', '3149', 'titles', {}, async (page, shot) => {
  for (const p of ['/about', '/terms', '/privacy', '/faq', '/help', '/changelog']) { await go(page, p, 5_000); const o = await page.evaluate(() => { const h = document.querySelector('main h1, h1'); if (!h) return null; const cs = getComputedStyle(h); const r = h.getBoundingClientRect(); return { fs: cs.fontSize, lines: Math.round(r.height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)), w: Math.round(r.width), vw: window.innerWidth, overflow: h.scrollWidth > h.clientWidth + 1 }; }); console.log('[D] 3149 ' + p + ' ' + JSON.stringify(o)); }
  await go(page, '/terms', 5_000); await shot('terms');
});
scene('P4', '3115', 'ema1w', {}, async (page, shot) => {
  for (const tf of ['1w', '1M']) {
    await go(page, '/arena?coin=btc&tf=' + tf, 14_000);
    const sel = page.locator('[data-testid="strategy-set-select"]').first();
    const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent || '').trim() }))).catch(() => []);
    const stack = opts.find((o) => /EMA 20/.test(o.t)); if (stack) await sel.selectOption(stack.v).catch(() => {});
    await page.waitForTimeout(5_000);
    const info = await page.evaluate(() => { const c = (window as unknown as { __qaChart?: { getOverlays: () => Array<{ groupId?: string; name?: string; points?: unknown[] }>; getDataList?: () => unknown[] } }).__qaChart; const strat = c ? c.getOverlays().filter((o) => o.groupId === 'strategy_overlay') : []; const body = (document.body.innerText || '').replace(/\s+/g, ' '); const m = /(need[^.]{0,120}(candles|history)[^.]{0,80})/i.exec(body); return { bars: c?.getDataList?.().length ?? null, stratOverlays: strat.length, lines: strat.filter((o) => o.name === 'strategyPolyline' && (o.points?.length ?? 0) >= 2).length, note: m ? m[1].slice(0, 160) : null }; });
    console.log('[D] 3115 btc ' + tf + ' ' + JSON.stringify(info));
    await shot('ema-' + tf);
  }
});
scene('P4', '3067', 'stuck', { out: true }, async (page, shot) => { await page.context().clearCookies(); await go(page, '/login', 22_000); const t = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' '); console.log('[D] 3067 google pointer ' + /Continue with Google/i.test(t) + '; try again ' + /Try again/i.test(t)); await shot('stuck'); });
