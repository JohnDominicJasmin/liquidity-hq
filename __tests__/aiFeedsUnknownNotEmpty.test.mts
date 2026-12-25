/* #1631 A (#1668, PM's audit): a feed the AI read could not load is said to be unavailable, never read as "nothing happened".
 *
 * Two places, each run the way it can be run without a browser:
 *
 * 1. THE ARENA PROMPT'S FALLBACKS (app/arena/page.tsx). The calendar and news lines are built inside the Arena component, so the two
 *    statements are cut out of the current source and evaluated with the inputs set here: no events, and each combination of
 *    eventsLoaded / econStale / alertsLoaded. Before #1668's fix round an unloaded or stale calendar said "None in next 48h" and an
 *    unloaded news feed said "No recent alerts" - the model was told the week was empty.
 *
 * 2. THE ETF ROUTE (app/api/proxy/route.ts GET ?type=etf), run for real behind a network stand-in (SoSoValue answers per symbol; anything
 *    else 503). `btc` / `eth` are what Briefing and the chat show undated, so while the newest trading day's row is not settled they must
 *    be null - never the day before's flow standing in as today's. The dated days for the AI read come from the same answer.
 *
 * THE ORACLE is PM's audit of #1668 and the tier-free rule it states ("unknown is never empty"), not the code: the expected strings are
 * the ones the rule requires ("unavailable", the dates), and the exact wording is checked only where the prompt must keep it.
 *
 * WHAT IT CANNOT PROVE: what the model does with "unavailable", the browser's NewsProvider timing, or what SoSoValue actually sends for a
 * day that is not settled yet (null and "" are covered; a 0 cannot be told apart from a real zero-flow day by anyone). */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { NextRequest } from 'next/server';
import { utcStamp, ageText } from '../lib/promptTime.ts';
import { appPath, appRel } from './_appPath.mts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const stripTsComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const ARENA = stripTsComments(read(appPath('app/arena/page.tsx')));
const once = (re: RegExp, label: string) => {
  const all = [...ARENA.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))];
  assert.equal(all.length, 1, `${label}: found ${all.length} times, not once - re-read the current app/arena/page.tsx`);
  return all[0];
};

/* ── 1. the Arena prompt's fallbacks ───────────────────────────────────── */

const UPCOMING_SRC = once(/const upcomingList = econEvents[\s\S]*?;\n/, 'the upcoming-events statement')[0];
/* ANCHORED ON THE FIELD'S OWN TERMINAL STRING, NOT ON WHATEVER FOLLOWS IT.
 *
 * This pattern used to end `,\n\s*rsi14\b`, and #1898 moved `rsi14` out of the return object into a
 * spread of shared formatters. **`news:` was untouched and the cell went red anyway** - "the news
 * field: found 0 times, not once" - because the locator was pinned to a NEIGHBOUR. A refactor that
 * cannot change this field's behaviour was blocked by a test of this field.
 *
 * Dev offered `oilPrice` as the new following token, and it is a better neighbour - it stays inline,
 * so a field moving to the server cannot break it. **But any neighbour is the wrong thing to hold
 * on to.** The anchor is the news expression's OWN last literal rather than anything after it.
 *
 * AND IT IS ANCHORED ON THE PART THE ASSERTIONS ACTUALLY CHECK, which the first version was not.
 * I wrote that it matched "the exact string U2 and U3 assert on". Both halves were wrong and Dev
 * measured it: U2 does not touch this field at all - it calls `upcomingList` - the news cells are
 * U3 and U4, and **no cell asserts this literal.** U3 asserts `/unavailable/i` and
 * `/do not assume/i`. So the pattern was TIGHTER than every assertion that depends on it, which is
 * the fragility it was meant to remove: editing `(not loaded)` to `(not yet loaded)` killed the
 * locator while U3 stayed green. `(not loaded)` is gone from the pattern for that reason - what is
 * left, `'News feed unavailable[^']*'`, is the part U3 reads.
 *
 * WHAT STAYS: this cell is BEHAVIOURAL. It extracts the expression and evaluates it with
 * `new Function` against the loaded/stale combinations, which is the strong form - it runs the real
 * code rather than reading it. Only the locator was fragile, so only the locator moved. */
