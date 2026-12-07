/* #2887 (QA): the idle session window, its notice and the unsent journal note. The branch build against the dev project with the two seeded test accounts. Nothing is
 * saved: every non-GET to the app and the tables is answered by the test; only the sign-in service itself is let through. Prints [IDLE] lines. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { FIXTURES, SUPABASE_URL, SUPABASE_ANON, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 400_000, retries: 0 });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);

const DAY = 86_400_000;
/* A fresh session each time: ending one session means it cannot be reused. */
async function mint(email: string, password: string) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: SUPABASE_ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!res.ok) throw new Error(`test sign-in answered ${res.status}`);
  return (await res.json()) as { access_token: string; refresh_token: string; expires_in: number; user: { id: string; last_sign_in_at: string } };
}

async function open(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const auth: string[] = [];
  page.on('response', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/auth/v1/')) auth.push(`${r.request().method()} ${u.pathname.slice(9)}${u.searchParams.get('grant_type') ? `:${u.searchParams.get('grant_type')}` : ''} ${r.status()}`); });
  return { ctx, page, auth };
}

/** Puts a session in the browser as the app stores it. `activeDaysAgo` is the app's last-activity stamp; `signedInDaysAgo` is when the session signed in. */
async function seed(page: Page, session: Awaited<ReturnType<typeof mint>>, o: { activeDaysAgo: number; signedInDaysAgo?: number; tokenExpired?: boolean }) {
  const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
  await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.waitForTimeout(1_500);
  await page.evaluate(([r, s, a, since, expired]) => {
    const session = JSON.parse(s) as { expires_in: number; user: { last_sign_in_at: string } };
    if (since !== null) session.user.last_sign_in_at = new Date(Date.now() - Number(since) * 86_400_000).toISOString();
    localStorage.setItem(`sb-${r}-auth-token`, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) + (expired ? -3600 : session.expires_in), token_type: 'bearer' }));
    localStorage.setItem('lhq_last_active', String(Date.now() - Number(a) * 86_400_000));
    localStorage.removeItem('lhq_idle_signed_out');
  }, [ref, JSON.stringify(session), o.activeDaysAgo, o.signedInDaysAgo ?? null, !!o.tokenExpired] as const);
}

