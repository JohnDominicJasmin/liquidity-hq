/* QA, #3648 (the batch of eight small fixes), rows 141, 143, 144, 167, 168, 169 and 185. Row 187 (owed per chat) is in owedPerChat3648.test.mts.
 *   P141 usCashOpenDuring on the PR's table (winter and summer), a candle that holds the open is open, a candle fully outside the session or on a weekend is closed; session_sweep and vwap_reclaim on a stock at 1h answer their own rule from the 14:00 UTC candle (winter) and STRAT_MKT_CLOSED outside the session; a crypto coin is untouched
 *   P143 the ops gate: only a 403 is "not an admin" (or the code screen for MFA_REQUIRED); a 401, a 5xx, no answer, a throw ends on "could not check" with Try again and Sign out; the three labels exist in the shipped ops defaults
 *   P144 both pagers carry a unique-key order before .range(): label-overrides by key, accuracy by time then id
 *   P167 the setting rows of the strategy panel are keyed by indicator and setting
 *   P168 computeMacroRisk: a tightening real yield carries ..._TIGHT with the same numbers as the note; a stale reading ..._STALE with the day count; no reading ..._UNAVAILABLE; easing and neutral add no line; the English note is unchanged; reasons and reasonParts stay the same length; no null part for a real-yield line
 *   P169 the higher-timeframe move badge: a failed, short, non-finite, thrown or zero-base read clears the move; the Binance fallback checks r.ok
 *   P185 the Telegram macro migration: 24 rows per project (4 keys x vi, pt-BR, tr, es, id, ar), each with the same {placeholders} and the same balanced <b>/<i> tags as the English text, no empty value, upserts only (no drop, delete or update)
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { usCashOpenDuring, usCashOpen } from '../lib/marketHours.ts';
import { withMarketGate } from '../lib/strategies/marketGate.ts';
import { SESSION_SWEEP } from '../lib/strategies/sessionSweep.ts';
import { VWAP_RECLAIM } from '../lib/strategies/vwapReclaim.ts';
import { computeMacroRisk } from '../lib/confluence.ts';
import type { RealYield } from '../lib/realYield.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const H = 3_600_000, M = 60_000;
const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);

test('P141. usCashOpenDuring: the table of the PR, winter and summer', () => {
  const w = (h: number, mi = 0) => utc(2026, 12, 21, h, mi);   // Monday 2026-12-21, winter: the cash session is 14:30 to 21:00 UTC
  assert.equal(usCashOpenDuring(w(13), H), false, '1h 13:00 UTC is before the open'); assert.equal(usCashOpenDuring(w(14), H), true, '1h 14:00 UTC holds the 14:30 open'); assert.equal(usCashOpenDuring(w(20), H), true, '1h 20:00 UTC'); assert.equal(usCashOpenDuring(w(21), H), false, '1h 21:00 UTC is after the close');
  assert.equal(usCashOpenDuring(w(14, 25), 5 * M), false, '5m 14:25 UTC ends at the open'); assert.equal(usCashOpenDuring(w(14, 30), 5 * M), true, '5m 14:30 UTC'); assert.equal(usCashOpenDuring(w(12), 4 * H), true, '4h 12:00 UTC holds the open');
  assert.equal(usCashOpenDuring(utc(2026, 12, 21, 0), 24 * H), true, '1d weekday'); assert.equal(usCashOpenDuring(utc(2026, 12, 26, 0), 24 * H), false, '1d Saturday'); assert.equal(usCashOpenDuring(utc(2026, 12, 20, 14), H), false, 'a Sunday');
  const s = (h: number, mi = 0) => utc(2026, 6, 22, h, mi);   // Monday 2026-06-22, summer: 13:30 to 20:00 UTC
  assert.equal(usCashOpenDuring(s(13), H), true, 'summer: the 1h 13:00 UTC candle holds the 13:30 open'); assert.equal(usCashOpenDuring(s(12), H), false, 'summer: 12:00 is before'); assert.equal(usCashOpenDuring(s(20), H), false, 'summer: 20:00 is after the close'); assert.equal(usCashOpenDuring(s(19), H), true);
  for (const t of [w(15), w(14, 30), s(14)]) assert.equal(usCashOpenDuring(t, H), true, 'a candle inside the session is open'); assert.equal(usCashOpenDuring(NaN, H), false, 'a non-finite open'); assert.equal(usCashOpenDuring(w(15), NaN), usCashOpen(w(15)), 'an unreadable length counts as the open time alone');
  for (const h of [3, 5, 8, 22]) assert.equal(usCashOpenDuring(w(h), H), false, `overnight ${h}:00 UTC`);
});

test('P141b. session_sweep and vwap_reclaim on a stock at 1h run their own rule from the candle that holds the open; outside the session they answer market closed; a crypto coin is untouched', () => {
  const candles = (lastOpen: number) => Array.from({ length: 60 }, (_, i) => { const t = lastOpen - (59 - i) * H; return { time: t, open: 100, high: 101, low: 99, close: 100, volume: 10 }; });
  for (const def of [SESSION_SWEEP, VWAP_RECLAIM]) {
    const g = withMarketGate(def), ctx = (coin: string) => ({ coin, tf: '1h', tfMs: H });
    assert.notEqual(g.detect(candles(utc(2026, 12, 21, 14)), ctx('aapl')).params.marketClosed, true, `${def.id}: the 14:00 UTC candle (winter) is not closed`);
    assert.notEqual(g.detect(candles(utc(2026, 6, 22, 13)), ctx('aapl')).params.marketClosed, true, `${def.id}: the 13:00 UTC candle (summer) is not closed`);
    assert.equal(g.detect(candles(utc(2026, 12, 21, 13)), ctx('aapl')).params.marketClosed, true, `${def.id}: 13:00 UTC (winter) is before the open`);
    assert.equal(g.detect(candles(utc(2026, 12, 22, 3)), ctx('aapl')).params.marketClosed, true, `${def.id}: overnight`); assert.equal(g.detect(candles(utc(2026, 12, 26, 15)), ctx('aapl')).params.marketClosed, true, `${def.id}: a Saturday`);
    assert.notEqual(g.detect(candles(utc(2026, 12, 22, 3)), ctx('btc')).params.marketClosed, true, `${def.id}: a crypto coin is never gated`);
  }
});

test('P143. the ops gate: only a 403 is "not an admin"; everything else that is not a 200 says the check did not finish', () => {
  const src = read('app/(main)/ops/_gate.tsx'); const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  assert.match(src, /useState<'checking' \| 'ok' \| 'denied' \| 'secondFactor' \| 'failed'>\('checking'\)/);
  assert.match(code, /if \(!res \|\| res\.status !== 403\) \{ setState\('failed'\); return; \}/, 'a 401, a 5xx or no answer is a failed check, never a denial');
  assert.match(code, /const body = res && res\.status === 403 \? await res\.json\(\)/, 'only a 403 body is read for the second-factor code'); assert.ok(code.includes("setState(body?.code === 'MFA_REQUIRED' ? 'secondFactor' : 'denied');"), 'the pinned line for the 403 is unchanged (opsSecondFactor2803)');
  const thrown = /catch \{\s*if \(alive\) setState\('failed'\);\s*return;\s*\}/.test(code); assert.ok(thrown, 'a request that threw or timed out ends on the failed screen, not on "denied"');
  assert.equal([...code.matchAll(/'denied'(?!\s*\|)/g)].length, 2, 'denied is set in one place only (the 403 branch) and read by one screen'); assert.equal(/setState\('denied'\)/.test(code), false, 'a direct denial (a throw or a missing answer) is back');
  assert.match(code, /if \(state === 'failed'\) \{[\s\S]*?OPS_LAYOUT_CHECK_FAILED_TITLE[\s\S]*?OPS_LAYOUT_CHECK_FAILED_TEXT[\s\S]*?setRecheck\(n => n \+ 1\)[\s\S]*?OPS_LAYOUT_CHECK_TRY_AGAIN[\s\S]*?signOutAndSwitch[\s\S]*?OPS_LAYOUT_SIGN_OUT_SWITCH/, 'the screen: title, text, Try again re-runs the check, Sign out & switch account');
  const ops = JSON.parse(read('lib/labelDefaults.ops.en.json')) as Record<string, string>; assert.equal(ops.OPS_LAYOUT_CHECK_FAILED_TITLE, 'Could not check your access'); assert.equal(ops.OPS_LAYOUT_CHECK_FAILED_TEXT, 'The check did not finish, so nothing is known about this account yet. Try again.'); assert.equal(ops.OPS_LAYOUT_CHECK_TRY_AGAIN, 'Try again');
  assert.match(src, /setRecheck/, 'the recheck state exists'); assert.ok(/\[[^\]]*recheck[^\]]*\]/.test(src), 'the check effect depends on the recheck counter, so Try again runs it again');
});

test('P144. both pagers are ordered by a unique key before they are paged', () => {
  const lo = read('app/api/ops/label-overrides/route.ts'); const i = lo.indexOf(".order('key')"), r = lo.indexOf('.range(', i); assert.ok(i > 0 && r > i, 'label-overrides: .order(\'key\') comes before .range()');
  const ac = read('app/api/ops/accuracy/route.ts'); const ids = [...ac.matchAll(/\.order\('id', \{ ascending: false \}\)/g)].map((m) => m.index!); assert.equal(ids.length, 2, 'accuracy: both pagers carry the id tiebreak');
  for (const at of ids) { const before = ac.slice(Math.max(0, at - 260), at); assert.match(before, /\.order\('(fired_at|signal_time)'/, 'the id comes after the time order'); assert.ok(ac.indexOf('.range(', at) > at, 'and before .range()'); }
});

test('P167. the settings rows are keyed by indicator and setting', () => {
  const src = read('components/StrategyPanel.tsx'); assert.match(src, /key=\{`\$\{boxEntry\.id\}:\$\{spec\.key\}`\}/, 'the ParamRow key carries the indicator id'); assert.equal(/key=\{spec\.key\}/.test(src), false, 'a row keyed by the setting alone is back');
});

test('P168. computeMacroRisk: the real-yield lines carry label keys with the numbers of the note; the English note and the level are unchanged', () => {
  const now = utc(2026, 12, 26, 12); const ry = (o: Partial<RealYield>): RealYield => ({ value: 2.78, changeBp: 12, asOf: now - 2 * 86_400_000, stale: false, signal: 'tightening', note: 'Real yields are rising: 10Y at 2.78% (+12 bp).', ...o });
  const run = (r: RealYield | null) => { const m = computeMacroRisk([], null, now, false, r); return { ...m, reasonParts: m.reasonParts ?? [] }; };
  const t = run(ry({})); const tp = t.reasonParts.find((p) => p && (p as { key: string }).key === 'CONFLUENCE_REASON_REAL_YIELD_TIGHT') as { key: string; vars: Record<string, string> } | undefined; assert.ok(tp, 'a tightening yield has its key'); assert.deepEqual(tp!.vars, { value: '2.78', change: '+12' }); assert.ok(t.reasons.includes('Real yields are rising: 10Y at 2.78% (+12 bp).'), 'the English note is unchanged'); assert.equal(t.level, 'caution');
  const neg = run(ry({ changeBp: -5 })).reasonParts.find((p) => p && (p as { key: string }).key === 'CONFLUENCE_REASON_REAL_YIELD_TIGHT') as { vars: Record<string, string> }; assert.equal(neg.vars.change, '-5', 'a negative change keeps its sign');
  const st = run(ry({ signal: 'unknown', stale: true, asOf: now - 5 * 86_400_000 - 3600_000, note: 'The 10Y real yield reading is 5 days old.' })).reasonParts.find((p) => p && (p as { key: string }).key === 'CONFLUENCE_REASON_REAL_YIELD_STALE') as { vars: Record<string, number> } | undefined; assert.ok(st, 'a stale reading has its key'); assert.deepEqual(st!.vars, { days: 5 });
  const un = run(ry({ signal: 'unknown', stale: true, asOf: null, value: null, changeBp: null, note: 'The 10Y real yield is not available.' })); assert.ok(un.reasonParts.some((p) => p && (p as { key: string }).key === 'CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE'), 'no reading has its key');
  for (const sig of ['easing', 'neutral'] as const) { const q = run(ry({ signal: sig })); assert.equal(q.reasons.length, 0, `${sig} adds no line`); assert.equal(q.reasonParts.length, 0); }
  for (const r of [t, st && run(ry({ signal: 'unknown', stale: true, asOf: now - 5 * 86_400_000 - 3600_000 })), un]) { assert.ok(r); assert.equal(r.reasons.length, r.reasonParts.length, 'reasons and reasonParts stay the same length'); assert.ok(r.reasonParts.every((p) => p !== null), 'no null part for a real-yield line'); }
  assert.equal(run(null).reasons.length, 0, 'no real-yield input: no line');
});

test('P169. the move badge: a failed, short, non-finite, thrown or zero-base read clears the move; the Binance fallback checks r.ok', () => {
  const src = read('components/HigherTfMoveBadge.tsx'); const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  assert.match(code, /const raw = r\.ok \? await r\.json\(\) as \(string \| number\)\[\]\[\] : \[\];\s*closes = Array\.isArray\(raw\) \? raw\.map\(k => \+k\[4\]\) : \[\];/, 'the Binance read checks r.ok and an array');
  assert.match(code, /if \(closes\.length < LOOKBACK_BARS \+ 1 \|\| !closes\.every\(Number\.isFinite\)\) \{ if \(!cancelled\) setChangePct\(null\); return; \}/, 'short or non-finite clears the move');
  assert.match(code, /if \(!cancelled\) setChangePct\(then > 0 \? \(\(now - then\) \/ then\) \* 100 : null\);/, 'a zero base clears the move'); assert.match(code, /catch \{ if \(!cancelled\) setChangePct\(null\);/, 'a thrown request clears the move');
  assert.equal(/if \(closes\.length < LOOKBACK_BARS \+ 1\) return;/.test(code), false, 'the early return that kept the old percentage is gone');
});

test('P185. the Telegram macro migration: 24 rows per project, the same placeholders and balanced tags as the English text, no empty value, upserts only', () => {
  const sql = read('supabase/migrations/20261226b_labels_telegram_macro_languages.sql'); const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.equal(/\b(drop|delete|truncate|alter)\b/i.test(sql.replace(/--[^\n]*/g, '')), false, 'no drop, delete, truncate or alter'); assert.equal([...sql.replace(/--[^\n]*/g, '').matchAll(/\bupdate\b/gi)].length, 2, 'update appears only in the two on-conflict upserts'); assert.equal([...sql.matchAll(/on conflict \(key, locale\) do update set value = excluded\.value/g)].length, 2); const KEYS = ['TG_MACRO_EVENT_SOON', 'TG_MACRO_ESTIMATE', 'TG_MACRO_PREV', 'TG_MACRO_HIGH_IMPACT']; const LOCALES = ['vi', 'pt-BR', 'tr', 'es', 'id', 'ar'];
  const ph = (s: string) => [...s.matchAll(/\{[a-zA-Z]+\}/g)].map((m) => m[0]).sort().join(','); const tags = (s: string) => [...s.matchAll(/<\/?(b|i)>/g)].map((m) => m[0]);
  for (const [table, re] of [['lhq_labels', /insert into lhq_labels \(key, locale, value\) values\n([\s\S]*?)\n\s*on conflict/], ['lhq_dev_labels', /insert into lhq_dev_labels \(key, locale, value\) values\n([\s\S]*?)\n\s*on conflict/]] as const) {
    const m = re.exec(sql); assert.ok(m, `${table}: the insert block`); const rows = [...m![1].matchAll(/\('([A-Z_]+)','([^']+)','((?:[^']|'')*)'\)/g)].map((x) => ({ key: x[1], locale: x[2], value: x[3].replace(/''/g, "'") })); assert.equal(rows.length, 24, `${table}: 24 rows`);
    for (const k of KEYS) for (const l of LOCALES) { const r = rows.find((x) => x.key === k && x.locale === l); assert.ok(r, `${table}: ${k} ${l} is missing`); assert.ok(r!.value.trim().length > 0, `${k} ${l}: empty`); assert.equal(ph(r!.value), ph(en[k]), `${k} ${l}: placeholders differ from English (${ph(en[k])})`); const tg = tags(r!.value), te = tags(en[k]); assert.deepEqual(tg, te, `${k} ${l}: the HTML tags differ from English`); }
    assert.equal(new Set(rows.map((r) => `${r.key}|${r.locale}`)).size, 24, `${table}: a duplicate row`);
  }
});
