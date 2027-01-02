/* QA (1 Jan): the Arena's alert add and line drag after a request that ran out of time (#3778, row 310 of #3767). saveArenaAlert, handleAlertMove and the chart-lines read are cut out of app/(main)/arena/page.tsx and RUN, with the REAL lib/writeCheck.ts, the real arenaPriceUnit (lib/coins.ts) and a fake network; the page's setters are recorders.
 *   F1  add, timed out, the server's list holds the alert (new id, same coin, direction and PER-TOKEN price) = success: the line is added at the chart's price with the server's id, ONE alert_created, the form is cleared, no error
 *   F2  add, timed out, not on the list / only an old alert matches / the list cannot be read = the existing error line, no line, no alert_created, no success
 *   F3  add, failed for any other reason = the error line and no read of the list; an answered add (2xx) adds the line and reads nothing; a refusal shows the server's reason; no token = the network line and nothing sent
 *   F4  drag, timed out: the server holds the change = the line stays where it was dropped; the server holds the old value = the line goes to the server's value (price in the chart's unit, and its direction); the alert is gone or the list cannot be read = the line goes back
 *   F5  drag, any other failure or a refusal = the line goes back and the list is not read; an answered drag sends the per-token price and the matching direction and reads nothing
 *   F6  the chart-lines read has its own time limit, and a time-out is logged as a time-out while the last known lines stay
 * WHAT IT CANNOT PROVE: the chart (the browser cells), a real slow server. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { arenaPriceUnit } from '../lib/coins.ts';
import { isTimeout, findAdded, editTook, readPriceAlerts } from '../lib/writeCheck.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('app/(main)/arena/page.tsx');
const G = globalThis as unknown as { fetch: unknown };

function cutFn(head: string): string {
  const a = SRC.indexOf(head); const z = SRC.indexOf('\n  }\n', a);
  assert.ok(a >= 0 && z > a, `CONTROL: ${head} was not found in the Arena page`);
  return SRC.slice(a + head.length, z);
}
function compile(body: string, names: string[]): (...a: unknown[]) => Promise<unknown> {
  const code = strip(`async function _x(${names.join(', ')}) {${body}\n}`);
  return new Function(`${code}\nreturn _x;`)() as (...a: unknown[]) => Promise<unknown>;
}
async function guarded<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof ReferenceError) assert.fail(`CONTROL re-point: the cut-out code uses ${e.message}`); throw e; }
}
const SAVE = cutFn('async function saveArenaAlert() {');
const MOVE = cutFn('async function handleAlertMove(id: string, newPrice: number) {');
const SAVE_NAMES = ['alertPrice', 'user', 'alertCoinCovered', 'setAlertSaving', 'setAlertError', 'getAuthToken', 'fetch', 'selectedCoin', 'alertDir', 'alertLabel', 'chartAlerts', 'chartAlertsCoinRef', 'setChartAlerts', 'arenaPriceUnit', 't', 'track', 'alertPriceDraft', 'alertLabelDraft', 'setAlertSuccess', 'setAlertFormOpen', 'alertUnreachable', 'alertErrorText', 'window', 'CustomEvent', 'setTimeout', 'deadlineSignal', 'isTimeout', 'findAdded', 'readPriceAlerts', 'shownCoinRef'];
const MOVE_NAMES = ['id', 'newPrice', 'chartAlerts', 'setChartAlerts', 'getAuthToken', 'fetch', 'selectedCoin', 'store', 'arenaPriceUnit', 'deadlineSignal', 'isTimeout', 'editTook', 'readPriceAlerts'];

type Row = { id: string | number; coin: string; target_price: number; direction: string };
type Line = { id: string; target_price: number; direction: string; label?: string };
type Mode = { write: 'timeout' | 'ok' | 'refused' | 'nonet' | 'notoken'; list: Row[] | null };
function net(m: Mode) {
  const calls: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = [];
  const f = async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET'; calls.push({ url, method, body: init?.body ? JSON.parse(init.body) as Record<string, unknown> : null });
    if (method === 'GET') return m.list === null ? { ok: false, status: 503, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ alerts: m.list }) };
    if (m.write === 'timeout') throw new DOMException('The operation timed out.', 'TimeoutError');
    if (m.write === 'nonet') throw new TypeError('Failed to fetch');
    if (m.write === 'refused') return { ok: false, status: 409, json: async () => ({ error: 'ALERT_LIMIT' }) };
    return { ok: true, status: 200, json: async () => ({ alert: { id: 'new-9' } }) };
  };
  return { f, calls, gets: () => calls.filter((c) => c.method === 'GET').length };
}
class FakeEvent { type: string; detail: unknown; constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; } }
function lines(init: Line[]) { let s = init; return { get: () => s, set: (u: unknown) => { s = typeof u === 'function' ? (u as (p: Line[]) => Line[])(s) : (u as Line[]); } }; }

async function runSave(m: Mode, o: { coin?: string; typed?: string; had?: Line[] } = {}) {
  const coin = o.coin ?? 'btc'; const n = net(m); const orig = G.fetch; G.fetch = n.f; const state = lines(o.had ?? []);
  const log = { errors: [] as string[], tracks: [] as string[][], events: [] as string[], saving: [] as boolean[], success: [] as boolean[], cleared: 0, ref: { current: null as string | null } };
  const env: Record<string, unknown> = {
    alertPrice: o.typed ?? '70000', user: { id: 'u' }, alertCoinCovered: true, setAlertSaving: (b: boolean) => { log.saving.push(b); }, setAlertError: (s: string) => { log.errors.push(s); },
    getAuthToken: async () => (m.write === 'notoken' ? null : 'tok'), fetch: n.f, selectedCoin: coin, shownCoinRef: { current: coin }, alertDir: 'above', alertLabel: '', chartAlerts: state.get(), chartAlertsCoinRef: log.ref, setChartAlerts: state.set,
    arenaPriceUnit, t: (k: string) => k, track: { alertCreated: (c: string, d: string) => { log.tracks.push([c, d]); } },
    alertPriceDraft: { clear: () => { log.cleared++; } }, alertLabelDraft: { clear: () => { log.cleared++; } }, setAlertSuccess: (b: boolean) => { log.success.push(b); }, setAlertFormOpen: () => undefined,
    alertUnreachable: { current: false }, alertErrorText: (_t: unknown, status: number, code: string | undefined, key: string) => `${key}:${status}:${code}`,
    window: { dispatchEvent: (e: FakeEvent) => { log.events.push(`${e.type}:${String(e.detail)}`); return true; } }, CustomEvent: FakeEvent, setTimeout: () => 0,
    deadlineSignal: (ms: number) => ({ ms }), isTimeout, findAdded, readPriceAlerts,
  };
  try { await guarded(() => compile(SAVE, SAVE_NAMES)(...SAVE_NAMES.map((k) => env[k]))); return { ...log, lines: state.get(), gets: n.gets(), calls: n.calls }; } finally { G.fetch = orig; }
}

test('writeCheckArena310 F1. add, timed out, the server holds it: the line is added with the server\'s id at the chart\'s price, one alert_created, form cleared, no error', async () => {
  const r = await runSave({ write: 'timeout', list: [{ id: 41, coin: 'btc', target_price: 70000, direction: 'above' }] });
  assert.deepEqual(r.lines, [{ id: '41', target_price: 70000, direction: 'above', label: '' }], 'the line carries the server\'s id (as a string)');
  assert.deepEqual(r.tracks, [['btc', 'above']]); assert.deepEqual(r.events, ['onboarding:done:priceAlert']); assert.deepEqual(r.errors.filter(Boolean), []); assert.deepEqual(r.success, [true]); assert.equal(r.cleared, 2, 'both drafts cleared'); assert.equal(r.ref.current, 'btc', 'the lines are tagged with the coin on screen');
  assert.equal(r.gets, 1); assert.equal(r.calls.filter((c) => c.method === 'POST').length, 1, 'the add was sent once'); assert.equal(r.saving[r.saving.length - 1], false, 'the saving state ends');
  const pepe = await runSave({ write: 'timeout', list: [{ id: 5, coin: 'pepe', target_price: 0.0000038, direction: 'above' }] }, { coin: 'pepe', typed: '0.0038' });
  assert.ok(Math.abs(Number(pepe.calls.find((c) => c.method === 'POST')?.body?.target_price) - 0.0000038) < 1e-15, 'CONTROL: the add was sent per token (typed 0.0038 at the 1000x chart)');
  assert.deepEqual(pepe.lines, [{ id: '5', target_price: 0.0038, direction: 'above', label: '' }], 'the per-token alert on the list is found and drawn at the chart\'s price'); assert.deepEqual(pepe.tracks, [['pepe', 'above']]);
});

test('writeCheckArena310 F2. add, timed out, not on the list / only an old alert matches / list unreadable: the error line, no line, no alert_created', async () => {
  const none = await runSave({ write: 'timeout', list: [{ id: 41, coin: 'btc', target_price: 80000, direction: 'above' }] });
  const old = await runSave({ write: 'timeout', list: [{ id: 7, coin: 'btc', target_price: 70000, direction: 'above' }] }, { had: [{ id: '7', target_price: 70000, direction: 'above' }] });
  const unread = await runSave({ write: 'timeout', list: null });
  for (const [what, r] of [['not on the list', none], ['only the old alert matches', old], ['the list cannot be read', unread]] as const) {
    assert.deepEqual(r.errors.filter(Boolean), ['ALERTS_NETWORK_ERROR'], `${what}: the error line`); assert.deepEqual(r.tracks, [], `${what}: no alert_created`); assert.deepEqual(r.success, [], `${what}: no success`);
    assert.equal(r.lines.length, what === 'only the old alert matches' ? 1 : 0, `${what}: no new line`); assert.equal(r.saving[r.saving.length - 1], false, `${what}: the button is free again`);
  }
  assert.equal(unread.gets, 1, 'CONTROL: the unread case did ask');
});

test('writeCheckArena310 F3. add, any other failure: the error line and no read; answered: the line, no read; refused: the reason; no token: nothing sent', async () => {
  const nonet = await runSave({ write: 'nonet', list: [{ id: 41, coin: 'btc', target_price: 70000, direction: 'above' }] });
  assert.equal(nonet.gets, 0); assert.deepEqual(nonet.errors.filter(Boolean), ['ALERTS_NETWORK_ERROR']); assert.deepEqual(nonet.tracks, []); assert.deepEqual(nonet.lines, []);
  const ok = await runSave({ write: 'ok', list: [] });
  assert.equal(ok.gets, 0); assert.deepEqual(ok.lines, [{ id: 'new-9', target_price: 70000, direction: 'above', label: '' }]); assert.deepEqual(ok.tracks, [['btc', 'above']]); assert.deepEqual(ok.errors.filter(Boolean), []);
  const refused = await runSave({ write: 'refused', list: [] });
  assert.equal(refused.gets, 0); assert.deepEqual(refused.errors.filter(Boolean), ['ALERTS_ADD_ALERT_FAILED:409:ALERT_LIMIT']); assert.deepEqual(refused.tracks, []); assert.deepEqual(refused.lines, []);
  const notoken = await runSave({ write: 'notoken', list: [] });
  assert.equal(notoken.calls.length, 0, 'nothing is sent without a token'); assert.deepEqual(notoken.errors.filter(Boolean), ['ALERTS_NETWORK_ERROR']);
});

async function runMove(m: Mode, o: { coin?: string; price?: number; line?: Line; newPrice?: number } = {}) {
  const coin = o.coin ?? 'btc'; const n = net(m); const orig = G.fetch; G.fetch = n.f; const unit = arenaPriceUnit(coin);
  const state = lines([o.line ?? { id: 'a1', target_price: 110, direction: 'above' }]);
  const env: Record<string, unknown> = {
    id: 'a1', newPrice: o.newPrice ?? 90, chartAlerts: state.get(), setChartAlerts: state.set, getAuthToken: async () => 'tok', fetch: n.f, selectedCoin: coin,
    store: { coins: { [coin]: { price: o.price ?? 100 } } }, arenaPriceUnit, deadlineSignal: (ms: number) => ({ ms }), isTimeout, editTook, readPriceAlerts,
  };
  try { await guarded(() => compile(MOVE, MOVE_NAMES)(...MOVE_NAMES.map((k) => env[k]))); return { line: state.get()[0], gets: n.gets(), patch: n.calls.find((c) => c.method === 'PATCH')?.body ?? null, unit }; } finally { G.fetch = orig; }
}
const held = (target_price: number, direction: string): Row[] => [{ id: 'a1', coin: 'btc', target_price, direction }];

test('writeCheckArena310 F4. drag, timed out: kept when the server holds the change; the server\'s value when it holds the old one; back when gone or unread', async () => {
  const dropped = { id: 'a1', target_price: 90, direction: 'below' };
  const took = await runMove({ write: 'timeout', list: held(90, 'below') });
  assert.deepEqual(took.patch, { target_price: 90, direction: 'below' }, 'CONTROL: the drag sent the price and the matching direction'); assert.deepEqual(took.line, dropped, 'the line stays where it was dropped'); assert.equal(took.gets, 1);
  const old = await runMove({ write: 'timeout', list: held(110, 'above') });
  assert.deepEqual(old.line, { id: 'a1', target_price: 110, direction: 'above' }, 'the server holds the old value: the line shows it');
  const half = await runMove({ write: 'timeout', list: held(90, 'above') });
  assert.deepEqual(half.line, { id: 'a1', target_price: 90, direction: 'above' }, 'only the price took: the line shows the server\'s price and direction, not a mix of the two');
  const gone = await runMove({ write: 'timeout', list: [] });
  assert.deepEqual(gone.line, { id: 'a1', target_price: 110, direction: 'above' }, 'the alert is gone: the line goes back'); assert.equal(gone.gets, 1);
  const unread = await runMove({ write: 'timeout', list: null });
  assert.deepEqual(unread.line, { id: 'a1', target_price: 110, direction: 'above' }, 'the list cannot be read: the line goes back'); assert.equal(unread.gets, 1);
  const perToken = 0.0000038;
  const pepeOld = await runMove({ write: 'timeout', list: [{ id: 'a1', coin: 'pepe', target_price: perToken * 1.02, direction: 'above' }] }, { coin: 'pepe', price: perToken, line: { id: 'a1', target_price: perToken * 1.02 * 1000, direction: 'above' }, newPrice: perToken * 0.98 * 1000 });
  assert.ok(Math.abs(pepeOld.line.target_price - perToken * 1.02 * 1000) < 1e-9, `the server's per-token price comes back in the chart's unit (got ${pepeOld.line.target_price})`); assert.equal(pepeOld.line.direction, 'above');
  assert.ok(Math.abs((pepeOld.patch as { target_price: number }).target_price - perToken * 0.98) < 1e-15, 'CONTROL: the drag was sent per token');
});

test('writeCheckArena310 F5. drag, any other failure or a refusal: the line goes back and the list is not read; answered: nothing read', async () => {
  const back = { id: 'a1', target_price: 110, direction: 'above' };
  const nonet = await runMove({ write: 'nonet', list: held(90, 'below') }); assert.deepEqual(nonet.line, back); assert.equal(nonet.gets, 0);
  const refused = await runMove({ write: 'refused', list: held(90, 'below') }); assert.deepEqual(refused.line, back); assert.equal(refused.gets, 0);
  const ok = await runMove({ write: 'ok', list: [] }); assert.deepEqual(ok.line, { id: 'a1', target_price: 90, direction: 'below' }); assert.equal(ok.gets, 0);
});

test('writeCheckArena310 F6. the chart-lines read has its own time limit and logs a time-out as a time-out, keeping the last known lines', () => {
  const a = SRC.indexOf("const res = await fetch('/api/price-alerts', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) })");
  assert.ok(a > 0, 'CONTROL: the chart-lines read with a 15 s limit was not found');
  const line = SRC.slice(a, SRC.indexOf('\n', a));
  assert.ok(line.includes("console.error(`[arena] chart alerts refresh failed: ${isTimeout(e) ? 'timed out' : 'no answer'}`)"), 'a time-out is not named in the log');
  assert.ok(/\.catch\(\(e: unknown\) => \{[^\n]*return null;?\s*\}\);?$/.test(line), 'a read that never answers must end as no answer (null), so the lines on screen stay');
  assert.ok(SRC.slice(a, a + 900).includes('if (!res) return;'), 'no answer must leave the last known lines alone');
});
