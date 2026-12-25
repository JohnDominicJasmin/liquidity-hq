/* QA, group H (large lists, outcomes, stored figures). Stub tests: the database (a PostgREST stand-in that answers at most 1000 rows a request, as the real one does), the exchanges and the clock are stood in; nothing is sent.
 *   H1  more than 1,000 tracked Hyperliquid accounts: the sweep reads all of them (the census list is read in pages); the census's own "already known" read is paged (source shape)
 *   H2  the data download holds more than 1,000 rows per list, and names a list that was cut at the cap
 *   H3  alert outcomes: Bybit prices are used when Binance throws; the job reports not ok when rows are due and none could be priced; 200 rows that cannot be priced do not block newer ones
 *   H4  the hourly stablecoin refresh reads the source, not the day-old in-memory copy; a duplicate check that failed writes nothing to the fire log
 * NOT unit-testable: the real database cap and the real exchange answers. H1b is a source-shape check. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let i = m!.index + m![0].length - 1, d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
function scopeOf(stubs: Record<string, unknown>) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${k}`); }),
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

/* ───────────── the stand-in database and network ───────────── */
type Row = Record<string, unknown>;
const w = { tables: {} as Record<string, Row[]>, fireInserts: [] as Row[], dedupFails: false, llama: 0, llamaValue: 1, snapshot: null as null | Row, snapshotWrites: [] as Row[], user: null as null | { id: string; email: string } };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const series = (v: number) => JSON.stringify(Array.from({ length: 120 }, (_, i) => ({ date: String(1_700_000_000 + i * 86400), totalCirculatingUSD: { peggedUSD: (150 + v * i) * 1e9 } })));
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const p = url.pathname;
  if (url.host.includes('llama.fi')) { w.llama += 1; return new Response(series(w.llamaValue), { status: 200, headers: { 'content-type': 'application/json' } }); }
  if (url.host !== 'stand-in.invalid') throw new Error(`a request left for ${url.host}`);
  if (p === '/auth/v1/user') return w.user ? json(200, { ...w.user, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }) : json(401, {});
  const table = p.replace(/^\/rest\/v1\/(lhq_(dev_)?)?/, '');
  if (table === 'market_snapshot') {
    if (req.method === 'GET') { const one = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object'); return w.snapshot ? json(200, one ? w.snapshot : [w.snapshot]) : (one ? json(406, {}) : json(200, [])); }
    const body = await req.json().catch(() => null) as Row | Row[] | null; w.snapshotWrites.push(Array.isArray(body) ? body[0] : (body as Row)); return new Response(null, { status: 201 });
  }
  if (table === 'alert_fires') {
    if (req.method === 'GET') return w.dedupFails ? json(500, { message: 'down' }) : json(200, []);
    if (req.method === 'POST') { const b = await req.json() as Row | Row[]; w.fireInserts.push(...(Array.isArray(b) ? b : [b])); return new Response(null, { status: 201 }); }
  }
  if (req.method === 'GET' && table in w.tables) {
    /* PostgREST answers at most 1000 rows a request, whatever limit was asked for */
    const rows = w.tables[table]; const offset = Number(url.searchParams.get('offset') ?? 0), limit = Math.min(Number(url.searchParams.get('limit') ?? 1000), 1000);
    return json(200, rows.slice(offset, offset + limit));
  }
  if (req.method === 'GET') return json(200, []);
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

/* ───────────── H1 ───────────── */
test('H1a. the sweep reads every tracked account when there are more than 1,000', async () => {
  w.tables.hl_census = Array.from({ length: 2500 }, (_, i) => ({ address: `0x${String(i).padStart(40, '0')}`, balance_usd: 1_000_000 - i }));
  const { getSupabaseAdmin } = await import('../lib/supabase-admin.ts'); const { T } = await import('../lib/tables.ts');
  const loadCensus = run<() => Promise<string[]>>(`${strip(cut(read('lib/hlSweep.ts'), /async function loadCensus\(\): Promise<string\[\]> \{/))}\nreturn loadCensus;`,
    scopeOf({ census: null, CENSUS_MS: 1, OTHER_ENV_ACCOUNTS: 50, SWEEP_MAX_ACCOUNTS: 3000, getSupabaseAdmin, T, process: { env: { NEXT_PUBLIC_APP_ENV: 'prod' } }, selectAllRows: (await import('../lib/selectAllRows.ts')).selectAllRows }));
  const list = await loadCensus();
  assert.equal(list.length, 2500, `the sweep reads ${list.length} of 2500 tracked accounts`);
});
test('H1b. the census\'s own read of the accounts it already holds is paged', () => {
  const src = read('lib/hlCensus.ts');
  const have = /const have = await ([^;]*);/.exec(src)?.[1] ?? '';
  assert.ok(have, 'CONTROL: the read was not found');
  assert.ok(/selectAllRows|\.range\(/.test(have), `the "already known" read is ${have.slice(0, 70)}: one unpaged request that stops at 1000 rows`);
});

/* ───────────── H2 ───────────── */
const { GET: EXPORT } = await import('../app/api/account/export/route.ts');
const exportFile = async () => { w.user = { id: '00000000-0000-4000-8000-000000000001', email: 'qa@example.test' }; const r = await EXPORT(new Request('http://localhost/api/account/export', { headers: { Authorization: 'Bearer tok' } }) as never); return JSON.parse(await r.text()) as { data: Record<string, unknown[]>; unavailable: string[]; notes: string[] } & Record<string, unknown>; };
const trades = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, user_id: '00000000-0000-4000-8000-000000000001', coin: 'btc' }));
test('H2a. a list of 2,500 rows is downloaded whole', async () => {
  w.tables = { trades: trades(2500) };
  const body = await exportFile();
  assert.equal(body.data.journal_trades?.length, 2500, `the download holds ${body.data.journal_trades?.length} of 2500 trades`);
});
test('H2b. a list cut at the cap is named', async () => {
  w.tables = { trades: trades(5200) };
  const body = await exportFile();
  assert.ok((body.data.journal_trades?.length ?? 0) <= 5000, 'CONTROL: the cap is 5000');
  const outside = JSON.stringify({ ...body, data: undefined });
  assert.ok(/journal_trades/.test(outside), `the file says "Rows are capped at 5000 per list" but does not name the list that was cut (it holds ${body.data.journal_trades?.length} rows)`);
});

