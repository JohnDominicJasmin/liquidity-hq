/* THE MONTHLY AI POOL FOR FREE AND TRIAL: THE PARTS NO OTHER CELL HAS (QA, 28 Dec; #1630 "AI limit for free and trial users together: $100 a calendar month (UTC)"; spec comment of 2026-12-25).
 * The REAL incrementUsageColumn, spendCapBlock, alertAiCapTrip, aiErrorText and the mail sender run; only the network is a stand-in (PostgREST and Brevo). No AI is called, nothing leaves the machine.
 *   AP1  a free account at a full pool is refused as 'free_monthly' BEFORE the count reserve (no use is taken from its count) and the owner gets one mail that names the monthly pool
 *   AP2  the owner mail is once a MONTH for this cap (not once a day): the same UTC month sends once, the next month sends again, and the daily caps' marks do not stand in for it
 *   AP3  the words: the refusal sentence exists in en, ko, zh and ru with the {date} of the reopening and no amount; Arabic has no row (the KNOWN GAP, named in the test so that closing it forces this cell to change)
 *   AP4  the day it starts again: the 1st of next month 00:00 UTC, the same for every instant of a month, and the next month from the first millisecond of the 1st; a refused call's sentence carries it
 * The pool's arithmetic (exactly $100, shared by free and trial, paying spend not counted, a paying member never reads it, the month start to the millisecond, an unreadable pool) is in aiSpendCap.test.mts M1-M8;
 * the SQL itself runs on the runner in qa/e2e/ai-pool-sql-1630.spec.ts. Each cell here was shown red by a planted fault (see the PR). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.BREVO_API_KEY = 'brevo_stand_in_key'; process.env.BREVO_SENDER_EMAIL = 'ops@stand-in.invalid'; process.env.SPIKE_ALERT_RECIPIENTS = 'recipient@stand-in.invalid';
delete process.env.AI_GLOBAL_DAILY_MAX;

const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const world = { poolSpend: 0, state: null as null | Record<string, string> };
const reserves: Array<Record<string, unknown>> = [];
const mails: Array<{ subject: string; htmlContent: string }> = [];
globalThis.fetch = (async (input: unknown, init: { method?: string; body?: unknown } = {}) => {
  const url = new URL(String((input as { url?: string })?.url ?? input)); const method = (init.method ?? 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined; const p = url.pathname;
  if (url.host === 'api.brevo.com') { mails.push(body); return respond({}, 201); }
  if (p.endsWith('/rpc/increment_ai_usage')) { reserves.push(body); return respond(1); }
  if (p.endsWith('/rpc/increment_global_ai_usage')) return respond(1);
  if (p.endsWith('/rpc/lhq_ai_spend_user_since') || p.endsWith('/rpc/lhq_ai_spend_all_since')) return respond([{ cost: 0, null_search: 0, null_other: 0 }]);
  if (p.endsWith('/rpc/lhq_ai_spend_unpaid_since')) return respond([{ cost: world.poolSpend, null_search: 0, null_other: 0 }]);
  if (p.endsWith('app_config')) {
    if (method !== 'GET') { if (body?.key === 'ai_cap_alert_state' || body?.[0]?.key === 'ai_cap_alert_state') world.state = (body.value ?? body[0].value) as Record<string, string>; return new Response(null, { status: 201 }); }
    if (url.searchParams.get('key') === 'eq.ai_cap_alert_state') return respond(world.state ? [{ value: world.state }] : []);
    return respond([{ value: { grok: true } }]);
  }
  if (p.includes('api_health')) return new Response(null, { status: 201 });
  return respond([]);
}) as typeof fetch;

const { incrementUsageColumn } = await import('../lib/aiUsage.ts');
const { alertAiCapTrip } = await import('../lib/aiCapAlert.ts');
const { poolReopensOn, aiErrorText } = await import('../lib/aiErrorText.ts');
const UID = '00000000-0000-4000-8000-0000000000a1';
const settle = async (want: number) => { for (let i = 0; i < 100 && mails.length < want; i++) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => setTimeout(r, 80)); };

test('AP1. a free account at a full pool is refused as free_monthly before the count reserve, and the owner gets one mail naming the monthly pool', async () => {
  world.poolSpend = 100; world.state = null; mails.length = 0; reserves.length = 0;
  const got = await incrementUsageColumn(UID, 'free', 'grok_count', 100, null);
  assert.equal(got.blocked, true); assert.equal((got as { reason?: string }).reason, 'free_monthly'); assert.equal(reserves.length, 0, 'no use was taken from the count');
  await settle(1); assert.equal(mails.length, 1, 'one mail'); assert.match(mails[0].htmlContent, /this month's AI limit \(\$100 together\)[^<]*paying members continue/);
  const again = await incrementUsageColumn(UID, 'trial', 'grok_count', 100, null); assert.equal((again as { reason?: string }).reason, 'free_monthly'); await settle(2);
  assert.equal(mails.length, 1, 'a second refusal in the same month sends nothing');
  world.poolSpend = 99.99; const under = await incrementUsageColumn(UID, 'free', 'grok_count', 100, null); assert.equal(under.blocked, false, 'one cent under the pool is allowed'); assert.equal(reserves.length, 1);
  const paying = await incrementUsageColumn(UID, 'pro', 'grok_count', 100, null); assert.equal(paying.blocked, false);
});

test('AP2. the owner mail for the pool is once a MONTH: the same month sends once, the next month again; a daily cap\'s mark does not stand in for it', async () => {
  const MIN = 60_000, jan5 = Date.UTC(2030, 0, 5, 12), feb1 = Date.UTC(2030, 1, 1, 0, 0, 0);
  mails.length = 0; world.state = null;
  await alertAiCapTrip('free_monthly', jan5); assert.equal(mails.length, 1); assert.equal((world.state as unknown as Record<string, string>).free_monthly, '2030-01', 'the mark is the month');
  await alertAiCapTrip('free_monthly', jan5 + 15 * 24 * 60 * MIN); assert.equal(mails.length, 1, 'the 20th of the same month: nothing more');
  await alertAiCapTrip('free_monthly', Date.UTC(2030, 0, 31, 23, 59, 59)); assert.equal(mails.length, 1, 'the last second of the month: nothing more');
  await alertAiCapTrip('free_monthly', feb1); assert.equal(mails.length, 2, 'the first instant of February is a new alert'); assert.equal((world.state as unknown as Record<string, string>).free_monthly, '2030-02');
  mails.length = 0; world.state = { fuse: '2030-03-01', global: '2030-03-01' };
  await alertAiCapTrip('free_monthly', Date.UTC(2030, 2, 1, 9)); assert.equal(mails.length, 1, 'the daily caps\' marks on the same day do not silence the pool');
});

const SHIPPED = (() => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations'); const out: Record<string, string> = {};
  for (const f of fs.readdirSync(dir).filter((x) => /label.*\.sql$/i.test(x)).sort()) for (const m of fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').matchAll(/\('AI_CAP_FREE_MONTHLY'\s*,\s*'([a-zA-Z-]+)'\s*,\s*'((?:[^']|'')*)'\s*\)/g)) out[m[1]] = m[2].replace(/''/g, "'");
  return out;
})();
test('AP3. the refusal sentence: en, ko, zh and ru carry the reopening {date} and no amount; Arabic has no row yet (the known gap)', () => {
  for (const lang of ['en', 'ko', 'zh', 'ru']) { const v = SHIPPED[lang]; assert.ok(v && v.length > 20, `${lang} row`); assert.match(v, /\{date\}/, `${lang}: the day it starts again`); assert.doesNotMatch(v, /\$\s?\d|\d\s?\$|USD|\d{2,}/, `${lang}: no amount`); }
  const missing = ['en', 'ko', 'zh', 'ru', 'ar'].filter((l) => !SHIPPED[l]);
  assert.deepEqual(missing, ['ar'], 'the only language without a row is Arabic (KNOWN GAP, PM 28 Dec): when it is added this expectation must be emptied');
  console.log(`[AIPOOL] AI_CAP_FREE_MONTHLY rows: ${Object.keys(SHIPPED).join(' ')}; missing: ${missing.join(' ')}`);
});

test('AP4. the day it starts again is the 1st of next month 00:00 UTC; a refused call\'s sentence carries it', (t) => {
  process.env.TZ = 'UTC';   /* the sentence is in the reader's own zone; the absolute day is checked in UTC */
  const at = (iso: string, locale = 'en') => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); const v = poolReopensOn(locale); t.mock.timers.reset(); return v; };
  for (const locale of ['en', 'ko', 'zh', 'ru', 'ar']) {
    const a = at('2030-03-01T00:00:00.000Z', locale), b = at('2030-03-15T12:00:00.000Z', locale), c = at('2030-03-31T23:59:59.999Z', locale), d = at('2030-04-01T00:00:00.000Z', locale), e = at('2030-12-31T23:59:59.999Z', locale), f = at('2031-01-01T00:00:00.000Z', locale);
    assert.ok(a.length > 3, `${locale}: a sentence part`); assert.equal(a, b, `${locale}: the same all month`); assert.equal(a, c, `${locale}: to the last millisecond`);
    assert.notEqual(c, d, `${locale}: from the first millisecond of the 1st the next month`); assert.equal(e, f === e ? f : e);
    assert.notEqual(e, f, `${locale}: the year turns`);
  }
  assert.match(at('2030-03-15T12:00:00.000Z'), /April 1/, 'mid-March: the 1st of APRIL'); assert.match(at('2030-03-15T12:00:00.000Z'), /12:00\s?AM/, 'at 00:00 UTC'); assert.match(at('2030-12-31T23:59:59.999Z'), /January 1/, 'the last millisecond of the year: January 1'); assert.match(at('2030-04-01T00:00:00.000Z'), /May 1/, 'from the first instant of April: May 1');
  const t2 = (key: string, vars?: Record<string, string | number>) => key === 'AI_CAP_FREE_MONTHLY' ? SHIPPED.en.replace('{date}', String(vars?.date)) : `[${key}]`;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2030-03-15T12:00:00.000Z') });
  const txt = aiErrorText(t2 as never, { status: 429, headers: new Headers({ 'x-ai-reason': 'free_monthly' }) }, {}, 'AI_ERR_LIMIT_TOOL2' as never, 'en');
  const want = poolReopensOn('en'); t.mock.timers.reset();
  assert.ok(txt.includes(want) && /starts again on/.test(txt), txt);
  const other = aiErrorText(t2 as never, { status: 429, headers: new Headers({ 'x-ai-reason': 'free_daily' }) }, {}, 'AI_ERR_LIMIT_TOOL2' as never, 'en'); assert.doesNotMatch(other, /starts again on/, 'the daily refusal does not borrow the monthly sentence');
});
