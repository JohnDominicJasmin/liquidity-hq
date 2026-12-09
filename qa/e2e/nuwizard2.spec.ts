/* PM-B46 real-writes run (QA). John said yes in QA's own window to ONE throwaway account on STAGING (dev database, our own test email domain). Real sign-up, real wizard, real writes: nothing on /api/settings,
 * user_settings or user_onboarding is stubbed; only analytics is blocked. Prints [W] lines: status of the sign-up and of both final writes (no tokens, no password, no domain: the logs are public). */
import { test } from '@playwright/test';

test.describe.configure({ timeout: 900_000, retries: 0 });
const log = (t: string) => console.log(`[W] ${t}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const PUBLIC_MAIL = /(^|\.)(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|me|proton|protonmail|aol|msn)\./i;

test('real sign-up and wizard on staging', async ({ browser }) => {
  const base = process.env.E2E_BASE_URL ?? '';
  test.skip(!/staging/.test(base), 'staging only');
  const fixtureEmail = process.env.E2E_USER_A_EMAIL ?? '';
  const domain = fixtureEmail.split('@')[1] ?? '';
  test.skip(!domain || PUBLIC_MAIL.test(domain + '.'), 'no own test email domain found, or it is a public mail provider: not creating an account');
  const stamp = Date.now();
  const local = `qa-wizard-${stamp}`;
  const email = `${local}@${domain}`;
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const password = Array.from({ length: 18 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('') + 'a1!X';
  log(`start ${new Date(stamp).toISOString()}; account ${local}@<test domain>; staging idle probe next`);
  const t0 = Date.now();
  const probe = await fetch(`${base}/api/version`, { headers: { authorization: `Basic ${Buffer.from(`team:${process.env.SITE_GATE_PASSWORD ?? ''}`).toString('base64')}` } }).catch(() => null);
  log(`staging /api/version ${probe?.status ?? 'none'} in ${Date.now() - t0} ms`);

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/\/(ingest|monitoring)(\/|\?|$)|posthog|sentry/, (r) => r.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(10_000);
  const writes: string[] = [];
  page.on('response', async (res) => {
    const u = new URL(res.url()); const m = res.request().method(); const p = u.pathname;
    const isAuth = /\/auth\/v1\//.test(p);
    const watched = /\/auth\/v1\/(signup|token)/.test(p) || /user_settings|user_onboarding|\/api\/settings/.test(p + u.search);
    if (!watched || m === 'OPTIONS') return;
    let body = ''; if (!isAuth) { try { body = clean(await res.text()).slice(0, 160); } catch { /* none */ } }
    const line = `${new Date().toISOString().slice(11, 23)} ${m} ${p.replace(/^\/rest\/v1\//, 'rest:')}${isAuth ? '' : u.search.slice(0, 40)} -> ${res.status()}${body ? ` ${body}` : ''}`;
    writes.push(line); log(line);
  });
  page.on('console', (m) => { if (m.type() === 'error' && /onboarding|settings|save/i.test(m.text())) log(`console.error ${clean(m.text()).slice(0, 160)}`); });

  /* SIGN-UP BY THE SAME API THE FORM CALLS (the staging form is behind a captcha a runner cannot pass); Cloudflare's published test token is what the dev project accepts. Then wait for the account to be usable (QA confirms it from the database if the project asks for an e-mail click). */
  const SB = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''; const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const signup = await fetch(`${SB}/auth/v1/signup`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, gotrue_meta_security: { captcha_token: 'XXXX.DUMMY.TOKEN.XXXX' } }) }).catch(() => null);
  const sj = await signup?.json().catch(() => ({})) as { error_code?: string; msg?: string; code?: number; access_token?: string } | undefined;
  log(`sign-up API: status ${signup?.status ?? 'none'} ${sj?.error_code ?? ''} ${(sj?.msg ?? '').slice(0, 80)}; session returned at once: ${!!sj?.access_token}`);
  if (!signup || signup.status >= 400) { log('sign-up refused: stopping, nothing more written'); return; }
  type Sess = { access_token: string; refresh_token: string; expires_in: number; expires_at?: number; token_type: string; user: unknown };
  let sess: Sess | null = sj?.access_token ? (sj as unknown as Sess) : null;
  for (let i = 0; !sess && i < 36; i++) {
    await new Promise((r) => setTimeout(r, 10_000));
    const g = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }).catch(() => null);
    if (g?.ok) sess = await g.json() as Sess; else if (i % 3 === 0) log(`waiting for the account to be confirmed (${(i + 1) * 10} s): status ${g?.status ?? 'none'}`);
  }
  if (!sess) { log('the account was never usable within 6 minutes: stopping'); return; }
  sess.expires_at = sess.expires_at ?? Math.floor(Date.now() / 1000) + sess.expires_in;
  log(`signed in by password grant; session minted`);
  await ctx.addInitScript((x: string) => { try { localStorage.setItem('sb-wdtjhrilakoitfcezxpx-auth-token', x); } catch { /* private */ } }, JSON.stringify(sess));
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(15_000);
  log(`dashboard opened: path ${new URL(page.url()).pathname}; wizard ${await page.locator('.obw-root').count() > 0}`);

  const root = page.locator('.obw-root');
  if (!(await root.count())) {
    log('the wizard did not appear for this new account. Stopping: nothing more written.');
    await ctx.close(); return;
  }
  /* the five steps, for real */
  await root.getByText(/Select your country/i).first().click().catch(() => {}); await page.waitForTimeout(500); await page.locator('.obw-menu-list > *').nth(2).click().catch(() => {}); await page.waitForTimeout(400);
  await root.getByText('$5k - $25k').first().click().catch(() => {});
  for (let i = 2; i <= 5; i++) {
    const cont = page.locator('.obw-root button:visible, .obw-root a:visible').filter({ hasText: /^\s*Continue\s*$/i }).first(); if (await cont.count()) await cont.click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(1_200);
    await root.locator('.obw-row, button.obw-opt, [role="radio"]').first().click({ timeout: 3_000 }).catch(() => {}); await page.waitForTimeout(600);
    log(`step ${i} reached: ${clean(await root.innerText().catch(() => '')).slice(0, 90)}`);
  }
  const mark = writes.length;
  const launch = page.locator('.obw-root button:visible').filter({ hasText: /launch dashboard/i }).first();
  log(`launch button visible ${await launch.count() > 0}`);
  const tL = Date.now();
  await launch.click({ timeout: 8_000 }).catch((e) => log(`launch click: ${String(e).slice(0, 80)}`));
  for (let s = 0; s < 40; s++) { await page.waitForTimeout(1_000); if (!(await root.count())) break; if (/Couldn.t save/i.test(await root.innerText().catch(() => ''))) { if (s > 24) break; } }
  const tail = clean(await page.locator('body').innerText().catch(() => ''));
  log(`final: ${Math.round((Date.now() - tL) / 1000)} s after Launch; wizard still shown ${await root.count() > 0}; "Couldn't save" shown ${/Couldn.t save your answers/i.test(tail)}; path ${new URL(page.url()).pathname}`);
  log(`writes after Launch: ${writes.slice(mark).length}`);
  await ctx.close();
});
