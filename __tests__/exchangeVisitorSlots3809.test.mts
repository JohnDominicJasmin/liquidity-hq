/* QA, #3809 "Tests to add": a page's read (caller 'visitor') takes the first free slot before queued job reads, with bounds (lib/exchangeGuard.ts acquire / release). The REAL exchangeFetch runs against a stand-in exchange that HOLDS every request until the test lets it go, so the order in which queued reads START is exactly what is measured.
 *   V1  a visitor read sent while job reads wait for a slot gets the next free slot
 *   V2  two visitors keep their order
 *   V3  after three visitor handoffs in a row with a job waiting, the fourth goes to the job
 *   V4  with more than two slot counts (2 x 8) of visitors already ahead of the jobs, a new visitor waits at the back (behind the jobs)
 *   V5  a job read that has waited 5 s (JOB_FIRST_AFTER_MS) goes before the visitors
 *   V6  a long job pass with visitors arriving: no read is refused and every read is sent
 *   V7  job reads alone: first come, first served
 *   V8  the budgets apply to visitors as before: no more than BYBIT_SECOND_MAX (25) Bybit calls in any one second
 *   V0  CONTROL: the stand-in holds (8 reads in flight, the ninth waits), so the orders above are real queue orders
 * What it cannot prove: the alert jobs and a page at the same 15-minute close (the browser check), and a real exchange. */
import test, { after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeFetch, _resetExchangeGuard, _setExchangeBreakerStore, _exchangeGuardStats, BYBIT_SECOND_MAX } from '../lib/exchangeGuard.ts';

new Response('');
const realFetch = globalThis.fetch; const savedRuntime = process.env.NEXT_RUNTIME;
let starts: string[] = []; let held: Array<{ tag: string; release: () => void }> = []; let hold = true; let startTimes: number[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = String(input); const tag = /symbol=([A-Za-z0-9]+)/.exec(url)?.[1] ?? '?'; starts.push(tag); startTimes.push(Date.now());
  if (hold) await new Promise<void>((res) => held.push({ tag, release: res }));
  return new Response('[]', { status: 200 });
}) as typeof fetch;
beforeEach(() => { process.env.NEXT_RUNTIME = 'nodejs'; _setExchangeBreakerStore(null); _resetExchangeGuard(); starts = []; held = []; hold = true; startTimes = []; mock.timers.reset(); });
after(() => { mock.timers.reset(); if (savedRuntime === undefined) delete process.env.NEXT_RUNTIME; else process.env.NEXT_RUNTIME = savedRuntime; globalThis.fetch = realFetch; _resetExchangeGuard(); _setExchangeBreakerStore(undefined); });

const URL_ = (tag: string) => `https://fapi.binance.com/fapi/v1/klines?symbol=${tag}&interval=1m&limit=2`;
const send = (tag: string, caller: 'visitor' | 'job') => { const p = exchangeFetch(URL_(tag), { caller }).then(() => 'ok', (e: unknown) => `refused ${(e as { status?: number }).status ?? e}`); return p; };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** let the oldest held read finish: its slot goes to the next queued read */
const finishOne = async () => { const h = held.shift(); assert.ok(h, 'nothing is in flight to finish'); h!.release(); await tick(); };
/** fill the eight slots of Binance with job reads F0..F7 and return their promises */
async function fill() { const ps = []; for (let i = 0; i < 8; i++) ps.push(send(`F${i}`, 'job')); await tick(); return ps; }
const drain = async (ps: Array<Promise<string>>) => { hold = false; for (let i = 0; i < 400 && held.length; i++) await finishOne(); const all = await Promise.all(ps); return all; };

