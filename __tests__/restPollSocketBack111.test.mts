/* QA, row 111 (P11): A LATE BACKUP PRICE READ MUST NOT OVERWRITE THE LIVE SOCKET. WRITTEN RULE (commit 13837f337): the backup REST price poll checks, after its request returns, whether the price socket is open again; if it is, it writes nothing (no prices, no "backup feed" status).
 *   R1 CONTROL: socket still closed when the read returns: the prices are written and the status says "Live · backup feed"
 *   R2 the read is held, the socket opens, the read is released: NO price written, NO status
 *   R3 the same with an answer that cannot be read: nothing written (no "prices failed" flag over a live feed either)
 * The REAL restPoll body is cut out of components/MarketProvider.tsx and run with stand-ins for everything it calls (a held fetch, the socket ref, the store writers). WHAT IT CANNOT PROVE: the socket reconnect itself, or the page's status text (browser). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const mp = readFileSync(new URL('../components/MarketProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const AsyncFunction = Object.getPrototypeOf(async function () { /* holder */ }).constructor as new (...a: string[]) => (...args: unknown[]) => Promise<unknown>;
function cut(name: string): string {
  const head = new RegExp(`const ${name} = useCallback\\(async \\(\\) => \\{\\n`).exec(mp); assert.ok(head, `CONTROL: ${name} not found`);
  const from = head!.index + head![0].length; const end = mp.indexOf('\n  }, [', from); assert.ok(end > from, 'CONTROL: end not found');
  const w = strip(`async function ${name}() {\n${mp.slice(from, end)}\n}`); return w.slice(w.indexOf('{') + 1, w.lastIndexOf('}'));
}
const run = (given: Record<string, unknown>) => { const scope = new Proxy(given, { has: (t, k) => typeof k === 'string' && (k in t || !(k in globalThis)), get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' && k in t ? t[k] : () => undefined) }); return new AsyncFunction('__s', `with (__s) {${cut('restPoll')}}`)(scope); };
const hold = <T,>() => { let release!: (v: T) => void; const promise = new Promise<T>((r) => { release = r; }); return { promise, release }; };
const world = () => { const w = { ws: { readyState: 3 } as { readyState: number } | null, updates: [] as string[], stores: [] as string[], store: { wsStatus: '', pricesFailed: false } as Record<string, unknown> };
  const given = { wsRef: { get current() { return w.ws; } }, WebSocket: { OPEN: 1 }, SYM_MAP: { BTCUSDT: 'btc' }, BINANCE_SPOT_SYMS: { btc: 'BTCUSDT' }, REST_POLL_TIMEOUT_MS: 1000, deadlineSignal: () => undefined,
    updateCoin: (id: string, patch: Record<string, number>) => { w.updates.push(`${id} ${JSON.stringify(patch)}`); },
    setStore: (fn: (s: Record<string, unknown>) => Record<string, unknown>) => { const before = JSON.stringify(w.store); w.store = fn(w.store); w.stores.push(`${before} -> ${JSON.stringify(w.store)}`); } };
  return { w, given }; };
const answer = (body: unknown) => ({ json: async () => body });

test('R1. CONTROL: the socket is still closed when the read returns: prices written, status "Live · backup feed"', async () => {
  const { w, given } = world(); await run({ ...given, fetch: async () => answer([{ symbol: 'BTCUSDT', lastPrice: '70000', priceChangePercent: '1.5', highPrice: '71000', lowPrice: '69000' }]) });
  assert.equal(w.updates.length, 1, 'the backup price was not written'); assert.equal(w.store.wsStatus, 'Live · backup feed');
});
test('R2. the read is held, the socket opens, the read is released: nothing is written', async () => {
  const { w, given } = world(); const h = hold<ReturnType<typeof answer>>(); const p = run({ ...given, fetch: () => h.promise });
  await new Promise((r) => setTimeout(r, 5)); w.ws = { readyState: 1 }; h.release(answer([{ symbol: 'BTCUSDT', lastPrice: '70000', priceChangePercent: '1.5', highPrice: '71000', lowPrice: '69000' }])); await p;
  assert.deepEqual(w.updates, [], 'an older backup price was written over the live socket'); assert.deepEqual(w.stores, [], 'the status or a flag was written although the socket is live');
});
test('R3. the same with an answer that cannot be read: no "prices failed" flag over a live feed', async () => {
  const { w, given } = world(); const h = hold<ReturnType<typeof answer>>(); const p = run({ ...given, fetch: () => h.promise });
  await new Promise((r) => setTimeout(r, 5)); w.ws = { readyState: 1 }; h.release(answer({ not: 'a list' })); await p;
  assert.deepEqual(w.updates, []); assert.deepEqual(w.stores, [], 'a failure flag was written although the socket is live');
});
