/* QA (owner's list 2026-12-25, item 3): THE BOT'S NAME AND THE WEBHOOK CLAIM OF /api/telegram/bot-info. The harness is the one of telegramBotNameSurvives.test.mts (Telegram and the app_config table stood in, the clock moved by hand);
 * the expectations are the owner's statements, not read back from the route:
 *   S  a STORED name is used when the last live answer is older than 24 hours: S1 a live answer 25 h old in memory, Telegram failing, a stored name 1 h old present: the STORED name is served; S2 the same with no stored row: the name of the old live answer (it is under 7 days) with ok false;
 *      S3 a stored name that is OLDER than the live answer in memory does not win over it (the newest known name is the one served); S4 a live answer under 24 h old is served as before (the store is not asked)
 *   W  NO webhook_ok: true WITHOUT A CHECK: a stored answer, an in-memory old answer, a name-only 503, an answer where getMe worked and getWebhookInfo did not, no token at all: webhook_ok is not true. (false would put the red "webhook" warning on the page for something that was never checked, so null or absent is what is wanted; only "not true" is asserted.)
 *   A  the live control: Telegram answering and the webhook URL checked: true when it is the app's own address, false when it is not
 * Nothing here is written to a database; the store is a stand-in. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import ts from 'typescript';

register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
     return next(specifier, context);
   }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SUPA = 'http://supabase.invalid';
const TOKEN = 'TGTOKEN-SECRET-4f9a1c7e22';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder'; process.env.TELEGRAM_BOT_TOKEN = TOKEN; process.env.CRON_SECRET = 'qa-cron-secret-tg';
delete process.env.NEXT_PUBLIC_APP_URL;
const { T } = await import('../lib/tables.ts');
const { NextRequest } = await import('next/server');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/* ═════════════ the world: Telegram, the app_config table ═════════════ */
type TgMode = 'ok' | 'throws' | 'noOk' | 'noWebhook';
const world = {
  tg: 'ok' as TgMode, tgName: { username: 'LiquidityHQ_bot', first_name: 'LiquidityHQ' } as { username: string; first_name: string }, tgCalls: [] as string[],
  row: null as null | { value: unknown }, readMode: 'row' as 'row' | 'error500' | 'none', writeMode: 'ok' as 'ok' | 'http500' | 'throws',
  reads: 0, writes: [] as Array<Record<string, unknown>>, logs: [] as string[], webhookUrl: '',
};
const realFetch = globalThis.fetch; const realErr = console.error, realLog = console.log, realWarn = console.warn;
const grab = (...a: unknown[]) => { world.logs.push(a.map((x) => (x instanceof Error ? `${x.name}: ${x.message}` : String(x))).join(' ')); };
console.error = grab as never; console.log = grab as never; console.warn = grab as never;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input)); const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  if (url.hostname === 'api.telegram.org') {
    const m = url.pathname.split('/').pop() as string; world.tgCalls.push(m);
    if (world.tg === 'throws') throw new TypeError(`fetch failed: ${url.href}`);   /* a real connection error can carry the request address, which holds the bot token */
    if (world.tg === 'noOk') return json(502, { ok: false, description: 'Bad Gateway' });
    if (world.tg === 'noWebhook' && m === 'getWebhookInfo') throw new TypeError('fetch failed');
    if (m === 'getMe') return json(200, { ok: true, result: { ...world.tgName, id: 1, is_bot: true } });
    if (m === 'getWebhookInfo') return json(200, { ok: true, result: { url: world.webhookUrl } });
    return json(404, { ok: false });
  }
  if (url.origin === SUPA && url.pathname === `/rest/v1/${T.app_config}`) {
    if (method === 'POST') {
      const body = JSON.parse(await new Request(url, { method, body: init?.body as BodyInit, headers: init?.headers }).text()) as Record<string, unknown>; world.writes.push(body);
      if (world.writeMode === 'throws') throw new TypeError('fetch failed'); if (world.writeMode === 'http500') return json(500, { message: 'write failed' });
      return new Response(null, { status: 201 });
    }
    if (method === 'GET') {
      world.reads++;
      if (world.readMode === 'error500') return json(500, { message: 'read failed' });
      const single = (new Headers(init?.headers).get('accept') ?? '').includes('vnd.pgrst.object');
      if (world.readMode === 'none' || !world.row) return single ? json(406, { code: 'PGRST116', details: 'The result contains 0 rows', message: 'JSON object requested, multiple (or no) rows returned' }) : json(200, []);
      return single ? json(200, { value: world.row.value }) : json(200, [{ value: world.row.value }]);
    }
  }
  throw new Error(`stray fetch ${method} ${url.href.replace(TOKEN, '<token>')}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; console.error = realErr; console.log = realLog; console.warn = realWarn; });
const realNow = Date.now; let offset = 0; Date.now = () => realNow() + offset; after(() => { Date.now = realNow; });
const HOUR = 3_600_000, DAY = 24 * HOUR, MIN = 60_000;
const unhandled: unknown[] = []; process.on('unhandledRejection', (e) => { unhandled.push(e); });

function reset(env: string | undefined) {
  if (env === undefined) delete process.env.NEXT_PUBLIC_APP_ENV; else process.env.NEXT_PUBLIC_APP_ENV = env;
  world.tg = 'ok'; world.tgName = { username: 'LiquidityHQ_bot', first_name: 'LiquidityHQ' }; world.tgCalls = []; world.row = null; world.readMode = 'row'; world.writeMode = 'ok'; world.reads = 0; world.writes = []; world.logs = [];
  offset += 7 * DAY + HOUR;      /* far past every window of the library's own state (6 h write, 24 h refresh) */
}
const stored = (ageMs: number, over: Record<string, unknown> = {}) => ({ value: { v: 1, username: 'StoredBot_x', firstName: 'Stored Bot', at: Date.now() - ageMs, ...over } });
type Route = { GET: (req: InstanceType<typeof NextRequest>) => Promise<Response> };
let inst = 0; let ip = 1;
const loadRoute = async (file = 'app/api/telegram/bot-info/route.ts'): Promise<Route> => (await import(`../${file}?x=${inst++}`)) as Route;
const get = async (r: Route) => { const res = await r.GET(new NextRequest('http://x/api/telegram/bot-info', { headers: { 'cf-connecting-ip': `203.0.113.${(ip++ % 250) + 1}` } })); return { status: res.status, headers: res.headers, body: await res.json() as Record<string, unknown> }; };
const noToken = (label: string, bad: string[]) => {
  const all = JSON.stringify(world.writes) + world.logs.join('\n'); if (all.includes(TOKEN) || all.includes('SECRET-4f9a')) bad.push(`${label}: the bot token is in a stored row or a log line`);
};


const APP = 'https://app.example.test';
const expectedHook = APP + '/api/telegram/webhook';
const live = (name: string) => { world.tg = 'ok'; world.tgName = { username: name, first_name: name + ' Bot' }; world.webhookUrl = expectedHook; };
const prod = () => { reset('prod'); process.env.NEXT_PUBLIC_APP_URL = APP; process.env.TELEGRAM_BOT_TOKEN = TOKEN; };
after(() => { delete process.env.NEXT_PUBLIC_APP_URL; });

test('A1. the live control: a checked webhook is true, a wrong one false, and the name is the live one', async () => {
  prod(); live('LiveBot_a'); let r = await loadRoute(); const a = await get(r);
  assert.equal(a.status, 200); assert.equal(a.body.ok, true); assert.equal(a.body.username, 'LiveBot_a'); assert.equal(a.body.webhook_ok, true, 'a checked webhook that is right must say true');
  prod(); live('LiveBot_b'); world.webhookUrl = 'https://elsewhere.example.test/api/telegram/webhook'; r = await loadRoute(); const b = await get(r);
  assert.equal(b.body.webhook_ok, false, 'a checked webhook that points elsewhere must say false'); assert.equal(b.body.username, 'LiveBot_b');
});

test('S1. the live answer in memory is over 24 hours old and a newer stored name exists: the stored name is served', async () => {
  prod(); live('LiveOld_x'); const r = await loadRoute(); const a = await get(r); assert.equal(a.body.username, 'LiveOld_x', 'set-up: the live answer');
  world.tg = 'throws'; offset += 25 * HOUR; world.row = stored(1 * HOUR); world.reads = 0;
  const b = await get(r);
  assert.equal(b.body.username, 'StoredBot_x', 'the live answer is 25 h old and the stored name is 1 h old: the stored name must be used; the answer was ' + JSON.stringify(b.body));
  assert.ok(world.reads >= 1, 'the store was not read although the live answer was over 24 h old');
});
test('S2. the live answer is over 24 hours old and nothing is stored: the old live name is still given (under 7 days), ok false', async () => {
  prod(); live('LiveOld_y'); const r = await loadRoute(); await get(r);
  world.tg = 'throws'; offset += 25 * HOUR; world.readMode = 'none'; const b = await get(r);
  assert.equal(b.status, 503); assert.equal(b.body.ok, false); assert.equal(b.body.username, 'LiveOld_y');
});
test('S3. a stored name older than the live answer in memory does not win over it', async () => {
  prod(); world.tg = 'throws'; world.row = stored(2 * DAY); const r = await loadRoute(); const a = await get(r); assert.equal(a.body.username, 'StoredBot_x', 'set-up: only the stored name is known');
  live('LiveNew_z'); offset += 11_000; const b = await get(r); await sleep(60); assert.equal(b.body.username, 'LiveNew_z', 'set-up: a live success');
  world.tg = 'throws'; offset += 25 * HOUR; const c = await get(r);
  assert.equal(c.body.username, 'LiveNew_z', 'the live name (25 h old) is newer than the stored one (3 days old) and must be the one served; the answer was ' + JSON.stringify(c.body));
});
test('S4. a live answer under 24 hours old is served as before, and the store is not asked', async () => {
  prod(); live('LiveFresh'); const r = await loadRoute(); await get(r);
  world.tg = 'throws'; offset += 11 * MIN; world.row = stored(1 * HOUR); world.reads = 0; const b = await get(r);
  assert.equal(b.body.username, 'LiveFresh'); assert.equal(b.headers.get('x-data-stale'), '1'); assert.equal(world.reads, 0);
});

test('W1. an unchecked webhook never says true: stored, old in memory, name only, getMe without getWebhookInfo, no token', async () => {
  const bad: string[] = []; const claim = (label: string, body: Record<string, unknown>) => { if (body.webhook_ok === true) bad.push(label + ': webhook_ok is true although nothing checked it (' + JSON.stringify(body) + ')'); };
  /* a stored answer under 24 h, no live answer yet */
  prod(); world.tg = 'throws'; world.row = stored(5 * HOUR); let r = await loadRoute(); claim('a stored answer 5 h old', (await get(r)).body);
  /* a stored name 2 days old: a 503 with the name only */
  prod(); world.tg = 'throws'; world.row = stored(2 * DAY); r = await loadRoute(); claim('a stored name 2 days old', (await get(r)).body);
  /* nothing at all: a 503 with no name */
  prod(); world.tg = 'throws'; world.readMode = 'none'; r = await loadRoute(); claim('no live answer and nothing stored', (await get(r)).body);
  /* an old live answer in memory (the name only, ok false) */
  prod(); live('LiveOld_w'); r = await loadRoute(); await get(r); world.tg = 'throws'; offset += 25 * HOUR; world.readMode = 'none'; claim('a live answer 25 h old', (await get(r)).body);
  /* a live answer under 24 h old served as the stale answer: it WAS checked when it was live, so it may keep its value; not asserted */
  /* getMe answered and getWebhookInfo did not: the name is live, the webhook was never checked */
  prod(); live('LiveBot_h'); world.tg = 'noWebhook'; r = await loadRoute(); const h = (await get(r)).body; claim('getMe answered, getWebhookInfo did not', h);
  /* no token at all (an environment without the bot) */
  prod(); delete process.env.TELEGRAM_BOT_TOKEN; r = await loadRoute(); claim('no bot token', (await get(r)).body);
  process.env.TELEGRAM_BOT_TOKEN = TOKEN;
  assert.deepEqual(bad, []);
});
