/* QA: fix/telegram-bot-name-survives-restart (PM 2026-12-24, from the quiet-hour table: /api/telegram/bot-info answered 503 with no name on 6 of 6 tries). Expected values come from Dev's written rules, not read back from the code:
 *   P1  production only: dev, qa, staging, unset: no read, no write, the old behaviour
 *   S1  a live success (getMe AND getWebhookInfo ok) writes ONE app_config row: key telegram_bot_info, value exactly {v:1, username, firstName, at}, updated_by 'telegram-bot-info'; no token in any row, log or answer;
 *       a second success inside 6 h with the same name writes nothing; a changed name writes at once; a failed write changes nothing for the caller and the next due success writes again
 *   F1  Telegram failing (a TypeError, or an answer without ok:true) and NO good answer in memory: the row is read (once a minute at most): under 24 h: 200 ok:true with the name, webhook_ok true, x-data-stale 1 and x-data-age-ms from the STORED time;
 *       24 h to 7 days: 503 ok:false WITH username and first_name; over 7 days, v != 1, a username that is not [A-Za-z0-9_]{3,64}, at in the future, at not a number, no row, a read error: 503 with no name
 *   F2  with a good answer in memory the row is not read; an in-memory answer older than 24 h still gives its name (to 7 days) with ok:false
 *   F3  a live success always replaces a stored or served answer (and a changed name is stored at once)
 *   R1  refreshStoredBotInfo(): production only; one getMe per 24 h however many calls; an hour's retry after a failed getMe; never throws, never awaits
 *   I1  the market ingest route calls it inside a try, before the feeds, not awaited, and answers 200 whatever it does
 *   M   planted defects (end of file) */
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
type TgMode = 'ok' | 'throws' | 'noOk';
const world = {
  tg: 'ok' as TgMode, tgName: { username: 'LiquidityHQ_bot', first_name: 'LiquidityHQ' } as { username: string; first_name: string }, tgCalls: [] as string[],
  row: null as null | { value: unknown }, readMode: 'row' as 'row' | 'error500' | 'none', writeMode: 'ok' as 'ok' | 'http500' | 'throws',
  reads: 0, writes: [] as Array<Record<string, unknown>>, logs: [] as string[],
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
    if (m === 'getMe') return json(200, { ok: true, result: { ...world.tgName, id: 1, is_bot: true } });
    if (m === 'getWebhookInfo') return json(200, { ok: true, result: { url: '' } });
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

/* ═════════════ probes (each takes a route loader so a planted defect can be loaded in its place) ═════════════ */
type LoadR = () => Promise<Route>;
const nonProdProbe = async (load: LoadR): Promise<string[]> => {
  const bad: string[] = [];
  for (const env of ['dev', 'qa', 'staging', undefined] as const) {
    reset(env); world.row = stored(1 * HOUR); let r = await load(); const ok = await get(r);       /* a live success: no write */
    if (ok.status !== 200 || ok.body.ok !== true) bad.push(`${String(env)}: live success answered ${ok.status}`); if (world.writes.length) bad.push(`${String(env)}: ${world.writes.length} writes`);
    reset(env); world.tg = 'throws'; world.row = stored(1 * HOUR); r = await load(); const f = await get(r);   /* Telegram failing: no read, 503 with no name as before */
    if (world.reads) bad.push(`${String(env)}: the row was read`); if (f.status !== 503 || f.body.username !== null) bad.push(`${String(env)}: failing answer ${f.status} ${JSON.stringify(f.body)}, expected 503 with no name`);
  }
  return bad;
};
const writeProbe = async (load: LoadR): Promise<string[]> => {
  const bad: string[] = []; reset('prod'); const r = await load(); const t0 = Date.now();
  const a = await get(r); await sleep(80);
  if (a.status !== 200 || a.body.username !== 'LiquidityHQ_bot') bad.push(`live success answer ${a.status} ${JSON.stringify(a.body)}`);
  if (world.writes.length !== 1) bad.push(`${world.writes.length} writes after one live success, expected one`);
  const w = world.writes[0] as { key?: string; value?: Record<string, unknown>; updated_by?: string } | undefined;
  if (w) {
    if (w.key !== 'telegram_bot_info') bad.push(`key ${String(w.key)}`); if (w.updated_by !== 'telegram-bot-info') bad.push(`updated_by ${String(w.updated_by)}`);
    const v = w.value ?? {}; if (JSON.stringify(Object.keys(v).sort()) !== JSON.stringify(['at', 'firstName', 'username', 'v'])) bad.push(`value keys ${Object.keys(v).join(',')}, expected exactly v, username, firstName, at`);
    if (v.v !== 1 || v.username !== 'LiquidityHQ_bot' || v.firstName !== 'LiquidityHQ') bad.push(`value ${JSON.stringify(v)}`); if (typeof v.at !== 'number' || v.at < t0 - 1000 || v.at > Date.now() + 1000) bad.push(`value.at ${String(v.at)} is not the time of the good read`);
  }
  noToken('live success', bad);
  /* a second success inside 6 h, same name: nothing (the 5 minute answer cache is stepped over by moving the clock 6 minutes) */
  offset += 6 * MIN; await get(r); await sleep(60); if (world.writes.length !== 1) bad.push(`a second success inside 6 h with the same name wrote (${world.writes.length} writes)`);
  /* a changed name: at once */
  world.tgName = { username: 'LiquidityHQ_bot2', first_name: 'LiquidityHQ Two' }; offset += 6 * MIN; await get(r); await sleep(60);
  if (world.writes.length !== 2 || (world.writes[1] as { value?: { username?: string } }).value?.username !== 'LiquidityHQ_bot2') bad.push(`a changed name was not written at once (${world.writes.length} writes)`);
  /* a failed write changes nothing for the caller, and the next due success writes again (same name) */
  world.writeMode = 'http500'; world.tgName = { username: 'LiquidityHQ_bot3', first_name: 'Three' }; offset += 6 * MIN; const c = await get(r); await sleep(80);
  if (c.status !== 200 || c.body.username !== 'LiquidityHQ_bot3') bad.push(`a failed write changed the answer: ${c.status} ${JSON.stringify(c.body)}`);
  const afterFail = world.writes.length; world.writeMode = 'ok'; offset += 6 * MIN; await get(r); await sleep(80);
  if (world.writes.length !== afterFail + 1) bad.push(`after a failed write the next success did not write again (${world.writes.length - afterFail} writes)`);
  world.writeMode = 'throws'; world.tgName = { username: 'LiquidityHQ_bot4', first_name: 'Four' }; offset += 6 * MIN; const before = unhandled.length; const d = await get(r); await sleep(80);
  if (d.status !== 200) bad.push(`a throwing write changed the answer: ${d.status}`); if (unhandled.length !== before) bad.push('a throwing write left an unhandled rejection');
  return bad;
};
const failingProbe = async (load: LoadR): Promise<string[]> => {
  const bad: string[] = []; const NAMED = ['username', 'first_name'] as const;
  type Exp = { status: number; ok: boolean; name: boolean; stale: boolean; label: string; tg: TgMode; setup: () => void };
  const cases: Exp[] = [
    { label: '20 h old', tg: 'throws', setup: () => { world.row = stored(20 * HOUR); }, status: 200, ok: true, name: true, stale: true },
    { label: '20 h old, Telegram answers without ok:true', tg: 'noOk', setup: () => { world.row = stored(20 * HOUR); }, status: 200, ok: true, name: true, stale: true },
    { label: '2 days old', tg: 'throws', setup: () => { world.row = stored(2 * DAY); }, status: 503, ok: false, name: true, stale: false },
    { label: '6 days old', tg: 'throws', setup: () => { world.row = stored(6 * DAY); }, status: 503, ok: false, name: true, stale: false },
    { label: '8 days old', tg: 'throws', setup: () => { world.row = stored(8 * DAY); }, status: 503, ok: false, name: false, stale: false },
    { label: 'v 2', tg: 'throws', setup: () => { world.row = stored(1 * HOUR, { v: 2 }); }, status: 503, ok: false, name: false, stale: false },
    { label: 'a username with a space', tg: 'throws', setup: () => { world.row = stored(1 * HOUR, { username: 'bad name' }); }, status: 503, ok: false, name: false, stale: false },
    { label: 'a username of 2 characters', tg: 'throws', setup: () => { world.row = stored(1 * HOUR, { username: 'ab' }); }, status: 503, ok: false, name: false, stale: false },
    { label: 'a username of 65 characters', tg: 'throws', setup: () => { world.row = stored(1 * HOUR, { username: 'a'.repeat(65) }); }, status: 503, ok: false, name: false, stale: false },
    { label: 'at in the future', tg: 'throws', setup: () => { world.row = stored(-5 * MIN); }, status: 503, ok: false, name: false, stale: false },
    { label: 'at not a number', tg: 'throws', setup: () => { world.row = stored(1 * HOUR, { at: '2026-12-24' }); }, status: 503, ok: false, name: false, stale: false },
    { label: 'no row', tg: 'throws', setup: () => { world.readMode = 'none'; }, status: 503, ok: false, name: false, stale: false },
    { label: 'a read error', tg: 'throws', setup: () => { world.readMode = 'error500'; }, status: 503, ok: false, name: false, stale: false },
  ];
  for (const c of cases) {
    reset('prod'); c.setup(); world.tg = c.tg; const r = await load(); const stAt = (world.row?.value as { at?: number } | undefined)?.at; const got = await get(r);
    if (got.status !== c.status) bad.push(`${c.label}: status ${got.status}, expected ${c.status}`); if (got.body.ok !== c.ok) bad.push(`${c.label}: ok ${String(got.body.ok)}, expected ${c.ok}`);
    const hasName = typeof got.body.username === 'string' && got.body.username.length > 0;
    if (hasName !== c.name) bad.push(`${c.label}: name ${hasName ? 'present' : 'absent'}, expected ${c.name ? 'present' : 'absent'}`);
    if (c.name && NAMED.some((k) => typeof got.body[k] !== 'string')) bad.push(`${c.label}: username and first_name must both be there`);
    if (c.status === 200 && got.body.webhook_ok !== true) bad.push(`${c.label}: webhook_ok is not true`);
    if (c.stale) {
      if (got.headers.get('x-data-stale') !== '1') bad.push(`${c.label}: no x-data-stale: 1`);
      const age = Number(got.headers.get('x-data-age-ms')); const want = Date.now() - (stAt ?? 0);
      if (!Number.isFinite(age) || Math.abs(age - want) > 8_000) bad.push(`${c.label}: x-data-age-ms ${got.headers.get('x-data-age-ms')} is not the stored age ${want} (it must count from the stored time, not from the load)`);
    } else if (got.headers.get('x-data-stale')) bad.push(`${c.label}: x-data-stale present on an answer that is not stale`);
    if (world.reads !== 1) bad.push(`${c.label}: ${world.reads} reads, expected one`);
    noToken(c.label, bad);
  }
  /* the row is read at most once a minute: two failing requests 11 s apart (past the 10 s failure cache): one read; 61 s later: a second */
  reset('prod'); world.tg = 'throws'; world.row = stored(2 * DAY); const r = await load(); await get(r); offset += 11_000; await get(r);
  if (world.reads !== 1) bad.push(`two failing requests 11 s apart read the row ${world.reads} times, expected once`);
  offset += 61_000; await get(r); if (world.reads !== 2) bad.push(`a failing request 72 s after the first read the row ${world.reads - 1} more times, expected once more`);
  return bad;
};
const memoryProbe = async (load: LoadR): Promise<string[]> => {
  const bad: string[] = [];
  reset('prod'); world.row = stored(1 * HOUR); let r = await load(); const ok = await get(r);       /* a good answer in memory */
  world.tg = 'throws'; offset += 11 * MIN; world.reads = 0; const f = await get(r);
  if (world.reads) bad.push(`with an answer in memory the row was read (${world.reads} reads)`); if (f.status !== 200 || f.headers.get('x-data-stale') !== '1') bad.push(`the answer in memory was not served as stale: ${f.status}`);
  /* older than 24 h: the name still, ok false, to 7 days */
  offset += 25 * HOUR; const g = await get(r); if (g.status !== 503 || g.body.ok !== false || g.body.username !== 'LiquidityHQ_bot') bad.push(`an answer in memory 25 h old: ${g.status} ${JSON.stringify(g.body)}, expected 503 ok:false with the name`);
  if (world.reads) bad.push('an old answer in memory made the route read the row');
  offset += 7 * DAY; const h = await get(r); if (h.body.username) bad.push('an answer in memory older than 7 days still gave its name');
  void ok; r = await load(); return bad;
};
const replaceProbe = async (load: LoadR): Promise<string[]> => {
  const bad: string[] = []; reset('prod'); world.tg = 'throws'; world.row = stored(1 * HOUR); const r = await load(); const a = await get(r);
  if (a.body.username !== 'StoredBot_x') bad.push('the stored answer was not served first');
  world.tg = 'ok'; world.tgName = { username: 'LiveBot_y', first_name: 'Live Bot' }; offset += 11_000; const b = await get(r); await sleep(80);
  if (b.status !== 200 || b.body.username !== 'LiveBot_y' || b.headers.get('x-data-stale')) bad.push(`a live success did not replace the stored answer: ${b.status} ${JSON.stringify(b.body)}`);
  if (world.writes.length !== 1 || (world.writes[0] as { value?: { username?: string } }).value?.username !== 'LiveBot_y') bad.push('the changed name was not stored at once');
  /* and the next failure serves the LIVE name from memory, never the older stored one again */
  world.tg = 'throws'; offset += 6 * MIN; world.reads = 0; const c = await get(r);
  if (c.body.username !== 'LiveBot_y') bad.push(`after a live success a later failure served ${String(c.body.username)}, expected the live name LiveBot_y`); if (world.reads) bad.push('after a live success a later failure read the row');
  return bad;
};

/* ═════════════ the library's own refresh ═════════════ */
type Lib = { refreshStoredBotInfo: () => void };
const loadLib = async (file = 'lib/telegramBotInfo.ts'): Promise<Lib> => (await import(`../${file}?x=${inst++}`)) as Lib;
const refreshProbe = async (loadL: () => Promise<Lib>): Promise<string[]> => {
  const bad: string[] = [];
  for (const env of ['dev', 'qa', 'staging', undefined] as const) { reset(env); const l = await loadL(); l.refreshStoredBotInfo(); await sleep(80); if (world.tgCalls.length || world.writes.length || world.reads) bad.push(`${String(env)}: refreshStoredBotInfo did something outside production`); }
  reset('prod'); let l = await loadL(); let ret: unknown = 1; try { ret = l.refreshStoredBotInfo(); l.refreshStoredBotInfo(); l.refreshStoredBotInfo(); } catch { bad.push('refreshStoredBotInfo threw'); }
  if (ret !== undefined) bad.push('refreshStoredBotInfo returns a value (it must not be awaited)');
  await sleep(120); const me = world.tgCalls.filter((c) => c === 'getMe').length; if (me !== 1) bad.push(`three calls in a row made ${me} getMe requests, expected one`);
  if (world.writes.length !== 1) bad.push(`${world.writes.length} writes after the refresh, expected one`);
  l.refreshStoredBotInfo(); l.refreshStoredBotInfo(); await sleep(80); if (world.tgCalls.filter((c) => c === 'getMe').length !== 1) bad.push('a second call after the success asked again inside 24 h');
  offset += 23 * HOUR; l.refreshStoredBotInfo(); await sleep(80); if (world.tgCalls.filter((c) => c === 'getMe').length !== 1) bad.push('a call 23 h after the success asked again');
  offset += 2 * HOUR; l.refreshStoredBotInfo(); await sleep(120); if (world.tgCalls.filter((c) => c === 'getMe').length !== 2) bad.push('a call 25 h after the success did not ask again');
  /* a failed getMe: an hour's retry */
  reset('prod'); world.tg = 'throws'; l = await loadL(); l.refreshStoredBotInfo(); await sleep(120); const first = world.tgCalls.length; if (first !== 1) bad.push(`a failing getMe made ${first} requests, expected one`);
  l.refreshStoredBotInfo(); offset += 30 * MIN; l.refreshStoredBotInfo(); await sleep(80); if (world.tgCalls.length !== first) bad.push('a failed getMe was asked again inside the hour');
  offset += 31 * MIN; world.tg = 'ok'; l.refreshStoredBotInfo(); await sleep(150); if (world.tgCalls.length !== first + 1) bad.push('a failed getMe was not asked again after the hour'); if (world.writes.length !== 1) bad.push('the retry did not store the name');
  noToken('refresh', bad); if (world.logs.some((x) => /telegram\/bot-info/.test(x) && !/TypeError|failed|answered/.test(x))) bad.push('an unexpected log line');
  return bad;
};

/* ═════════════ the ingest route ═════════════ */
const transpile = (src: string) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const cronAuth = await import('../lib/cronAuth.ts');
function loadIngest(src: string, log: string[], tg: () => unknown) {
  const m: { exports: Record<string, unknown> } = { exports: {} };
  const feed = { key: 'qa-feed', health: 'qa:feed', fetchLive: async () => { log.push('feed'); return { payload: { a: 1 }, source: 'qa', ok: 3, total: 3, stopped: false }; } };
  const mocks: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    '@/lib/cronAuth': cronAuth, '@/lib/apiHealth': { recordApiHealth: async () => { log.push('health'); } },
    '@/lib/marketFeeds': { MARKET_FEEDS: [feed], checkSampling: () => ({ ok: true, detail: 'qa' }) },
    '@/lib/marketSnapshot': { writeSnapshot: async () => { log.push('write'); }, readSnapshotChecked: async () => null, mergeCoverage: (_p: unknown, n: unknown) => ({ payload: n, kept: [] }) },
    '@/lib/dryPowderAnalysis': { ensureDryPowderAnalysis: async () => {} }, '@/lib/dryPowderSeries': { ensureDryPowderNumbers: async () => {} },
    '@/lib/telegramBotInfo': { refreshStoredBotInfo: () => { log.push('tg'); return tg(); } },
    /* the two warm-ups dev added to the ingest after this test was written (#3556 hlSweep, #3558 marketWarm): stood in, so the route loads; they are not what this test judges */
    '@/lib/hlSweep': { hlSnapshot: () => { log.push('hl'); } }, '@/lib/marketWarm': { warmMarketReads: () => { log.push('warm'); } },
  };
  new Function('exports', 'module', 'require', transpile(src))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`unexpected import: ${id}`); });
  return m.exports as { POST: (req: Request) => Promise<{ status: number }> };
}
const INGEST = read('app/api/market/ingest/route.ts');
const ingestProbe = async (src: string): Promise<string[]> => {
  const bad: string[] = []; const post = (r: ReturnType<typeof loadIngest>) => r.POST(new Request('http://x/api/market/ingest', { method: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET! } }));
  const a: string[] = []; const ra = await post(loadIngest(src, a, () => undefined)); if (ra.status !== 200 || !a.includes('write')) bad.push('the ingest does not answer 200 and write its rows');
  if (a.indexOf('tg') < 0 || a.indexOf('tg') > a.indexOf('feed')) bad.push(`the bot name refresh is not called before the feeds (${a.join(' > ')})`);
  const b: string[] = []; const rb = await post(loadIngest(src, b, () => { throw new Error('boom'); })); if (rb.status !== 200 || !b.includes('write')) bad.push('a throwing refresh broke the ingest');
  const c: string[] = []; const rc = await Promise.race([post(loadIngest(src, c, () => new Promise(() => {}))), new Promise<'HUNG'>((x) => setTimeout(() => x('HUNG'), 2500))]); if (rc === 'HUNG') bad.push('the ingest waited for the refresh (it must not be awaited)'); else if ((rc as { status: number }).status !== 200 || !c.includes('write')) bad.push('a refresh that never settles broke the ingest');
  return bad;
};

