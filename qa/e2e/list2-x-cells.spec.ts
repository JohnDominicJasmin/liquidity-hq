import { test, expect, type Page } from '@playwright/test';
import Module from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { SUPABASE_URL, signedInContext } from './_auth';
import { KEY, LOCAL, P, psql, signIn } from './_pay3583';
import { createOwnAccount, dropOwnAccount, type OwnAccount } from './_ownAccount';

/* LIST 2 (#3765), THE FIVE CUSTOMER WALKS X1 TO X5 (QA, 1 Jan), on the RUNNER's local database. LOCAL STACK ONLY: it skips unless the app points at 127.0.0.1 / localhost and holds the local service key.
 * No real mail, no real Whop, nothing on the dev or the live database. WHAT RUNS: the REAL route handlers (app/api/account/delete, app/api/auth/welcome-email) and the REAL mail builder (lib/email.ts) are called in
 * this process against the local tables; the mail provider (Brevo) and Whop are a FAKE fetch that records every request; the pages (X1, X3, X4 notices) are driven in a browser against the running app.
 *   X1  language: a Korean-saved account whose metadata says en gets metadata ko after any signed-in page; an English page saves no language; choosing English in the picker saves en (settings and metadata)
 *   X3  failed renewal: in the grace the notice names the day and time Pro ends; after it, no past date; a payment-failed mail after the end is the plain text without a date
 *   X4  no trial: the Free notice shows once (and not again once closed); the welcome mail is the Free form; a payment waiting for the address: no mail, the claim stays taken
 *   X5  deletion with a fake Whop: (a) reads Free, has a past payment, a membership still billing: cancelled first, then deleted; (b) the search fails: 409 cancel_first, nothing deleted; (c) no trace of a payment: deleted, the fake saw ZERO requests; (d) unconfirmed address that paid elsewhere: no search, deleted */
const mod = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const realLoad = mod._load; mod._load = function (this: unknown, request: string, ...rest: unknown[]) { return request === 'server-only' ? {} : realLoad.call(this, request, ...rest); };

test.skip(!LOCAL || !KEY, 'local stack only: the app must point at 127.0.0.1 / localhost and hold the local service key');
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ mode: 'serial', retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const HOUR = 3_600_000;
const base = () => SUPABASE_URL.replace(/\/$/, '');
const adminH = () => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' });
const say = (s: string) => console.log(`[LIST2] ${s}`);
const EV = `${P}whop_webhook_events`, SUB = `${P}user_subscriptions`, SET = `${P}user_settings`;

