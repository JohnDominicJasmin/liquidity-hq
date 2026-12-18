/* #3388 (#1651 triage, GlitchTip LIQUIDITYHQ-25): the signals-track venue failover is reported once an hour per pair, not every time.
 *   T5  the real callback text, run with stand-ins: every call logs, the first call per pair reports once, a second within the hour does not, another pair reports on its own, after the hour the same pair reports again; the report text and tags are unchanged
 * WHAT IT CANNOT PROVE: that GlitchTip receives the message (the SDK is stubbed), or the real outage rate. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function failoverCallback(s: string) {
  const every = s.match(/const FAILOVER_REPORT_EVERY_MS = ([^;]+);/); assert.ok(every, 'FAILOVER_REPORT_EVERY_MS not found');
  const body = s.match(/\(failed, _err, next\) => \{\n([\s\S]*?)\n  \}\);\n\}/); assert.ok(body, 'the failover callback was not found');
  return { every: every![1], body: body![1] };
}
test('T5 signals-track failover: logs every time, reports once an hour per pair', () => {
  const { every, body } = failoverCallback(src('app/api/signals/track/route.ts'));
  const logs: string[] = []; const reports: unknown[][] = []; let now = 1_000_000_000_000;
  const make = () => new Function('console', 'Sentry', 'Date', 'lastFailoverReportAt', 'FAILOVER_REPORT_EVERY_MS', `return (failed, _err, next) => {\n${body}\n};`)(
    { warn: (m: string) => logs.push(m) }, { captureMessage: (...a: unknown[]) => reports.push(a) }, { now: () => now }, new Map(), new Function(`return ${every};`)()) as (a: string, b: unknown, c: string) => void;
  const cb = make();
  cb('Binance futures', new Error('x'), 'Bybit'); cb('Binance futures', new Error('x'), 'Bybit'); cb('Binance futures', new Error('x'), 'Bybit');
  assert.equal(logs.length, 3, 'every failover must still be a log line'); assert.equal(reports.length, 1, 'three failovers inside the hour must report once');
  assert.deepEqual(reports[0], ['signals-track venue failover', { level: 'warning', tags: { route: 'signals-track', failed: 'Binance futures', next: 'Bybit' } }]);
  cb('Bybit', new Error('x'), 'Binance futures'); assert.equal(reports.length, 2, 'the other direction is its own pair and reports on its own');
  now += 59 * 60_000; cb('Binance futures', new Error('x'), 'Bybit'); assert.equal(reports.length, 2, 'at 59 minutes the same pair is still quiet');
  now += 2 * 60_000; cb('Binance futures', new Error('x'), 'Bybit'); assert.equal(reports.length, 3, 'after the hour the same pair reports again');
  assert.equal(new Function(`return ${every};`)(), 3_600_000, 'the window is not one hour');
});