test('P1. production only: dev, qa, staging and unset neither read nor write', { timeout: 120_000 }, async () => { assert.deepEqual(await nonProdProbe(() => loadRoute()), []); });
test('S1. a live success writes one row; same name inside 6 h writes nothing; a changed name at once; a failed write is retried; no token anywhere', { timeout: 120_000 }, async () => { assert.deepEqual(await writeProbe(() => loadRoute()), []); });
test('F1. Telegram failing with no answer in memory: the stored row by age and shape, read once a minute at most', { timeout: 240_000 }, async () => { assert.deepEqual(await failingProbe(() => loadRoute()), []); });
test('F2. with an answer in memory the row is not read; an old answer gives its name to 7 days', { timeout: 60_000 }, async () => { assert.deepEqual(await memoryProbe(() => loadRoute()), []); });
test('F3. a live success replaces the stored answer and stores a changed name at once', { timeout: 60_000 }, async () => { assert.deepEqual(await replaceProbe(() => loadRoute()), []); });
test('R1. refreshStoredBotInfo: production only, one getMe a day, an hour after a failure, never throws or awaits', { timeout: 60_000 }, async () => { assert.deepEqual(await refreshProbe(() => loadLib()), []); });
test('I1. the ingest calls the refresh inside a try, before the feeds, not awaited, and answers 200', { timeout: 60_000 }, async () => { assert.deepEqual(await ingestProbe(INGEST), []); });

