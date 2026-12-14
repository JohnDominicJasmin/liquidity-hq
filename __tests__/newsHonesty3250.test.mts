/* QA: PR #3250 (News tells the truth). N1 fetchAllFeeds keeps stories whose headlines share their first 60 characters (the real function over a stand-in feed); N2 isBreaking, the real function over a grid;
 * N3 the sources route counts only recent rss:/finnhub: rows, failing = ok false and 3+ failures in a row, answers exactly {total, failing} and no names (the real route over a stand-in database);
 * N4 the page wiring read in source: the Breaking list and badge use isBreaking, ages take the page's own tick, the Ask-AI question, the keyword-source titles, the "sources down" line only when failing > 0.
 * WHAT THIS CANNOT PROVE: the page on screen, real feeds, or the ingest job's own dedup (lib/newsDedup.ts has its own pins). */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));
const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const net = { healthUrls: [] as string[], feedHits: 0 };
let healthRows: Record<string, unknown>[] = []; let healthStatus = 200;
const rssItem = (title: string, link: string, when: string) => `<item><title>${title}</title><link>${link}</link><pubDate>${when}</pubDate></item>`;
const FEED_XML = `<?xml version="1.0"?><rss><channel>${[
  rssItem('Bitcoin ETF sees record inflows as institutions pile in again on Monday', 'https://x.test/a', 'Mon, 07 Dec 2026 10:00:00 GMT'),
  rssItem('Bitcoin ETF sees record inflows as institutions pile in again on Tuesday', 'https://x.test/b', 'Tue, 08 Dec 2026 10:00:00 GMT'),
  rssItem('Short one', 'https://x.test/c', 'Wed, 09 Dec 2026 10:00:00 GMT'),
].join('')}</channel></rss>`;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin === SUPABASE) {
    if (url.pathname.endsWith('api_health') && req.method === 'GET') { net.healthUrls.push(req.url); return healthStatus === 200 ? json(200, healthRows) : json(healthStatus, { message: 'boom', code: 'XX000' }); }
    return json(200, []);
  }
  /* every feed host: only the BBC World feed answers, with the stand-in XML; the rest are 404 */
  if (url.hostname === 'feeds.bbci.co.uk' && url.pathname === '/news/world/rss.xml') { net.feedHits++; return new Response(FEED_XML, { status: 200, headers: { 'content-type': 'application/xml' } }); }
  return new Response('nope', { status: 404 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;
beforeEach(() => { assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); net.healthUrls = []; net.feedHits = 0; healthRows = []; healthStatus = 200; });

const { fetchAllFeeds } = await import('../lib/newsFeeds.ts');
const { isBreaking, tickerEligible, BREAKING_MAX_AGE_SEC } = await import('../lib/classify.ts');
const { GET: SOURCES } = await import('../app/api/news/sources/route.ts');

test('N1. fetchAllFeeds keeps two stories whose headlines share their first 60 characters (Monday and Tuesday are different stories); nothing is collapsed here', async () => {
  const { items } = await fetchAllFeeds();
  assert.equal(net.feedHits, 1, 'CONTROL: the stand-in feed was not read');
  const titles = items.map((i) => i.title);
  assert.ok(titles.includes('Bitcoin ETF sees record inflows as institutions pile in again on Monday') && titles.includes('Bitcoin ETF sees record inflows as institutions pile in again on Tuesday'), 'a templated headline was collapsed: ' + titles.join(' | '));
  assert.equal(items.length, 3);
  assert.equal('Bitcoin ETF sees record inflows as institutions pile in again on Monday'.slice(0, 60), 'Bitcoin ETF sees record inflows as institutions pile in again on Tuesday'.slice(0, 60), 'CONTROL: the two titles must share their first 60 characters');
});

test('N2. isBreaking: red + a market keyword + age up to 3600 s is breaking; 3601 s is not; no market word is not; amber, purple and unknown never are', () => {
  const MARKET = 'Major exchange hack drains $50M as withdrawals halted'; const NOT_MARKET = 'Local election results announced tonight after long count';
  assert.ok(tickerEligible(MARKET).ok && !tickerEligible(NOT_MARKET).ok, 'CONTROL: the two headlines do not behave as market and non-market');
  assert.equal(BREAKING_MAX_AGE_SEC, 3600);
  assert.equal(isBreaking('red', MARKET, 0), true); assert.equal(isBreaking('red', MARKET, 3600), true); assert.equal(isBreaking('red', MARKET, 3601), false); assert.equal(isBreaking('red', MARKET, 21_600), false);
  assert.equal(isBreaking('red', NOT_MARKET, 60), false, 'a red headline with no market word is not breaking');
  for (const t of ['amber', 'purple', null, undefined] as const) assert.equal(isBreaking(t as never, MARKET, 60), false, String(t));
});

const FRESH = () => new Date(Date.now() - 2 * 60_000).toISOString(); const STALE = () => new Date(Date.now() - 20 * 60_000).toISOString();
const sourcesCall = () => SOURCES();

test('N3. /api/news/sources: counts only rss:/finnhub: rows updated in the last 15 minutes; failing = ok false and 3+ failures in a row; answers exactly {total, failing} with no names', async () => {
  healthRows = [
    { source: 'rss:BBC World', ok: true, consecutive_failures: 0, updated_at: FRESH() },
    { source: 'rss:SECRET-FEED-NAME', ok: false, consecutive_failures: 3, updated_at: FRESH() },
    { source: 'rss:Flaky', ok: false, consecutive_failures: 2, updated_at: FRESH() },
    { source: 'finnhub:general', ok: false, consecutive_failures: 5, updated_at: FRESH() },
    { source: 'rss:Nulls', ok: false, consecutive_failures: null, updated_at: FRESH() },
    { source: 'rss:Retired', ok: false, consecutive_failures: 9, updated_at: STALE() },
  ];
  const res = await sourcesCall(); const text = await res.text();
  assert.equal(res.status, 200, text);
  assert.deepEqual(JSON.parse(text), { total: 5, failing: 2 }, 'the retired row (20 min old) must not count; two failures is a blip; a missing count is not a failure');
  assert.ok(!text.includes('SECRET-FEED-NAME') && !text.includes('BBC'), 'a source name leaked');
  const q = decodeURIComponent(net.healthUrls[0] ?? '');
  assert.ok(q.includes('source.like.rss:*') && q.includes('source.like.finnhub:*'), 'the read must be limited to rss: and finnhub: sources: ' + q);
  assert.ok(/max-age|s-maxage/.test(res.headers.get('cache-control') ?? ''), 'a polled endpoint should be cacheable for a short time');
});

test('N3b. /api/news/sources: nothing failing is {failing: 0}; no rows is {total: 0, failing: 0}; a failed read is 502 "Request failed" with no database text', async () => {
  healthRows = [{ source: 'rss:BBC World', ok: true, consecutive_failures: 0, updated_at: FRESH() }];
  assert.deepEqual(await (await sourcesCall()).json(), { total: 1, failing: 0 });
  healthRows = []; assert.deepEqual(await (await sourcesCall()).json(), { total: 0, failing: 0 });
  healthStatus = 500; const bad = await sourcesCall(); const text = await bad.text();
  assert.equal(bad.status, 502); assert.ok(!/boom|XX000/.test(text), 'database text leaked: ' + text);
});

test('N4. the News page: Breaking list and badge use isBreaking; every age takes the page tick; the Ask-AI question says what it is about; keyword-source titles; "sources down" only when failing > 0', () => {
  const p = read('app/(main)/news/page.tsx');
  assert.ok(p.includes('.filter(a => isBreaking(a.type, a.headline, nowSec - a.ts))'), 'the Breaking list does not use isBreaking');
  assert.equal((p.match(/a\.type === 'red' && !isBreaking\(a\.type, a\.headline, nowMs \/ 1000 - a\.ts\) \? t\('NEWS_TYPE_BADGE_GENERAL'\)/g) ?? []).length, 2, 'both card kinds (hero and normal) must show "News" for a red headline that is not breaking');
  assert.ok(p.includes('function timeAgo(ts: number, t: TFn, nowMs: number): string {') && p.includes('const nowMs = useNow(60_000);'), 'ages are not driven by the page tick');
  assert.ok(!/timeAgo\([^)]*\bt\)/.test(p), 'a timeAgo call without the tick is left');
  assert.ok(p.includes('function askGrok(a: { headline: string; source: string; ts: number; type: ') && p.includes('askGrok(a, t, nowMs)'), 'askGrok signature or call changed');
  assert.ok(p.includes("isBreaking(a.type, a.headline, nowMs / 1000 - a.ts) ? 'NEWS_ASK_AI_PROMPT_BREAKING' : 'NEWS_ASK_AI_PROMPT2'"), 'the prompt is not chosen by isBreaking');
  assert.ok(p.includes("const coin = getCoinsInHeadline(a.headline)[0] ?? 'BTC';") && p.includes('coin: coin.toLowerCase(),'), 'the coin is not the headline\'s first coin (BTC when none)');
  assert.ok(!/t\('NEWS_ASK_AI_PROMPT'[,)]/.test(p), 'the old always-BTC prompt is still used');
  assert.equal((p.match(/title=\{t\('NEWS_FROM_KEYWORDS'\)\}/g) ?? []).length, 2, 'the Bullish/Bearish badge and the Coin buzz label must both say where the label comes from');
  assert.ok(p.includes('sources && sources.failing > 0 && (') && p.includes("t('NEWS_SOURCES_DOWN', { n: sources.failing, m: sources.total })"), 'the sources-down line is not conditional on failing > 0');
  assert.ok(p.includes("typeof j.total === 'number' && typeof j.failing === 'number'") && p.includes('catch { /* unknown: nothing is shown */ }'), 'an unreadable answer must show nothing');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const k of ['NEWS_ASK_AI_PROMPT2', 'NEWS_ASK_AI_PROMPT_BREAKING', 'NEWS_TYPE_BADGE_GENERAL', 'NEWS_FROM_KEYWORDS', 'NEWS_SOURCES_DOWN']) assert.ok(en[k], k + ' has no English default');
  for (const k of ['NEWS_ASK_AI_PROMPT2', 'NEWS_ASK_AI_PROMPT_BREAKING']) for (const ph of ['{source}', '{age}', '{headline}', '{coin}']) assert.ok(en[k].includes(ph), `${k} lost ${ph}`);
  assert.ok(!/should I|adjust my position/i.test(en.NEWS_ASK_AI_PROMPT2 + en.NEWS_ASK_AI_PROMPT_BREAKING), 'the leading ending is back');
  assert.ok(en.NEWS_SOURCES_DOWN.includes('{n}') && en.NEWS_SOURCES_DOWN.includes('{m}'));
});