/* ───────────── H3 ───────────── */
test('H3a. alert outcomes use Bybit candles when Binance throws', async () => {
  const route = read('app/api/alert-outcomes/resolve/route.ts');
  const { BINANCE_SYMS, BYBIT_SYMS, bybitPriceFactor } = await import('../lib/coins.ts');
  const fetchKlines = run<(c: string, i: string, a: number, b: number) => Promise<{ startMs: number; close: number }[] | null>>(`${strip(cut(route, /async function fetchKlines\(coin: string, interval: KlineInterval, fromMs: number, toMs: number\): Promise<Kline\[\] \| null> \{/))}\nreturn fetchKlines;`, scopeOf({
    BINANCE_SYMS, BYBIT_SYMS, bybitPriceFactor,
    exchangeFetch: async (url: string) => { if (String(url).includes('binance.com')) throw new Error('binance: cooling down'); return { ok: true, json: async () => ({ result: { list: [['1700000000000', '1', '1', '1', '42.5', '1']] } }) }; },
  }));
  const ks = await fetchKlines('btc', '5m', 1_699_999_000_000, 1_700_001_000_000);
  assert.ok(ks && ks.length === 1 && ks[0].close === 42.5, `Binance threw and no Bybit candles were used (${JSON.stringify(ks)})`);
});

