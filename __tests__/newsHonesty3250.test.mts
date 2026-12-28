/* QA: PR #3250 (News tells the truth), changed by #3665 (the page no longer says how many sources are down, and the public route that answered it is gone). N1 fetchAllFeeds keeps stories whose headlines share their first 60 characters (the real function over a stand-in feed); N2 isBreaking, the real function over a grid;
 * N3 and N3b (the sources route) are gone with the route; N4 the page wiring read in source: the Breaking list and badge use isBreaking, ages take the page's own tick, the Ask-AI question, the keyword-source titles, and NOTHING about sources being down: no text, no title, no status role, no request, no label key, no route file; the full failure message and the stories-loaded count stay.
 * WHAT THIS CANNOT PROVE: the page on screen, real feeds, or the ingest job's own dedup (lib/newsDedup.ts has its own pins). */
import test, { after, beforeEach } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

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

const net = { feedHits: 0 };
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
    return json(200, []);
  }
  /* every feed host: only the BBC World feed answers, with the stand-in XML; the rest are 404 */
  if (url.hostname === 'feeds.bbci.co.uk' && url.pathname === '/news/world/rss.xml') { net.feedHits++; return new Response(FEED_XML, { status: 200, headers: { 'content-type': 'application/xml' } }); }
  return new Response('nope', { status: 404 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const standIn = globalThis.fetch;
beforeEach(() => { assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed'); net.feedHits = 0; });

const { fetchAllFeeds } = await import('../lib/newsFeeds.ts');
const { isBreaking, tickerEligible, BREAKING_MAX_AGE_SEC } = await import('../lib/classify.ts');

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

test('N4. the News page: Breaking list and badge use isBreaking; every age takes the page tick; the Ask-AI question says what it is about; keyword-source titles; NOTHING says how many sources are down (#3665)', () => {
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
  /* #3665: one source failing = the page says nothing about it, on screen or to a screen reader; all news failing = the failure message still shows; the stories-loaded count stays */
  for (const gone of ['NEWS_SOURCES_DOWN', 'news-status-sources', '/api/news/sources', 'useNewsSources']) assert.ok(!p.includes(gone), `the page still names ${gone}`);
  assert.ok(!/sources? (are |is )?(down|not available|unavailable)/i.test(p), 'the page still has text about sources being down');
  assert.equal((p.match(/t\('NEWS_FEED_FAILED'\)/g) ?? []).length, 3, 'the full failure message must still appear in its three places');
  assert.ok(p.includes("t('NEWS_ALERT_COUNT2', { count: storyCount })") && p.includes('news-status-line'), 'the stories-loaded count and its fixed-height line must stay');
  assert.ok(!existsSync(new URL('../app/api/news/sources/route.ts', import.meta.url)), 'the removed route file is back');
  for (const file of ['lib/labelKeys.ts', 'lib/labelDefaults.en.json', 'lib/labelDefaults.rest.json', 'supabase/migrations/20261227h_labels_max_pain_expiry.sql']) assert.ok(!read(file).includes('NEWS_SOURCES_DOWN'), `${file} still carries NEWS_SOURCES_DOWN`);
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const k of ['NEWS_ASK_AI_PROMPT2', 'NEWS_ASK_AI_PROMPT_BREAKING', 'NEWS_TYPE_BADGE_GENERAL', 'NEWS_FROM_KEYWORDS', 'NEWS_FEED_FAILED', 'NEWS_ALERT_COUNT2']) assert.ok(en[k], k + ' has no English default');
  for (const k of ['NEWS_ASK_AI_PROMPT2', 'NEWS_ASK_AI_PROMPT_BREAKING']) for (const ph of ['{source}', '{age}', '{headline}', '{coin}']) assert.ok(en[k].includes(ph), `${k} lost ${ph}`);
  assert.ok(!/should I|adjust my position/i.test(en.NEWS_ASK_AI_PROMPT2 + en.NEWS_ASK_AI_PROMPT_BREAKING), 'the leading ending is back');
  assert.ok(en.NEWS_ALERT_COUNT2.includes('{count}'), 'the stories-loaded count lost its number');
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