test('N5. the Telegram Breaking Alert uses the same rule: a red item that is not breaking is skipped BEFORE anything is sent; amber is untouched; the header names every feed through NEWS_SOURCE_LIST2', () => {
  const r = read('app/api/telegram/alert/route.ts');
  const rule = "if (type === 'red' && !isBreaking('red', String(item.headline), Math.floor(Date.now() / 1000) - item.datetime)) continue;";
  assert.ok(r.includes(rule), 'the alert route does not skip a red item that is not breaking');
  const at = r.indexOf(rule); const send = r.indexOf('await tg(token, to, `${emoji} <b>${label}</b>', at);
  assert.ok(at > 0 && send > at, 'the skip must come BEFORE the send');
  assert.ok(r.lastIndexOf("type === 'purple'", at) > 0 && r.lastIndexOf('const type = classifyNews(item.headline);', at) > 0, 'the rule must sit after the type is known');
  assert.ok(r.includes("import { classifyNews, isBreaking } from '@/lib/classify';"), 'the alert uses a private copy of the rule');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const name of ['BBC', 'Al Jazeera', 'Fox News Politics', 'NBC News', 'Politico', 'CoinDesk', 'CoinTelegraph', 'Decrypt', 'The Block', 'Bitcoin Magazine', 'Finnhub']) assert.ok(en.NEWS_SOURCE_LIST2.includes(name), 'NEWS_SOURCE_LIST2 does not name ' + name);
  const m = read('supabase/migrations/20261214zl_labels_news_source_list.sql');
  for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('NEWS_SOURCE_LIST2','${loc}',`).length - 1, 2, `${loc}: one row per block`);
});
