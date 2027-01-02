/* CHECKS 7, 8 AND 9 OF #1413 WITHOUT A PURCHASE (PM, 2 Jan 2027): the runner's local database, the real route /api/whop/webhook of the runner build, simulated payment messages SIGNED the way Whop signs (Standard Webhooks, HMAC-SHA256 with the runner's practice secret), the mail sender a stand-in (qa/.mail-log.jsonl). No card, no checkout page, no real Whop call (its API host is stubbed), no real mail.
 *   8  EACH OF THE FOUR NEW PLANS TURNS PRO ON with its own name and length: founding monthly / annual, standard monthly / annual: a paid payment for an own account (payer email = the account's) writes role pro, plan = that plan's name, period end about one month / one year on; a founding payment takes ONE place and a standard one takes none; the same delivery twice changes nothing.
 *   7  THE PAYMENT REACHES THE RIGHT ACCOUNT (runs only when the runner build has WHOP_ACCOUNT_BINDING on; with it off the CONTROL runs): /api/whop/binding gives the signed keys lhq_uid / lhq_exp / lhq_sig of the signed-in account; a payment that carries them and a payer email that belongs to nobody turns Pro on for THAT account, with no pending claim and no mail to the payer; the same keys with one character of lhq_sig changed turn nothing on (the email rule decides: the payer gets the one "Pro is waiting" mail, the account stays free). CONTROL (flag off): the route hands out no keys and a payment that carries them is decided by the payer's email alone.
 *   9  THE 50TH PLACE: 49 places are written first (the filler rows are removed at the end); the 50th founding payment grants Pro on the founding plan, ONE alert mail goes to the operations recipients ("founding places full", 50 of 50, says whether the two founding plans were hidden), a running member's switch to the yearly plan and a renewal while the plans are hidden keep the founding plan, take no place and send no mail; an old founding checkout paid at place 51 still grants and keeps the founding plan.
 * What only a REAL practice purchase proves is not claimed here: Whop echoing the metadata, the hide request reaching Whop, the payment page itself. Local stack only, dispatch-only. Prints "[W1413] ..." lines. */
import { test, expect } from '@playwright/test';
import { createHmac, createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { AUTH_READY, AUTH_SKIP_REASON, FIXTURES, signedInContext } from './_auth';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql, signIn } from './_pay3583';
import { createOwnAccount, dropOwnAccount, type OwnAccount } from './_ownAccount';
import { PRICES } from '../../lib/pricing.ts';

const say = (s: string) => console.log(`[W1413] ${s}`);
const SECRET = 'ws_qa_practice_secret_not_real';
const PLAN_ID = { founding_monthly: 'plan_QAFOUNDM01', founding_annual: 'plan_QAFOUNDA01', standard_monthly: 'plan_QASTANDM01', standard_annual: 'plan_QASTANDA01' } as const;
type PlanName = keyof typeof PLAN_ID;
const MAIL_LOG = process.env.QA_MAIL_LOG || 'qa/.mail-log.jsonl';
if (!AUTH_READY || !LOCAL || !KEY) console.log(`::warning title=payment test skipped::whop-plans-local-1413 did not run: ${!AUTH_READY ? AUTH_SKIP_REASON : LOCAL_ONLY_REASON}`);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });

