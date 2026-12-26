/* QA, #3619 (the P5a race, made CERTAIN instead of lucky; PM, 26 Dec). WRITTEN RULE (PM, owner's maintenance rule P5a): once the config says maintenance, the app sends NO data request. A read that was already
 * out when maintenance came on may finish, but the NEXT request of the same chain must not leave. So each cell holds the first answer, switches the provider off (the shipped `enabledRef`, set false when
 * `enabled` goes false), then releases the answer, and asserts that nothing else was asked.
 *   M1 fetchRSI: held token read -> no /api/market/rsi        M2 fetchRSI after a 401: held second token read -> no second /api/market/rsi
 *   M3 fetchRSI after the second 401-able read: held second /api/market/rsi -> no third (tokenless) read   M4 fetchETF: held token -> no /api/proxy?type=etf
 *   M5 fetchCMCGlobal: held token -> no /api/cmc?type=global   M6 fetchAltSeason: held token -> no /api/cmc?type=altseason
 *   M7 fetchFNG: the 3 s pause before the retry is held -> no second /api/proxy?type=fng   M8 fetchPremiumIndex: held premium-index answer -> no /api/funding
 *   each cell has its control (provider ON: the next request DOES leave, so the cell can fail) and the whole file is run once with a guard line deleted from the source (planted) to see it go red.
 * The REAL function bodies are cut out of components/MarketProvider.tsx and run with stand-ins for everything they call. The browser cell for the klines -> recent-trade chain is
 * qa/e2e/maintenance-race-3619.spec.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;   /* node 22.13+; not in the installed type package */

