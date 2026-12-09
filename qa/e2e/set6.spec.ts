/* Picture set 6 (QA): the slop-polish and round 13/14 drafts, one group per PR (GROUP = the PR number), 390 and 1280, dark and light, English unless a state says Korean. SIDE before / after.
 * Every sign-in, database and AI request is answered by the test; nothing is created, sent or billed. Files in qa/.shots: <group>-<state>-<side>-<width>-<theme>.png. Prints [PIC] lines. */
import { test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = '3067+3069+3071+3073+3074+3074ko';
const SIDE: string = 'before';
test.describe.configure({ timeout: 900_000, retries: 0 });
const log = (t: string) => console.log(`[PIC] ${t}`);
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
const VIEWS = [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']] as const;
type Who = 'out' | 'a' | 'b';
type Stub = (route: Route, path: string, method: string) => Promise<boolean>;
type Shot = (state: string, full?: boolean) => Promise<void>;
type Ctx = { page: Page; shot: Shot; width: number; theme: string; ctx: BrowserContext };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const user = { id: '00000000-0000-4000-8000-000000000077', aud: 'authenticated', role: 'authenticated', email: 'account@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z', email_confirmed_at: '2026-01-01T00:00:00Z' };
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated' })}.stand-in`;
const session = { access_token: token, refresh_token: 'stand-in', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
const authStub: Stub = async (route, path, method) => {
  if (!path.includes('/auth/v1/')) return false;
  if (path.endsWith('/user')) { await json(route, 200, user); return true; }
  if (path.endsWith('/otp') || path.endsWith('/recover')) { await json(route, 200, {}); return true; }
  if (path.endsWith('/signup')) { await json(route, 200, { ...user, identities: [{ id: 'y' }], confirmation_sent_at: new Date().toISOString() }); return true; }
  if (method === 'PUT') { await json(route, 200, user); return true; }
  await json(route, 200, session); return true;
};

async function context(browser: Browser, width: number, theme: 'dark' | 'light', who: Who, stub: Stub, lang = 'en'): Promise<BrowserContext> {
  const viewport = { width, height: width < 500 ? 844 : 900 };
  const ctx = who === 'out' ? await browser.newContext({ viewport, colorScheme: theme, serviceWorkers: 'block' }) : await signedInContext(browser, who, { viewport, theme });
  await ctx.addInitScript(([t, l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); } catch { /* private */ } }, [theme, lang]);
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (m === 'OPTIONS') return json(route, 200, {});
    if (await stub(route, u.pathname, m)) return;
    if (who !== 'out' && u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  return ctx;
}
const go = async (page: Page, path: string, wait = 8_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, root = 'body') => { const b = page.locator(`${root} button:visible, ${root} a:visible`).filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } return false; };
const none: Stub = async () => false;
/* THE MEASURED DESIGN CHECKLIST (QA): what the design skills ask, read from the DOM at the moment of each shot. One line per state: AUDIT {json}. Compared before against after offline. */
async function auditPage(page: Page, key: string) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const shown = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05; };
    const label = (e: Element) => `${e.tagName.toLowerCase()}${(e as HTMLElement).className && typeof (e as HTMLElement).className === 'string' ? '.' + (e as HTMLElement).className.split(' ')[0] : ''} "${((e as HTMLElement).innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 22)}"`;
    const small = new Set<string>(); const glyphs = new Set<string>(); const caps = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent || '').replace(/\s+/g, ' ').trim(); if (t.length < 2) continue;
      const el = n.parentElement; if (!el || !shown(el) || el.closest('script,style,noscript')) continue;
      const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize);
      if (fs < 12) small.add(`${fs}px "${t.slice(0, 26)}"`);
      if (/[▲▼△▽↑↓→←↗↘•]|\s·\s/.test(t)) glyphs.add(`"${t.slice(0, 34)}"`);
      if ((cs.textTransform === 'uppercase' && /[a-z]{3}/i.test(t)) || (/^[A-Z][A-Z /&-]{5,}$/.test(t) && !/^(BTC|ETH|USDT|LONG|SHORT|NEWS)$/.test(t) === true && t.length > 6)) caps.add(`"${t.slice(0, 26)}"`);
    }
    const controls = Array.from(document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')).filter((c) => shown(c));
    const floaters = Array.from(document.querySelectorAll('body *')).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed' || !shown(e)) return false; const b = e.getBoundingClientRect(); return b.width * b.height < vw * vh * 0.5 && b.width < vw; });
    const floating: string[] = [];
    for (const f of floaters) {
      const fb = f.getBoundingClientRect();
      for (const c of controls) {
        if (f.contains(c) || c.contains(f)) continue;
        const cb = c.getBoundingClientRect(); if (cb.bottom < 0 || cb.top > vh) continue;
        let fixedAnc: Element | null = c; let inFixed = false; while (fixedAnc) { if (getComputedStyle(fixedAnc).position === 'fixed') { inFixed = true; break; } fixedAnc = fixedAnc.parentElement; }
        if (inFixed) continue;
        const ix = Math.max(0, Math.min(fb.right, cb.right) - Math.max(fb.left, cb.left)); const iy = Math.max(0, Math.min(fb.bottom, cb.bottom) - Math.max(fb.top, cb.top));
        if (ix * iy > 0.3 * cb.width * cb.height) floating.push(`${label(f)} covers ${label(c)}`);
      }
    }
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], .smod-panel')).filter(shown).map((d) => { const b = d.getBoundingClientRect(); return `${label(d)} ${Math.round(b.width)}/${vw}`; });
    const pills: string[] = [];
    for (const e of Array.from(document.querySelectorAll('span, div, small, em, strong')).filter((x) => shown(x) && !x.querySelector('*') && (x.textContent || '').trim().length > 0)) {
      const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); const rad = parseFloat(cs.borderTopLeftRadius) || 0;
      const filled = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none');
      if (filled && rad >= Math.min(b.height / 2, 20) - 1 && b.height < 36 && b.width / b.height > 1.4 && b.width < 220 && !e.closest('button, a, input, select')) pills.push(label(e));
    }
    const red = getComputedStyle(document.documentElement).getPropertyValue('--red').trim();
    const danger: string[] = [];
    for (const c of controls.filter((x) => x.matches('button, a, [role="button"]'))) {
      const cs = getComputedStyle(c); const txt = ((c as HTMLElement).innerText || c.getAttribute('aria-label') || '').trim();
      const isRed = (v: string) => /^rgba?\((2[0-4]\d|1[89]\d), ?\d{1,2}, ?\d{1,2}/.test(v.replace(/\s/g, ' ')) || (red && v === red);
      if ((isRed(cs.color) || isRed(cs.backgroundColor) || isRed(cs.borderTopColor)) && !/delete|remove|clear|sign out|log out|disconnect|cancel|close|✕|×|stop|short|sell|bear/i.test(txt)) danger.push(label(c));
    }
    const cap = (s: Set<string> | string[]) => Array.from(s).slice(0, 25);
    return { small: cap(small), glyphs: cap(glyphs), caps: cap(caps), floating: cap(floating), dialogs: cap(dialogs), pills: cap(pills), danger: cap(danger), vw };
  }).catch(() => null);
  console.log(`[AUDIT] ${JSON.stringify({ k: key, ...(r ?? { failed: true }) })}`);
}


