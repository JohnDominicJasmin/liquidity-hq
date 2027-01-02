/* AN UNCHANGED NEWS FEED IS NOT DOWNLOADED AGAIN, AND NO STORY IS SKIPPED BY IT (Dev's branch fix/alert-run-reads-hourly-data-once, 691b72134 and 0ffcf48cc; PM 2 Jan 2027). The REAL lib/newsFeeds.ts fetchAllFeeds on a fake network (every feed's request is answered by the test), the real validators store (keepFeedValidators / clearFeedValidators); the ingest route's rule is pinned on its text.
 *   N1  the first read sends no conditional header; an answer with an ETag and a Last-Modified gives that feed a validator; a run that is NOT kept (the caller stores nothing) leaves the next read in full again (a run that failed to store skips no story)
 *   N2  after keepFeedValidators the next read sends If-None-Match and If-Modified-Since, and a 304 is a GOOD read with no new items ("not changed since the last read", ok, 0 items), no body read, no new validator
 *   N3  an answer with neither header keeps no validator; an answer with no parseable item keeps none; after clearFeedValidators (a restart) the next read is in full
 *   N4  a 200 after a kept validator (the feed changed) is read in full and its new validator replaces the old one
 *   N5  A FEED WITH A STORY DATED AHEAD KEEPS NO VALIDATOR (the ingest route's rule, a source pin + the filter run on a table): the route collects the source of every item judged too_new and keeps the validators of the others only, so the feed is read in full again until that story's time has come (an unchanged feed would answer 304 and the story would never be seen)
 * What this cannot prove: the ingest route run end to end (database, classification). The live proof: a feed with a future-dated item being read in full on two runs in a row in the ingest log. */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEEDS, fetchAllFeeds, keepFeedValidators, clearFeedValidators, clearFeedCooldowns } from '../lib/newsFeeds.ts';

type Call = { url: string; headers: Record<string, string> };
const rss = (title: string, whenMs: number) => `<?xml version="1.0"?><rss><channel><item><title>${title}</title><link>https://example.test/${encodeURIComponent(title)}</link><pubDate>${new Date(whenMs).toUTCString()}</pubDate></item></channel></rss>`;
type Plan = (url: string, h: Record<string, string>) => { status: number; body?: string; etag?: string | null; lm?: string | null };
function network(plan: Plan) {
  const calls: Call[] = [];
  mock.method(globalThis, 'fetch', async (url: string | URL, init?: { headers?: Record<string, string> }) => {
    const u = String(url); const h = { ...(init?.headers ?? {}) }; calls.push({ url: u, headers: h }); const p = plan(u, h);
    return { ok: p.status >= 200 && p.status < 300, status: p.status, headers: { get: (k: string) => (k.toLowerCase() === 'etag' ? p.etag ?? null : k.toLowerCase() === 'last-modified' ? p.lm ?? null : null) }, text: async () => p.body ?? '', json: async () => ({}) } as never;
  });
  return calls;
}
const NOW = Date.UTC(2027, 0, 2, 12, 0, 0);
const fresh = () => { mock.restoreAll(); clearFeedValidators(); clearFeedCooldowns(); };
const full = (url: string) => ({ status: 200, body: rss('Story of ' + new URL(url).host, NOW - 600_000), etag: `"e-${new URL(url).host}"`, lm: 'Sat, 02 Jan 2027 11:50:00 GMT' });
const cond = (h: Record<string, string>) => 'If-None-Match' in h || 'If-Modified-Since' in h;

