/* QA: #3721 "a news feed that answers 429 is read more slowly" (row 256). The asserts of the PR's "How to test", on the REAL lib/newsFeeds.ts with fetch stood in (every request counted, nothing leaves the process); a fixed clock is passed to fetchAllFeeds(nowMs).
 *   C1  a 429 with no Retry-After: the outcome says "HTTP 429, next read in 5 min"; the runs 1 to 4 minutes later do not fetch that feed and report nothing for it, the other feeds are fetched and report as usual; at 5 minutes it is fetched again
 *   C2  further 429s in a row wait 10, 20, 40, 60 and then 60 minutes (the cap)
 *   C3  the wait is the LONGER of the two: Retry-After 30 on the third 429 gives 20 min; 120 on the first gives 5 min; an HTTP date 3 h ahead gives 3 h; 999999 seconds is capped at 24 h; "soon", 0 and a past date count as none
 *   C4  a good read (200 with items) after a wait clears it: a later single 429 waits 5 min again, not the doubled time
 *   C5  a 403, a 503, a timeout and a 200 with no items set no wait: the feed is fetched again on the very next run
 *   C6  a stub without status or headers reads as before (the existing feed tests rely on it)
 *   P1  the pure functions: retryAfterMs, cooldownMs, fmtWait
 * NOT PROVEN HERE: a real feed that answers 429, the ingest job around it, the /ops row. */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://supabase.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';

const { FEEDS, fetchAllFeeds, clearFeedCooldowns, retryAfterMs, cooldownMs, fmtWait, FEED_COOLDOWN_BASE_MS, FEED_COOLDOWN_MAX_MS, RETRY_AFTER_MAX_MS } = await import('../lib/newsFeeds.ts');