type Spec = { who: Who; stub?: Stub; lang?: string; synthetic?: boolean; init?: () => void; states: (c: Ctx) => Promise<void> };
const SPECS: Record<string, Spec> = {
  '3085': { who: 'a', synthetic: true, states: async ({ page, shot }) => { await go(page, '/dashboard', 12_000); await shot('nav-top', false); await shot('dashboard', true); } },
  '3086': { who: 'a', synthetic: true, states: async ({ page, shot }) => { await go(page, '/liq', 14_000); await shot('liq-top', false); await shot('liq', true); } },
  '3087': { who: 'a', synthetic: true, states: async ({ page, shot }) => { await go(page, '/dashboard', 14_000); await shot('dashboard-top', false); await shot('dashboard', true); } },
  '3088': { who: 'a', synthetic: true, states: async ({ page, shot }) => { await go(page, '/news', 12_000); await shot('news', true); if (await press(page, /^\s*Calendar\s*$/i, 'main')) { await page.waitForTimeout(2_500); await shot('news-calendar', true); } } },
  '3089': { who: 'a', synthetic: true, init: () => { try { if (!sessionStorage.getItem('qa-seeded')) { sessionStorage.setItem('qa-seeded', '1'); sessionStorage.setItem('arena-session-history-v1', JSON.stringify([{ signal: 'BULLISH', confidence: 70, coin: 'btc', time: '10:00:00', reasoning: 'QA stand-in read one', session: 'Asia' }, { signal: 'LEAN_BEARISH', confidence: 55, coin: 'eth', time: '10:05:00', reasoning: 'QA stand-in read two', session: 'Asia' }, { signal: 'NEUTRAL', confidence: 40, coin: 'sol', time: '10:09:00', reasoning: 'QA stand-in read three', session: 'Asia' }])); } } catch { /* private */ } },
    states: async ({ page, shot }) => { await go(page, '/arena', 15_000); await shot('arena-top', false); await shot('arena', true); const row = page.getByText('QA stand-in read one').first(); if (await row.count()) { await row.scrollIntoViewIfNeeded().catch(() => {}); await shot('history', false); } const h = page.locator('main button:visible').filter({ hasText: /BTC/ }).last(); await h.click({ timeout: 3_000 }).catch(() => {}); await page.waitForTimeout(800); await shot('history-open', false); } },
  '3067': { who: 'out', stub: async (r, p, m) => authStub(r, p, m), states: async ({ page, shot, ctx }) => { await ctx.route(/challenges\.cloudflare\.com/, (route) => route.abort()); await go(page, '/login', 6_000); await page.locator('body input[type="email"]').first().fill('account@example.com').catch(() => {}); await page.waitForTimeout(6_000); await shot('email-tab', true); await press(page, /use password/i); await page.waitForTimeout(6_000); await shot('password-tab', true); } },
  '3069': { who: 'out', stub: authStub, states: async ({ page, shot }) => { await go(page, '/login', 7_000); await page.locator('body input[type="email"]').first().fill('account@example.com'); await page.waitForTimeout(2_500); await press(page, /magic link/i); await page.waitForTimeout(2_200); await shot('magic-sent', true); await press(page, /send again|resend/i); await page.waitForTimeout(1_800); await shot('magic-sent-again', true); } },
  '3071': { who: 'out', stub: authStub, states: async ({ page, shot }) => { await go(page, '/forgot-password', 7_000); await page.locator('body input[type="email"]').first().fill('account@example.com'); await page.waitForTimeout(2_500); await press(page, /send|reset/i); await page.waitForTimeout(2_200); await shot('forgot-sent', true); await press(page, /send again|resend/i); await page.waitForTimeout(1_800); await shot('forgot-sent-again', true); } },
  '3072': { who: 'a', states: async ({ page, shot }) => { for (const p of ['/refund', '/status', '/security', '/accessibility']) { await go(page, p, 7_000); await shot(p.slice(1), true); } if (await press(page, /report a problem/i, 'main')) { await page.waitForTimeout(2_500); await shot('contact-from-refund', true); } await go(page, '/contact?topic=billing#report-problem', 7_000); await shot('contact-billing', true); await go(page, '/contact', 6_000); await shot('contact-plain', true); } },
  '3073': { who: 'out', stub: async (route, path, method) => { if (method === 'GET' && /^\/api\/(econ|calendar|correlation|macro|live)/.test(path)) { await json(route, 503, { error: 'down' }); return true; } if (method === 'GET' && /rest\/v1/.test(path)) { await json(route, 503, { message: 'down' }); return true; } return false; }, states: async ({ page, shot }) => { for (const p of ['/econ-calendar', '/correlation', '/live-tracking']) { await go(page, p, 14_000); await shot(p.slice(1) + '-failed', true); log(`3073 ${SIDE} ${p} opens at ${new URL(page.url()).pathname}`); } } },
  '3074': { who: 'out', states: async ({ page, shot }) => { await go(page, '/help', 8_000); for (const q of [/get started/i, /look at first/i, /set up alerts/i, /connect telegram/i, /change my password/i]) await press(page, q, 'main'); await page.waitForTimeout(800); await shot('help-open', true); await go(page, '/faq', 8_000); for (const q of [/difference between free/i, /cancel/i, /telegram alerts/i, /mute/i]) await press(page, q, 'main'); await page.waitForTimeout(800); await shot('faq-open', true); await go(page, '/about', 8_000); await shot('about', true); } },
  '3074ko': { who: 'out', lang: 'ko', states: async ({ page, shot }) => { await go(page, '/help', 8_000); await page.locator('main button:visible').first().click({ timeout: 3_000 }).catch(() => {}); await page.waitForTimeout(800); await shot('help-ko', true); } },
  '3081': { who: 'out', states: async ({ page, shot }) => { await go(page, '/learn', 8_000); await shot('learn-list', false); const links = await page.locator('a[href^="/learn/"]:visible').evaluateAll((els) => els.map((e) => e.getAttribute('href'))); log(`3081 ${SIDE} term links ${links.length}`); const first = links[0] ?? '/learn/funding-rate'; await go(page, first, 8_000); await shot('term-1', true); await go(page, links[Math.min(10, links.length - 1)] ?? first, 8_000); await shot('term-2', true); } },
  '3068': { who: 'b', states: async ({ page, shot }) => { await go(page, '/upgrade', 10_000); await shot('upgrade-free', true); if (await press(page, /upgrade to pro/i, 'main')) { await page.waitForTimeout(1_500); await shot('upgrade-free-plans', true); } } },
  '3068a': { who: 'a', states: async ({ page, shot }) => { await go(page, '/upgrade?status=succeeded&payment=pay_QAstandin1', 10_000); await shot('upgrade-pro', true); } },
  '3068o': { who: 'out', states: async ({ page, shot }) => { await go(page, '/upgrade', 9_000); await shot('upgrade-out', true); } },
  '3075': { who: 'a', synthetic: true, stub: async (route, path, method) => { if (method === 'POST' && /^\/api\/grok$/.test(path)) { await json(route, 409, { error: 'This page is out of date. Refresh and try again.', code: 'STALE_CLIENT' }); return true; } return false; }, states: async ({ page, shot }) => { await go(page, '/arena', 14_000); await press(page, /^\W*Quick/i, 'main'); await page.waitForTimeout(16_000); await shot('stale-after-reload', false); await press(page, /^\W*Quick/i, 'main'); await page.waitForTimeout(3_000); await shot('stale-line', false); await shot('stale-line-full', true); } },
  '3077': { who: 'a', synthetic: true, states: async ({ page, shot }) => { await go(page, '/calc', 9_000); await shot('calc-sizer', true); for (const t of [/liquidation/i, /risk ?\/ ?reward/i, /funding/i, /dca/i]) { await press(page, t, 'main'); await page.waitForTimeout(900); await shot('calc-' + String(t).slice(1, 5).replace(/\W/g, ''), true); } for (const p of ['/funding', '/correlation', '/econ-calendar', '/hours']) { await go(page, p, 12_000); await shot(p.slice(1), true); } } },
  '3080': { who: 'a', synthetic: true, states: async ({ page, shot }) => { for (const p of ['/about', '/alerts', '/contact', '/correlation', '/help', '/hours', '/status', '/arena', '/briefing', '/calc', '/dashboard', '/econ-calendar', '/journal', '/news', '/playbook', '/research', '/scanner', '/settings']) { await go(page, p, 9_000); await shot(p.slice(1), false); } } },
};

