/* QA: PR #3372 (a server reads the labels table once every 10 minutes per language, English only at start on non-production sites, and an admin can flush it). The REAL cache runs over a stand-in database that counts reads.
 *   L1  the TTL is 10 minutes
 *   L2  inside the TTL a second request for the same language reads the database ZERO more times (the point of the change)
 *   L3  clearLabelsCache makes the next request read again, and it clears the failure back-off too
 *   L4  the start-up warm reads English only unless the site is production (source: NEXT_PUBLIC_APP_ENV !== 'dev' reads all languages)
 *   L5  the flush route is POST only, admin only, and reads and writes nothing itself
 * WHAT THIS CANNOT PROVE: the hosting edge's own copy, and the real database. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { __labelsTestSeam, getLabels, clearLabelsCache, LABELS_TTL_MS } from '@/lib/labelsServer';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let reads = 0; let broken = false;
const admin = () => {
  const q = { select: () => q, in: () => q, order: () => q, range: async () => { reads++; return broken ? { data: null, error: { message: 'down' }, count: null } : { data: [{ key: 'NAV_SIGN_IN', locale: 'en', value: 'Sign in' }], error: null, count: 1 }; } };
  return { from: () => q } as never;
};
after(() => __labelsTestSeam());

test('L1. the TTL is ten minutes', () => {
  assert.equal(LABELS_TTL_MS, 10 * 60_000, 'the labels cache lifetime changed: a shorter one re-reads the table more often and costs database traffic');
});

test('L2. a second request inside the TTL does not read the database', async () => {
  broken = false; reads = 0; __labelsTestSeam(admin);
  const a = await getLabels('en');
  assert.equal(a.data.NAV_SIGN_IN, 'Sign in'); assert.equal(a.state, 'miss');
  const afterFirst = reads;
  assert.ok(afterFirst >= 1, 'the first request did not read the database');
  for (let i = 0; i < 5; i++) { const b = await getLabels('en'); assert.equal(b.state, 'fresh', 'a request inside the TTL was not served from the cache'); }
  assert.equal(reads, afterFirst, 'the database was read again inside the TTL');
});

test('L3. clearLabelsCache makes the next request read again, and drops the failure back-off', async () => {
  broken = false; reads = 0; __labelsTestSeam(admin);
  await getLabels('en'); const r1 = reads;
  clearLabelsCache();
  const again = await getLabels('en');
  assert.equal(again.state, 'miss', 'after a flush the next request must be a miss');
  assert.ok(reads > r1, 'the flush did not cause a new read');
  // a failure back-off recorded before the flush must not hold the next read back
  __labelsTestSeam(admin); broken = true; await getLabels('en'); broken = false; clearLabelsCache();
  const ok = await getLabels('en');
  assert.equal(ok.state, 'miss', 'a back-off survived the flush: the next request did not read');
  assert.equal(ok.data.NAV_SIGN_IN, 'Sign in');
});

test('L4. the start-up warm loads English only off production, every language on production', () => {
  const src = read('lib/labelsServer.ts');
  const warm = src.slice(src.indexOf('export function warmLabels'));
  assert.match(warm, /const all = process\.env\.NEXT_PUBLIC_APP_ENV !== 'dev';/, 'the production test of the warm changed');
  assert.match(warm, /for \(const locale of \(all \? \['en', \.\.\.SUPPORTED_LOCALES\] : \['en'\]\) as Locale\[\]\)/, 'the warm list is no longer English only off production');
});

test('L5. the flush route is POST only, admin only, and touches no table', () => {
  const r = read('app/api/ops/labels-refresh/route.ts');
  assert.match(r, /export const POST = withAdmin\(/, 'the flush is not behind the admin check');
  assert.doesNotMatch(r, /export (async )?function GET|export const GET|export const (PUT|PATCH|DELETE)/, 'the flush answers another method');
  assert.match(r, /clearLabelsCache\(\);/);
  assert.doesNotMatch(r, /getSupabaseAdmin|\.from\(|\.insert\(|\.update\(|\.delete\(/, 'the flush route reads or writes the database itself');
});
