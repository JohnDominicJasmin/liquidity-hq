/* THE NEW-USER AUDIT RAW MATERIAL (QA, PM's feature-freeze ask). One run, one artifact, one manifest.
 * Part J: the new-user journey, screen by screen with the visible text. Part P: every page, signed out (PRODUCTION, viewed only), as Free and as Pro (staging, the DEV-project test accounts), 390 and 1280,
 * dark and light, top of the page and the whole page, plus one Korean pass at 390. Part S: the empty, loading, error and offline states that can be forced.
 * Nothing is typed into production. Sign-in, database and AI answers are made up by the test; nothing is created, sent or billed. Files: qa/.shots/<seq>-<part>-<page>-<account>-<w>-<theme>-<top|full|text>.(jpg|txt) and qa/.shots/manifest.csv */
import { test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const PROD = 'https://liquidity-hq.com';
const PART: string = '2';   /* 1 = signed-out pages + prices out; 2 = Free pages + journey + prices Free; 3 = Pro pages + forced states */
test.describe.configure({ timeout: 6_000_000, retries: 0, mode: 'parallel' });
const MAN = 'qa/.shots/manifest.csv';
try { mkdirSync('qa/.shots', { recursive: true }); if (!existsSync(MAN)) writeFileSync(MAN, 'seq,part,page,account,width,theme,lang,kind,file,note\n'); } catch { /* ignore */ }
let seq = 0;
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function record(page: Page, o: { part: string; pg: string; acct: string; w: number; theme: string; lang?: string; full?: boolean; text?: boolean; note?: string }) {
  const n = `w${process.env.TEST_WORKER_INDEX ?? '0'}-${String(++seq).padStart(4, '0')}`; const base = `qa/.shots/${n}-${o.part}-${o.pg.replace(/[^a-z0-9]+/gi, '_')}-${o.acct}-${o.w}-${o.theme}`;
  const row = (kind: string, file: string) => { try { appendFileSync(MAN, `${n},${o.part},${o.pg},${o.acct},${o.w},${o.theme},${o.lang ?? 'en'},${kind},${file.replace('qa/.shots/', '')},"${(o.note ?? '').replace(/"/g, "'")}"\n`); } catch { /* ignore */ } };
  try { await page.screenshot({ path: `${base}-top.jpg`, type: 'jpeg', quality: 70, timeout: 20_000 }); row('top', `${base}-top.jpg`); } catch { row('top-FAILED', ''); }
  if (o.full) { try { await page.screenshot({ path: `${base}-full.jpg`, type: 'jpeg', quality: 55, fullPage: true, timeout: 30_000 }); row('full', `${base}-full.jpg`); } catch { row('full-FAILED', ''); } }
  if (o.text) { try { const t = await page.locator('body').innerText({ timeout: 8_000 }); writeFileSync(`${base}-text.txt`, `URL ${page.url()}\n\n${t.split('\n').map(clean).filter(Boolean).join('\n')}\n`); row('text', `${base}-text.txt`); } catch { /* none */ } }
}

type Who = 'out' | 'free' | 'pro';
async function ctxFor(browser: Browser, who: Who, width: number, theme: 'dark' | 'light', lang: string, stub?: (route: Route, path: string, m: string) => Promise<boolean>, offline = false): Promise<BrowserContext> {
  const viewport = { width, height: width < 500 ? 844 : 900 };
  const ctx = who === 'out' ? await browser.newContext({ viewport, colorScheme: theme, serviceWorkers: 'block' }) : await signedInContext(browser, who === 'pro' ? 'a' : 'b', { viewport, theme });
  await ctx.addInitScript(([t, l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); } catch { /* private */ } }, [theme, lang]);
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (m === 'OPTIONS') return json(route, 200, {});
    if (stub && await stub(route, u.pathname, m)) return;
    if (who !== 'out' && u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    if (/user_onboarding|\/api\/settings|user_settings|onboarding/.test(u.pathname + u.search)) console.log(`[B46] ${m} ${u.pathname}${u.search.slice(0, 80)} body=${(route.request().postData() ?? '').slice(0, 160)} -> answered by the test: 200 {"ok":true}`);
    return json(route, 200, { ok: true });
  });
  if (offline) await ctx.setOffline(true);
  return ctx;
}
const go = async (page: Page, url: string, wait = 7_000) => { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 }).catch(() => {}); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, root = 'body') => { const b = page.locator(`${root} button:visible, ${root} a:visible`).filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } return false; };

