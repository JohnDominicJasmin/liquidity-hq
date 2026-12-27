/* The sweep's rule for a refused market read (PM, 27 Dec): qa/e2e/_upstreamBlip.ts. A 502 or 503 on /api/market/klines or /api/proxy passes only when the same read answered 200 later on the page, or as the one allowed unanswered refusal per page; every other refusal, and a 502 on any other route, is a finding. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeMarketRefusals, readKey, loadTouchedBybitWindow } from '../qa/e2e/_upstreamBlip.ts';

const K = (extra = '') => `/api/market/klines?source=bybit&symbol=BTCUSDT&interval=15&limit=121${extra}`;

test('U1. refused, then answered 200 (the app\'s later try): passes, and is named', () => {
  const r = judgeMarketRefusals([{ status: 503, target: K() }, { status: 200, target: K() }]);
  assert.deepEqual(r.findings, []); assert.equal(r.accepted.length, 1); assert.match(r.accepted[0], /answered 200 later/);
});
test('U2. refused twice and never answered: the first is the one allowed, the second is a finding (the page is a finding)', () => {
  const r = judgeMarketRefusals([{ status: 502, target: K() }, { status: 502, target: K() }]);
  assert.equal(r.accepted.length, 1); assert.equal(r.findings.length, 1); assert.match(r.findings[0], /never answered/);
});
test('U3. a 502 on another route is not judged here: it is not accepted and not counted as a market refusal (the sweep\'s own rule keeps it a finding)', () => {
  const r = judgeMarketRefusals([{ status: 502, target: '/api/news/recent' }]);
  assert.deepEqual(r.accepted, []); assert.deepEqual(r.findings, []);
});
test('U4. the same read means the same path and query APART FROM the time values: a later answer with another end time counts; another symbol does not', () => {
  const sameRead = judgeMarketRefusals([{ status: 503, target: K('&end=1766800000000') }, { status: 502, target: K('&end=1766800000000') }, { status: 200, target: K('&end=1766803600000') }]);
  assert.equal(sameRead.findings.length, 0, 'both refusals were answered later by the same read with a newer end time');
  const other = judgeMarketRefusals([{ status: 503, target: K() }, { status: 502, target: K() }, { status: 200, target: K().replace('BTCUSDT', 'ETHUSDT') }]);
  assert.equal(other.findings.length, 1, 'an answer for another symbol does not answer the refusal of this one');
});
test('U5. an answer that comes BEFORE the refusal does not count, and a later 500 or 502 is not an answer', () => {
  const before = judgeMarketRefusals([{ status: 200, target: K() }, { status: 503, target: K() }, { status: 503, target: K() }]);
  assert.equal(before.accepted.length, 1); assert.equal(before.findings.length, 1);
  const notAnswer = judgeMarketRefusals([{ status: 503, target: K() }, { status: 500, target: K() }, { status: 502, target: K() }]);
  assert.equal(notAnswer.findings.length, 1);
});
test('U6. every market read refused on a page (the site\'s whole market feed down) is NOT green: one allowed, the rest are findings', () => {
  const reads = Array.from({ length: 6 }, (_, i) => ({ status: 503, target: `/api/market/klines?source=bybit&symbol=S${i}&interval=15&limit=121` }));
  const r = judgeMarketRefusals(reads); assert.equal(r.accepted.length, 1); assert.equal(r.findings.length, 5);
});
test('U7. the market proxy counts like klines; a 200 and other statuses (404, 500) are not refusals', () => {
  assert.equal(judgeMarketRefusals([{ status: 502, target: '/api/proxy?url=x' }, { status: 502, target: '/api/proxy?url=y' }]).findings.length, 1);
  assert.deepEqual(judgeMarketRefusals([{ status: 200, target: K() }, { status: 404, target: K() }, { status: 500, target: K() }]), { accepted: [], findings: [] });
});
test('U8. readKey drops only time values and sorts the rest', () => {
  assert.equal(readKey('/api/market/klines?b=2&a=1&end=5&startTime=3&_=9'), '/api/market/klines?a=1&b=2');
  assert.notEqual(readKey(K()), readKey(K().replace('interval=15', 'interval=60')));
});
test('U9. a load that overlaps the 75 seconds after any five-minute mark UTC is reloaded once; a load outside them is not', () => {
  const at = (hh: number, mm: number, ss: number) => Date.UTC(2026, 11, 27, hh, mm, ss);
  assert.equal(loadTouchedBybitWindow(at(11, 0, 20), at(11, 0, 36)), true, 'the live load of 27 Dec: 11:00:20 to 11:00:36');
  assert.equal(loadTouchedBybitWindow(at(10, 59, 50), at(11, 0, 10)), true, 'a load that spans the boundary');
  assert.equal(loadTouchedBybitWindow(at(11, 14, 55), at(11, 15, 12)), true, 'the :15 boundary');
  assert.equal(loadTouchedBybitWindow(at(11, 35, 5), at(11, 35, 20)), true, 'the zh /arena load of 11:35 (refusals at 11:35:15)');
  assert.equal(loadTouchedBybitWindow(at(12, 5, 0), at(12, 5, 21)), true, 'the zh /arena load of 12:05 (refusals at 12:05:09)');
  assert.equal(loadTouchedBybitWindow(at(11, 10, 3), at(11, 10, 30)), true, 'a :10 mark');
  assert.equal(loadTouchedBybitWindow(at(11, 37, 0), at(11, 37, 20)), false, 'between marks: 2 minutes after :35');
  assert.equal(loadTouchedBybitWindow(at(11, 17, 40), at(11, 17, 55)), false, '2.5 minutes after :15');
  assert.equal(loadTouchedBybitWindow(at(11, 2, 0), at(11, 2, 20)), false, 'two minutes after the boundary');
  assert.equal(loadTouchedBybitWindow(at(11, 44, 30), at(11, 44, 50)), false, 'half a minute before :45');
  assert.equal(loadTouchedBybitWindow(at(11, 46, 20), at(11, 46, 40)), false, 'starts 80 s after :45: outside the 75 s');
  assert.equal(loadTouchedBybitWindow(at(11, 46, 10), at(11, 46, 40)), true, 'starts 70 s after :45: still inside');
});