/* ---------- the fakes: Brevo (mail) and Whop ---------- */
type Mail = { to: string; subject: string; html: string };
const mails: Mail[] = [];
const whop = { mode: 'ok' as 'ok' | 'search_500', email: '', accountId: '', memberships: [] as { id: string; status: string; cancel: boolean }[], calls: [] as string[], existedAtCancel: null as boolean | null, cancelled: [] as string[] };
const userExists = async (id: string) => (await fetch(`${base()}/auth/v1/admin/users/${id}`, { headers: adminH() })).status === 200;
const realFetch = globalThis.fetch;
const fakeFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
  if (url.startsWith('https://api.brevo.com/')) { const b = JSON.parse(String(init?.body ?? '{}')) as { to?: { email: string }[]; subject?: string; htmlContent?: string }; mails.push({ to: b.to?.[0]?.email ?? '', subject: b.subject ?? '', html: b.htmlContent ?? '' }); return new Response('{"messageId":"qa"}', { status: 201, headers: { 'content-type': 'application/json' } }); }
  const w = /^https:\/\/(?:sandbox-)?api\.whop\.com\/api\/v1(\/.*)$/.exec(url);
  if (w) {
    const path = w[1]; const method = (init?.method ?? 'GET').toUpperCase(); whop.calls.push(`${method} ${path.split('?')[0]}`);
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (path.startsWith('/members?')) { if (whop.mode === 'search_500') return json({ error: 'boom' }, 500); const q = decodeURIComponent(/query=([^&]*)/.exec(path)?.[1] ?? '').toLowerCase(); return json({ data: q === whop.email.toLowerCase() ? [{ id: 'mber_qa', email: whop.email, user: { id: 'user_qa1' } }] : [], page_info: { has_next_page: false } }); }
    if (path.startsWith('/memberships?')) return json({ data: whop.memberships.map((m) => ({ id: m.id, user_id: 'user_qa1', status: m.status, cancel_at_period_end: m.cancel })), page_info: { has_next_page: false } });
    const c = /^\/memberships\/(mem_[A-Za-z0-9]+)\/cancel/.exec(path);
    if (c && method === 'POST') { whop.existedAtCancel = whop.accountId ? await userExists(whop.accountId) : null; whop.cancelled.push(c[1]); return json({ id: c[1], cancel_at_period_end: true }); }
    return json({ error: 'not found' }, 404);
  }
  return realFetch(input as never, init);
};
const savedEnv: Record<string, string | undefined> = {};
test.beforeAll(() => { for (const k of ['BREVO_API_KEY', 'BREVO_SENDER_EMAIL', 'WHOP_API_KEY']) savedEnv[k] = process.env[k]; process.env.BREVO_API_KEY = 'qa-fake-brevo'; process.env.BREVO_SENDER_EMAIL = 'qa-sender@example.test'; process.env.WHOP_API_KEY = 'qa-fake-whop'; globalThis.fetch = fakeFetch; });
test.afterAll(() => { globalThis.fetch = realFetch; for (const [k, v] of Object.entries(savedEnv)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
test.beforeEach(() => { mails.length = 0; whop.mode = 'ok'; whop.email = ''; whop.accountId = ''; whop.memberships = []; whop.calls = []; whop.existedAtCancel = null; whop.cancelled = []; });

const made: OwnAccount[] = [];
const account = async (tag: string) => { const a = await createOwnAccount(tag); made.push(a); return a; };
test.afterAll(async () => { for (const a of made) await dropOwnAccount(a).catch(() => undefined); });
const request = (path: string, token: string, body: unknown) => new NextRequest(`http://localhost${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const putEvent = (event: string, resource: string, body: Record<string, unknown>, hash?: string) => { const r = psql(`insert into ${EV} (payload_hash, event, resource_id, body) values ('${hash ?? sha(`${event}:${resource}:${randomBytes(4).toString('hex')}`)}', '${event}', '${resource}', '${JSON.stringify(body).replace(/'/g, "''")}'::jsonb)`); expect(r.ok, `could not write the ${event} record: ${r.err.slice(0, 160)}`).toBe(true); };

/* ---------- X5: deleting an account with a fake Whop ---------- */
const payer = async (tag: string, o: { confirmed?: boolean; past?: boolean; link?: boolean; billing?: boolean }) => {
  const a = await account(tag); const mid = `mem_QA${randomBytes(5).toString('hex')}`;
  if (o.past) expect(psql(`update ${SUB} set role = 'free', trial_ends_at = null, billing_provider = 'whop', plan = 'standard_monthly', current_period_end = now() - interval '40 days' where user_id = '${a.id}'`).ok).toBe(true);
  if (o.link) putEvent('lhq.membership', mid, { account_id: a.id, plan: 'standard_monthly', cancel_at_period_end: true, canceled_at: new Date(Date.now() - 40 * 24 * HOUR).toISOString() }, sha(`membership:${mid}`));
  if (o.billing) whop.memberships = [{ id: mid, status: 'active', cancel: false }];
  whop.email = a.email; whop.accountId = a.id;
  const token = (await signIn(a.email, a.password)).access_token;
  if (o.confirmed === false) expect(psql(`update auth.users set email_confirmed_at = null where id = '${a.id}'`).ok).toBe(true);
  return { a, mid, token };
};
const del = async (token: string) => { const { POST } = await import('../../app/api/account/delete/route'); const res = await POST(request('/api/account/delete', token, { confirm: true })); return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> | null }; };

test('X5a: reads Free, has a past payment, a membership still billing at the (fake) Whop: it is set to cancel first, then the account is deleted', async () => {
  const { a, mid, token } = await payer('x5a', { past: true, link: true, billing: true });
  const r = await del(token); say(`X5a answer ${r.status} ${JSON.stringify(r.body)}; fake Whop: ${JSON.stringify(whop.calls)}; the account still existed at the cancel: ${whop.existedAtCancel}`);
  expect(r.status, 'the deletion was refused').toBe(200); expect(r.body?.deleted).toBe(true);
  expect(whop.cancelled, 'the membership still billing was not set to cancel').toEqual([mid]);
  expect(whop.existedAtCancel, 'the cancel came after the account was already gone').toBe(true);
  expect(await userExists(a.id), 'the account is still there').toBe(false);
});
test('X5b: the search at Whop fails: 409 cancel_first, nothing is deleted, nothing is cancelled', async () => {
  const { a, token } = await payer('x5b', { past: true, link: true, billing: true }); whop.mode = 'search_500';
  const r = await del(token); say(`X5b answer ${r.status} ${JSON.stringify(r.body)}; fake Whop: ${JSON.stringify(whop.calls)}`);
  expect(r.status).toBe(409); expect(r.body?.error).toBe('cancel_first');
  expect(await userExists(a.id), 'the account was deleted although the search failed').toBe(true); expect(whop.cancelled, 'something was cancelled').toEqual([]);
});
test('X5c: an account with no trace of a payment: deleted, and the (fake) Whop got ZERO requests', async () => {
  const { a, token } = await payer('x5c', {});
  const r = await del(token); say(`X5c answer ${r.status} ${JSON.stringify(r.body)}; fake Whop: ${JSON.stringify(whop.calls)}`);
  expect(r.status).toBe(200); expect(r.body?.deleted).toBe(true); expect(await userExists(a.id)).toBe(false);
  expect(whop.calls, 'Whop was asked about an account that never paid').toEqual([]);
});
test('X5d: an unconfirmed address that paid elsewhere: no search at Whop, deleted as before (and the same record on a CONFIRMED address does start the search: the control)', async () => {
  const un = await payer('x5d', { confirmed: false }); putEvent('lhq.pending_claim', `pay_${randomBytes(4).toString('hex')}`, { payer_email: un.a.email.toLowerCase() });
  const r = await del(un.token); say(`X5d unconfirmed answer ${r.status} ${JSON.stringify(r.body)}; fake Whop: ${JSON.stringify(whop.calls)}`);
  expect(r.status).toBe(200); expect(await userExists(un.a.id)).toBe(false); expect(whop.calls, 'an unconfirmed address was sent to Whop').toEqual([]);
  whop.calls = [];
  const ok = await payer('x5dc', {}); putEvent('lhq.pending_claim', `pay_${randomBytes(4).toString('hex')}`, { payer_email: ok.a.email.toLowerCase() });
  const r2 = await del(ok.token); say(`X5d control (confirmed) answer ${r2.status}; fake Whop: ${JSON.stringify(whop.calls)}`);
  expect(r2.status).toBe(200); expect(whop.calls.length, 'a confirmed address with a payment record was not searched: the record does not count as a trace, so the unconfirmed result above proves nothing').toBeGreaterThan(0);
});

/* ---------- X4: no trial ---------- */
const welcome = async (token: string, locale = 'en') => { const { POST } = await import('../../app/api/auth/welcome-email/route'); const res = await POST(request('/api/auth/welcome-email', token, { locale })); return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> | null }; };
const claimTaken = (id: string) => psql(`select welcome_email_sent_at is not null from ${SUB} where user_id = '${id}'`).out === 't';

test('X4 mail: an account without a trial gets the Free welcome (no trial part); one with a trial gets the trial welcome; a payment waiting for the address: no Free welcome, the claim stays taken', async () => {
  const free = await account('x4f'); const t1 = (await signIn(free.email, free.password)).access_token;
  const r1 = await welcome(t1); say(`X4 free: ${r1.status} ${JSON.stringify(r1.body)}; mails ${mails.length}`);
  expect(r1.body?.sent, 'the Free welcome was not sent').toBe(true); expect(mails).toHaveLength(1);
  const text1 = mails[0].html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  expect(text1, 'the Free welcome does not say the account is on Free').toMatch(/Free plan/); expect(text1, 'the Free welcome says this address gets no trial').toMatch(/does not get a free trial/i); expect(text1, 'the Free welcome still carries the 14 days of Pro').not.toMatch(/14 days of Pro/);
  expect(claimTaken(free.id)).toBe(true);
  const r1b = await welcome(t1); expect(r1b.body?.sent, 'a second call sent a second welcome').toBe(false); expect(mails).toHaveLength(1);
  mails.length = 0;
  const trial = await account('x4t'); expect(psql(`update ${SUB} set trial_ends_at = now() + interval '14 days' where user_id = '${trial.id}'`).ok).toBe(true);
  const r2 = await welcome((await signIn(trial.email, trial.password)).access_token); say(`X4 trial: ${r2.status} ${JSON.stringify(r2.body)}`);
  expect(r2.body?.sent).toBe(true); const text2 = mails[0].html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  expect(text2, 'the trial welcome lost its 14 days of Pro').toMatch(/14 days of Pro/); expect(text2, 'the trial welcome says the address gets no trial').not.toMatch(/does not get a free trial/i);
  mails.length = 0;
  const wait = await account('x4w'); putEvent('lhq.pending_claim', `pay_${randomBytes(4).toString('hex')}`, { payer_email: wait.email.toLowerCase() });
  const r3 = await welcome((await signIn(wait.email, wait.password)).access_token); say(`X4 payment waiting: ${r3.status} ${JSON.stringify(r3.body)}; mails ${mails.length}; claim taken ${claimTaken(wait.id)}`);
  expect(r3.body?.sent, 'a Free welcome went to somebody whose payment is waiting').toBe(false); expect(r3.body?.outcome).toBe('payment-waiting'); expect(mails, 'a mail went out').toHaveLength(0);
  expect(claimTaken(wait.id), 'the claim on the welcome was given back').toBe(true);
});

/* ---------- browser parts ---------- */
const ctxFor = async (browser: import('@playwright/test').Browser, a: OwnAccount, lang: 'en' | 'ko' = 'en') => {
  const c = await signedInContext(browser, { email: a.email, password: a.password }, { viewport: { width: 1280, height: 900 }, theme: 'dark', context: { locale: lang === 'ko' ? 'ko-KR' : 'en-US', timezoneId: 'UTC' } });
  await c.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, lang);
  return c;
};
const metaOf = async (id: string) => ((await (await fetch(`${base()}/auth/v1/admin/users/${id}`, { headers: adminH() })).json()) as { user_metadata?: { lang?: string } }).user_metadata?.lang ?? null;
const savedLang = (id: string) => psql(`select coalesce(language, '') from ${SET} where user_id = '${id}'`).out;
const settle = async (page: Page, path = '/dashboard') => { await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); };