const NEWS_SRC = once(/\bnews: (latestNews\.length > 0[\s\S]*?'News feed unavailable[^']*')/, 'the news field')[1];
const upcomingList = (econEvents: unknown[], eventsLoaded: boolean, econStale: boolean, now = Date.now()) =>
  new Function('econEvents', 'now', 'utcStamp', 'eventsLoaded', 'econStale', `${UPCOMING_SRC}\nreturn upcomingList;`)(econEvents, now, utcStamp, eventsLoaded, econStale) as string;
const newsField = (latestNews: unknown[], alertsLoaded: boolean, now = Date.now()) =>
  new Function('latestNews', 'alertsLoaded', 'now', 'utcStamp', 'ageText', `return (${NEWS_SRC});`)(latestNews, alertsLoaded, now, utcStamp, ageText) as string;

test('U1. no upcoming events from a calendar that did not load, or is stale, is "unavailable" - never "None in next 48h"', () => {
  for (const [eventsLoaded, econStale] of [[false, false], [false, true], [true, true]] as const) {
    const s = upcomingList([], eventsLoaded, econStale);
    assert.doesNotMatch(s, /None in next 48h/i, `loaded=${eventsLoaded} stale=${econStale}: an unknown calendar was told to the model as an empty one`);
    assert.match(s, /unavailable/i, `loaded=${eventsLoaded} stale=${econStale}: the line does not say the calendar is unavailable`);
    assert.match(s, /do not assume/i, `loaded=${eventsLoaded} stale=${econStale}: the model is not told to make no assumption from it`);
  }
  assert.match(upcomingList([], true, false), /None in next 48h/, 'a calendar that loaded fresh and has nothing ahead can say so');
});

test('U2. an event inside 48 h is listed with its UTC time whatever the flags say (the fallback never hides real events)', () => {
  const now = Date.UTC(2026, 9, 22, 1, 0);
  const cpi = { name: 'CPI', impact: 'High', estimate: '3.1%', dateStr: 'Oct 22', dt: new Date(now + 5 * 3_600_000) };
  for (const [eventsLoaded, econStale] of [[true, false], [true, true]] as const) {
    assert.equal(upcomingList([cpi], eventsLoaded, econStale, now), 'UPCOMING: CPI (2026-10-22 06:00 UTC, impact: High) | Est: 3.1%');
  }
});

test('U3. an empty news feed that did not load is "unavailable" - "No recent alerts" only from a feed that loaded', () => {
  const unloaded = newsField([], false);
  assert.doesNotMatch(unloaded, /No recent alerts/i, 'an unloaded news feed was told to the model as a quiet one');
  assert.match(unloaded, /unavailable/i); assert.match(unloaded, /do not assume/i);
  assert.equal(newsField([], true), 'No recent alerts');
});

test('U4. headlines reach the prompt newest first, each with its UTC time, age and source ("news feed" when it has none)', () => {
  const now = Date.UTC(2026, 9, 22, 6, 0);
  const s = (h: number) => Math.floor((now - h * 3_600_000) / 1000);
  const lines = newsField([
    { headline: 'Older', source: 'Reuters', ts: s(5) },
    { headline: 'Newest', source: '', ts: s(1) },
  ], true, now).split('\n');
  assert.deepEqual(lines, ['- [2026-10-22 05:00 UTC, 1h ago | news feed] Newest', '- [2026-10-22 01:00 UTC, 5h ago | Reuters] Older']);
});

test('U5. the read is rebuilt when a feed finishes loading: eventsLoaded, econStale and alertsLoaded are in the same dependency list as latestNews', () => {
  const deps = once(/\}, \[([^\]]*\blatestNews\b[^\]]*)\]\);/, 'the dependency list holding latestNews')[1].split(',').map((d) => d.trim());
  for (const d of ['eventsLoaded', 'econStale', 'alertsLoaded', 'econEvents']) assert.ok(deps.includes(d), `${d} is missing: a read built before the feed loaded keeps saying "unavailable" (or "none") after it loads`);
});