for (const G of GROUP.split('+')) {
const spec = SPECS[G];
if (spec) {
  for (const [width, theme] of VIEWS) {
    test(`${G} ${width} ${theme}`, async ({ browser }) => {
      if (spec.who !== 'out') test.skip(!AUTH_READY, 'no fixtures');
      const ctx = await context(browser, width, theme, spec.who, spec.stub ?? none, spec.lang ?? 'en');
      if (spec.init) await ctx.addInitScript(spec.init);
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      if (spec.synthetic) await installSyntheticSocket(page);
      let n = 0;
      const shot: Shot = async (state, full = true) => { try { await page.waitForTimeout(500); await auditPage(page, `${G} ${state} ${width} ${theme}`); await page.screenshot({ path: `qa/.shots/${G}-${state}-${SIDE}-${width}-${theme}.png`, fullPage: full, timeout: 20_000 }); n++; } catch (e) { log(`${G} ${SIDE} ${width} ${theme} ${state}: shot failed ${(e as Error).message.slice(0, 80)}`); } };
      try { await spec.states({ page, shot, width, theme, ctx }); log(`${G} ${SIDE} ${width} ${theme}: ${n} shots`); }
      catch (e) { log(`${G} ${SIDE} ${width} ${theme}: STOPPED after ${n} shots: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 220)}`); await shot('stopped').catch(() => {}); }
      await ctx.close();
    });
  }
}
}