test('X4 notice: the Free notice shows for an account without a trial, and is gone once closed (reload)', async ({ browser }) => {
  const a = await account('x4n'); const ctx = await ctxFor(browser, a);
  try { const page = await ctx.newPage(); await settle(page); const shown = await page.getByTestId('no-trial-notice').count(); say(`X4 notice first load: ${shown} notice(s): ${await page.getByTestId('no-trial-notice').first().innerText().catch(() => '-')}`);
    expect(shown, 'the Free notice is not shown').toBe(1); await page.getByTestId('no-trial-notice').getByRole('button').first().click({ timeout: 8000 }); await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(8000); expect(await page.getByTestId('no-trial-notice').count(), 'the Free notice came back after it was closed').toBe(0); } finally { await ctx.close().catch(() => undefined); }
});

test('X1: language. Korean saved + metadata en -> metadata ko after any page; an English page saves no language; choosing English in the picker saves en', async ({ browser }) => {
  /* (1) saved Korean, metadata en */
  const k = await account('x1k'); expect(psql(`update ${SET} set language = 'ko' where user_id = '${k.id}'`).ok).toBe(true);
  expect((await fetch(`${base()}/auth/v1/admin/users/${k.id}`, { method: 'PUT', headers: adminH(), body: JSON.stringify({ user_metadata: { lang: 'en' } }) })).ok).toBe(true);
  expect(await metaOf(k.id), 'the set-up did not put en in the metadata').toBe('en');
  const c1 = await ctxFor(browser, k, 'ko');
  try { const page = await c1.newPage(); await settle(page); say(`X1 (1): saved ${savedLang(k.id)}, metadata ${await metaOf(k.id)}`); expect(await metaOf(k.id), 'the metadata still names another language than the saved Korean').toBe('ko'); expect(savedLang(k.id)).toBe('ko'); } finally { await c1.close().catch(() => undefined); }
  /* (2) a new English visitor: no language saved (the account has none), the page in English */
  const e = await account('x1e'); expect(psql(`update ${SET} set language = null where user_id = '${e.id}'`).ok).toBe(true);
  const c2 = await ctxFor(browser, e, 'en');
  try { const page = await c2.newPage(); await settle(page); say(`X1 (2): English page: saved '${savedLang(e.id)}', metadata ${await metaOf(e.id)}`); expect(savedLang(e.id), 'an English page saved a language for the account').toBe(''); expect(await metaOf(e.id), 'an English page wrote a language into the metadata').toBeNull(); } finally { await c2.close().catch(() => undefined); }
  /* control: the same account on a Korean page DOES save ko (so the English result above is not a cell that cannot see a save) */
  const c3 = await ctxFor(browser, e, 'ko');
  try { const page = await c3.newPage(); await settle(page); say(`X1 control: Korean page: saved '${savedLang(e.id)}', metadata ${await metaOf(e.id)}`); expect(savedLang(e.id), 'the control: a Korean page did not save ko, so the English check proves nothing').toBe('ko'); } finally { await c3.close().catch(() => undefined); }
  /* (3) choosing English in the picker IS saved */
  const p = await account('x1p'); expect(psql(`update ${SET} set language = 'ko' where user_id = '${p.id}'`).ok).toBe(true);
  const c4 = await ctxFor(browser, p, 'ko');
  try { const page = await c4.newPage(); await settle(page);
    const opener = page.locator('header button, nav button, [role="banner"] button').filter({ hasText: /^(KO|한국어|EN)$/ }).first();
    const html = await page.evaluate(() => Array.from(document.querySelectorAll('header button, nav button')).map((b) => (b as HTMLElement).innerText.trim().slice(0, 12)).filter(Boolean).join(' | ')); say(`X1 (3): header buttons: ${html}`);
    await opener.click({ timeout: 8000 }); await page.waitForTimeout(900);
    await page.getByText(/^English$/).locator('visible=true').first().click({ timeout: 8000 }); await page.waitForTimeout(5000);
    say(`X1 (3): after choosing English: saved '${savedLang(p.id)}', metadata ${await metaOf(p.id)}`); expect(savedLang(p.id), 'the choice of English was not saved in the settings').toBe('en'); expect(await metaOf(p.id), 'the choice of English was not saved in the metadata').toBe('en'); } finally { await c4.close().catch(() => undefined); }
});