/* ── 2. the ETF route: an unsettled newest day is never stood in for ───── */

/* A clock that runs plus an offset, so each test starts past the route's 1 h cache (lib/apiCache.ts reads Date.now). */
const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://supabase.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service'; process.env.SOSOVALUE_API_KEY = 'placeholder-soso';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const soso: Record<string, unknown> = {};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'openapi.sosovalue.com') return json(200, soso[url.searchParams.get('symbol') ?? '']);
  if (url.host === 'supabase.invalid') return req.method === 'GET' ? json(200, []) : new Response(null, { status: 201 });
  return new Response('unavailable in the QA stand-in', { status: 503 });
}) as typeof fetch;
/* Kept so every test can prove the stand-in is still installed when it runs - see the assertion in etf() below. */
const standInFetch = globalThis.fetch;

/* THE AWAIT COMES BEFORE THE after() HOOK, AND THAT ORDER IS THE WHOLE FIX (#1683 family, found by the cloud gate 2026-10-23).
 *
 * It used to read: install the stand-in, register after(), THEN `await import`. A top-level await SUSPENDS the module, so E1-E3 had not
 * registered yet - the runner saw only U1-U5, concluded the file was done, and fired after(), which put the REAL fetch back about 10 ms
 * after the stand-in went in. E1 then made a real request to openapi.sosovalue.com (403 from a container, 2,816 ms), the route correctly
 * answered null for an upstream it could not read, and the assertion failed on `null` where fixture data was expected.
 *
 * Three things make that the mechanism rather than a story: E3 - the one test expecting everything null - PASSED, while the two wanting
 * fixture values failed; E1 took 2,816 ms against E2's 270 and E3's 227, the signature of a real network attempt; and the route itself
 * was never at fault. It PASSES on a warm laptop, where the import resolves fast enough to win the race, which is why nine per-branch
 * runs were green and only the integrated run caught it. A green run elsewhere is not evidence this file is sound.
 *
 * With the await first, every test() call registers synchronously after it, so the runner cannot see an empty queue mid-file. */
const { GET } = await import(appRel('app/api/proxy/route.ts'));

/* THE CLOCK IS RESTORED; THE FETCH STAND-IN IS DELIBERATELY NOT. Each test file runs in its own process, so restoring `fetch` at
 * teardown protects nothing - and it actively lets a late write ESCAPE TO THE REAL NETWORK. The route's `reportHealth`
 * (app/api/proxy/route.ts:535) is fire-and-forget, so it settles after the test that triggered it has finished; with the stand-in
 * removed by then, it reached the real internet and printed "[apiHealth] write failed: TypeError: fetch failed" on every run of this
 * file. Leaving the stand-in in place for the life of the process means that write is answered by the stub, as it should be.
 * Measured: with the restore, one escape per run; without it, none. */
after(() => { Date.now = realNow; });
void realFetch; /* kept deliberately unused: see above. Restoring it is what caused the escape. */
let ip = 0;
const etf = async (btc: unknown, eth: unknown) => {
  /* THE STAND-IN MUST STILL BE INSTALLED WHEN THE TEST RUNS. Without this, the after()-fires-early race above presented as
     `null !== 23.2` - a mismatch that reads like a product defect in the ETF parser and took a probe in a container to diagnose.
     With it, the same failure says what actually happened, in one line, wherever it next occurs. */
  assert.equal(globalThis.fetch, standInFetch,
    'the fetch stand-in was removed before this test ran: the after() hook fired early, so this request would reach the real network and the route would correctly answer null (#1683 family)');
  offset += 3 * 3_600_000; soso.BTC = btc; soso.ETH = eth;
  const r = await GET(new NextRequest('http://localhost/api/proxy?type=etf', { headers: { 'x-forwarded-for': `10.0.0.${++ip}` } }));
  assert.equal(r.status, 200);
  return await r.json() as { btc: number | null; eth: number | null; btcDays: unknown; ethDays: unknown };
};
const rows = (...r: Array<[string, unknown]>) => ({ code: 0, data: r.map(([date, total_net_inflow]) => ({ date, total_net_inflow })) });

