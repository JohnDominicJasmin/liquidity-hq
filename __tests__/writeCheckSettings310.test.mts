/* QA (1 Jan): Settings, the Login page and the other reads that now end honestly after 15 s (#3778, row 310 of #3767). sendPushOnce is cut out of app/(main)/settings/page.tsx and RUN with the real isTimeout (lib/writeCheck.ts); the other reads are wiring pins.
 *   G1  sendPushOnce: one send when it answers (answered refusals included, never sent again); after a time-out the SAME request is sent once more with a fresh time limit and that answer is the one returned; two time-outs, or any other failure, are thrown (the second one for a double time-out)
 *   G2  the notification switch goes through it in all three places (turn off, turn on, the once-per-account claim of a browser's own subscription); the one fetch to /api/push/subscribe is inside it
 *   G3  turn off: the server's answer and the browser's own unsubscribe are both read, and a refusal throws BEFORE the switch is set off (the answer of the second send decides)
 *   G4  the once-per-account claim: only when entitled and the permission is granted, the account is marked before the single send, the switch is turned on only when the server accepted it
 *   G5  the reads that can hang each carry a 15 s limit: the Telegram status line, the test notification, the sign-in page's blocked-account question, the alert history, the plan check of the upgrade page (a time-out there is never shown as a failure); the password change keeps its own 30 s
 * WHAT IT CANNOT PROVE: the page as rendered and a real slow server (the browser cells). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { isTimeout } from '../lib/writeCheck.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const S = read('app/(main)/settings/page.tsx');

const head = 'async function sendPushOnce(init: RequestInit): Promise<Response> {';
const a = S.indexOf(head); const z = S.indexOf('\n  }\n', a);
assert.ok(a >= 0 && z > a, 'CONTROL: sendPushOnce was not found in the Settings page');
const CODE = strip(S.slice(a, z + 4));

type Sent = { url: string; init: Record<string, unknown> };
type Step = 'timeout' | 'net' | { ok: boolean; status?: number };
function run(steps: Step[], init: RequestInit = { method: 'POST', body: '{"endpoint":"e1"}' }) {
  const sent: Sent[] = []; const limits: number[] = []; let i = 0;
  const fetchFake = async (url: string, o: Record<string, unknown>) => {
    sent.push({ url, init: o }); const s = steps[Math.min(i++, steps.length - 1)];
    if (s === 'timeout') throw new DOMException('The operation timed out.', 'TimeoutError');
    if (s === 'net') throw new TypeError('Failed to fetch');
    return { ok: s.ok, status: s.status ?? (s.ok ? 200 : 500) };
  };
  const deadlineSignal = (ms: number) => { limits.push(ms); return { fresh: limits.length }; };
  const f = new Function('fetch', 'deadlineSignal', 'isTimeout', `${CODE}\nreturn sendPushOnce;`)(fetchFake, deadlineSignal, isTimeout) as (i: RequestInit) => Promise<{ ok: boolean; status: number }>;
  return { go: () => f(init), sent, limits };
}

test('writeCheckSettings310 G1. sendPushOnce: one send when answered; the same request once more after a time-out, with a fresh limit; the last answer decides', async () => {
  const one = run([{ ok: true }]); const r1 = await one.go();
  assert.equal(r1.ok, true); assert.equal(one.sent.length, 1); assert.equal(one.sent[0].url, '/api/push/subscribe'); assert.equal(one.sent[0].init.method, 'POST'); assert.equal(one.sent[0].init.body, '{"endpoint":"e1"}'); assert.deepEqual(one.limits, [15_000], 'the send has a 15 s limit');
  const refused = run([{ ok: false, status: 503 }]); const r2 = await refused.go();
  assert.equal(r2.ok, false); assert.equal(r2.status, 503); assert.equal(refused.sent.length, 1, 'an answered refusal is not sent again');
  const twice = run(['timeout', { ok: true }]); const r3 = await twice.go();
  assert.equal(r3.ok, true, 'the second answer is the one returned'); assert.equal(twice.sent.length, 2); for (const k of ['method', 'body'] as const) assert.equal(twice.sent[1].init[k], twice.sent[0].init[k], `the second send repeats the ${k}`); assert.equal(twice.sent[1].url, twice.sent[0].url);
  assert.deepEqual(twice.limits, [15_000, 15_000], 'the second send has its own limit');
  assert.notEqual((twice.sent[0].init.signal as { fresh: number }).fresh, (twice.sent[1].init.signal as { fresh: number }).fresh);
  const later = run(['timeout', { ok: false, status: 500 }]); const r4 = await later.go(); assert.equal(r4.ok, false, 'the second answer decides, also when it is a refusal'); assert.equal(later.sent.length, 2);
  const both = run(['timeout', 'timeout']); await assert.rejects(both.go(), (e: unknown) => isTimeout(e)); assert.equal(both.sent.length, 2, 'two time-outs are thrown, after exactly two sends');
  const net = run(['net', { ok: true }]); await assert.rejects(net.go(), TypeError); assert.equal(net.sent.length, 1, 'a failure that is not a time-out is not sent again');
});

test('writeCheckSettings310 G2. all three switch writes go through sendPushOnce; the one fetch to /api/push/subscribe is inside it', () => {
  assert.equal(S.split('await sendPushOnce({').length - 1, 3, 'the claim, the turn-off and the turn-on must each send through sendPushOnce');
  assert.equal(S.split("fetch('/api/push/subscribe'").length - 1, 1, 'another fetch to /api/push/subscribe bypasses the time limit');
  assert.ok(S.slice(a, z).includes("fetch('/api/push/subscribe', { ...init, signal: deadlineSignal(15_000) })"), 'the send in sendPushOnce lost its limit');
  assert.ok(S.slice(a, z).includes('try { return await send(); } catch (e) { if (!isTimeout(e)) throw e; return await send(); }'), 'only a time-out is sent once more');
  assert.ok(S.includes("import { isTimeout } from '@/lib/writeCheck';"), 'isTimeout is not the lib/writeCheck one');
});

test('writeCheckSettings310 G3. turn off: the server\'s answer and the browser\'s unsubscribe are both read before the switch is set off', () => {
  const at = S.indexOf('const del = await sendPushOnce({'); assert.ok(at > 0, 'CONTROL: the turn-off send was not found');
  assert.ok(S.slice(at, at + 200).includes("method: 'DELETE'"), 'the turn-off sends a DELETE');
  const i1 = S.indexOf('if (!del.ok) throw new Error(', at); const i2 = S.indexOf("if (!(await sub.unsubscribe())) throw new Error(", at); const off = S.indexOf('setPushEnabled(false)', at);
  assert.ok(i1 > at && i2 > i1 && off > i2, 'the switch is set off before both answers are read');
  const on = S.indexOf('const res = await sendPushOnce({', off); assert.ok(on > off && S.slice(on, on + 200).includes("method: 'POST'"), 'CONTROL: the turn-on send follows and is a POST');
  assert.ok(S.indexOf('if (!res.ok) {', on) > on && S.indexOf('setPushEnabled(true);', on) > S.indexOf('if (!res.ok) {', on), 'the switch turns on only after the answer is checked');
});

test('writeCheckSettings310 G4. the claim of this browser\'s own subscription: entitled and granted only, the account is marked before the one send, the switch turns on only when accepted', () => {
  const s = S.indexOf('const pushClaimedFor = useRef<string | null>(null);'); assert.ok(s > 0, 'CONTROL: the claim effect was not found');
  const e = S.slice(s, S.indexOf('// eslint-disable-line react-hooks/exhaustive-deps', s));
  assert.ok(e.includes("if (!user || authEntitlement !== 'entitled' || pushClaimedFor.current === user.id) return;"), 'the entitled / once-per-account guard changed');
  assert.ok(e.includes("Notification.permission !== 'granted') return;"), 'the permission guard is gone');
  const mark = e.indexOf('pushClaimedFor.current = user.id;'); const send = e.indexOf('await sendPushOnce({');
  assert.ok(mark > 0 && send > mark, 'the account must be marked before the single send');
  assert.equal(e.split('sendPushOnce(').length - 1, 1, 'more than one send per claim');
  assert.ok(e.includes("method: 'POST'") && e.includes('body: JSON.stringify(sub.toJSON())'), 'the claim does not send the browser\'s own subscription');
  assert.ok(e.includes('if (res.ok) setPushEnabled(true);'), 'the switch turns on without the server accepting it');
  assert.ok(e.includes('catch { /* the toggle keeps what the browser says; the next visit tries again */ }'), 'a failed claim must stay quiet');
  assert.ok(e.includes('[user?.id, authEntitlement]'), 'the effect depends on more than the account and the plan');
});

