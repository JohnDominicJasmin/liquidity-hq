/* QA: PR #3455 (#1651, published sources vs the real ones). The Privacy page's third-party list names Google (the Continue with Google sign-in) and Render (hosting); the About page's crypto news sources add Bitcoin Magazine. PRIVACY_SECTION_THIRD_PARTY_BODY is one of the four LEGAL strings (OWNER-RULES 5), so the AI-processor sentence in it must be exactly what it was.
 *   P1 the English default names every service it named before, plus Google and Render; the AI-processor wording "xAI Grok (AI analysis)" is there once; the market and news provider list is intact
 *   P2 NO CLAUDE OR ANTHROPIC IN ANY LABEL: while every AI call stays on Grok, no published string may name another processor (the product UI says "AI"; only the legal strings name xAI)
 *   P3 the migration (held): PROD and DEV blocks carry the same five rows per key; the English row equals the shipped default; each language names Google, Render, xAI Grok and every service the old text named; ko/zh/ru/ar are not English; only the two keys are touched; the other three legal strings are not in it
 *   P4 About: the crypto news sources list Bitcoin Magazine beside the four it had, in the default and in all five migration rows, and the news-source list the News page carries has the same five
 * WHAT THIS CANNOT PROVE: that the Korean, Chinese, Russian and Arabic clauses read well (AI-drafted, unread by a native speaker), or that the live database rows are changed (PM applies the migration). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
const sql = read('supabase/migrations/20261221c_labels_published_sources.sql');
const prod = sql.slice(sql.indexOf('===================== PROD'), sql.indexOf('===================== DEV')), dev = sql.slice(sql.indexOf('===================== DEV'));
const rows = (b: string, key: string) => new Map([...b.matchAll(new RegExp(`\\('${key}','([a-z]{2})','((?:[^']|'')*)'\\)`, 'g'))].map((m) => [m[1], m[2].replace(/''/g, "'")]));
const KEY = 'PRIVACY_SECTION_THIRD_PARTY_BODY', NEWS = 'ABOUT_DATA_SOURCE_CRYPTO_NEWS_VALUE';
const OLD_SERVICES = ['Supabase', 'PostHog', 'xAI Grok', 'Brevo', 'Whop', 'GlitchTip', 'Cloudflare Turnstile', 'Telegram'];
const PROVIDERS = ['Binance', 'Bybit', 'OKX', 'Hyperliquid', 'Coinbase', 'Deribit', 'CoinMarketCap', 'CoinGecko', 'SoSoValue', 'DefiLlama', 'blockchain.info', 'Alternative.me', 'Yahoo Finance', 'ExchangeRate-API', 'FRED', 'Finnhub'];

test('P1. the English Privacy list: everything it named, plus Google and Render; the AI-processor wording intact; the data providers intact', () => {
  const t = EN[KEY]; assert.ok(t, 'CONTROL: the key is gone'); assert.equal(REST[KEY], t, 'labelDefaults.rest.json differs from labelDefaults.en.json');
  for (const s of OLD_SERVICES) assert.ok(t.includes(s), `${s} is no longer named`);
  assert.ok(t.includes('Google (the Continue with Google sign-in)') && t.includes('Render (hosting)'), 'Google and Render are not named in the agreed wording');
  assert.equal(t.split('xAI Grok (AI analysis)').length - 1, 1, 'the AI-processor wording changed or repeated');
  for (const p of PROVIDERS) assert.ok(t.includes(p), `the provider ${p} is no longer named`);
  assert.ok(t.endsWith('We are not responsible for their data handling.'), 'the closing sentence changed');
});

test('P2. no label names Claude or Anthropic while every AI call stays on Grok; the other legal strings still name xAI', () => {
  for (const [name, set] of [['en', EN], ['rest', REST]] as const) for (const [k, v] of Object.entries(set)) assert.ok(!/anthropic|claude/i.test(v), `${name} ${k} names another AI processor: ${v.slice(0, 80)}`);
  for (const k of ['DISCLAIMER_SECTION_AI_ANALYSIS_BODY', 'TERMS_SECTION_THIRD_PARTY_DATA_BODY', 'DISCLAIMER_SECTION_PLATFORM_IDENTITY_BODY']) assert.ok(EN[k] && /xAI/.test(EN[k]), `${k} no longer names xAI`);
  const engine = read('lib/aiEngine.ts'); assert.ok(/BEFORE ANY CALL TYPE IS SWITCHED TO A CLAUDE MODEL: UPDATE THE PRIVACY POLICY FIRST/.test(engine.slice(0, 600)), 'the warning at the top of lib/aiEngine.ts is gone');
});

test('P3. the held migration: both blocks, five languages, the agreed clause, nothing else', () => {
  assert.ok(prod.length > 200 && dev.length > 200, 'CONTROL: a block was not found');
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
    const r = rows(b, KEY); assert.deepEqual([...r.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: languages`);
    assert.equal(r.get('en'), EN[KEY], `${name}: the English row differs from the shipped default`);
    for (const [l, v] of r) { for (const s of ['Supabase', 'PostHog', 'xAI Grok', 'Brevo', 'Whop', 'GlitchTip', 'Cloudflare Turnstile', 'Google', 'Render']) assert.ok(v.includes(s), `${name} ${l}: ${s} is not named`); if (l !== 'en') { assert.notEqual(v, EN[KEY], `${name} ${l}: left in English`); assert.ok(!/anthropic|claude/i.test(v), `${name} ${l}: names another processor`); } }
    assert.equal([...b.matchAll(/\('([A-Z_]+)','[a-z]{2}',/g)].map((m) => m[1]).filter((k) => k !== KEY && k !== NEWS).length, 0, `${name}: the migration touches a key other than the two agreed`);
  }
  assert.deepEqual([...rows(prod, KEY).entries()].sort(), [...rows(dev, KEY).entries()].sort(), 'PROD and DEV Privacy rows differ');
  for (const k of ['DISCLAIMER_SECTION_AI_ANALYSIS_BODY', 'TERMS_SECTION_THIRD_PARTY_DATA_BODY', 'DISCLAIMER_SECTION_PLATFORM_IDENTITY_BODY']) assert.ok(!sql.includes(`'${k}'`), `${k} is in this migration`);
});

test('P4. About lists Bitcoin Magazine beside the four sources it had, in the default and in every row; the News page carries the same names', () => {
  const want = ['CoinDesk', 'CoinTelegraph', 'Decrypt', 'The Block', 'Bitcoin Magazine'];
  for (const s of want) assert.ok(EN[NEWS].includes(s), `the default lacks ${s}`); assert.equal(REST[NEWS], EN[NEWS]);
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) { const r = rows(b, NEWS); assert.deepEqual([...r.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: languages`); for (const [l, v] of r) { assert.equal(v, EN[NEWS], `${name} ${l}: not the shipped default (brand names: one text for all)`); } }
  const list = EN.NEWS_SOURCE_LIST2 ?? EN.NEWS_SOURCE_LIST; assert.ok(list, 'CONTROL: the News source list label is gone'); for (const s of want) assert.ok(list.includes(s), `the News page's own source list lacks ${s}`);
});