const mp = readFileSync(new URL('../components/MarketProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const AsyncFunction = Object.getPrototypeOf(async function () { /* holder */ }).constructor as new (...a: string[]) => (...args: unknown[]) => Promise<unknown>;

/** the body of `const NAME = useCallback(async (...) => {` up to its `  }, [` closer, types stripped */
function cut(name: string): string {
  const head = new RegExp(`const ${name} = useCallback\\(async \\(\\) => \\{\\n`).exec(mp); assert.ok(head, `CONTROL: ${name} not found in MarketProvider.tsx`);
  const from = head!.index + head![0].length; const end = mp.indexOf('\n  }, [', from); assert.ok(end > from, `CONTROL: the end of ${name} not found`);
  const wrapped = stripTypeScriptTypes(`async function ${name}() {\n${mp.slice(from, end)}\n}`);
  return wrapped.slice(wrapped.indexOf('{') + 1, wrapped.lastIndexOf('}'));
}

type Held<T = unknown> = { promise: Promise<T>; release: (v: T) => void };
const hold = <T,>(): Held<T> => { let release!: (v: T) => void; const promise = new Promise<T>((r) => { release = r; }); return { promise, release }; };
const reply = (status = 200, body: unknown = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });

/** run a cut function with every free name stubbed (a quiet no-op) except the ones given */
function run(name: string, given: Record<string, unknown>): Promise<unknown> {
  const body = cut(name);
  const scope = new Proxy(given, { has: (t, k) => typeof k === 'string' && (k in t || !(k in globalThis)), get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' && k in t ? t[k] : () => undefined) });
  return new AsyncFunction('__scope', `with (__scope) {${body}}`)(scope);
}
const settle = () => new Promise((r) => setTimeout(r, 5));

/* ---- M1 / M2 / M3 fetchRSI */
test('M1. fetchRSI: the token read is held, maintenance comes on, the answer is released: no /api/market/rsi leaves; with the provider on it does', async () => {
  for (const on of [true, false]) {
    const asked: string[] = []; const enabledRef = { current: true }; const tok = hold<string | null>();
    const p = run('fetchRSI', { enabledRef, getAuthToken: () => tok.promise, fetch: async (u: string) => { asked.push(u); return reply(200, {}); } });
    await settle(); enabledRef.current = on; tok.release('t'); await p;
    assert.deepEqual(asked, on ? ['/api/market/rsi'] : [], on ? 'CONTROL: with the provider on, the read must leave' : 'the provider was switched off while the token read was out: nothing may be asked');
  }
});
test('M2. fetchRSI after a 401: the second token read is held, maintenance comes on: the second /api/market/rsi does not leave', async () => {
  for (const on of [true, false]) {
    const asked: string[] = []; const enabledRef = { current: true }; const second = hold<string | null>(); let n = 0;
    const p = run('fetchRSI', { enabledRef, getSupabase: () => ({ auth: { refreshSession: async () => undefined } }), getAuthToken: () => (++n === 1 ? Promise.resolve('old') : second.promise), fetch: async (u: string) => { asked.push(u); return reply(asked.length === 1 ? 401 : 200, {}); } });
    await settle(); enabledRef.current = on; second.release('new'); await p;
    assert.deepEqual(asked, on ? ['/api/market/rsi', '/api/market/rsi'] : ['/api/market/rsi'], on ? 'CONTROL: provider on: the retry leaves' : 'the provider was switched off while the second token read was out: the retry must not leave');
  }
});
test('M3. fetchRSI: the retry is answered 401 again while maintenance comes on: the third (tokenless) read does not leave', async () => {
  for (const on of [true, false]) {
    const asked: string[] = []; const enabledRef = { current: true }; const retry = hold<ReturnType<typeof reply>>();
    const p = run('fetchRSI', { enabledRef, getSupabase: () => ({ auth: { refreshSession: async () => undefined } }), getAuthToken: async () => 'tok', fetch: (u: string) => { asked.push(u); return asked.length === 1 ? Promise.resolve(reply(401)) : asked.length === 2 ? retry.promise : Promise.resolve(reply(200, {})); } });
    await settle(); enabledRef.current = on; retry.release(reply(401)); await p;
    assert.equal(asked.length, on ? 3 : 2, on ? 'CONTROL: provider on: the tokenless third read leaves' : 'the provider was switched off while the retry was out: no third read');
  }
});

/* ---- M4 / M5 / M6 the token reads of the ETF and the two CMC reads */
for (const [id, fn, url] of [['M4', 'fetchETF', '/api/proxy?type=etf'], ['M5', 'fetchCMCGlobal', '/api/cmc?type=global'], ['M6', 'fetchAltSeason', '/api/cmc?type=altseason']] as const) {
  test(`${id}. ${fn}: the token read is held, maintenance comes on, the answer is released: no ${url} leaves; with the provider on it does`, async () => {
    for (const on of [true, false]) {
      const asked: string[] = []; const enabledRef = { current: true }; const tok = hold<string | null>();
      const p = run(fn, { enabledRef, getAuthToken: () => tok.promise, fetch: async (u: string) => { asked.push(u); return reply(200, {}); } });
      await settle(); enabledRef.current = on; tok.release(null); await p;
      assert.deepEqual(asked, on ? [url] : [], on ? 'CONTROL: provider on: the read leaves' : 'the provider was switched off while the token read was out: nothing may be asked');
    }
  });
}

/* ---- M7 the retry pause of the fear and greed read, M8 the premium index then funding */
test('M7. fetchFNG: the first read fails, the 3 s pause is running when maintenance comes on: the retry does not leave', async () => {
  for (const on of [true, false]) {
    const asked: string[] = []; const enabledRef = { current: true }; const pause = hold<void>();
    const p = run('fetchFNG', { enabledRef, fetch: async (u: string) => { asked.push(u); throw new Error('down'); }, setTimeout: (fn: () => void) => { pause.promise.then(fn); return 0; } });
    await settle(); enabledRef.current = on; pause.release(); await p;
    assert.equal(asked.length, on ? 2 : 1, on ? 'CONTROL: provider on: the second try leaves' : 'the provider was switched off during the pause: no second try');
  }
});
test('M8. fetchPremiumIndex: the premium-index answer is held, maintenance comes on: the funding read does not leave', async () => {
  for (const on of [true, false]) {
    const asked: string[] = []; const enabledRef = { current: true }; const first = hold<ReturnType<typeof reply>>();
    const p = run('fetchPremiumIndex', { enabledRef, fetch: (u: string) => { asked.push(u); return asked.length === 1 ? first.promise : Promise.resolve(reply(200, [])); } });
    await settle(); enabledRef.current = on; first.release(reply(200, [])); await p;
    assert.ok(asked[0]?.includes('premium-index'), `CONTROL: the first read is the premium index: ${asked}`);
    assert.equal(asked.some((u) => u.includes('/api/funding')), on, on ? 'CONTROL: provider on: the funding read leaves' : 'the provider was switched off while the premium-index read was out: no funding read');
  }
});