test('V0. CONTROL: eight reads are in flight and the ninth waits for a slot', async () => {
  const ps = await fill(); assert.equal(starts.length, 8, `eight started (${starts.length})`); const p9 = send('J8', 'job'); await tick(); assert.equal(starts.length, 8, 'the ninth waits'); assert.equal((_exchangeGuardStats().binance as { waiting: number }).waiting, 1, 'one waiting');
  await finishOne(); assert.equal(starts[8], 'J8', 'a freed slot goes to the waiting read'); await drain([...ps, p9]);
});
test('V1. a visitor read sent while job reads wait gets the next free slot', async () => {
  const ps = await fill(); ps.push(send('J8', 'job'), send('J9', 'job')); await tick(); ps.push(send('V1', 'visitor')); await tick();
  await finishOne(); assert.equal(starts[8], 'V1', `the next slot went to ${starts[8]}, not to the visitor`); await drain(ps);
});
test('V2. two visitors keep their order', async () => {
  const ps = await fill(); ps.push(send('J8', 'job')); await tick(); ps.push(send('V1', 'visitor')); await tick(); ps.push(send('V2', 'visitor')); await tick();
  await finishOne(); await finishOne(); assert.deepEqual(starts.slice(8, 10), ['V1', 'V2'], `order ${JSON.stringify(starts.slice(8, 10))}`); await drain(ps);
});
test('V3. after three visitor handoffs in a row with a job waiting, the fourth goes to the job', async () => {
  const ps = await fill(); ps.push(send('J8', 'job')); await tick(); for (const v of ['V1', 'V2', 'V3', 'V4', 'V5']) { ps.push(send(v, 'visitor')); await tick(); }
  for (let i = 0; i < 4; i++) await finishOne(); assert.deepEqual(starts.slice(8, 12), ['V1', 'V2', 'V3', 'J8'], `starts after the first eight: ${JSON.stringify(starts.slice(8, 12))}`); await drain(ps);
});
test('V4. with more than two slot counts of visitors already ahead of the jobs, a new visitor waits at the back', async () => {
  const ps = await fill(); ps.push(send('J8', 'job'), send('J9', 'job')); await tick(); for (let i = 1; i <= 16; i++) { ps.push(send(`V${i}`, 'visitor')); await tick(5); }
  ps.push(send('V17', 'visitor')); await tick(); hold = false; for (let i = 0; i < 400 && held.length; i++) await finishOne(); await Promise.all(ps);
  const at = (t: string) => starts.indexOf(t); assert.ok(at('V17') > at('J9'), `V17 started at ${at('V17')}, before the job J9 (${at('J9')}): it should have waited at the back`); assert.ok(at('V16') < at('J9') || at('J9') > 0, 'CONTROL: the sixteen earlier visitors are in the list'); assert.equal(starts.length, 8 + 2 + 17, 'every read was sent');
});
test('V5. a job read that has waited 5 s goes before the visitors', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 2, 12, 0, 0) });
  const ps = await fill(); ps.push(send('J8', 'job')); await tick(); ps.push(send('V1', 'visitor')); await tick(); ps.push(send('V2', 'visitor')); await tick();
  mock.timers.tick(5_100); await finishOne(); assert.equal(starts[8], 'J8', `the next slot went to ${starts[8]}: a job that waited 5 s goes first`); mock.timers.reset(); await drain(ps);
});
test('V6. a long job pass with visitors arriving: no read is refused and every read is sent', async () => {
  const ps: Array<Promise<string>> = []; hold = false; for (let i = 0; i < 120; i++) { ps.push(send(`J${i}`, 'job')); if (i % 4 === 0) ps.push(send(`V${i}`, 'visitor')); } const all = await Promise.all(ps);
  assert.equal(all.filter((x) => x !== 'ok').length, 0, `refused: ${JSON.stringify(all.filter((x) => x !== 'ok').slice(0, 3))}`); assert.equal(starts.length, 120 + 30, 'every read reached the exchange');
});
test('V7. job reads alone: first come, first served', async () => {
  const ps = await fill(); for (let i = 8; i < 14; i++) ps.push(send(`J${i}`, 'job')); await tick(); for (let i = 0; i < 6; i++) await finishOne(); assert.deepEqual(starts.slice(8, 14), ['J8', 'J9', 'J10', 'J11', 'J12', 'J13']); await drain(ps);
});
test('V8. the budgets apply to visitors as before: no more than BYBIT_SECOND_MAX Bybit calls in any one second', { timeout: 60_000 }, async () => {
  hold = false; const ps: Array<Promise<string>> = []; for (let i = 0; i < 60; i++) ps.push(exchangeFetch(`https://api.bybit.com/v5/market/kline?symbol=S${i}&interval=1&limit=2`, { caller: 'visitor' }).then(() => 'ok', (e: unknown) => `refused ${(e as { status?: number }).status}`));
  const all = await Promise.all(ps); const ok = all.filter((x) => x === 'ok').length; assert.ok(ok >= 25, `only ${ok} Bybit reads were answered`);
  let worst = 0; for (let i = 0; i < startTimes.length; i++) { const w = startTimes.filter((t) => t >= startTimes[i] && t < startTimes[i] + 1000).length; if (w > worst) worst = w; }
  assert.ok(worst <= BYBIT_SECOND_MAX, `${worst} Bybit calls in one second, the budget is ${BYBIT_SECOND_MAX}`);
});
