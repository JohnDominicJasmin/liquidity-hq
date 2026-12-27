/* QA: the sweep's console rule (qa/e2e/_sweepConsole.ts; PM 26 Dec): exactly two kinds of console error are ignored, each by its full address; everything else still fails the cell.
 *   K1 the Binance spot socket failures (both address forms) are ignored; the futures socket only on a runner against the local build; another host's socket, another Binance address form and a plain error are not
 *   K2 Cloudflare's challenge line is ignored only on /login and /forgot-password, only once per 401 answer from the challenge-platform address
 *   K3 an error of the site's own (a TypeError, a PAGEERROR, a failed own request line) still turns the cell red next to the ignored ones: the PLANT */
import test from 'node:test';
import assert from 'node:assert/strict';
import { consoleLeftOver } from '../qa/e2e/_sweepConsole.ts';

const SPOT_A = "WebSocket connection to 'wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/ethusdt@ticker' failed: ";
const SPOT_B = "WebSocket connection to 'wss://stream.binance.com/stream?streams=btcusdt@ticker/ethusdt@ticker' failed: ";
const FUT = "WebSocket connection to 'wss://fstream.binance.com/market/stream?streams=btcusdt@kline_1m' failed: ";
const CF = '%c%d font-size:0;color:transparent NaN | %c%o font-size:0;color:transparent {}';
const CF401 = '401 https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/pat/a6fdaed9c876b560/1798';
const base = { path: '/arena', runnerLocalBuild: false, foreign: [] as string[], explainedFailures: 0 };

test('K1. the Binance spot socket failures are ignored by address; nothing else about sockets is', () => {
  assert.deepEqual(consoleLeftOver([SPOT_A, SPOT_B], base), [], 'a spot socket failure stays');
  assert.deepEqual(consoleLeftOver([FUT], base), [FUT], 'the futures socket is ignored on a deployed site');
  assert.deepEqual(consoleLeftOver([FUT], { ...base, runnerLocalBuild: true }), [], 'the futures socket stays on the local build run');
  const other = ["WebSocket connection to 'wss://evil.example.com/stream?streams=x' failed", "WebSocket connection to 'wss://stream.binance.com.evil.example/stream?streams=x' failed", "WebSocket connection to 'wss://stream.binance.com:9443/other?x=1' failed"];
  assert.deepEqual(consoleLeftOver(other, base), other, 'another host or another path is ignored');
});

const CF_D = '%c%d font-size:0;color:transparent NaN', CF_O = '%c%o font-size:0;color:transparent {}';
test('K2b. the two Cloudflare lines as TWO console entries (the runner delivers them so): both kinds ignored, TWICE each, for one 401 on /login (measured live: one 401 gives four console errors); a third of either kind stays; on another page both stay', () => {
  assert.deepEqual(consoleLeftOver([CF_D, CF_O], { ...base, path: '/login', foreign: [CF401] }), [], 'both entries ignored for one 401');
  assert.deepEqual(consoleLeftOver([CF_D, CF_D, CF_O, CF_O], { ...base, path: '/forgot-password', foreign: [CF401] }), [], 'the four entries of one 401 (the order the live site gives them)');
  assert.deepEqual(consoleLeftOver([CF_D, CF_D, CF_D, CF_O, CF_O, CF_O], { ...base, path: '/login', foreign: [CF401] }), [CF_D, CF_O], 'a third of either kind stays');
  assert.deepEqual(consoleLeftOver([CF_D, CF_D, CF_O, CF_O], { ...base, path: '/login', foreign: [] }), [CF_D, CF_D, CF_O, CF_O], 'no 401 behind them');
  assert.deepEqual(consoleLeftOver([CF_D, CF_O], { ...base, path: '/arena', foreign: [CF401] }), [CF_D, CF_O], 'another page');
  assert.deepEqual(consoleLeftOver([CF_O], { ...base, path: '/login', foreign: [] }), [CF_O], 'no 401 behind it');
});

test('K2. Cloudflare\'s challenge line is ignored only on /login and /forgot-password, once per 401 from the challenge-platform address', () => {
  for (const path of ['/login', '/forgot-password']) assert.deepEqual(consoleLeftOver([CF], { ...base, path, foreign: [CF401] }), [], `${path}: stays`);
  assert.deepEqual(consoleLeftOver([CF], { ...base, path: '/dashboard', foreign: [CF401] }), [CF], 'ignored on another page');
  assert.deepEqual(consoleLeftOver([CF], { ...base, path: '/login', foreign: [] }), [CF], 'ignored with no 401 behind it');
  assert.deepEqual(consoleLeftOver([CF], { ...base, path: '/login', foreign: ['500 https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/pat/x/1'] }), [CF], 'ignored when the answer was not 401');
  assert.deepEqual(consoleLeftOver([CF], { ...base, path: '/login', foreign: ['401 https://other.example.com/cdn-cgi/challenge-platform/x'] }), [CF], 'ignored for another host');
  assert.deepEqual(consoleLeftOver([CF, CF], { ...base, path: '/login', foreign: [CF401] }), [], 'two lines of that kind ignored for one 401');
  assert.deepEqual(consoleLeftOver([CF, CF, CF], { ...base, path: '/login', foreign: [CF401] }), [CF], 'a third stays');
});

test('K3. PLANT: an error of the site\'s own still turns the cell red next to the ignored ones', () => {
  const own = ["Uncaught TypeError: Cannot read properties of undefined (reading 'map')", 'PAGEERROR boom in /arena'];
  assert.deepEqual(consoleLeftOver([SPOT_A, CF, ...own], { ...base, path: '/login', foreign: [CF401] }), own, 'an own error is hidden by the exceptions');
  assert.deepEqual(consoleLeftOver(['Failed to load resource: the server responded with a status of 502 ()'], base), ['Failed to load resource: the server responded with a status of 502 ()'], 'CONTROL: an unexplained failed resource stays');
  assert.deepEqual(consoleLeftOver(['Failed to load resource: the server responded with a status of 502 ()'], { ...base, explainedFailures: 1 }), [], 'CONTROL: an explained one is ignored once');
});