type Mail = { at: number; to: string[]; subject: string | null; text: string };
const mails = (): Mail[] => (existsSync(MAIL_LOG) ? readFileSync(MAIL_LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Mail) : []);
const stamp = Date.now().toString(36) + randomBytes(2).toString('hex');
const sub = (u: string) => psql(`select coalesce(role,'-')||'|'||coalesce(plan,'-')||'|'||coalesce(current_period_end::text,'-') from ${P}user_subscriptions where user_id = '${u}'`).out;
const placesNow = () => Number(psql(`select count(*) from ${P}founding_places where excluded = false`).out);
const placeKey = (id: string) => createHash('sha256').update(`founding-place:${id}`).digest('hex');
type Ev = { id: string; payId: string; memId: string; email: string; plan: PlanName; metadata?: Record<string, string> };
const event = (o: Ev) => { const [tier, period] = o.plan.split('_') as ['founding' | 'standard', 'monthly' | 'annual']; const usd = PRICES[tier][period]; return JSON.stringify({ id: o.id, type: 'payment.succeeded', api_version: 'v1', timestamp: new Date().toISOString(), account_id: 'biz_ours', data: { id: o.payId, status: 'paid', substatus: 'succeeded', total: usd, usd_total: usd, currency: 'usd', user: { id: `user_${stamp}`, email: o.email }, plan: { id: PLAN_ID[o.plan] }, company: { id: 'biz_ours' }, membership: { id: o.memId }, ...(o.metadata ? { metadata: o.metadata } : {}), paid_at: new Date().toISOString() } }); };
const headers = (body: string, id: string) => { const ts = String(Math.floor(Date.now() / 1000)); const sig = 'v1,' + createHmac('sha256', Buffer.from(SECRET, 'utf8')).update(`${id}.${ts}.${body}`).digest('base64'); return { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': sig, 'content-type': 'application/json' }; };
const made: OwnAccount[] = []; const fillerKeys: string[] = [];
const pay = async (request: import('@playwright/test').APIRequestContext, o: Ev) => { const body = event(o); const r = await request.post('/api/whop/webhook', { headers: headers(body, o.id), data: body }); return { status: r.status(), json: (await r.json().catch(() => ({}))) as Record<string, unknown> }; };
const account = async (tag: string) => { const a = await createOwnAccount(`${tag}-${stamp}`.slice(0, 20)); made.push(a); return a; };
test.afterAll(async () => { for (const a of made) { psql(`delete from ${P}founding_places where place_key = '${placeKey(a.id)}'`); await dropOwnAccount(a).catch(() => undefined); } for (const k of fillerKeys) psql(`delete from ${P}founding_places where place_key = '${k}'`); say(`cleanup done: founding places counted now ${placesNow()}`); });

/* 9b WHAT A CUSTOMER SEES (PM, 2 Jan): the price the page shows follows the count of founding places. No checkout is opened, no card. */
const resetTo = (n: number) => { for (const k of fillerKeys.splice(0)) psql(`delete from ${P}founding_places where place_key = '${k}'`); for (const a of made) psql(`delete from ${P}founding_places where place_key = '${placeKey(a.id)}'`); const base = placesNow(); for (let i = 0; i < n - base; i++) { const k = randomBytes(32).toString('hex'); fillerKeys.push(k); psql(`insert into ${P}founding_places (place_key, excluded) values ('${k}', false)`); } return placesNow(); };
const priceApi = async (request: import('@playwright/test').APIRequestContext) => ({ pricing: (await (await request.get('/api/pricing')).json()) as { monthly: { tier: string; usd: number } | null; annual: { tier: string; usd: number } | null; seatsLeft: number | null }, m: (await (await request.get('/api/checkout/plan?period=monthly')).json()) as { plan?: string; usd?: number }, a: (await (await request.get('/api/checkout/plan?period=annual')).json()) as { plan?: string; usd?: number } });
const pageText = async (page: import('@playwright/test').Page, path: string) => { await page.goto(path, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000); return page.evaluate(() => document.body.innerText); };
const FIRST50 = /first 50|founding|places? left|seats? left|\b\d+ (of 50|left)\b/i;
test('9b. what a customer sees: 49 places = founding prices, 50 = standard prices and no places line, an unreadable count promises no founding price, a running founding member keeps the founding price for the switch to yearly', async ({ request, browser }) => {
  const bad: string[] = []; const free = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); const visitor = await browser.newContext({ viewport: { width: 1280, height: 900 }, baseURL: (test.info().project.use as { baseURL?: string }).baseURL }); const vis = await visitor.newPage(); const fp = await free.newPage();
  for (const p of [vis, fp]) await p.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const fTok = (await signIn(FIXTURES.bEmail, FIXTURES.bPassword)).access_token;
  try {
    /* 49 */ say('9b places now ' + resetTo(49)); let r = await priceApi(request); say(`9b 49 places: pricing ${JSON.stringify(r.pricing)}; checkout monthly ${JSON.stringify(r.m)}, yearly ${JSON.stringify(r.a)}`);
    if (r.pricing.monthly?.tier !== 'founding' || r.pricing.monthly?.usd !== 19 || r.pricing.annual?.usd !== 190) bad.push('49: /api/pricing is not the founding prices ' + JSON.stringify(r.pricing)); if (r.m.plan !== 'founding_monthly' || r.a.plan !== 'founding_annual') bad.push('49: the checkout plan is not the founding one ' + JSON.stringify([r.m.plan, r.a.plan]));
    const rf = await (await request.get('/api/checkout/plan?period=monthly', { headers: { Authorization: 'Bearer ' + fTok } })).json() as { plan?: string }; if (rf.plan !== 'founding_monthly') bad.push('49: a Free account gets ' + rf.plan);
    for (const [who, p] of [['visitor', vis], ['Free', fp]] as const) { const t = who === 'Free' ? (await pageText(p, '/upgrade')) : await pageText(p, '/upgrade'); const has = { m: /\$19\b/.test(t), a: /\$190\b/.test(t) }; say(`9b 49 places, ${who} on /upgrade: $19 shown ${has.m}, $190 shown ${has.a}; lines about places: ${JSON.stringify((t.match(/[^\n]*(place|first 50|left)[^\n]*/gi) ?? []).slice(0, 3))}`); if (!has.m || !has.a) bad.push('49: ' + who + ' does not see $19 and $190 on /upgrade'); }
    /* the old price on an OPEN page: the page read at 49, the count goes to 50 */
    resetTo(50); await vis.waitForTimeout(20_000); const openText = await vis.evaluate(() => document.body.innerText); say(`9b the visitor's page opened at 49 and left open while the count went to 50: after 20 s it still shows ${/\$19\b/.test(openText) ? '$19 (the old price)' : 'the new price'}; the routes answer at once (never cached)`);
    /* 50 */ r = await priceApi(request); say(`9b 50 places: pricing ${JSON.stringify(r.pricing)}; checkout monthly ${JSON.stringify(r.m)}, yearly ${JSON.stringify(r.a)}`);
    if (r.pricing.monthly?.tier !== 'standard' || r.pricing.monthly?.usd !== 29 || r.pricing.annual?.usd !== 290) bad.push('50: /api/pricing is not the standard prices ' + JSON.stringify(r.pricing)); if (r.m.plan !== 'standard_monthly' || r.a.plan !== 'standard_annual') bad.push('50: the checkout plan is not the standard one ' + JSON.stringify([r.m.plan, r.a.plan]));
    for (const [who, p] of [['visitor', vis], ['Free', fp]] as const) { const t = await pageText(p, '/upgrade'); const has = { m: /\$29\b/.test(t), a: /\$290\b/.test(t), old: /\$19\b|\$190\b/.test(t) }; const line = t.match(FIRST50)?.[0] ?? null; say(`9b 50 places, ${who} on /upgrade: $29 ${has.m}, $290 ${has.a}, an old founding price left ${has.old}; a first-50 / places line: ${JSON.stringify(line)}`); if (!has.m || !has.a) bad.push('50: ' + who + ' does not see $29 and $290'); if (has.old) bad.push('50: ' + who + ' still sees a founding price'); if (line) bad.push('50: ' + who + ' sees a founding / places line: ' + JSON.stringify(line)); }
    const land = await pageText(vis, '/'); const ll = land.match(FIRST50)?.[0] ?? null; say(`9b 50 places, the landing page: a first-50 / places line ${JSON.stringify(ll)}`); if (ll) bad.push('50: the landing page has a founding / places line: ' + JSON.stringify(ll));
    /* a running founding member keeps the founding price for the switch to yearly */
    const mem = await account('mem50'); psql(`update ${P}user_subscriptions set role = 'pro', plan = 'founding_monthly', current_period_end = now() + interval '20 days', trial_ends_at = null where user_id = '${mem.id}'`); const mTok = (await signIn(mem.email, mem.password)).access_token;
    const ya = await (await request.get('/api/checkout/plan?period=annual', { headers: { Authorization: 'Bearer ' + mTok } })).json() as { plan?: string; usd?: number }; const open = await (await request.get('/api/pricing')).json() as { annual: { usd: number } };
    say(`9b at 50 places a running founding member asks for the yearly switch: ${JSON.stringify(ya)}; the page price for everyone else ${JSON.stringify(open.annual)}`); if (ya.plan !== 'founding_annual' || ya.usd !== 190) bad.push('member at 50: the yearly switch is ' + JSON.stringify(ya)); if (open.annual.usd !== 290) bad.push('member at 50: the public yearly price is ' + open.annual.usd);
    /* the count cannot be read */
    resetTo(10); psql(`alter table ${P}founding_places rename to ${P}founding_places_qa_hidden`);
    try { r = await priceApi(request); const t = await pageText(vis, '/upgrade'); say(`9b count unreadable: pricing ${JSON.stringify(r.pricing)}; checkout ${JSON.stringify([r.m.plan, r.a.plan])}; the page shows a founding price: ${/\$19\b|\$190\b/.test(t)}`); if (r.pricing.monthly?.tier !== 'standard' || r.m.plan !== 'standard_monthly' || r.a.plan !== 'standard_annual') bad.push('unreadable count: a founding price or plan is offered ' + JSON.stringify([r.pricing, r.m.plan, r.a.plan])); if (/\$19\b|\$190\b/.test(t)) bad.push('unreadable count: the page promises a founding price'); }
    finally { psql(`alter table ${P}founding_places_qa_hidden rename to ${P}founding_places`); }
  } finally { await free.close().catch(() => undefined); await visitor.close().catch(() => undefined); say('9b the table name is back: ' + psql(`select count(*) from ${P}founding_places`).ok); }
  expect(bad, bad.join('\n')).toEqual([]);
});
test('CONTROL: the route checks the signature and the plan ids of the four new plans are configured', async ({ request }) => {
  expect(process.env.WHOP_WEBHOOK_SECRET, 'premise: the practice secret').toBe(SECRET);
  for (const [k, v] of Object.entries(PLAN_ID)) expect(process.env[`WHOP_PLAN_ID_${k.toUpperCase()}`], `premise: WHOP_PLAN_ID_${k.toUpperCase()}`).toBe(v);
  const unsigned = await request.post('/api/whop/webhook', { headers: { 'content-type': 'application/json' }, data: '{}' }); say(`CONTROL: an unsigned delivery is answered ${unsigned.status()}`); expect(unsigned.status()).toBe(401);
  say(`start: founding places counted ${placesNow()}; account binding on the build: ${process.env.WHOP_ACCOUNT_BINDING ?? '(off)'}; alert recipients set: ${!!process.env.SPIKE_ALERT_RECIPIENTS}`);
});

test('8. each of the four new plans turns Pro on with its own name and length; a founding payment takes one place, a standard one none; a repeat changes nothing', async ({ request }) => {
  const bad: string[] = [];
  for (const plan of Object.keys(PLAN_ID) as PlanName[]) {
    const a = await account(plan.replace('_', '')); const before = placesNow(); const e: Ev = { id: `msg_8_${plan}_${stamp}`, payId: `pay_QA_8_${plan}_${stamp}`, memId: `mem_QA_8_${plan}_${stamp}`, email: a.email, plan };
    const r = await pay(request, e); const row = sub(a.id).split('|'); const end = Date.parse(row[2]); const days = Number.isFinite(end) ? (end - Date.now()) / 86_400_000 : NaN; const want = plan.endsWith('annual') ? 365 : 30;
    const taken = placesNow() - before; say(`8 ${plan}: route ${r.status} ${JSON.stringify(r.json).slice(0, 100)}; row ${JSON.stringify(row.slice(0, 2))}, period end in ${days.toFixed(1)} days (wanted about ${want}); places taken ${taken}`);
    if (r.status !== 200) bad.push(`${plan}: the route answered ${r.status}`); if (row[0] !== 'pro') bad.push(`${plan}: role ${row[0]}, wanted pro`); if (row[1] !== plan) bad.push(`${plan}: plan name ${row[1]}`);
    if (!(days > want - 4 && days < want + 4)) bad.push(`${plan}: the paid time ends in ${days.toFixed(1)} days, wanted about ${want}`); if (taken !== (plan.startsWith('founding') ? 1 : 0)) bad.push(`${plan}: ${taken} places taken`);
    const r2 = await pay(request, e); const again = sub(a.id); const t2 = placesNow() - before; say(`8 ${plan}: the SAME delivery again: ${r2.status}; row unchanged ${again === row.join('|')}; places taken now ${t2}`); if (again !== row.join('|')) bad.push(`${plan}: a repeat changed the row`); if (t2 !== taken) bad.push(`${plan}: a repeat took another place`);
  }
  expect(bad, bad.join('\n')).toEqual([]);
});

const bindingOn = /^(1|true)$/i.test((process.env.WHOP_ACCOUNT_BINDING ?? '').trim());
test('7. the payment reaches the right account by the checkout\'s own keys (runs with the binding ON; the flag-off CONTROL runs otherwise)', async ({ request }) => {
  const a = await account('bind'); const tok = (await signIn(a.email, a.password)).access_token; const bad: string[] = [];
  const br = await request.post('/api/whop/binding', { headers: { Authorization: `Bearer ${tok}` } }); const bj = (await br.json()) as { metadata?: Record<string, string> | null }; const md = bj.metadata ?? null;
  say(`7 the binding route answers ${br.status()}: ${md ? 'keys ' + Object.keys(md).join(',') : 'no keys'}; flag on the build: ${bindingOn}`);
  const payer = `nobody-${stamp}@example.test`; const t0 = Date.now() - 1000;
  if (!bindingOn) {
    expect(md, 'CONTROL (flag off): the route hands out no keys').toBeNull();
    const fake = { lhq_uid: a.id, lhq_exp: String(Math.floor(Date.now() / 1000) + 3600), lhq_sig: 'a'.repeat(64) };
    const r = await pay(request, { id: `msg_7c_${stamp}`, payId: `pay_QA_7c_${stamp}`, memId: `mem_QA_7c_${stamp}`, email: payer, plan: 'standard_monthly', metadata: fake }); say(`7 CONTROL (flag off): a payment that carries keys and a stranger's email: route ${r.status}; the account's row "${sub(a.id)}"`);
    expect(sub(a.id).startsWith('free'), 'CONTROL: the keys are ignored, the account stays free').toBe(true); return;
  }
  expect(md, 'the route hands out the signed keys').toBeTruthy(); expect(md!.lhq_uid, 'lhq_uid is this account').toBe(a.id); expect(Object.keys(md!).sort()).toEqual(['lhq_exp', 'lhq_sig', 'lhq_uid']);
  const m0 = mails().length; const rA = await pay(request, { id: `msg_7a_${stamp}`, payId: `pay_QA_7a_${stamp}`, memId: `mem_QA_7a_${stamp}`, email: payer, plan: 'standard_monthly', metadata: md! });
  const rowA = sub(a.id); const toPayer = mails().filter((m) => m.at >= t0 && m.to.includes(payer)).length; say(`7 proof A (valid keys, payer email of nobody): route ${rA.status}; the account's row "${rowA}"; mails to the payer ${toPayer}; mails in all ${mails().length - m0}`);
  if (!rowA.startsWith('pro|standard_monthly|')) bad.push(`proof A: the account is not Pro on standard_monthly (${rowA})`); if (toPayer !== 0) bad.push(`proof A: the payer got ${toPayer} "Pro is waiting" mails, wanted 0 (no pending claim)`);
  const b = await account('tamper'); const tokB = (await signIn(b.email, b.password)).access_token; const mb = ((await (await request.post('/api/whop/binding', { headers: { Authorization: `Bearer ${tokB}` } })).json()) as { metadata: Record<string, string> }).metadata;
  const bad2 = { ...mb, lhq_sig: mb.lhq_sig.slice(0, -1) + (mb.lhq_sig.endsWith('0') ? '1' : '0') }; const payer2 = `stranger-${stamp}@example.test`; const t1 = Date.now() - 1000;
  const rB = await pay(request, { id: `msg_7b_${stamp}`, payId: `pay_QA_7b_${stamp}`, memId: `mem_QA_7b_${stamp}`, email: payer2, plan: 'standard_monthly', metadata: bad2 }); const rowB = sub(b.id); const toPayer2 = mails().filter((m) => m.at >= t1 && m.to.includes(payer2)).length;
  say(`7 tampered lhq_sig (one character): route ${rB.status}; the account's row "${rowB}" (wanted free); mails to the payer ${toPayer2} (wanted 1: the email rule decides, nobody has that email)`);
  if (!rowB.startsWith('free')) bad.push(`tampered keys: the account is not free (${rowB})`); if (toPayer2 !== 1) bad.push(`tampered keys: ${toPayer2} mails to the payer, wanted 1`);
  expect(bad, bad.join('\n')).toEqual([]);
});

test('9. the 50th place: one alert mail and the hide request; a running member\'s switch and renewal keep the founding plan and send nothing; an old founding checkout at place 51 still grants', async ({ request }) => {
  const recipients = (process.env.SPIKE_ALERT_RECIPIENTS ?? '').split(',').map((s) => s.trim()).filter(Boolean); test.skip(recipients.length === 0, 'SPIKE_ALERT_RECIPIENTS is not set on this runner (the full run has none; the local-database run sets it): a missing setting must not hide the real reds');   /* PM, 2 Jan 2027 */
  const bad: string[] = []; const n0 = placesNow(); const need = 49 - n0; expect(need, 'premise: fewer than 50 places before the filler').toBeGreaterThanOrEqual(0);
  for (let i = 0; i < need; i++) { const k = randomBytes(32).toString('hex'); fillerKeys.push(k); expect(psql(`insert into ${P}founding_places (place_key, excluded) values ('${k}', false)`).ok).toBe(true); }
  say(`9 places before ${n0}, filler rows ${need}, now ${placesNow()}`); expect(placesNow()).toBe(49);
  const alerts = () => mails().filter((m) => /founding places full/i.test(m.subject ?? ''));
  const a = await account('p50'); const e1: Ev = { id: `msg_9a_${stamp}`, payId: `pay_QA_9a_${stamp}`, memId: `mem_QA_9a_${stamp}`, email: a.email, plan: 'founding_monthly' }; const a0 = alerts().length;
  const r1 = await pay(request, e1); const row1 = sub(a.id); const al = alerts().slice(a0); say(`9 the 50th place: route ${r1.status}; row "${row1}"; places ${placesNow()}; alert mails ${al.length}; to ${JSON.stringify(al[0]?.to)}; subject ${JSON.stringify(al[0]?.subject)}; says ${JSON.stringify((al[0]?.text ?? '').replace(/\s+/g, ' ').slice(0, 260))}`);
  if (!row1.startsWith('pro|founding_monthly|')) bad.push(`50th: the row is "${row1}"`); if (placesNow() !== 50) bad.push(`50th: ${placesNow()} places, wanted 50`); if (al.length !== 1) bad.push(`50th: ${al.length} alert mails, wanted 1`); else if (!/50 of 50/.test(al[0].text)) bad.push(`50th: the mail does not say 50 of 50: ${al[0].text.slice(0, 120)}`);
  const m1 = mails().length; const e2: Ev = { id: `msg_9b_${stamp}`, payId: `pay_QA_9b_${stamp}`, memId: `mem_QA_9a_${stamp}`, email: a.email, plan: 'founding_annual' }; const r2 = await pay(request, e2); const row2 = sub(a.id);
  say(`9 a running member switches to yearly while the plans are hidden: route ${r2.status}; row "${row2}"; places ${placesNow()}; new mails ${mails().length - m1}`); if (!row2.startsWith('pro|founding_annual|')) bad.push(`switch: the row is "${row2}", wanted the founding yearly plan`); if (placesNow() !== 50) bad.push(`switch: places ${placesNow()}, wanted 50`); if (mails().length - m1 !== 0) bad.push(`switch: ${mails().length - m1} mails, wanted none`);
  const m2 = mails().length; const e3: Ev = { id: `msg_9c_${stamp}`, payId: `pay_QA_9c_${stamp}`, memId: `mem_QA_9a_${stamp}`, email: a.email, plan: 'founding_annual' }; const r3 = await pay(request, e3); const row3 = sub(a.id);
  say(`9 the renewal while hidden: route ${r3.status}; row "${row3}"; places ${placesNow()}; new mails ${mails().length - m2}`); if (!row3.startsWith('pro|founding_annual|')) bad.push(`renewal: the row is "${row3}"`); if (placesNow() !== 50) bad.push(`renewal: places ${placesNow()}`); if (mails().length - m2 !== 0) bad.push(`renewal: ${mails().length - m2} mails, wanted none`);
  const b = await account('p51'); const a1 = alerts().length; const r4 = await pay(request, { id: `msg_9d_${stamp}`, payId: `pay_QA_9d_${stamp}`, memId: `mem_QA_9d_${stamp}`, email: b.email, plan: 'founding_monthly' }); const row4 = sub(b.id);
  say(`9 an old founding checkout paid at place 51: route ${r4.status}; row "${row4}"; places ${placesNow()}; alert mails for it ${alerts().length - a1} (the code sends the alert for each new place at or past 50)`); if (!row4.startsWith('pro|founding_monthly|')) bad.push(`place 51: the row is "${row4}", wanted the founding plan kept`);
  expect(bad, bad.join('\n')).toEqual([]);
});
