/* QA (1 Jan 2027): the EMA stack's signal rule. MOVED for #3793 (row 364): the strategy reads the ribbon's rule, the same on every timeframe (4h included); the MA 200 is drawn and does not decide.
 *   R1  the app's call on every third cut-off of 1,000 real BTC candles equals the rule written from its words (a close above the EMA 9 and the EMA 20, the EMA 9 higher than two candles before, and the EMA 9 or the close at least 0.3 ATR above the EMA 20; the mirror for a Sell), on 1h and on 4h
 *   R2  params: every Buy/Sell/Wait carries lineSet 3; a call carries ema9, ema20, ema50, ema100, ma200 and a stop, no ema200; targetR 3 only on 4h; a Wait has neither a stop nor a line value
 *   R3  no raw brace: the LATEST row of STRAT_EMASTACK_BUY and STRAT_EMASTACK_SELL (the text the page shows) in every language, and the English default, finds a finite number for each {placeholder} in the params of a call
 *   R4  the fire log label ends " lines 3" (the line set the params carry) and the AI read's strategy name table has the one name (source pins)
 * WHAT IT CANNOT PROVE: the page, the marks and the AI read themselves (their pictures and specs), texts after they are translated by a person. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { detectEmaStack } from '../lib/strategies/emaStack.ts';
import { ema, atrAt } from '../qa/fixtures/arenaRules1228.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const raw = JSON.parse(read('qa/fixtures/chart/btc-4h-real.json')) as Array<[number, number, number, number, number, number]>;
const candles = raw.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
const ctx = (tf: string) => ({ coin: 'btc', tf, tfMs: tf === '4h' ? 14_400_000 : 3_600_000 });
type P = Record<string, number | boolean>;

/** the rule from its words, on the last candle of `cs` */
function ruleCall(cs: typeof candles): 'buy' | 'sell' | '' {
  const cl = cs.map((x) => x.close), e9 = ema(cl, 9), e20 = ema(cl, 20), k = cs.length - 1, a = atrAt(cs, k);
  for (const d of [1, -1] as const) {
    if (d * cl[k] > d * e9[k] && d * cl[k] > d * e20[k] && d * (e9[k] - e9[k - 2]) > 0 && (d * (e9[k] - e20[k]) >= 0.3 * a || d * (cl[k] - e20[k]) >= 0.3 * a)) return d === 1 ? 'buy' : 'sell';
  }
  return '';
}

test('R1. on 1h and on 4h the app calls exactly what the rule written from its words calls', () => {
  for (const tf of ['1h', '4h']) {
    let calls = 0, cutoffs = 0; const appCalls: string[] = []; const ruleCalls: string[] = [];
    for (let k = 100; k < candles.length; k += 3) {
      const cs = candles.slice(0, k + 1); const r = detectEmaStack(cs, ctx(tf)); const o = ruleCall(cs);
      const app = r.verdict === 'wait' ? '' : `${k}:${r.verdict}`; const ora = o ? `${k}:${o}` : '';
      if (app) { appCalls.push(app); calls++; } if (ora) ruleCalls.push(ora); cutoffs++;
    }
    assert.ok(calls >= 30 && cutoffs > 250, `CONTROL (${tf}): the real candles give only ${calls} calls over ${cutoffs} cut-offs, the cell proves little`);
    assert.deepEqual(appCalls, ruleCalls, `${tf}: the app and the rule disagree on a call`);
  }
});