const state = (page: Page) => page.evaluate((day) => {
  const la = localStorage.getItem('lhq_last_active');
  return {
    signedIn: Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token')),
    lastActiveDaysOld: la ? Math.round((Date.now() - Number(la)) / day) : null,
    notice: !!document.querySelector('[data-testid="idle-signout-notice"]'),
    noticeText: (document.querySelector('[data-testid="idle-signout-notice"]') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? '',
    drafts: Object.keys(localStorage).filter((k) => k.startsWith('lhq_draft_')).map((k) => (JSON.parse(localStorage.getItem(k) ?? '{}') as { v?: string }).v),
  };
}, DAY);

const note = (page: Page) => page.locator('textarea').first();
const journal = async (page: Page) => { await page.goto('/journal', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(9_000); };

test('IDLE past the window: signed out with the notice, note kept for its owner only', async ({ browser }) => {
  const { ctx, page, auth } = await open(browser);
  try {
    await seed(page, await mint(FIXTURES.bEmail, FIXTURES.bPassword), { activeDaysAgo: 0 });
    await journal(page); await note(page).waitFor({ state: 'visible', timeout: 90_000 }); await note(page).fill('qa unsent note'); await page.waitForTimeout(500);

    await seed(page, await mint(FIXTURES.bEmail, FIXTURES.bPassword), { activeDaysAgo: 8, signedInDaysAgo: 9 });
    await journal(page);
    const out = await state(page);
    console.log(`[IDLE] valid token, 8 days idle: ${JSON.stringify(out)} auth=${auth.slice(-4).join(', ')}`);
    await page.screenshot({ path: 'qa/.shots/idle-notice.png' });
    expect.soft(out.signedIn).toBe(false); expect.soft(out.notice).toBe(true); expect.soft(out.noticeText).toContain('7 days'); expect.soft(out.drafts).toContain('qa unsent note');
    const taps = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="idle-signout-notice"] a, [data-testid="idle-signout-notice"] button')).map((e) => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return `${e.tagName} reachable=${hit === e || e.contains(hit)}`; }));
    console.log(`[IDLE] notice controls: ${taps.join(', ')}`);
    expect.soft(taps.filter((t) => t.endsWith('true')).length, 'the notice link or its close button cannot be tapped').toBe(2);

    await seed(page, await mint(FIXTURES.bEmail, FIXTURES.bPassword), { activeDaysAgo: 0 });
    await journal(page); await note(page).waitFor({ state: 'visible', timeout: 90_000 }); await page.waitForTimeout(1_500);
    const back = { value: await note(page).inputValue(), ...(await state(page)) };
    console.log(`[IDLE] same account signs in again: ${JSON.stringify(back)}`);
    expect.soft(back.value).toBe('qa unsent note'); expect.soft(back.notice).toBe(false);

    await seed(page, await mint(FIXTURES.aEmail, FIXTURES.aPassword), { activeDaysAgo: 0 });
    await journal(page); await note(page).waitFor({ state: 'visible', timeout: 90_000 }); await page.waitForTimeout(1_500);
    const other = { value: await note(page).inputValue(), ...(await state(page)) };
    console.log(`[IDLE] another account on the same browser: ${JSON.stringify(other)}`);
    expect.soft(other.value, 'another account was shown the note').toBe('');
  } finally { await ctx.close().catch(() => {}); }
});

test('IDLE past the window with the access token also expired', async ({ browser }) => {
  const { ctx, page, auth } = await open(browser);
  try {
    await seed(page, await mint(FIXTURES.bEmail, FIXTURES.bPassword), { activeDaysAgo: 8, signedInDaysAgo: 9, tokenExpired: true });
    auth.length = 0;
    /* A refresh is answered with the account's real last sign-in time, which is NOW because the test just signed in. For somebody away 9 days it is 9 days old, so that one field is corrected. */
    await page.route(/\/auth\/v1\/(token\?grant_type=refresh_token|user)/, async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as { user?: { last_sign_in_at: string }; last_sign_in_at?: string };
      const old = new Date(Date.now() - 9 * 86_400_000).toISOString();
      if (body.user) body.user.last_sign_in_at = old;
      if (body.last_sign_in_at) body.last_sign_in_at = old;
      await route.fulfill({ response: res, json: body });
    });
    await journal(page);
    const out = await state(page);
    console.log(`[IDLE] expired token, 8 days idle: ${JSON.stringify(out)} auth=${auth.join(', ')}`);
    expect.soft(out.signedIn).toBe(false); expect.soft(out.notice).toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

test('IDLE controls: a new sign-in on a browser with an old stamp stays, and so does an active session', async ({ browser }) => {
  const { ctx, page } = await open(browser);
  try {
    await seed(page, await mint(FIXTURES.bEmail, FIXTURES.bPassword), { activeDaysAgo: 8 });
    await journal(page);
    const fresh = await state(page);
    console.log(`[IDLE] signed in now, stamp 8 days old: ${JSON.stringify(fresh)}`);
    expect.soft(fresh.signedIn).toBe(true); expect.soft(fresh.notice).toBe(false); expect.soft(fresh.lastActiveDaysOld).toBe(0);
    await seed(page, await mint(FIXTURES.bEmail, FIXTURES.bPassword), { activeDaysAgo: 6, signedInDaysAgo: 30 });
    await journal(page);
    const active = await state(page);
    console.log(`[IDLE] signed in 30 days ago, active 6 days ago: ${JSON.stringify(active)}`);
    expect.soft(active.signedIn).toBe(true); expect.soft(active.notice).toBe(false); expect.soft(active.lastActiveDaysOld).toBe(0);
  } finally { await ctx.close().catch(() => {}); }
});