test('E1. the newest day not settled yet: btc / eth are null (not the day before\'s flow), and the dated days start at the last settled day', async () => {
  const b = await etf(rows(['2026-10-21', null], ['2026-10-20', 526_700_000], ['2026-10-19', -55_066_297]),
                      rows(['2026-10-21', ''], ['2026-10-20', 12_000_000]));
  assert.equal(b.btc, null, `Briefing and the chat would show ${b.btc}, the 2026-10-20 flow, undated, as the latest`);
  assert.equal(b.eth, null);
  assert.deepEqual(b.btcDays, [{ date: '2026-10-20', flowM: 526.7 }, { date: '2026-10-19', flowM: -55.066297 }]);
  assert.deepEqual(b.ethDays, [{ date: '2026-10-20', flowM: 12 }]);
});

test('E2. the newest day settled: btc / eth are that day\'s flow in millions, zero kept as zero, and it heads the dated days', async () => {
  const b = await etf(rows(['2026-10-21', 23_200_000], ['2026-10-20', 526_700_000]), rows(['2026-10-21', 0]));
  assert.equal(b.btc, 23.2); assert.equal(b.eth, 0, 'a zero-flow day is a real value, not missing');
  assert.deepEqual(b.btcDays, [{ date: '2026-10-21', flowM: 23.2 }, { date: '2026-10-20', flowM: 526.7 }]);
  assert.deepEqual(b.ethDays, [{ date: '2026-10-21', flowM: 0 }]);
});

test('E3. nothing usable from SoSoValue: every field is null, never a zero or an empty list that looks like a quiet day', async () => {
  const b = await etf(rows(['2026-10-21', null]), { code: 0, data: [] });
  assert.deepEqual(b, { btc: null, eth: null, btcDays: null, ethDays: null });
});

/* ── 3. NewsProvider: a failed news read leaves alertsLoaded false (#1668 item B) ── */

/* `hydrateNews` lives inside NewsProvider's effect, so it is cut out of the current source (EVERY TypeScript type removed with node:module's stripTypeScriptTypes: since #3512 the body has `let fromRoute: NewsRow[] | null`,
 * `as { rows?: unknown } | null`, `as NewsRow[]` and `as { stale?: unknown }`, and a regex that removed one cast left a SyntaxError that took N1, N2 and N5 down) and run with a stand-in Supabase query, a fetch
 * for which /api/news/recent cannot be reached (the PR's own words: then "the direct read below runs exactly as it did before", and that direct read is what these cells are about), and spies for ingestRow / setAlertsLoaded. Before the fix it called setAlertsLoaded(true) whatever the read
 * returned, so a timed-out query (data null) reached the Arena prompt as "No recent alerts". */
const PROVIDER = stripTsComments(read('components/NewsProvider.tsx'));
const providerOnce = (re: RegExp, label: string) => {
  const all = [...PROVIDER.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))];
  assert.equal(all.length, 1, `${label}: found ${all.length} times, not once - re-read the current components/NewsProvider.tsx`);
  return all[0];
};
const HYDRATE_SRC = stripTypeScriptTypes(providerOnce(/const hydrateNews = (async \(\) => \{[\s\S]*?\n {4}\});\n/, 'hydrateNews')[1]);

/* THE INJECTED SCOPE, as one list that both `hydrate` and N0 read.
 *
 * It used to be five string literals typed straight into `new Function`, which meant the eval'd body
 * and the names it could see were declared in two places that nothing kept in step. When
 * `hydrateNews` grew a `setAlertsFailed` call (#2125), the body threw `ReferenceError:
 * setAlertsFailed is not defined` from inside N1 and N2 - so a harness that had gone stale presented
 * as two product cells failing, and Dev had to diagnose my test file to find out why their change was
 * red.
 *
 * `providerOnce` already fails CLOSED on a rename: it asserts exactly one match and complains by
 * name. This list failed OPEN on a new dependency, which is the harder direction to notice. N0 below
 * closes that, and keeping one array is what stops the two from drifting again. */
