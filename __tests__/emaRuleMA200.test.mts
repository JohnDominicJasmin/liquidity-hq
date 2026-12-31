/* QA (1 Jan): the EMA stack's signal rule after the one line set (#3781 commit 2): off 4h the rule reads the MA 200 (the line the page draws), 4h is unchanged.
 *   R1  the app's call on every cut-off of 1,000 real BTC candles equals the oracle of qa/fixtures/arenaRules1228.ts (re-anchored to the plain mean of 200 closes) on the real candles, off 4h; the plants prove an EMA 200 would differ
 *   R2  params: every Buy/Sell/Wait carries lineSet 2; off 4h a Buy/Sell has ma200 and ema200 with the SAME value (the mean of 200 closes), a 4h call has ma200 and NO ema200, a Wait has neither; no params.ema200 on 4h
 *   R3  no raw brace: every text of STRAT_EMASTACK_BUY/SELL (and the _4H ones), in every migration ever written for them, in English, ko, zh, ru (and ar), finds a finite number for each {placeholder} in the params of its own kind of call
 *   R4  the fire log label ends " lines 2" for the new rule and the AI read's strategy name table has the one name (source pins)
 * WHAT IT CANNOT PROVE: the page, the marks and the AI read themselves (their pictures and specs), texts after they are translated by a person. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { detectEmaStack } from '../lib/strategies/emaStack.ts';
import { buyCases, mirrored } from '../qa/fixtures/arenaRulesCases1228.ts';
import { emaStackSignals } from '../qa/fixtures/arenaRules1228.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const raw = JSON.parse(read('qa/fixtures/chart/btc-4h-real.json')) as Array<[number, number, number, number, number, number]>;
const candles = raw.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
const ctx = (tf: string) => ({ coin: 'btc', tf, tfMs: tf === '4h' ? 14_400_000 : 3_600_000 });
type P = Record<string, number | boolean>;

test('R1. off 4h the app calls exactly what an oracle with the plain-mean 200 calls; an EMA-200 oracle would not', () => {
  const asSig = (c: typeof candles) => emaStackSignals(c.map((x) => ({ ...x }))).filter((s) => s.i === c.length - 1);
  let agree = 0, calls = 0; const appCalls: string[] = []; const oracleCalls: string[] = [];
  for (let k = 600; k < candles.length; k += 3) {
    const cs = candles.slice(0, k + 1); const r = detectEmaStack(cs, ctx('1h')); const o = asSig(cs);
    const app = r.verdict === 'wait' ? '' : `${k}:${r.verdict}`; const ora = o.length ? `${k}:${o[o.length - 1].dir > 0 ? 'buy' : 'sell'}` : '';
    if (app) appCalls.push(app); if (ora) oracleCalls.push(ora); if (app === ora) agree++; if (app) calls++;
  }
  assert.ok(calls >= 3, `CONTROL: the real candles give only ${calls} calls off 4h, the cell proves little`);
  assert.deepEqual(appCalls, oracleCalls, 'the app and the plain-mean oracle disagree on a call');
  assert.ok(agree > 100, 'CONTROL: too few cut-offs compared');
});

test('R2. params: lineSet 2 everywhere; ma200 and ema200 equal off 4h on a call, no ema200 on 4h, neither on a wait', () => {
  const samples: Array<{ what: string; p: P; v: string; tf: string }> = [];
  for (const b of buyCases().filter((c) => c.rule === 'ema_stack')) for (const c of [b, mirrored(b)]) { const r = detectEmaStack(c.candles.map((x) => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume ?? 1000 })), ctx('1h')); samples.push({ what: c.id, p: r.params as P, v: r.verdict, tf: '1h' }); }
  const seen = new Set<string>();
  for (let k = 600; k < candles.length; k++) { const r = detectEmaStack(candles.slice(0, k + 1), ctx('4h')); const key = r.verdict; if (!seen.has(key)) { seen.add(key); samples.push({ what: `btc 4h ${k}`, p: r.params as P, v: r.verdict, tf: '4h' }); } }
  assert.ok(samples.some((s) => s.tf === '1h' && s.v === 'buy') && samples.some((s) => s.tf === '1h' && s.v === 'sell') && samples.some((s) => s.tf === '1h' && s.v === 'wait') && samples.some((s) => s.tf === '4h' && s.v !== 'wait'), 'CONTROL: the samples miss a kind of result');
  for (const s of samples) {
    assert.equal(s.p.lineSet, 2, `${s.what}: lineSet`);
    if (s.v === 'wait') { assert.ok(!('ema200' in s.p) && !('ma200' in s.p), `${s.what}: a wait carries a 200 value`); continue; }
    assert.ok(Number.isFinite(Number(s.p.ma200)), `${s.what}: no ma200`);
    if (s.tf === '4h') assert.ok(!('ema200' in s.p), `${s.what}: a 4h call carries ema200`); else assert.equal(s.p.ema200, s.p.ma200, `${s.what}: ema200 is not the same number as ma200`);
  }
});

test('R3. no text of the EMA stack leaves a raw {placeholder}: every row ever written finds its number in the params', () => {
  const dir = new URL('supabase/migrations/', root);
  const ROW = /\('([A-Za-z0-9_]+)','([a-z]{2}(?:-[A-Z]{2})?)',(E?)'((?:[^']|'')*)'\)/g;
  const keys = ['STRAT_EMASTACK_BUY', 'STRAT_EMASTACK_SELL', 'STRAT_EMASTACK_BUY_4H', 'STRAT_EMASTACK_SELL_4H'];
  const texts: Array<{ key: string; loc: string; text: string; file: string }> = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) for (const m of readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n').matchAll(ROW)) if (keys.includes(m[1])) texts.push({ key: m[1], loc: m[2], text: m[4].replace(/''/g, "'"), file: f });
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; for (const k of keys) if (en[k]) texts.push({ key: k, loc: 'en', text: en[k], file: 'labelDefaults.en.json' });
  assert.ok(texts.length >= 20 && texts.some((t) => /\{ema200\}/.test(t.text)), `CONTROL: only ${texts.length} texts found, or none of the old ones that name {ema200}`);
  const b = buyCases().find((c) => c.rule === 'ema_stack' && c.expect)!; const to = (c: typeof b) => c.candles.map((x) => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume ?? 1000 }));
  const off4h = detectEmaStack(to(b), ctx('1h')).params as P; assert.equal(detectEmaStack(to(b), ctx('1h')).verdict, 'buy', 'CONTROL: the sample is a Buy');
  let p4h: P | null = null; for (let k = 600; k < candles.length && !p4h; k++) { const r = detectEmaStack(candles.slice(0, k + 1), ctx('4h')); if (r.verdict !== 'wait') p4h = r.params as P; } assert.ok(p4h, 'CONTROL: no 4h call');
  const bad: string[] = [];
  for (const t of texts) { const params = t.key.endsWith('_4H') ? p4h! : off4h; for (const m of t.text.matchAll(/\{(\w+)\}/g)) if (!Number.isFinite(Number(params[m[1]]))) bad.push(`${t.file} ${t.key}/${t.loc}: {${m[1]}} has no number`); }
  assert.deepEqual(bad, [], 'a text would show a raw placeholder');
});

test('R4. the fire log label carries " lines 2"; the AI read names the one strategy name', () => {
  const route = read('app/api/strategies/track/route.ts'); const labels = route.split('\n').filter((l) => /label: `\$\{def\.id\} \$\{r\.verdict\}/.test(l)); assert.ok(labels.length >= 2, 'CONTROL: the label lines were not found');
  for (const l of labels) assert.ok(l.includes("r.params.lineSet != null ? ` lines ${r.params.lineSet}` : ''"), 'a fire log label has no lines part');
  const chat = read('lib/chatPrompt.ts'); assert.ok(chat.includes('EMA 9/20/50/100 + MA 200'), 'the AI read does not name the EMA stack by the new name'); assert.ok(!/EMA 20\/50\/100\/200 stack|EMA 9\/20\/100 \+ MA 200/.test(chat), 'the AI read still names an old EMA stack name');
});
