/* QA: PR #2920, the funding history is read at server start into the same cache entry the page asks for. The REAL read and route run; the exchanges are stand-ins.
 * WHAT IT CANNOT PROVE: that the exchanges answer from the hosting server, or how long the first load takes after a deploy. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { fundingRates } from '../lib/fundingRateData.ts';
import { GET } from '../app/api/market/funding-rate/route.ts';

let upstream = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  upstream++;
  const now = Date.now();
  const body = url.hostname === 'api.bybit.com'
    ? { retCode: 0, result: { list: [{ fundingRate: '0.0001', fundingRateTimestamp: String(now - 3_600_000) }] } }
    : [{ fundingRate: '0.0001', fundingTime: now - 3_600_000 }];
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

test('after the start-up read, the page request for 200 rows asks no exchange and gets the same data', { timeout: 120_000 }, async () => {
  const warmed = await fundingRates(200);
  const afterWarm = upstream;
  assert.ok(warmed.ok > 0 && afterWarm > 0, `CONTROL: the start-up read got ${warmed.ok} coins in ${afterWarm} requests`);
  const res = await GET(new NextRequest('https://liquidity-hq.com/api/market/funding-rate?limit=200'));
  assert.equal(res.status, 200);
  const body = (await res.json()) as { data: unknown; ok: number };
  assert.equal(upstream, afterWarm, `the page request read the exchanges again (${upstream - afterWarm} requests)`);
  assert.equal(body.ok, warmed.ok);
  assert.deepEqual(body.data, warmed.data);
});

test('the server start reads the same row count the funding page asks for', () => {
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const page = read('components/FundingTerminal.tsx').match(/\/api\/market\/funding-rate\?limit=(\d+)/)?.[1];
  const warm = read('instrumentation.ts').match(/fundingRates\((\d+)\)/)?.[1];
  assert.ok(page, 'CONTROL: the page request was not found');
  assert.equal(warm, page);
});