/* ═════════════ X: two more rules of the PR text that the probes above leave open (QA helper 2, from the PR's own words, not from the code) ═════════════
 *   X1  "A live success always replaces it" and a name from memory is good to 7 days: a stored name read while Telegram was down must NOT shadow a LATER live name once that live answer is more than 24 h old
 *   X2  "older ... : nothing": a stored name read earlier by a long-running process is not served after it has become older than 7 days */
test('X1. a stored name read during an outage does not shadow a later live name once the live answer is over 24 h old', { timeout: 60_000 }, async () => {
  reset('prod'); world.tg = 'throws'; world.row = stored(2 * DAY); const r = await loadRoute();
  const a = await get(r); assert.equal(a.body.username, 'StoredBot_x', 'set-up: the stored name must be served first');
  world.tg = 'ok'; world.tgName = { username: 'LiveBot_y', first_name: 'Live Bot' }; offset += 11_000; const b = await get(r); await sleep(80); assert.equal(b.body.username, 'LiveBot_y', 'set-up: the live success');
  world.tg = 'throws'; offset += 25 * HOUR; world.reads = 0; const c = await get(r);
  assert.equal(c.status, 503); assert.equal(c.body.ok, false);
  assert.equal(c.body.username, 'LiveBot_y', 'the live name (25 h old, in memory) must win over the older stored name read earlier in the outage; the answer was ' + JSON.stringify(c.body));
});
test('X2. a stored name read earlier is not served after it is older than 7 days', { timeout: 60_000 }, async () => {
  reset('prod'); world.tg = 'throws'; world.row = stored(2 * DAY); const r = await loadRoute();
  const a = await get(r); assert.equal(a.body.username, 'StoredBot_x', 'set-up: the stored name (2 days old) is served');
  offset += 6 * DAY; const b = await get(r);   /* the row is now 8 days old: the PR says nothing is served */
  assert.equal(b.status, 503);
  assert.ok(!b.body.username, 'a name 8 days old was still served from memory: ' + JSON.stringify(b.body));
});