const INJECTED = ['sb', 'T', 'live', 'ingestRow', 'setAlertsLoaded', 'setAlertsFailed', 'fetch'] as const;
/* the `fetch` the body sees: the route answers nothing, so the body takes its direct read through `sb` (the only read the cells below stand in for) */
const routeDown = (): Promise<Response> => Promise.reject(new Error('stand-in: /api/news/recent is not reachable'));

/** what /api/news/recent answers in a cell: null = it cannot be reached (the cells above), otherwise a status and a body */
type RouteAnswer = null | { status: number; body: unknown };
async function hydrate(answer: { data: unknown; error: unknown }, route: RouteAnswer = null) {
  const ingested: unknown[] = [], loaded: unknown[] = [], failed: unknown[] = []; let directReads = 0; const asked: string[] = [];
  const q = { from: () => { directReads += 1; return q; }, select: () => q, gte: () => q, order: () => q, limit: () => Promise.resolve(answer) };
  const routeFetch = (url: unknown): Promise<unknown> => { asked.push(String(url)); return route === null ? routeDown() : Promise.resolve({ ok: route.status >= 200 && route.status < 300, status: route.status, json: async () => route.body }); };
  /* `failed` RECORDS rather than no-ops, even though nothing asserts its contents yet. On today's
     `dev` the array simply stays empty, because `hydrateNews` does not call the setter until #2125
     lands. Recording now means the follow-up is assertions alone - and a spy that silently swallowed
     the value would be the same shape of defect this file exists to catch. */
  const fn = new Function(...INJECTED, `return (${HYDRATE_SRC});`)(
    q, { news: 'lhq_news' }, true, (row: unknown) => ingested.push(row),
    (v: unknown) => loaded.push(v), (v: unknown) => failed.push(v), routeFetch) as () => Promise<void>;
  await fn();
  return { ingested, loaded, failed, directReads, asked };
}

