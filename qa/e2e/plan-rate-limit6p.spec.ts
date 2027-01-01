/* OPEN CHECK 6 (price page request limit): the 31st GET /api/checkout/plan?period=monthly inside 60 seconds answers 429 {"error":"rate_limited"} with Cache-Control no-store; the 30 before it do not. Runner build, signed out, nothing written, no payment. Run ALONE on a fresh build (the counter lives in the server process).
 *   R1 requests 1 to 30: none is 429
 *   R2 request 31: 429, body {"error":"rate_limited"}, Cache-Control holds no-store
 *   R3 CONTROL: the 429 answer is the limit and not a broken route (request 1 answered with a quote or a clean non-429 status, printed)
 * Prints "[PLAN6] ..." lines. */
import { test, expect } from '@playwright/test';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 180_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[PLAN6] ${s}`);

test('R1 to R3: the 31st plan read in a minute answers 429 rate_limited, no-store', async ({ request }) => {
  const statuses: number[] = []; let first = ''; let last: { status: number; body: string; cc: string | undefined } | null = null;
  const t0 = Date.now();
  for (let i = 1; i <= 31; i++) {
    const r = await request.get('/api/checkout/plan?period=monthly', { headers: { 'cache-control': 'no-cache' } });
    statuses.push(r.status()); const body = await r.text();
    if (i === 1) first = `${r.status()} ${body.slice(0, 160)}`;
    if (i === 31) last = { status: r.status(), body, cc: r.headers()['cache-control'] };
  }
  const took = Date.now() - t0;
  say(`31 reads took ${took} ms; first: ${first}; statuses 1-30: ${[...new Set(statuses.slice(0, 30))].join(',')}; 31st: ${JSON.stringify(last)}`);
  expect(took, 'all 31 reads inside one 60 s window').toBeLessThan(55_000);
  expect(statuses.slice(0, 30).filter((s) => s === 429), 'none of the first 30 is limited').toEqual([]);
  expect(last?.status, 'the 31st is limited').toBe(429);
  expect(JSON.parse(last?.body ?? '{}'), 'the body names the limit').toEqual({ error: 'rate_limited' });
  expect(last?.cc ?? '', 'the limited answer is not cacheable').toContain('no-store');
});