/* ═════════════ M: planted defects ═════════════ */
test('M1. planted defects (Dev\'s list and more): each turns its probe red; the unmodified code passes the same probes', { timeout: 1_200_000 }, async () => {
  const lib = read('lib/telegramBotInfo.ts'), route = read('app/api/telegram/bot-info/route.ts'); const made: string[] = [];
  const mut = (src: string, from: string, to: string, name: string) => { const o = src.replace(from, () => to); assert.notEqual(o, src, `mutation did not apply: ${name}`); return o; };
  const put = (rel: string, code: string) => { made.push(rel); writeFileSync(new URL(`../${rel}`, import.meta.url), code); return rel; };
  type P = (l: LoadR) => Promise<string[]>;
  const libMuts: Array<[string, string, string, P[]]> = [
    ['row read on a non-production host', "process.env.NEXT_PUBLIC_APP_ENV === 'prod'", 'true', [nonProdProbe]],
    ['the token in the stored value', 'const value = { v: 1, username, firstName, at: now };', 'const value = { v: 1, username, firstName, at: now, t: process.env.TELEGRAM_BOT_TOKEN };', [writeProbe]],
    ['no 7-day limit on a stored name', 'now - o.at > BOT_NAME_MAX_MS', 'false', [failingProbe]],
    ['the same name written again inside 6 h', 'now - lastWritten.at < REWRITE_EVERY_MS', 'false', [writeProbe]],
    ['a failed write is not retried', '.then(({ error }) => { if (error) lastWritten = null; })', '.then(() => {})', [writeProbe]],
    ['the error text (it carries the token) in the log', "e instanceof Error ? e.name : 'unknown'", 'String(e)', [failingProbe, writeProbe]],
  ];
  const routeMuts: Array<[string, string, string, P[]]> = [
    ['the load time is used as the answer\'s time', 'lastGood = { at: st.at, info:', 'lastGood = { at: Date.now(), info:', [failingProbe]],
    ['no 24-hour limit for ok:true', 'if (Date.now() - st.at < BOT_STATUS_MAX_MS)', 'if (true)', [failingProbe]],
    ['the row is read on every request', 'Date.now() - storeReadAt < 60_000', 'false', [failingProbe]],
    ['the row is read although an answer is in memory', 'if (!lastGood) await restoreFromStore();', 'await restoreFromStore();', [memoryProbe]],
    ['a live success does not replace the answer', 'lastGood = { at: Date.now(), info };\n  if (storesBotInfo()', 'if (storesBotInfo()', [replaceProbe]],
    ['the stored name is not stored on a changed name', 'if (storesBotInfo() && username) storeBotIfDue(username, firstName);', '', [replaceProbe, writeProbe]],
  ];
  const libFile = (code: string) => put(`lib/.mut-tbi-${made.length}.ts`, code);
  try {
    for (const [name, from, to, probes] of libMuts) {
      const f = libFile(mut(lib, from, to, name)); const base = f.replace(/^lib\//, '').replace(/\.ts$/, '');
      const r = put(`app/api/telegram/bot-info/.mut-route-${made.length}.ts`, route.replace("'@/lib/telegramBotInfo'", () => `'@/lib/${base}'`));
      let caught = false; for (const p of probes) { try { if ((await p(() => loadRoute(r))).length) { caught = true; break; } } catch { caught = true; break; } }
      if (!caught && name.startsWith('the token') === false) { /* the refresh probe reads the lib directly */ try { caught = (await refreshProbe(() => loadLib(f))).length > 0; } catch { caught = true; } }
      assert.ok(caught, `NOT caught: lib ${name}`);
    }
    for (const [name, from, to, probes] of routeMuts) {
      const r = put(`app/api/telegram/bot-info/.mut-route-${made.length}.ts`, mut(route, from, to, name));
      let caught = false; for (const p of probes) { try { if ((await p(() => loadRoute(r))).length) { caught = true; break; } } catch { caught = true; break; } }
      assert.ok(caught, `NOT caught: route ${name}`);
    }
    for (const [name, from, to] of [
      ['refresh asked every time', 'Date.now() < refreshAt', 'false'], ['no hour retry after a failure', 'refreshAt = Date.now() + REFRESH_RETRY_MS;', 'refreshAt = 0;'],
      ['refresh outside production', 'if (!storesBotInfo() || refreshing', 'if (refreshing'],
    ] as const) { const f = libFile(mut(lib, from, to, name)); assert.notDeepEqual(await refreshProbe(() => loadLib(f)), [], `NOT caught: refresh ${name}`); }
    for (const [name, from, to] of [
      ['ingest awaits the refresh', 'try { refreshStoredBotInfo(); }', 'try { await refreshStoredBotInfo(); }'],
      ['refresh called outside the try', 'try { refreshStoredBotInfo(); } catch { /* the ingest never fails because of the bot\'s name */ }', 'refreshStoredBotInfo();'],
      ['refresh called after the feeds', /\n  try \{ refreshStoredBotInfo\(\); \} catch[^\n]*\n/.exec(INGEST)?.[0] ?? 'X', '\n'],
    ] as const) {
      const o = typeof from === 'string' ? INGEST.replace(from, () => to) : INGEST.replace(from, () => to); assert.notEqual(o, INGEST, `mutation did not apply: ${name}`);
      const src = name === 'refresh called after the feeds' ? o.replace('  await recordApiHealth(health);', () => "  await recordApiHealth(health);\n  try { refreshStoredBotInfo(); } catch { /* x */ }") : o;
      let bad: string[]; try { bad = await ingestProbe(src); } catch { bad = ['threw']; } assert.notDeepEqual(bad, [], `NOT caught: ingest ${name}`);
    }
    /* CONTROLS: the unmodified code passes every probe */
    assert.deepEqual(await ingestProbe(INGEST), [], 'CONTROL: the real ingest fails its probe');
  } finally { for (const f of made) rmSync(new URL(`../${f}`, import.meta.url), { force: true }); }
});