test('N0. CONTRACT: every setter the extracted body calls is one this harness injects', () => {
  const setters = [...new Set([...HYDRATE_SRC.matchAll(/\b(set[A-Z]\w*)\s*\(/g)].map(m => m[1]))];

  /* CONTROL, and the reason this cell is not vacuous: if the scan finds nothing, it is the regex that
     is broken, not the body that is clean - `hydrateNews` has always called at least one setter. A
     cell that passes because it matched zero lines is exactly the silent-zero failure it guards. */
  assert.ok(setters.length > 0,
    'control: no `setX(` call found in the extracted hydrateNews body at all, which cannot be right - '
    + 're-read components/NewsProvider.tsx before trusting anything else in this file');

  for (const s of setters) {
    assert.ok((INJECTED as readonly string[]).includes(s),
      `hydrateNews now calls \`${s}\`, which this harness does not inject, so the eval'd body would `
      + `throw ReferenceError from inside N1/N2 and look like a product failure. Fix: add '${s}' to `
      + `INJECTED above and a recording spy for it in hydrate(), in that argument order.`);
  }
});

test('N1. a news read that errors (timeout, PGRST002, refused) leaves alertsLoaded unset and ingests nothing', async () => {
  for (const data of [null, []]) {
    const r = await hydrate({ data, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
    assert.deepEqual(r.loaded, [], `data=${JSON.stringify(data)}: a failed read marked the feed loaded, so the prompt says "No recent alerts"`);
    assert.deepEqual(r.ingested, []);
  }
});

test('N2. a read that succeeds marks the feed loaded, empty or not, with rows ingested oldest first', async () => {
  assert.deepEqual((await hydrate({ data: [], error: null })).loaded, [true], 'an empty feed that really loaded is a real "no news"');
  const r = await hydrate({ data: [{ dedup_key: 'new' }, { dedup_key: 'old' }], error: null });
  assert.deepEqual(r.loaded, [true]);
  assert.deepEqual(r.ingested, [{ dedup_key: 'old' }, { dedup_key: 'new' }]);
});

test('N5. the failure flag is set on an error, CLEARED on success, and cleared ALONGSIDE the loaded flag', async () => {
  /* #2125 gave the provider an explicit `alertsFailed`, and #2126 added the recording spy for it
     without asserting anything - deliberately, because the assertions would have been red on `dev`
     until #2125 landed. It has landed, so this is that follow-up.
     ITS OWN CELL rather than extra lines in N1/N2: those two own the loaded/ingested contract, and
     "N5 failed" should mean the failure flag rather than sending a reader to re-read three cells. */

  /* 1. an errored read sets it. Without this the All tab shows a skeleton for as long as the feed
        stays down - the defect #2125 exists to remove. */
  for (const data of [null, []]) {
    const r = await hydrate({ data, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
    assert.deepEqual(r.failed, [true], `data=${JSON.stringify(data)}: an errored read must set alertsFailed`);
  }

  /* 2. a successful read CLEARS it. A failure that never clears strands an error over a feed that has
        since recovered - wrong about working, which is worse than wrong about broken. */
  const ok = await hydrate({ data: [{ dedup_key: 'x' }], error: null });
  assert.deepEqual(ok.failed, [false], 'a successful read must clear alertsFailed');

  /* 3. AND it clears ALONGSIDE the loaded flag, not instead of it. This is the assertion the other
        two cannot make: a refactor that swapped `setAlertsFailed(false)` for `setAlertsLoaded(true)`
        would satisfy both checks above while leaving the feed in a state no render branch matches -
        not failed, not loaded, so the All tab falls through to its skeleton for ever. */
  assert.deepEqual(ok.loaded, [true], 'the successful read must ALSO mark the feed loaded');
  assert.equal(ok.failed.length + ok.loaded.length, 2,
    'exactly two setter calls expected on the success path - one clearing failed, one marking loaded; '
    + `got failed=${JSON.stringify(ok.failed)} loaded=${JSON.stringify(ok.loaded)}`);

  /* And the error path must NOT mark it loaded, which is the pairing in the other direction. */
  const bad = await hydrate({ data: null, error: { code: 'PGRST002', message: 'schema cache' } });
  assert.deepEqual(bad.loaded, [], 'an errored read must not mark the feed loaded');
});

test('N3. no Supabase client means no news was read: that early return does not mark the feed loaded', () => {
  const noClient = providerOnce(/if \(!sb\) \{([^}]*)\}/, 'the no-client early return')[1];
  assert.doesNotMatch(noClient, /setAlertsLoaded\(\s*true\s*\)/, 'a host with no client tells the AI the news feed is quiet');
});

test('N4. a feed left unloaded is read again: the 5 s fallback re-runs hydrateNews while alertsLoaded is false', () => {
  const fallback = providerOnce(/const hydrateFallback = setTimeout\(\(\) => \{([\s\S]*?)\}, (\d+)\);/, 'the hydrate fallback timer');
  assert.match(fallback[1], /if \(!alertsLoadedRef\.current\) hydrateNews\(\);/, 'a failed first read is never retried');
});

/* ── N6. the route path of hydrateNews (#3512): /api/news/recent answers a FRESH list, a STALE list, or an error ───────────────────────────────────────────────
 * THE RULES, from the PR (the comments in components/NewsProvider.tsx written with it):
 *   - a list the route answers is used INSTEAD of the direct read: its stories are ingested oldest first and the feed is marked loaded, not failed;
 *   - A LIST THE SERVER HELD BECAUSE ITS OWN READ FAILED (`stale: true`, up to 30 minutes old) IS NOT A GOOD READ: its stories are shown, but the feed's status is the one a failed refresh has always had (alertsFailed, alertsLoaded left as it was), so nothing
 *     reports "all clear" or "no news" from a list that may be missing the last half hour;
 *   - IF THE ROUTE CANNOT BE REACHED, OR ANSWERS ANYTHING BUT A LIST, the direct read runs exactly as it did before (and decides). */
const NEW_FIRST = [{ dedup_key: 'new' }, { dedup_key: 'old' }];
test('N6a. a FRESH list from the route: used instead of the direct read, oldest first, the feed loaded and not failed (an empty fresh list is a real "no news")', async () => {
  const r = await hydrate({ data: null, error: { code: 'X', message: 'the direct read must not be needed' } }, { status: 200, body: { rows: NEW_FIRST } });
  assert.deepEqual(r.asked, ['/api/news/recent'], 'the route was not asked first');
  assert.equal(r.directReads, 0, 'the direct read ran although the route answered a list');
  assert.deepEqual(r.ingested, [{ dedup_key: 'old' }, { dedup_key: 'new' }], 'the stories are not ingested oldest first');
  assert.deepEqual(r.loaded, [true], 'a fresh list must mark the feed loaded'); assert.deepEqual(r.failed, [false], 'a fresh list must clear alertsFailed');
  const empty = await hydrate({ data: null, error: { code: 'X', message: 'not needed' } }, { status: 200, body: { rows: [], stale: false } });
  assert.deepEqual(empty.loaded, [true], 'an empty FRESH list is a real "no news" and marks the feed loaded'); assert.deepEqual(empty.failed, [false]); assert.deepEqual(empty.ingested, []);
});

test('N6b. a STALE list from the route: its stories are shown, but the feed is failed and NOT loaded (nothing says "no news" from a list that may miss the last half hour)', async () => {
  for (const rows of [NEW_FIRST, []]) {
    const r = await hydrate({ data: null, error: { code: 'X', message: 'not needed' } }, { status: 200, body: { rows, stale: true } });
    assert.equal(r.directReads, 0, 'the direct read ran although the route answered a list');
    assert.deepEqual(r.ingested, [...rows].reverse(), `stale list of ${rows.length}: its stories must still be shown, oldest first`);
    assert.deepEqual(r.loaded, [], `stale list of ${rows.length}: the feed must NOT be marked loaded (an empty stale list read as "no news" is the defect)`);
    assert.deepEqual(r.failed, [true], `stale list of ${rows.length}: the feed must be marked failed, as after a failed refresh`);
  }
  /* a `stale` that is not the boolean true is not stale (the route says exactly true) */
  const notTrue = await hydrate({ data: null, error: null }, { status: 200, body: { rows: NEW_FIRST, stale: 'yes' } });
  assert.deepEqual(notTrue.loaded, [true], 'a stale value that is not the boolean true must not turn the list into a failed read');
});

test('N6c. the route unreachable, refused, or not a list: the direct read runs exactly as before and decides', async () => {
  const good = { data: [{ dedup_key: 'x' }], error: null }; const bad = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
  /* the route answers an error status, even one whose body carries rows: those rows are NOT used */
  const refused = await hydrate(good, { status: 503, body: { rows: [{ dedup_key: 'from-the-refused-route' }] } });
  assert.equal(refused.directReads, 1, 'a refused route must fall back to the direct read'); assert.deepEqual(refused.ingested, [{ dedup_key: 'x' }], 'rows from an error answer were used'); assert.deepEqual(refused.loaded, [true]);
  /* a 200 that is not a list: the direct read */
  for (const body of [{ rows: 'not a list' }, {}, null, { rows: { a: 1 } }]) {
    const r = await hydrate(good, { status: 200, body });
    assert.equal(r.directReads, 1, `an answer of ${JSON.stringify(body)} is not a list: the direct read must run`); assert.deepEqual(r.ingested, [{ dedup_key: 'x' }]); assert.deepEqual(r.loaded, [true]);
  }
  /* the route down and the direct read failing: failed, never loaded (the rule of N1 and N5 holds behind the route too) */
  const both = await hydrate(bad, { status: 503, body: {} });
  assert.equal(both.directReads, 1); assert.deepEqual(both.loaded, [], 'a failed direct read behind a refused route must not mark the feed loaded'); assert.deepEqual(both.failed, [true]);
});