test('R2. params: lineSet 3 everywhere; a call carries the five line values and a stop and no ema200; targetR 3 only on 4h; a wait has no stop and no line value', () => {
  const samples: Array<{ what: string; p: P; v: string; tf: string }> = [];
  for (const tf of ['1h', '4h']) { const seen = new Set<string>(); for (let k = 250; k < candles.length; k++) {   /* from candle 250 on, every line incl. the MA 200 has a value */ const r = detectEmaStack(candles.slice(0, k + 1), ctx(tf)); if (!seen.has(r.verdict)) { seen.add(r.verdict); samples.push({ what: `btc ${tf} ${k}`, p: r.params as P, v: r.verdict, tf }); } } }
  for (const tf of ['1h', '4h']) for (const v of ['buy', 'sell', 'wait']) assert.ok(samples.some((s) => s.tf === tf && s.v === v), `CONTROL: no ${v} sample on ${tf}`);
  for (const s of samples) {
    assert.equal(s.p.lineSet, 3, `${s.what}: lineSet`);
    if (s.v === 'wait') { for (const k of ['ema9', 'ema20', 'ema50', 'ema100', 'ma200', 'ema200', 'stop', 'inv', 'targetR']) assert.ok(!(k in s.p), `${s.what}: a wait carries ${k}`); continue; }
    for (const k of ['ema9', 'ema20', 'ema50', 'ema100', 'ma200', 'stop', 'inv']) assert.ok(Number.isFinite(Number(s.p[k])), `${s.what}: no ${k}`);
    assert.ok(!('ema200' in s.p), `${s.what}: a call carries ema200`);
    if (s.tf === '4h') assert.equal(s.p.targetR, 3, `${s.what}: the 4h target is 3 times the stop distance`); else assert.ok(!('targetR' in s.p), `${s.what}: a 1h call carries targetR`);
  }
});

test('R3. no text of the EMA stack leaves a raw {placeholder}: the latest row of each key and language finds its number in the params', () => {
  const dir = new URL('supabase/migrations/', root);
  const ROW = /\('([A-Za-z0-9_]+)','([a-z]{2}(?:-[A-Z]{2})?)',(E?)'((?:[^']|'')*)'\)/g;
  const keys = ['STRAT_EMASTACK_BUY', 'STRAT_EMASTACK_SELL'];
  const latest = new Map<string, { key: string; loc: string; text: string; file: string }>();   /* files in name order: the last one to write a key and language is the row the page shows */
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) for (const m of readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n').matchAll(ROW)) if (keys.includes(m[1])) latest.set(`${m[1]}/${m[2]}`, { key: m[1], loc: m[2], text: m[4].replace(/''/g, "'"), file: f });
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const texts = [...latest.values()]; for (const k of keys) if (en[k]) texts.push({ key: k, loc: 'en-default', text: en[k], file: 'labelDefaults.en.json' });
  assert.ok(texts.length >= 10 && texts.some((t) => /\{\w+\}/.test(t.text)), `CONTROL: only ${texts.length} texts found, or none with a placeholder`);
  let call: P | null = null; for (let k = 250; k < candles.length && !call; k++) { const r = detectEmaStack(candles.slice(0, k + 1), ctx('1h')); if (r.verdict !== 'wait') call = r.params as P; } assert.ok(call, 'CONTROL: no call');
  const bad: string[] = [];
  for (const t of texts) for (const m of t.text.matchAll(/\{(\w+)\}/g)) if (!Number.isFinite(Number(call![m[1]]))) bad.push(`${t.file} ${t.key}/${t.loc}: {${m[1]}} has no number`);
  assert.deepEqual(bad, [], 'a text would show a raw placeholder');
});

test('R4. the fire log label carries " lines 3"; the AI read names the one strategy name', () => {
  const route = read('app/api/strategies/track/route.ts'); const labels = route.split('\n').filter((l) => /label: `\$\{def\.id\} \$\{r\.verdict\}/.test(l)); assert.ok(labels.length >= 2, 'CONTROL: the label lines were not found');
  for (const l of labels) assert.ok(l.includes("r.params.lineSet != null ? ` lines ${r.params.lineSet}` : ''"), 'a fire log label has no lines part');
  const chat = read('lib/chatPrompt.ts'); assert.ok(chat.includes('EMA 9/20/50/100 + MA 200'), 'the AI read does not name the EMA stack by the new name'); assert.ok(!/EMA 20\/50\/100\/200 stack|EMA 9\/20\/100 \+ MA 200/.test(chat), 'the AI read still names an old EMA stack name');
});
