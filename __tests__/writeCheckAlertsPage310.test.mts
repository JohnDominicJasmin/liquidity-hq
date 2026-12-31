/* QA (1 Jan): the Alerts page after a request that ran out of time (#3778, row 310 of #3767). addPriceAlert and savePriceAlertEdit are cut out of app/(main)/alerts/page.tsx and RUN, with the REAL lib/writeCheck.ts (isTimeout, findAdded, editTook, readPriceAlerts) and a fake network; the page's state setters are recorders.
 *   E1  add, timed out, and the server's list holds the alert (new id, same coin, direction and price) = success: true, ONE alert_created, the form is emptied, the list is reloaded, no error line, the list was read once with the token
 *   E2  add, timed out, the server's list does not hold it = the existing error line (ALERTS_ADD_ALERT_FAILED, reported with no status), no alert_created, nothing emptied, nothing reloaded
 *   E3  add, timed out, the only matching alert is one the page already had = not taken for the new one: the error line
 *   E4  add, timed out, and the list cannot be read either = the error line (never "saved" on a guess)
 *   E5  add, failed for any other reason (no network) = the error line and the list is NOT read, even when the server happens to hold the alert
 *   E6  add, answered 2xx = true, ONE alert_created, no second read; refused (limit) = the limit state, no alert_created, no second read
 *   E7  "replace the oldest" does not put the removed alert back after a timed-out add that the server did save: removeOldestAndAdd returns when addPriceAlert says true, and only then creates the removed one again
 *   E8  edit, timed out, the server's alert holds every change = saved (the edit closes, the list is updated, no error); not holding it, or the list unreadable = the error and the edit stays open; any other failure = the error without a second read; 2xx = saved
 *   E9  both writes keep the earlier state outside the try (the token, the ids known before the add) so the catch can use them
 * WHAT IT CANNOT PROVE: the page as rendered (the browser cells), a real slow server (the 15 s limit itself is pinned in writeCheck310 D5 and by the fetch signal below). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { isTimeout, findAdded, editTook, readPriceAlerts } from '../lib/writeCheck.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('app/(main)/alerts/page.tsx');
const G = globalThis as unknown as { fetch: unknown };

function cutArrow(head: string): string {
  const a = SRC.indexOf(head); const z = SRC.indexOf('\n  };\n', a);
  assert.ok(a >= 0 && z > a, `CONTROL: ${head} was not found in the Alerts page`);
  return SRC.slice(a + head.length, z);
}
function compile(body: string, names: string[]): (...a: unknown[]) => Promise<unknown> {
  const code = strip(`async function _x(${names.join(', ')}) {${body}\n}`);
  return new Function(`${code}\nreturn _x;`)() as (...a: unknown[]) => Promise<unknown>;
}
async function guarded<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof ReferenceError) assert.fail(`CONTROL re-point: the cut-out code uses ${e.message}`); throw e; }
}
const ADD = cutArrow('const addPriceAlert = async () => {');
const EDIT = cutArrow('const savePriceAlertEdit = async () => {');
const ADD_NAMES = ['paPrice', 'paCoin', 'paDir', 'paLabel', 'priceAlerts', 'setPaAdding', 'setPaError', 'setPaAtLimit', 'setPaPrice', 'setPaLabel', 'undo', 'getAuthToken', 'fetch', 'deadlineSignal', 'reportShownHttp', 'alertErrorText', 't', 'window', 'CustomEvent', 'track', 'loadPriceAlerts', 'isTimeout', 'findAdded', 'readPriceAlerts'];
const EDIT_NAMES = ['paEdit', 'priceAlerts', 'setPaError', 't', 'setPaEdit', 'getAuthToken', 'fetch', 'deadlineSignal', 'reportShownHttp', 'alertErrorText', 'setPriceAlerts', 'isTimeout', 'editTook', 'readPriceAlerts'];

type PA = { id: number; coin: string; target_price: number; direction: string; label: string; created_at: string };
const pa = (id: number, coin: string, price: number, dir: string): PA => ({ id, coin, target_price: price, direction: dir, label: '', created_at: '2026-12-31T00:00:00Z' });
type Mode = { write: 'timeout' | 'ok' | 'refused' | 'nonet'; list: PA[] | null };
function net(m: Mode) {
  const calls: Array<{ url: string; method: string; bearer: string | undefined }> = [];
  const f = async (url: string, init?: { method?: string; headers?: Record<string, string> }) => {
    const method = init?.method ?? 'GET'; calls.push({ url, method, bearer: init?.headers?.Authorization });
    if (method === 'GET') return m.list === null ? { ok: false, status: 503, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ alerts: m.list }) };
    if (m.write === 'timeout') throw new DOMException('The operation timed out.', 'TimeoutError');
    if (m.write === 'nonet') throw new TypeError('Failed to fetch');
    if (m.write === 'refused') return { ok: false, status: 409, json: async () => ({ error: 'ALERT_LIMIT' }) };
    return { ok: true, status: 200, json: async () => ({ alert: { id: 9 }, ok: true }) };
  };
  return { f, gets: () => calls.filter((c) => c.method === 'GET').length, calls };
}
class FakeEvent { type: string; detail: unknown; constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; } }

async function runAdd(m: Mode, known: PA[] = [pa(1, 'eth', 3000, 'below')]) {
  const n = net(m); const orig = G.fetch; G.fetch = n.f;
  const log = { errors: [] as string[], atLimit: [] as boolean[], tracks: [] as string[][], events: [] as string[], loads: 0, shown: [] as unknown[][], prices: [] as string[], labels: [] as string[] };
  const env: Record<string, unknown> = {
    paPrice: '70000', paCoin: 'btc', paDir: 'above', paLabel: '', priceAlerts: known,
    setPaAdding: () => undefined, setPaError: (s: string) => { log.errors.push(s); }, setPaAtLimit: (b: boolean) => { log.atLimit.push(b); },
    setPaPrice: (s: string) => { log.prices.push(s); }, setPaLabel: (s: string) => { log.labels.push(s); },
    undo: { commitNow: async () => undefined }, getAuthToken: async () => 'tok', fetch: n.f, deadlineSignal: (ms: number) => ({ ms }),
    reportShownHttp: (...a: unknown[]) => { log.shown.push(a); }, alertErrorText: (_t: unknown, status: number, code: string | undefined, key: string) => `${key}:${status}:${code}`,
    t: (k: string) => k, window: { dispatchEvent: (e: FakeEvent) => { log.events.push(`${e.type}:${String(e.detail)}`); return true; } }, CustomEvent: FakeEvent,
    track: { alertCreated: (c: string, d: string) => { log.tracks.push([c, d]); } }, loadPriceAlerts: async () => { log.loads++; },
    isTimeout, findAdded, readPriceAlerts,
  };
  try { const result = await guarded(() => compile(ADD, ADD_NAMES)(...ADD_NAMES.map((k) => env[k]))); return { result, ...log, gets: n.gets(), calls: n.calls }; } finally { G.fetch = orig; }
}
const NEW_ALERT = pa(2, 'btc', 70000, 'above');

test('writeCheckAlertsPage310 E1. add, timed out, the server holds it: success, one alert_created, emptied form, reloaded list, no error, one read of the list with the token', async () => {
  const r = await runAdd({ write: 'timeout', list: [pa(1, 'eth', 3000, 'below'), NEW_ALERT] });
  assert.equal(r.result, true, 'the add counts as done');
  assert.deepEqual(r.tracks, [['btc', 'above']], 'exactly one alert_created');
  assert.deepEqual(r.events, ['onboarding:done:priceAlert'], 'the onboarding event once');
  assert.deepEqual(r.errors.filter(Boolean), [], 'no error line');
  assert.deepEqual(r.prices, [''], 'the price box is emptied'); assert.deepEqual(r.labels, ['']); assert.equal(r.loads, 1, 'the list is reloaded');
  assert.equal(r.gets, 1, 'the list was read once'); assert.equal(r.calls.find((c) => c.method === 'GET')?.bearer, 'Bearer tok'); assert.equal(r.calls.filter((c) => c.method === 'POST').length, 1, 'the add itself was sent once');
  assert.deepEqual(r.shown, [], 'nothing was reported as shown');
});

test('writeCheckAlertsPage310 E2. add, timed out, the server does not hold it: the existing error line, no alert_created, nothing emptied or reloaded', async () => {
  const r = await runAdd({ write: 'timeout', list: [pa(1, 'eth', 3000, 'below'), pa(3, 'btc', 80000, 'above')] });
  assert.equal(r.result, false); assert.deepEqual(r.tracks, []); assert.deepEqual(r.events, []);
  assert.deepEqual(r.errors.filter(Boolean), ['ALERTS_ADD_ALERT_FAILED']); assert.deepEqual(r.shown, [['alerts', 'ALERTS_ADD_ALERT_FAILED', null]], 'reported with no status');
  assert.deepEqual(r.prices, [], 'what was typed stays'); assert.equal(r.loads, 0);
});

test('writeCheckAlertsPage310 E3. add, timed out: an alert the page already had is not taken for the new one', async () => {
  const had = pa(1, 'btc', 70000, 'above');
  const r = await runAdd({ write: 'timeout', list: [had] }, [had]);
  assert.equal(r.result, false, 'CONTROL: the server holds a matching alert, but it is the old one'); assert.deepEqual(r.tracks, []); assert.deepEqual(r.errors.filter(Boolean), ['ALERTS_ADD_ALERT_FAILED']);
});

test('writeCheckAlertsPage310 E4. add, timed out, and the list cannot be read: the error line', async () => {
  const r = await runAdd({ write: 'timeout', list: null });
  assert.equal(r.gets, 1, 'CONTROL: the list was asked for'); assert.equal(r.result, false); assert.deepEqual(r.tracks, []); assert.deepEqual(r.errors.filter(Boolean), ['ALERTS_ADD_ALERT_FAILED']);
});

test('writeCheckAlertsPage310 E5. add, no network: the error line, and the list is not read even when the server holds the alert', async () => {
  const r = await runAdd({ write: 'nonet', list: [NEW_ALERT] });
  assert.equal(r.result, false); assert.equal(r.gets, 0, 'a failure that is not a time-out must not look for the alert'); assert.deepEqual(r.tracks, []); assert.deepEqual(r.errors.filter(Boolean), ['ALERTS_ADD_ALERT_FAILED']);
});

test('writeCheckAlertsPage310 E6. add, answered: 2xx is one alert_created and no second read; a refusal is the limit state and no alert_created', async () => {
  const ok = await runAdd({ write: 'ok', list: [NEW_ALERT] });
  assert.equal(ok.result, true); assert.deepEqual(ok.tracks, [['btc', 'above']]); assert.equal(ok.gets, 0, 'an answered add is not checked again'); assert.equal(ok.loads, 1); assert.deepEqual(ok.errors.filter(Boolean), []);
  const no = await runAdd({ write: 'refused', list: [NEW_ALERT] });
  assert.equal(no.result, false); assert.deepEqual(no.tracks, []); assert.equal(no.gets, 0); assert.deepEqual(no.atLimit.filter(Boolean), [true], 'the limit state is set');
  assert.deepEqual(no.errors.filter(Boolean), ['ALERTS_ADD_ALERT_FAILED:409:ALERT_LIMIT']); assert.deepEqual(no.shown, [['alerts', 'ALERTS_ADD_ALERT_FAILED', 409]]);
});

test('writeCheckAlertsPage310 E7. replace the oldest: the removed alert is created again only when the add did NOT count as done', () => {
  const a = SRC.indexOf('const removeOldestAndAdd = async () => {'); const z = SRC.indexOf('\n  };\n', a);
  assert.ok(a > 0 && z > a, 'CONTROL: removeOldestAndAdd was not found'); const body = SRC.slice(a, z);
  const added = body.indexOf('if (await addPriceAlert()) return;'); const again = body.indexOf("fetch('/api/price-alerts', {\n        method: 'POST',", added);
  assert.ok(added > 0 && again > added, 'the removed alert must be created again only AFTER an add that did not count as done');
  assert.ok(body.includes('body: JSON.stringify({ coin: removed.coin, target_price: removed.target_price, direction: removed.direction, label: removed.label ?? \'\' }),'), 'the removed alert is created again as it was');
  assert.ok(body.includes('signal: deadlineSignal(15_000)'), 'the delete and the create-again carry the time limit');
});

const held = [pa(1, 'btc', 70000, 'above')];
async function runEdit(m: Mode, edit = { id: 1, price: '71000', dir: 'above', label: '', saving: false }) {
  const n = net(m); const orig = G.fetch; G.fetch = n.f;
  const log = { errors: [] as string[], edits: [] as unknown[], saved: 0, shown: [] as unknown[][] };
  const env: Record<string, unknown> = {
    paEdit: edit, priceAlerts: held, setPaError: (s: string) => { log.errors.push(s); }, t: (k: string) => k, setPaEdit: (v: unknown) => { log.edits.push(v); },
    getAuthToken: async () => 'tok', fetch: n.f, deadlineSignal: (ms: number) => ({ ms }), reportShownHttp: (...a: unknown[]) => { log.shown.push(a); },
    alertErrorText: (_t: unknown, status: number, code: string | undefined, key: string) => `${key}:${status}:${code}`, setPriceAlerts: () => { log.saved++; },
    isTimeout, editTook, readPriceAlerts,
  };
  try { await guarded(() => compile(EDIT, EDIT_NAMES)(...EDIT_NAMES.map((k) => env[k]))); return { ...log, gets: n.gets(), patches: n.calls.filter((c) => c.method === 'PATCH').length, last: log.edits[log.edits.length - 1] }; } finally { G.fetch = orig; }
}

test('writeCheckAlertsPage310 E8. edit after a time-out: saved when the server holds every change; the error and an open edit otherwise', async () => {
  const took = await runEdit({ write: 'timeout', list: [pa(1, 'btc', 71000, 'above')] });
  assert.equal(took.patches, 1); assert.equal(took.gets, 1); assert.equal(took.last, null, 'the edit closes'); assert.equal(took.saved, 1, 'the list on screen takes the change'); assert.deepEqual(took.errors.filter(Boolean), [], 'no error line');
  const notTook = await runEdit({ write: 'timeout', list: [pa(1, 'btc', 70000, 'above')] });
  assert.deepEqual(notTook.errors.filter(Boolean), ['ALERTS_SAVE_FAILED'], 'the server still holds the old price'); assert.equal(notTook.saved, 0); assert.deepEqual(notTook.last, { id: 1, price: '71000', dir: 'above', label: '', saving: false }, 'the edit stays open, no longer saving');
  assert.deepEqual(notTook.shown, [['alerts', 'ALERTS_SAVE_FAILED', null]]);
  const gone = await runEdit({ write: 'timeout', list: [] }); assert.deepEqual(gone.errors.filter(Boolean), ['ALERTS_SAVE_FAILED'], 'the alert is gone: not saved'); assert.equal(gone.saved, 0);
  const unread = await runEdit({ write: 'timeout', list: null }); assert.equal(unread.gets, 1); assert.deepEqual(unread.errors.filter(Boolean), ['ALERTS_SAVE_FAILED']); assert.equal(unread.saved, 0);
  const noNet = await runEdit({ write: 'nonet', list: [pa(1, 'btc', 71000, 'above')] }); assert.equal(noNet.gets, 0, 'a failure that is not a time-out does not look'); assert.deepEqual(noNet.errors.filter(Boolean), ['ALERTS_SAVE_FAILED']); assert.equal(noNet.saved, 0);
  const ok = await runEdit({ write: 'ok', list: [] }); assert.equal(ok.last, null); assert.equal(ok.saved, 1); assert.equal(ok.gets, 0); assert.deepEqual(ok.errors.filter(Boolean), []);
  const refused = await runEdit({ write: 'refused', list: [] }); assert.deepEqual(refused.errors.filter(Boolean), ['ALERTS_SAVE_FAILED:409:ALERT_LIMIT']); assert.equal(refused.gets, 0);
  const none = await runEdit({ write: 'ok', list: [] }, { id: 1, price: '70000', dir: 'above', label: '', saving: false }); assert.equal(none.patches, 0, 'nothing changed: nothing is sent'); assert.equal(none.last, null);
});

test('writeCheckAlertsPage310 E9. the token and the ids known before the add are kept outside the try, so the catch can use them', () => {
  const add = SRC.slice(SRC.indexOf('const addPriceAlert = async () => {'), SRC.indexOf('const paNotConnected'));
  assert.ok(add.indexOf('let token: string | null = null;') > 0 && add.indexOf('let token: string | null = null;') < add.indexOf('try {'), 'the add reads its token outside the try');
  assert.ok(add.indexOf('const knownIds = new Set(priceAlerts.map(a => String(a.id)));') > 0 && add.indexOf('const knownIds = new Set(priceAlerts.map(a => String(a.id)));') < add.indexOf("fetch('/api/price-alerts', {"), 'the ids known before the add are taken before the add is sent');
  const edit = SRC.slice(SRC.indexOf('const savePriceAlertEdit = async () => {'), SRC.indexOf('/* 142cd: what fired lately'));
  assert.ok(edit.indexOf('let token: string | null = null;') > 0 && edit.indexOf('let token: string | null = null;') < edit.indexOf('try {'), 'the edit reads its token outside the try');
  assert.equal(add.split('track.alertCreated(').length - 1, 2, 'alert_created is sent in two places only: after an answered add and after a timed-out add the server holds');
});
