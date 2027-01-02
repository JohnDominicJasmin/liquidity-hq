/* HELPERS OF THE DEVICE-CLOCK SPECS (#3530): arena-device-clock-3530.spec.ts (local stack, all cases) and arena-device-clock-hosted.spec.ts (the hosted dev project, three cases). */
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { FIXTURES, SUPABASE_URL } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

export const MIN = 60_000;
export const ARENA = '/arena?coin=btc&tf=15m';
export const projectRef = () => new URL(SUPABASE_URL).hostname.split('.')[0];
export const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** SIGNED IN ONCE, THEN LEFT ALONE. The real login form cannot be driven on a runner (its captcha script is a blocked third party), so the account signs in with the password grant the form
 *  itself ends in, and the session is stored in the context's localStorage ONCE: the init script plants it only when the key is empty, so the refresh token the library rotates is the one the
 *  next page load finds, exactly as in a person's browser. (Planting it on every load, as signedInContext does, would hand every load the original token and make a rotation look like a 400.) */
export async function plantSession(ctx: BrowserContext) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: SUPABASE_ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.aEmail, password: FIXTURES.aPassword }) });
  const session = await res.json() as Record<string, unknown>;
  expect(session?.access_token, `sign-in failed: HTTP ${res.status}`).toBeTruthy();
  await ctx.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* blocked */ } }, [`sb-${projectRef()}-auth-token`, JSON.stringify(session)] as [string, string]);
}

/** the captcha script of the login page is a third party the runner blocks; this answers it with a widget that succeeds at once, so the real form can be submitted (K7) */
export async function stubCaptcha(ctx: BrowserContext) {
  await ctx.route(/challenges\.cloudflare\.com/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: `(function(){var n=0;window.turnstile={render:function(el,o){var id=(typeof el==='string'?el:(el&&el.id)||'?');setTimeout(function(){try{o.callback&&o.callback('qa-captcha-token');(window.__tsDone=window.__tsDone||{})[id]=true}catch(e){}},30);return 'w'+(n++)},reset:function(){},remove:function(){},getResponse:function(){return 'qa-captcha-token'},isExpired:function(){return false},execute:function(){}};var cb=new URL(document.currentScript.src).searchParams.get('onload');if(cb&&window[cb])window[cb]();})();` }));
}

export async function signInThroughTheForm(page: Page) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="login-email"]', { state: 'visible', timeout: 40_000 });
  await page.getByText('Use password instead', { exact: true }).click({ timeout: 15_000 });
  await page.fill('[data-testid="login-email"]', FIXTURES.aEmail);
  await page.fill('input[type=password]', FIXTURES.aPassword);
  /* a person types for seconds; Enter within milliseconds of the password widget rendering beat the check's token and answered "Please complete the verification check" (26 Dec, run 51891337645 shows the form works with the token in): wait for the stubbed check to answer first */
  await page.waitForFunction(() => !!(window as unknown as { __tsDone?: Record<string, boolean> }).__tsDone?.['cf-turnstile-password'], null, { timeout: 20_000 });
  await page.press('input[type=password]', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45_000 });
  await page.waitForTimeout(3_000);
}
export const newContext = async (browser: import('@playwright/test').Browser, init?: () => void, storageState?: Awaited<ReturnType<BrowserContext['storageState']>>) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, ...(storageState ? { storageState } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  if (init) await ctx.addInitScript(init);
  return ctx;
};
export type Look = { tf: string | null; badge: string; tokens: Record<string, number>; clockOffsetMin: number; wantOffsetMin: number };
export async function look(ctx: BrowserContext, offsetMs: number | null, label: string, hold = 0): Promise<{ page: Page; look: Look }> {
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const tokens: Record<string, number> = {};
  page.on('response', (r) => { if (/\/auth\/v1\/token\?grant_type=refresh_token/.test(r.url())) tokens[String(r.status())] = (tokens[String(r.status())] ?? 0) + 1; });
  if (offsetMs !== null && offsetMs !== 0) await page.clock.install({ time: new Date(Date.now() + offsetMs) });
  await page.goto(ARENA, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(14_000 + hold);
  const tf = new URL(page.url()).searchParams.get('tf');
  const badge = await page.evaluate(() => { const b = document.querySelector('.plan-badge:not(.plan-badge-hold)') as HTMLElement | null; return b ? `${b.className.includes('plan-badge-pro') ? 'PRO' : b.className.includes('plan-badge-free') ? 'FREE' : 'other'}` : 'none'; });
  const clockOffsetMin = Math.round((await page.evaluate(() => Date.now()) - Date.now()) / MIN);
  /* THE CLOCK IS ASSERTED, EVERY LOAD: page.clock belongs to the browser CONTEXT, so a page opened after a +2 h page in the same context is still at +2 h even when no offset is asked for (the first K3 read "corrected" loads that were still at +2 h). A load whose clock is not the one the case wants is not a load of that case. */
  const wantOffsetMin = Math.round((offsetMs ?? 0) / MIN);
  const l = { tf, badge, tokens, clockOffsetMin, wantOffsetMin };
  console.log(`[CLOCK3530] ${label}: tf ${tf}, badge ${badge}, refresh calls ${JSON.stringify(tokens)}, page clock ${clockOffsetMin} min from real (wanted ${wantOffsetMin})`);
  return { page, look: l };
}
/* at most 2 refresh calls per load: live code at +2 h made 20-29 in ONE load (a storm that rotates the refresh token every time and trips the hosted project's rate limit), the fix makes 1 */
export const refreshCalls = (l: Look) => Object.values(l.tokens).reduce((a, b) => a + b, 0);
export const clockOk = (l: Look) => Math.abs(l.clockOffsetMin - l.wantOffsetMin) <= 1;
export const signedIn = (l: Look) => clockOk(l) && l.badge === 'PRO' && l.tf === '15m' && !('400' in l.tokens) && !('429' in l.tokens) && refreshCalls(l) <= 2;