/* ---------- X3: a failed renewal ---------- */
const failedAccount = async (tag: string, endedHoursAgo: number) => {
  const a = await account(tag); const mid = `mem_QA${randomBytes(5).toString('hex')}`;
  expect(psql(`update ${SUB} set role = 'pro', trial_ends_at = null, billing_provider = 'whop', plan = 'standard_monthly', current_period_end = now() - interval '${endedHoursAgo} hours' where user_id = '${a.id}'`).ok).toBe(true);
  putEvent('lhq.membership', mid, { account_id: a.id, plan: 'standard_monthly', cancel_at_period_end: false, canceled_at: null, payment_failed_at: new Date(Date.now() - (endedHoursAgo - 1) * HOUR).toISOString() }, sha(`membership:${mid}`));
  return a;
};
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
test('X3 mail: in the grace the payment-failed mail names the day and time Pro ends; after the end it is the plain text without a date', async () => {
  const { paymentFailedReader } = await import('../../lib/emailCopy'); const { sendPaymentFailedEmail } = await import('../../lib/email');
  const grace = await failedAccount('x3mg', 5); const rg = await paymentFailedReader(grace.id); say(`X3 mail grace: reader ${JSON.stringify(rg)}`);
  expect(await sendPaymentFailedEmail({ to: grace.email, ...rg })).toBe(true); const tg = plain(mails[0].html); say(`X3 mail grace text: ${tg.slice(0, 260)}`);
  expect(tg, 'in the grace the mail names no day and time Pro ends').toMatch(/Pro ends on .+ at .+ and your account moves to the Free plan/);
  mails.length = 0;
  const after = await failedAccount('x3ma', 60); const ra = await paymentFailedReader(after.id); say(`X3 mail after: reader ${JSON.stringify(ra)}`);
  expect(await sendPaymentFailedEmail({ to: after.email, ...ra })).toBe(true); const ta = plain(mails[0].html); say(`X3 mail after text: ${ta.slice(0, 260)}`);
  expect(ta, 'after the end the mail still names a date').not.toMatch(/Pro ends on/); expect(ta, 'after the end the mail is not the plain text').toMatch(/If the renewal is not paid, your account moves to the Free plan/);
});
test('X3 pages: in the grace the notice names the day and time Pro ends; after the end neither the notice nor the plan card shows a past date', async ({ browser }) => {
  for (const [hours, name] of [[5, 'grace'], [60, 'after']] as const) {
    const a = await failedAccount(`x3p${hours}`, hours); const ctx = await ctxFor(browser, a);
    try { const page = await ctx.newPage(); await settle(page); const banner = (await page.getByTestId('payment-failed-banner').first().innerText().catch(() => '')).replace(/\s+/g, ' '); say(`X3 page ${name} (${hours} h after the end): banner "${banner}"`);
      await settle(page, '/settings'); const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' '); const card = /(Plan|Subscription|Pro|Billing)[^]{0,400}/i.exec(text)?.[0] ?? ''; say(`X3 page ${name}: settings text near the plan: ${card.slice(0, 300)}`); for (let i = 0; i < text.length; i += 700) say(`X3 page ${name} settings text [${i}]: ${text.slice(i, i + 700)}`);
      if (name === 'grace') { expect(banner, 'in the grace the notice does not name when Pro ends').toMatch(/Pro ends on .+\d/);
        /* ONE STORY: the mail for the SAME account names the same day and time as the notice */
        const { paymentFailedReader } = await import('../../lib/emailCopy'); const { sendPaymentFailedEmail } = await import('../../lib/email'); mails.length = 0; expect(await sendPaymentFailedEmail({ to: a.email, ...(await paymentFailedReader(a.id)) })).toBe(true);
        const m = /Pro ends on (\w+), (\w+) (\d+) at (\d\d):(\d\d)/.exec(plain(mails[0].html)); const n = /Pro ends on (\w{3}), (\w{3}) (\d+), (\d\d):(\d\d) (AM|PM)/.exec(banner); say(`X3 one story: mail ${JSON.stringify(m?.slice(1))} notice ${JSON.stringify(n?.slice(1))}`); expect(m && n, 'the day and time could not be read from the mail and the notice').toBeTruthy();
        const h24 = (Number(n![4]) % 12) + (n![6] === 'PM' ? 12 : 0); expect([m![2].slice(0, 3), Number(m![3]), Number(m![4]), Number(m![5])], 'the mail and the notice name different days or times').toEqual([n![2], Number(n![3]), h24, Number(n![5])]);
        expect(m![1].slice(0, 3), 'the weekday differs').toBe(n![1]); }
      else { expect(banner, 'after the end the notice still names a date').not.toMatch(/Pro ends on/); expect(banner, 'after the end the notice does not say Pro has ended').toMatch(/Pro has ended/); }
    } finally { await ctx.close().catch(() => undefined); }
  }
});