test('N1. the first read is unconditional; an answer with headers gives a validator; a run that is not kept leaves the next read in full', async () => {
  fresh(); let calls = network((u) => full(u)); const a = await fetchAllFeeds(NOW);
  assert.ok(FEEDS.length >= 3, 'CONTROL: the feed list is read (' + FEEDS.length + ')'); assert.equal(calls.length, FEEDS.length); assert.equal(calls.filter((c) => cond(c.headers)).length, 0, 'nothing is conditional on the first read');
  assert.equal(a.validators.length, FEEDS.length, 'every feed that answered with headers gives a validator'); assert.ok(a.validators.every((v) => v.etag && v.lastModified));
  mock.restoreAll(); calls = network((u) => full(u)); await fetchAllFeeds(NOW + 60_000); assert.equal(calls.filter((c) => cond(c.headers)).length, 0, 'the run was not kept (the store failed): the next read is in full again');
});
test('N2. after keepFeedValidators the next read is conditional and a 304 is a good read with no new items', async () => {
  fresh(); network((u) => full(u)); const a = await fetchAllFeeds(NOW); keepFeedValidators(a.validators);
  mock.restoreAll(); const calls = network((_u, h) => (h['If-None-Match'] ? { status: 304 } : { status: 200, body: '' })); const b = await fetchAllFeeds(NOW + 60_000);
  assert.equal(calls.length, FEEDS.length); for (const c of calls) { assert.match(c.headers['If-None-Match'] ?? '', /^"e-/); assert.equal(c.headers['If-Modified-Since'], 'Sat, 02 Jan 2027 11:50:00 GMT'); }
  assert.equal(b.items.length, 0); assert.equal(b.outcomes.length, FEEDS.length); assert.ok(b.outcomes.every((o) => o.ok && o.items === 0 && /not changed since the last read/.test(o.detail ?? '')), JSON.stringify(b.outcomes[0])); assert.equal(b.validators.length, 0, 'a 304 brings no new validator (the kept one stays)');
});
test('N3. no header, or no parseable item, keeps no validator; a restart reads in full', async () => {
  fresh(); network((u) => ({ status: 200, body: rss('No headers ' + u, NOW - 1000) })); const a = await fetchAllFeeds(NOW); assert.equal(a.validators.length, 0, 'an answer with neither header keeps none');
  mock.restoreAll(); network((u) => ({ status: 200, body: '<rss><channel></channel></rss>', etag: '"x"', lm: 'Sat, 02 Jan 2027 11:00:00 GMT' })); const b = await fetchAllFeeds(NOW); assert.equal(b.validators.length, 0, 'an answer with no parseable item keeps none');
  mock.restoreAll(); network((u) => full(u)); const c = await fetchAllFeeds(NOW); keepFeedValidators(c.validators); clearFeedValidators();
  mock.restoreAll(); const calls = network((u) => full(u)); await fetchAllFeeds(NOW + 1000); assert.equal(calls.filter((x) => cond(x.headers)).length, 0, 'after a restart (validators cleared) the first read is in full');
});
test('N4. a changed feed (200 after a kept validator) is read in full and its new validator replaces the old', async () => {
  fresh(); network((u) => full(u)); const a = await fetchAllFeeds(NOW); keepFeedValidators(a.validators); mock.restoreAll();
  const calls = network((u) => ({ status: 200, body: rss('A newer story ' + new URL(u).host, NOW - 1000), etag: '"new-etag"', lm: 'Sat, 02 Jan 2027 11:59:00 GMT' })); const b = await fetchAllFeeds(NOW + 60_000);
  assert.ok(calls.every((c) => cond(c.headers)), 'the read was conditional'); assert.equal(b.items.length, FEEDS.length); assert.ok(b.validators.every((v) => v.etag === '"new-etag"'));
  keepFeedValidators(b.validators); mock.restoreAll(); const again = network(() => ({ status: 304 })); await fetchAllFeeds(NOW + 120_000); assert.ok(again.every((c) => c.headers['If-None-Match'] === '"new-etag"'), 'the newest validator is the one sent');
});
test('N5. a feed with a story dated ahead keeps no validator (the ingest route\'s rule)', () => {
  const route = readFileSync(new URL('../app/api/news/ingest/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); const norm = (t: string) => t.replace(/\s+/g, ' ').trim();
  assert.ok(norm(route).includes(norm("const futureFeeds = new Set<string>(); for (const item of rss) { const v = judgeTs(item.pubDate, nowSec); if (v === 'too_new') futureFeeds.add(item.source);")), 'the route collects the source of every item judged too_new');
  const kept = route.indexOf('keepFeedValidators(feeds.validators.filter(v => !futureFeeds.has(v.source)));'), finished = route.indexOf("await finish(true, `${inserted} new of ${rows.length} checked`, inserted);"); assert.ok(kept > 0 && finished > 0 && kept > finished, 'the validators are kept only AFTER the run stored its stories, minus the feeds with a story dated ahead');
  const validators = [{ url: 'u1', source: 'A', etag: '"1"', lastModified: null }, { url: 'u2', source: 'B', etag: '"2"', lastModified: null }]; const futureFeeds = new Set(['B']); assert.deepEqual(validators.filter((v) => !futureFeeds.has(v.source)).map((v) => v.source), ['A'], 'the filter of the route, run: B (a story dated ahead) keeps none');
});