const MIN = 60_000, HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 29, 12, 0, 0);                       // a whole second, so an HTTP date is exact
const TARGET = FEEDS[0]; const OTHERS = FEEDS.slice(1);
const GOOD = `<?xml version="1.0"?><rss><channel><item><title>A story long enough to count</title><link>https://x.test/a</link><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
type Mode = { kind: 'ok' } | { kind: 'empty' } | { kind: 'status'; status: number; retryAfter?: string } | { kind: 'throw' } | { kind: 'bare' };
let mode: Mode = { kind: 'ok' }; const hits = new Map<string, number>();
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input); hits.set(url, (hits.get(url) ?? 0) + 1);
  if (url !== TARGET.url) return new Response(GOOD, { status: 200 });
  if (mode.kind === 'ok') return new Response(GOOD, { status: 200 });
  if (mode.kind === 'empty') return new Response('<rss><channel></channel></rss>', { status: 200 });
  if (mode.kind === 'throw') throw new Error('The operation was aborted due to timeout');
  if (mode.kind === 'bare') return { ok: true, text: async () => GOOD } as unknown as Response;   /* no status, no headers */
  return new Response('', { status: mode.status, headers: mode.retryAfter != null ? { 'retry-after': mode.retryAfter } : {} });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
beforeEach(() => { clearFeedCooldowns(); hits.clear(); mode = { kind: 'ok' }; });
const targetHits = () => hits.get(TARGET.url) ?? 0;
const outcomeOf = (o: Array<{ source: string; ok: boolean; detail: string }>) => o.find((x) => x.source === TARGET.source);

test('C0. CONTROL: the stub reaches the real fetch loop (every feed answers, the target feed is the first one)', async () => {
  const r = await fetchAllFeeds(T0);
  assert.equal(r.outcomes.length, FEEDS.length, 'one outcome per feed'); assert.equal(targetHits(), 1); assert.equal(outcomeOf(r.outcomes)?.ok, true);
  assert.ok(FEEDS.length >= 3 && OTHERS.length === FEEDS.length - 1);
});

test('C1. a 429 with no Retry-After: 5 min; the runs inside the wait do not fetch the feed and report nothing for it; the others are read as usual; at 5 min it is read again', async () => {
  mode = { kind: 'status', status: 429 };
  const first = await fetchAllFeeds(T0); const o = outcomeOf(first.outcomes);
  assert.equal(o?.ok, false); assert.equal(o?.detail, 'HTTP 429, next read in 5 min'); assert.equal(targetHits(), 1);
  for (const k of [1, 2, 3, 4]) {
    const r = await fetchAllFeeds(T0 + k * MIN);
    assert.equal(targetHits(), 1, `${k} min later: the feed was asked again inside its wait`);
    assert.equal(outcomeOf(r.outcomes), undefined, `${k} min later: an outcome was reported for the feed that is waiting`);
    assert.equal(r.outcomes.length, OTHERS.length, `${k} min later: the other feeds must report as usual`); assert.ok(r.outcomes.every((x) => x.ok), 'the other feeds are read');
  }
  for (const f of OTHERS) assert.equal(hits.get(f.url), 5, `${f.source}: read on every one of the five runs`);
  const again = await fetchAllFeeds(T0 + 5 * MIN);
  assert.equal(targetHits(), 2, 'at 5 min the feed is read again'); assert.equal(outcomeOf(again.outcomes)?.detail, 'HTTP 429, next read in 10 min', 'a second 429 in a row doubles');
  assert.equal(FEED_COOLDOWN_BASE_MS, 5 * MIN); assert.equal(FEED_COOLDOWN_MAX_MS, 60 * MIN);
});

test('C2. 429 after 429: 5, 10, 20, 40, 60, 60 minutes', async () => {
  mode = { kind: 'status', status: 429 }; let now = T0; const seen: string[] = [];
  for (let i = 0; i < 7; i++) { const r = await fetchAllFeeds(now); const d = outcomeOf(r.outcomes)?.detail ?? 'none'; seen.push(d); const m = /next read in (\d+) min/.exec(d); assert.ok(m, `run ${i}: ${d}`); now += Number(m![1]) * MIN; }
  assert.deepEqual(seen, [5, 10, 20, 40, 60, 60, 60].map((n) => `HTTP 429, next read in ${n} min`));
  assert.equal(targetHits(), 7, 'one attempt per wait, no more');
});

test('C3. the wait is the longer of Retry-After and the doubling; an unreadable value counts as none', async () => {
  const first = async (retryAfter: string | undefined, strikesBefore = 0) => {
    clearFeedCooldowns(); hits.clear(); let now = T0; mode = { kind: 'status', status: 429 };
    for (let i = 0; i < strikesBefore; i++) { const r = await fetchAllFeeds(now); const m = /next read in (\d+) min/.exec(outcomeOf(r.outcomes)!.detail)!; now += Number(m[1]) * MIN; }
    mode = { kind: 'status', status: 429, retryAfter }; const r = await fetchAllFeeds(now); return outcomeOf(r.outcomes)!.detail;
  };
  assert.equal(await first('30', 2), 'HTTP 429, next read in 20 min', 'Retry-After 30 s on the third 429: the doubling (20 min) is longer');
  assert.equal(await first('120'), 'HTTP 429, next read in 5 min', 'Retry-After 120 s on the first: 5 min is longer');
  assert.equal(await first(new Date(T0 + 3 * HOUR).toUTCString()), 'HTTP 429, next read in 3 h', 'an HTTP date 3 h ahead');
  assert.equal(await first('999999'), 'HTTP 429, next read in 24 h', 'capped at 24 h');
  for (const none of ['soon', '0', new Date(T0 - HOUR).toUTCString(), '']) assert.equal(await first(none), 'HTTP 429, next read in 5 min', `"${none}" counts as none`);
  /* the long wait is really waited: 3 h means no read at 2 h 59 min, a read at 3 h */
  clearFeedCooldowns(); hits.clear(); mode = { kind: 'status', status: 429, retryAfter: new Date(T0 + 3 * HOUR).toUTCString() }; await fetchAllFeeds(T0);
  await fetchAllFeeds(T0 + 3 * HOUR - MIN); assert.equal(targetHits(), 1, 'read again before the 3 h were over'); await fetchAllFeeds(T0 + 3 * HOUR); assert.equal(targetHits(), 2, 'not read at 3 h');
});

test('C4. a good read after a wait clears it: the next single 429 waits 5 min again', async () => {
  mode = { kind: 'status', status: 429 }; await fetchAllFeeds(T0); await fetchAllFeeds(T0 + 5 * MIN);          // two 429s: the next wait would be 20 min
  mode = { kind: 'ok' }; const good = await fetchAllFeeds(T0 + 15 * MIN); assert.equal(outcomeOf(good.outcomes)?.ok, true, 'the feed was read at the end of its wait');
  mode = { kind: 'status', status: 429 }; const r = await fetchAllFeeds(T0 + 16 * MIN);
  assert.equal(outcomeOf(r.outcomes)?.detail, 'HTTP 429, next read in 5 min', 'the wait was not cleared by the good read');
});

for (const [name, m, detail] of [['403', { kind: 'status', status: 403 }, 'HTTP 403'], ['503', { kind: 'status', status: 503 }, 'HTTP 503'], ['a timeout', { kind: 'throw' }, 'The operation was aborted due to timeout'], ['a 200 with no items', { kind: 'empty' }, 'HTTP 200 but no items parsed']] as Array<[string, Mode, string]>) {
  test(`C5. ${name} sets no wait: the feed is read again on the very next run`, async () => {
    mode = m; const a = await fetchAllFeeds(T0); assert.equal(outcomeOf(a.outcomes)?.detail, detail); assert.equal(outcomeOf(a.outcomes)?.ok, false);
    const b = await fetchAllFeeds(T0 + MIN); assert.equal(targetHits(), 2, `${name}: the feed was not read on the next run`); assert.equal(outcomeOf(b.outcomes)?.detail, detail);
    await fetchAllFeeds(T0 + 2 * MIN); assert.equal(targetHits(), 3);
  });
}

test('C6. a stub without status or headers reads as before', async () => {
  mode = { kind: 'bare' }; const r = await fetchAllFeeds(T0); assert.equal(outcomeOf(r.outcomes)?.ok, true); assert.equal(outcomeOf(r.outcomes)?.detail, '1 items');
  await fetchAllFeeds(T0 + MIN); assert.equal(targetHits(), 2, 'a feed that answered with no status is read on every run');
});

test('P1. the pure functions', () => {
  const now = T0;
  assert.equal(retryAfterMs('30', now), 30_000); assert.equal(retryAfterMs(' 120 ', now), 120_000); assert.equal(retryAfterMs('999999', now), RETRY_AFTER_MAX_MS); assert.equal(RETRY_AFTER_MAX_MS, 24 * HOUR);
  assert.equal(retryAfterMs(new Date(now + 3 * HOUR).toUTCString(), now), 3 * HOUR);
  for (const none of [null, undefined, '', '   ', 'soon', '0', new Date(now - 1000).toUTCString()]) assert.equal(retryAfterMs(none as string | null | undefined, now), null, String(none));
  assert.deepEqual([1, 2, 3, 4, 5, 6, 12].map((s) => cooldownMs(s, null) / MIN), [5, 10, 20, 40, 60, 60, 60]);
  assert.equal(cooldownMs(1, 120_000), 5 * MIN); assert.equal(cooldownMs(3, 30_000), 20 * MIN); assert.equal(cooldownMs(1, 3 * HOUR), 3 * HOUR); assert.equal(cooldownMs(7, 30 * MIN), 60 * MIN, 'a short Retry-After never shortens the wait');
  assert.equal(fmtWait(5 * MIN), '5 min'); assert.equal(fmtWait(40 * MIN), '40 min'); assert.equal(fmtWait(119 * MIN), '119 min'); assert.equal(fmtWait(120 * MIN), '2 h'); assert.equal(fmtWait(3 * HOUR), '3 h'); assert.equal(fmtWait(24 * HOUR), '24 h'); assert.equal(fmtWait(1000), '1 min');
});