test('writeCheckSettings310 G5. the reads that can hang each end after 15 s; the password change keeps 30 s', () => {
  assert.ok(S.includes("fetch('/api/telegram/status', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) })"), 'the Telegram status read has no 15 s limit');
  assert.ok(S.includes("console.error('[settings] telegram status check failed:', e);"), 'a status read that ends must go through the failure path (one quiet retry, then the line)');
  const t0 = S.indexOf("fetch('/api/push/test', {"); assert.ok(t0 > 0 && S.slice(t0, t0 + 400).includes('signal: deadlineSignal(15_000)'), 'the test notification has no 15 s limit');
  assert.ok(S.includes("res = await fetch('/api/push/test'") && S.includes('} catch { /* offline or blocked: reported below as "other" */ }'), 'a test notification that ends is not reported as "other"');
  assert.ok(S.includes("signal: deadlineSignal(30_000),"), 'the password change lost its own limit');
  const login = read('app/(main)/login/page.tsx'); const b = login.indexOf("fetch('/api/auth/ban-reason', {");
  assert.ok(b > 0 && login.slice(b, b + 500).includes('signal: deadlineSignal(15_000)') && login.slice(b, b + 900).includes('.catch(() => {});'), 'the sign-in page\'s blocked-account question has no 15 s limit or no quiet end');
  const outcomes = read('components/AlertOutcomes.tsx');
  assert.ok(outcomes.includes("fetch('/api/alert-outcomes', { signal: deadlineSignal(15_000) })") && outcomes.includes("catch { err = { message: 'unavailable' }; }"), 'the alert history read has no 15 s limit or no quiet end');
  const up = read('app/(main)/upgrade/page.tsx'); const c = up.indexOf("const r = await fetch('/api/whop/claim', {");
  assert.ok(c > 0 && up.slice(c, c + 500).includes('signal: deadlineSignal(15_000)'), 'the plan check of the upgrade page has no 15 s limit');
  assert.ok(up.slice(c, c + 800).includes('} catch { /* the next check asks again */ }'), 'a plan check that ends must end quietly: the next check asks again');
});