type FireRow = { id: number; coin: string; dir: string; price_at_fire: number; fired_at: string; resolved_24h: boolean; resolved_48h: boolean };
function resolverDb(rows: FireRow[], rpcCalls: { fn: string; args: { p_hours: number; p_rows: { id: number }[] } }[]) {
  const mk = () => {
    const st = { filters: [] as ((r: FireRow) => boolean)[], order: null as null | { col: string; asc: boolean }, limit: Number.POSITIVE_INFINITY };
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_t, k) => {
        if (k === 'then') return (res: (v: unknown) => void) => {
          let out = rows.filter((r) => st.filters.every((f) => f(r)));
          if (st.order) { const { col, asc } = st.order; out = [...out].sort((a, b) => (String((a as never)[col]) < String((b as never)[col]) ? -1 : 1) * (asc ? 1 : -1)); }
          res({ data: out.slice(0, st.limit), error: null });
        };
        return (...a: unknown[]) => {
          const col = a[0] as string, val = a[1] as never;
          if (k === 'eq') st.filters.push((r) => (r as never)[col] === val);
          else if (k === 'lte') st.filters.push((r) => String((r as never)[col]) <= String(val));
          else if (k === 'lt') st.filters.push((r) => String((r as never)[col]) < String(val));
          else if (k === 'gte') st.filters.push((r) => String((r as never)[col]) >= String(val));
          else if (k === 'gt') st.filters.push((r) => String((r as never)[col]) > String(val));
          else if (k === 'order') st.order = { col, asc: (a[1] as { ascending?: boolean } | undefined)?.ascending !== false };
          else if (k === 'limit') st.limit = a[0] as number;
          return q;
        };
      },
    });
    return q;
  };
  return { from: () => ({ select: () => mk() }), rpc: async (fn: string, args: { p_hours: number; p_rows: { id: number }[] }) => { rpcCalls.push({ fn, args }); return { data: args.p_rows.length, error: null }; } };
}
const fires = (n: number, firstId = 1): FireRow[] => Array.from({ length: n }, (_, i) => ({ id: firstId + i, coin: 'btc', dir: 'long', price_at_fire: 100, fired_at: new Date(Date.now() - 60 * 3_600_000 + (firstId + i) * 60_000).toISOString(), resolved_24h: false, resolved_48h: false }));
const { runResolve } = await import('../app/api/alert-outcomes/resolve/route.ts') as unknown as { runResolve: (d: { db: unknown; fetchPrices: () => Promise<Record<string, number>>; loadPrices: (rows: FireRow[], h: 24 | 48) => Promise<(r: FireRow) => number | null> }) => Promise<{ resolved24h: number; resolved48h: number; errors: string[] }> };
test('H3b. the job reports not ok when rows are due and none could be priced', async () => {
  const calls: never[] = [];
  const r = await runResolve({ db: resolverDb(fires(3), calls), fetchPrices: async () => ({ btc: 100 }), loadPrices: async () => () => null });
  assert.equal(r.resolved24h + r.resolved48h, 0, 'CONTROL: nothing was priced');
  assert.ok(r.errors.length > 0, 'three rows were due, none could be priced, and the run reports no error (a green run over a resolver that resolved nothing)');
});
test('H3c. CONTROL: priced rows resolve with no error', async () => {
  const calls: { args: { p_rows: { id: number }[] } }[] = [];
  const r = await runResolve({ db: resolverDb(fires(3), calls as never), fetchPrices: async () => ({ btc: 100 }), loadPrices: async () => () => 101 });
  assert.deepEqual(r.errors, []); assert.equal(r.resolved24h, 3);
});
/* H3d follows what shipped (H4 fix, 25 Dec): rows older than 40 days (MAX_PRICED_AGE_MS) are left out of the read, so 250 rows too old to price no longer fill the 200-row read and newer rows resolve. */
test('H3d. 250 rows too old to price do not block newer ones', async () => {
  const calls: { args: { p_hours: number; p_rows: { id: number }[] } }[] = [];
  const old = Array.from({ length: 250 }, (_, i) => ({ id: i + 1, coin: 'btc', dir: 'long', price_at_fire: 100, fired_at: new Date(Date.now() - 50 * 86_400_000 + i * 60_000).toISOString(), resolved_24h: false, resolved_48h: false }));
  const rows = [...old, ...fires(50, 251)];
  await runResolve({ db: resolverDb(rows, calls as never), fetchPrices: async () => ({ btc: 100 }), loadPrices: async () => (row) => (row.id > 250 ? 101 : null) });
  const resolved = new Set(calls.flatMap((c) => c.args.p_rows.map((x) => x.id)));
  assert.ok([...resolved].some((id) => id > 250), `the 250 old unpriceable rows fill the 200-row read every run: no newer row was resolved (resolved: ${resolved.size})`);
});
/* KNOWN GAP, reported to PM and Dev 25 Dec (todo = shown, does not fail the run): 250 rows INSIDE the 40-day window that cannot be priced (a delisted coin) are the oldest due rows, fill the 200-row read and still block newer ones. */
test('H3e. KNOWN GAP: 250 unpriceable rows inside the window still block newer ones', { todo: true }, async () => {
  const calls: { args: { p_hours: number; p_rows: { id: number }[] } }[] = [];
  const rows = [...fires(250), ...fires(50, 251)];
  await runResolve({ db: resolverDb(rows, calls as never), fetchPrices: async () => ({ btc: 100 }), loadPrices: async () => (row) => (row.id > 250 ? 101 : null) });
  const resolved = new Set(calls.flatMap((c) => c.args.p_rows.map((x) => x.id)));
  assert.ok([...resolved].some((id) => id > 250), 'no newer row was resolved');
});

/* ───────────── H4 ───────────── */
test('H4a. the hourly stablecoin refresh reads the source, not the day-old in-memory copy', async (t) => {
  const { ensureDryPowderNumbers } = await import('../lib/dryPowderSeries.ts');
  const T0 = 1_900_000_000_000;
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  w.snapshot = null; w.snapshotWrites = []; w.llama = 0; w.llamaValue = 1;
  assert.equal(await ensureDryPowderNumbers(T0), 'refreshed'); assert.equal(w.llama, 1, 'CONTROL: the first refresh reads the source');
  const first = (w.snapshotWrites[0] as { payload: { numbers: { current: number } } }).payload.numbers.current;
  t.mock.timers.setTime(T0 + 2 * 3_600_000);
  w.snapshot = { payload: (w.snapshotWrites[0] as { payload: unknown }).payload, source: 'defillama', updated_at: new Date(T0).toISOString() };
  w.llamaValue = 2;
  assert.equal(await ensureDryPowderNumbers(T0 + 2 * 3_600_000), 'refreshed');
  const second = (w.snapshotWrites[1] as { payload: { numbers: { current: number } } } | undefined)?.payload.numbers.current;
  assert.notEqual(second, first, 'two hours later the stored figures are the same as before: the refresh read the cached copy (llama reads: ' + w.llama + ')');
});
test('H4b. a duplicate check that failed writes nothing to the fire log', async () => {
  const { persistAlertFires } = await import('../lib/alertOutcomes.ts');
  w.fireInserts = []; w.dedupFails = true;
  const tally = await persistAlertFires([{ ruleKey: 'ema_signal_1h', coin: 'btc', dir: 'long', label: 'BTC BUY (1H)', price: 100 }]);
  w.dedupFails = false;
  assert.deepEqual(w.fireInserts, [], `the dedup read failed and the row was written anyway (tally ${JSON.stringify(tally)})`);
  assert.equal(tally.failed, 1, 'the failure is counted');
});