/* ───────────────────────── Part P: every page ───────────────────────── */
const PAGES = ['/', '/dashboard', '/arena', '/markets', '/news', '/briefing', '/alerts', '/journal', '/research', '/scanner', '/liq', '/funding', '/correlation', '/calc', '/hours', '/playbook', '/learn', '/econ-calendar', '/settings', '/upgrade', '/changelog', '/status', '/help', '/faq', '/about', '/contact', '/security', '/accessibility', '/terms', '/privacy', '/refund', '/disclaimer', '/login', '/login?signup=1', '/forgot-password'];
const COMBOS = [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']] as const;
for (const who of ([] as Who[])) {
  test(`pages ${who}`, async ({ browser }) => {
    if (who !== 'out') test.skip(!AUTH_READY || PART !== '3', 'no fixtures or not this part');
    for (const [w, theme] of COMBOS) {
      const ctx = await ctxFor(browser, who, w, theme, 'en'); const page = await ctx.newPage(); page.setDefaultTimeout(8_000); if (who !== 'out') await installSyntheticSocket(page);
      for (const p of PAGES) {
        if (who !== 'out' && (p.startsWith('/login') || p === '/forgot-password')) continue; /* signed in, those redirect */
        try { await go(page, who === 'out' ? PROD + p : p, 7_500); await record(page, { part: 'P', pg: p, acct: who, w, theme, full: theme === 'dark', text: theme === 'dark', note: `lands on ${new URL(page.url()).pathname}` }); }
        catch (e) { appendFileSync(MAN, `0,P,${p},${who},${w},${theme},en,STOPPED,,"${(e as Error).message.slice(0, 80).replace(/"/g, "'")}"\n`); }
      }
      await ctx.close();
    }
    /* one Korean pass at 390 */
    const ctx = await ctxFor(browser, who, 390, 'dark', 'ko'); const page = await ctx.newPage(); page.setDefaultTimeout(8_000); if (who !== 'out') await installSyntheticSocket(page);
    for (const p of PAGES) { if (who !== 'out' && (p.startsWith('/login') || p === '/forgot-password')) continue; try { await go(page, who === 'out' ? PROD + p : p, 7_500); await record(page, { part: 'P', pg: p, acct: who, w: 390, theme: 'dark', lang: 'ko', full: true, text: true, note: 'korean pass' }); } catch { /* next */ } }
    await ctx.close();
  });
}

/* ───────────────────────── Part J: the new-user journey ───────────────────────── */
const ID = '00000000-0000-4000-8000-0000000000c9';
const user = { id: ID, aud: 'authenticated', role: 'authenticated', email: 'new.trader@example.com', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString() };
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID, exp, role: 'authenticated', email: user.email })}.stand-in`, refresh_token: 'stand-in', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
const DAY = 86_400_000;
for (const [w, theme] of (PART === '2' ? [[390, 'dark']] : []) as ReadonlyArray<readonly [number, 'dark']>) {
  test(`journey ${w}`, async ({ browser }) => {
    { const t0 = Date.now(); const r = await fetch(`${process.env.E2E_BASE_URL ?? ''}/api/version`, { headers: { authorization: `Basic ${Buffer.from(`team:${process.env.SITE_GATE_PASSWORD ?? ''}`).toString('base64')}` } }).catch(() => null); console.log(`[B46] cold-start probe: /api/version status ${r?.status ?? 'none'} in ${Date.now() - t0} ms at ${new Date().toISOString()}`); }
    const step = (pg: string, note = '') => ({ part: 'J', pg, acct: 'new-user', w, theme, full: true, text: true, note } as const);
    /* 1-2: the landing and the sign-up form, as production serves them (viewed, nothing typed) */
    let ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: theme, serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    let page = await ctx.newPage(); page.setDefaultTimeout(8_000);
    await go(page, PROD + '/', 8_000); await record(page, step('01-landing', 'production, viewed only'));
    await go(page, PROD + '/login?signup=1', 7_000); await record(page, step('02-sign-up-form', 'production, viewed only'));
    await ctx.close();
    /* 3-4: sending the sign-up and the check-your-inbox screen: the staging build, every answer made up by the test */
    const authStub = async (route: Route, p: string, m: string) => {
      if (!p.includes('/auth/v1/')) return false;
      if (p.endsWith('/user')) { await json(route, 200, user); return true; }
      if (p.endsWith('/signup')) { await json(route, 200, { ...user, identities: [{ id: 'y' }], confirmation_sent_at: new Date().toISOString() }); return true; }
      if (p.endsWith('/otp') || p.endsWith('/recover') || p.endsWith('/resend')) { await json(route, 200, {}); return true; }
      if (m === 'PUT') { await json(route, 200, user); return true; }
      await json(route, 200, session); return true;
    };
    ctx = await ctxFor(browser, 'out', w, theme, 'en', authStub); page = await ctx.newPage(); page.setDefaultTimeout(8_000);
    await go(page, '/login?signup=1', 7_000);
    await press(page, /password/i); await page.waitForTimeout(700);
    const tab = page.locator('body button:visible').filter({ hasText: /^\s*Create account\s*$/i }).first(); if (await tab.count()) await tab.click().catch(() => {});
    await page.locator('body input[type="email"]').first().fill('new.trader@example.com').catch(() => {});
    const pw = page.locator('body input[type="password"]'); await pw.nth(0).fill('Qa-Stand1n-Pass9x').catch(() => {}); await pw.nth(1).fill('Qa-Stand1n-Pass9x').catch(() => {}); await page.waitForTimeout(2_500);
    await record(page, step('03-sign-up-filled', 'made-up address and password, staging build'));
    await press(page, /create account/i); await page.waitForTimeout(2_200); await record(page, step('04-check-your-inbox'));
    /* 5: the screen the confirmation link leads to (choose a password): the recovery form is the same component */
    await go(page, `/reset-password#access_token=${session.access_token}&refresh_token=stand-in&expires_in=3600&token_type=bearer&type=recovery`, 6_500); await record(page, step('05-choose-a-password', 'the reset form stands in for the confirmed-account screen'));
    await ctx.close();
    /* 6-12: a brand-new account on the trial: the wizard, the first Dashboard, the tour, the Arena, a first read, a first chat question, a first alert, Upgrade */
    const newUser = async (route: Route, p: string, m: string) => {
      if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS' && (/\/api\/settings/.test(p) || /user_onboarding/.test(p))) { writes.push(`${Math.round((Date.now() - t0) / 1000)}s ${m} ${p.replace(/^.*\/rest\/v1\//, 'rest:')} delayed=${delayOn}`); if (delayOn) await new Promise((r) => setTimeout(r, DELAY)); }
      if (m === 'GET' && /user_subscriptions/.test(p)) { const row = { role: 'free', trial_ends_at: new Date(Date.now() + 14 * DAY).toISOString(), current_period_end: null }; await json(route, 200, (route.request().headers().accept ?? '').includes('pgrst.object') ? row : [row]); return true; }
      if (m === 'GET' && /onboarding/.test(p) && !state.done) { await json(route, 200, (route.request().headers().accept ?? '').includes('pgrst.object') ? {} : []); return true; }
      if (m === 'GET' && /onboarding/.test(p)) { const row = { user_id: ID, profile_complete: true, tour_complete: false }; await json(route, 200, (route.request().headers().accept ?? '').includes('pgrst.object') ? row : [row]); return true; }
      if (m === 'GET' && p === '/api/price-alerts') { await json(route, 200, { alerts: [] }); return true; }
      if (m === 'POST' && /^\/api\/(grok|grok-chat|briefing)/.test(p)) { await json(route, 503, { error: 'AI is not configured' }); return true; }
      return authStub(route, p, m);
    };
    const state = { done: false };
    const DELAY = 30000; let delayOn = true; const t0 = Date.now(); const writes: string[] = [];
    ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: theme, serviceWorkers: 'block' });
    await ctx.addInitScript((a: { s: unknown; t: string }) => { try { localStorage.setItem('sb-wdtjhrilakoitfcezxpx-auth-token', JSON.stringify(a.s)); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', a.t); } catch { /* private */ } }, { s: session, t: theme });
    await ctx.routeWebSocket(/supabase\.co/, () => { /* held */ });
    await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
    await ctx.route(/supabase\.co\/(rest|auth)\//, async (route) => { const u = new URL(route.request().url()); if (route.request().method() === 'OPTIONS') return json(route, 200, {}); if (await newUser(route, u.pathname, route.request().method())) return; if (['GET', 'HEAD'].includes(route.request().method())) return json(route, 200, (route.request().headers().accept ?? '').includes('pgrst.object') ? {} : []); return json(route, 201, []); });
    await ctx.route(/\/api\//, async (route) => { const u = new URL(route.request().url()); const m = route.request().method(); if (await newUser(route, u.pathname, m)) return; if (m === 'GET') return route.fallback(); return json(route, 200, { ok: true }); });
    page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
    page.on('request', (rq) => { if (/onboarding/.test(rq.url())) console.log('[Z] req ' + rq.method() + ' ' + new URL(rq.url()).pathname + ' accept=' + (rq.headers().accept ?? '').slice(0, 50)); });
    page.on('response', async (rs) => { if (/onboarding/.test(rs.url()) && rs.request().method() === 'GET') console.log('[Z] res ' + rs.status() + ' ' + (await rs.text().catch(() => '')).slice(0, 120)); });
    page.on('console', (m) => { if (m.type() === 'error') console.log('[Z] console.error ' + m.text().slice(0, 140)); });
    await go(page, '/dashboard', 12_000); await record(page, step('06-wizard-step-1', 'a new account on its 14-day trial'));
    console.log('[Z] dashboard: path ' + new URL(page.url()).pathname + '; wizard ' + (await page.locator('.obw-root').count()) + '; body: ' + (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 260));
    const root = page.locator('.obw-root');
    if (await root.count()) {
      await root.getByText(/Select your country/i).first().click().catch(() => {}); await page.waitForTimeout(500); await page.locator('.obw-menu-list > *').nth(2).click().catch(() => {}); await page.waitForTimeout(400);
      await root.getByText('$5k - $25k').first().click().catch(() => {}); await record(page, step('06b-wizard-step-1-filled'));
      for (let i = 2; i <= 5; i++) {
        await press(page, /^\s*Continue\s*$/i, '.obw-root'); await page.waitForTimeout(900);
        await root.locator('.obw-row, button.obw-opt, [role="radio"]').first().click({ timeout: 3_000 }).catch(() => {}); await page.waitForTimeout(500);
        await record(page, step(`07-wizard-step-${i}`));
      }
      const tL = Date.now();
      await press(page, /launch dashboard/i, '.obw-root');
      const seen: string[] = [];
      for (let k = 0; k < 24; k++) {
        await page.waitForTimeout(5_000);
        const txt = (await page.locator('.obw-root').innerText().catch(() => '')).replace(/\s+/g, ' ');
        const gone = (await page.locator('.obw-root').count()) === 0;
        const flag = [/Still saving/i.test(txt) ? 'STILL-SAVING' : '', /Couldn.t save/i.test(txt) ? 'COULDNT-SAVE' : '', /Your answers are kept/i.test(txt) ? 'KEPT' : '', gone ? 'WIZARD-GONE' : ''].filter(Boolean).join('+') || 'saving...';
        seen.push(`${Math.round((Date.now() - tL) / 1000)}s:${flag}`);
        if (gone) break;
        if (/Couldn.t save/i.test(txt) && DELAY > 45_000) break;
      }
      console.log('[Z] timeline after Launch: ' + seen.join(' '));
      console.log('[Z] writes seen (before any retry): ' + writes.join(' | '));
      const failed = (await page.locator('.obw-root').count()) > 0;
      if (failed) {
        console.log('[Z] failure line text: ' + (await page.locator('.obw-root').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-160));
        delayOn = false; state.done = true; const before = writes.length;
        await press(page, /launch dashboard|try again|retry/i, '.obw-root'); await page.waitForTimeout(6_000);
        console.log('[Z] after pressing again (writes now fast): wizard gone ' + ((await page.locator('.obw-root').count()) === 0) + '; new writes ' + writes.slice(before).join(' | '));
      }
      state.done = true;
      await page.waitForTimeout(3_000);
      console.log('[Z] path at the end: ' + new URL(page.url()).pathname);
    }
    await ctx.close();
  });
}

/* ───────────────────────── Part S: forced states ───────────────────────── */
test('states forced', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixtures');
  const W = 390, theme = 'dark' as const; const one = (pg: string, note: string, acct = 'pro') => ({ part: 'S', pg, acct, w: W, theme, full: true, text: true, note } as const);
  /* offline: signed-in pages loaded first, then the connection goes away */
  let ctx = await ctxFor(browser, 'pro', W, theme, 'en'); let page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  for (const p of ['/dashboard', '/markets', '/alerts', '/arena']) { await go(page, p, 9_000); await ctx.setOffline(true); await page.waitForTimeout(3_500); await record(page, one(`${p}-offline`, 'connection lost after the page loaded')); await ctx.setOffline(false); }
  await go(page, '/offline', 4_000); await record(page, one('/offline', 'the offline page itself'));
  await ctx.close();
  /* data source down: every market read answers 503 */
  const down = async (route: Route, p: string, m: string) => { if (m === 'GET' && /^\/api\/(market|funding|macro|news|econ|liq|scanner|correlation|briefing|snapshot)/.test(p)) { await json(route, 503, { error: 'down' }); return true; } return false; };
  ctx = await ctxFor(browser, 'pro', W, theme, 'en', down); page = await ctx.newPage(); page.setDefaultTimeout(8_000);
  for (const p of ['/dashboard', '/markets', '/funding', '/liq', '/scanner', '/correlation', '/econ-calendar', '/news', '/briefing', '/arena']) { await go(page, p, 11_000); await record(page, one(`${p}-data-down`, 'market and data reads answer 503')); }
  await ctx.close();
  /* rate limit and refusals on the AI */
  const limited = async (route: Route, p: string, m: string) => { if (m === 'POST' && /^\/api\/(grok|grok-chat|briefing|shadow-account|behavioral-bias)/.test(p)) { await json(route, 429, { error: 'rate_limited', code: 'RATE_LIMIT', message: 'Daily limit reached' }); return true; } return false; };
  ctx = await ctxFor(browser, 'pro', W, theme, 'en', limited); page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  await go(page, '/arena', 14_000); await press(page, /^\W*Quick/i, 'main'); await page.waitForTimeout(3_500); await record(page, one('/arena-quick-rate-limited', 'AI read answers 429'));
  await press(page, /^\W*Deep/i, 'main'); await page.waitForTimeout(3_500); await record(page, one('/arena-deep-rate-limited', 'AI read answers 429'));
  await go(page, '/briefing', 9_000); await press(page, /generate/i, 'main'); await page.waitForTimeout(3_500); await record(page, one('/briefing-rate-limited', 'briefing answers 429'));
  await go(page, '/learn', 6_000); await page.locator('[data-testid="grok-launcher"]').first().click().catch(() => {}); await page.waitForTimeout(1_500); const box = page.locator('textarea.gchat-input'); await box.fill('Is funding crowded?').catch(() => {}); await box.press('Enter').catch(() => {}); await page.waitForTimeout(3_500); await record(page, one('/learn-chat-rate-limited', 'chat answers 429'));
  await ctx.close();
  /* empty accounts: no journal rows, no alerts, nothing saved */
  const empty = async (route: Route, p: string, m: string) => { if (m === 'GET' && /journal|trades|hypothes|theses|price-alerts/.test(p)) { await json(route, 200, p === '/api/price-alerts' ? { alerts: [] } : []); return true; } return false; };
  ctx = await ctxFor(browser, 'free', W, theme, 'en', empty); page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  for (const p of ['/journal', '/alerts', '/research', '/dashboard']) { await go(page, p, 10_000); await record(page, one(`${p}-empty-account`, 'a Free account with nothing saved', 'free')); }
  await ctx.close();
});

/* ───────────────────────── PM-B9: can a new visitor and a Free account see AND choose all three Pro prices? ───────────────────────── */
for (const who of ([] as Who[])) {
  for (const w of [390, 1280]) {
    test(`b9 prices ${who} ${w}`, async ({ browser }) => {
      if (who !== 'out') test.skip(!AUTH_READY, 'no fixtures');
      const ctx = await ctxFor(browser, who, w, 'dark', 'en'); const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      await go(page, who === 'out' ? PROD + '/upgrade' : '/upgrade', 10_000);
      const before = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
      await record(page, { part: 'B9', pg: '/upgrade-before-reveal', acct: who, w, theme: 'dark', full: true, text: true });
      await press(page, /upgrade to pro|get pro|see plans/i, 'main'); await page.waitForTimeout(1_800);
      const info = await page.evaluate(() => {
        const t = document.body.innerText.replace(/\s+/g, ' ');
        const prices = { fortnightly: /\$\s?20\b[^.]{0,20}(2 weeks|two weeks|every 2)/i.test(t) || /\$20/.test(t), monthly: /\$\s?49\b/.test(t), annual: /\$\s?490\b/.test(t) };
        const btns = Array.from(document.querySelectorAll('[data-testid^="checkout-cta"], [data-testid*="plan"]')).map((b) => `${b.getAttribute('data-testid')}:${(b as HTMLButtonElement).disabled ? 'disabled' : 'enabled'}:${Math.round(b.getBoundingClientRect().height)}h`);
        return { prices, btns, hasOverflow: document.documentElement.scrollWidth > window.innerWidth };
      });
      appendFileSync(MAN, `0,B9,/upgrade-prices,${who},${w},dark,en,CHECK,,"before reveal mentions $20 ${/\$\s?20/.test(before)} $49 ${/\$\s?49/.test(before)} $490 ${/\$\s?490/.test(before)}; after reveal ${JSON.stringify(info).replace(/"/g, "'")}"\n`);
      await record(page, { part: 'B9', pg: '/upgrade-plan-choice', acct: who, w, theme: 'dark', full: true, text: true, note: JSON.stringify(info).replace(/"/g, "'") });
      await record(page, { part: 'B9', pg: '/upgrade-plan-choice-light', acct: who, w, theme: 'dark', full: false, text: false, note: 'same state' });
      await ctx.close();
    });
  }
}
