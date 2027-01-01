/* #3388 (#1651 triage, GlitchTip LIQUIDITYHQ-25): the signals-track venue failover was reported once an hour per pair. MOVED 1 Jan 2027 for #3794 (row 366): the signal log has no failover of its own any more, it reads the shared candle set (lib/ribbonCandles.ts) like the alert pass, so there is no failover callback to rate-limit there.
 *   T5  the route carries no failover report of its own and reads the shared set; WHERE a venue failure is still reported: every venue read of the shared set reports its result to the health table (api_health, which counts failures in a row and mails once a day when a source is down), Binance futures, Bybit and OKX each under their own source name; the switch of venue is a held answer of the set, not a message per call
 * WHAT IT CANNOT PROVE: that the health table mails (its own cells), or the real outage rate. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('T5 signals-track failover: the route has none of its own, reads the shared set, and the set reports every venue failure to the health table', () => {
  const route = src('app/api/signals/track/route.ts');
  assert.ok(!route.includes('FAILOVER_REPORT_EVERY_MS') && !route.includes('signals-track venue failover'), 'the signal log still has a failover report of its own');
  assert.ok(/fetchRibbonCandles\(coin, tf as EMASignalTF, Date\.now\(\), limit\)/.test(route), 'the signal log does not read the shared set');
  const set = src('lib/ribbonCandles.ts');
  for (const needle of ["reportHealth('binance:klines', 'market', false, 'no candles')", "reportHealth('binance:klines', 'market', false, `HTTP ${res.status}`)", "reportHealth('binance:klines', 'market', false, healthError(e))", "reportHealth('okx:klines-fallback', 'market', false, `HTTP ${res.status}`)", "reportHealth(healthSource, 'market', false, `HTTP ${res.status}`)", "reportHealth(healthSource, 'market', false, healthError(e))"]) assert.ok(set.includes(needle), `a venue failure is no longer reported: ${needle}`);
  assert.ok(/reportHealth\('binance:klines', 'market', true/.test(set) && /reportHealth\('okx:klines-fallback', 'market', true/.test(set), 'a good read no longer resets the failures in a row');
});
