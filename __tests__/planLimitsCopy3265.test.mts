/* QA: PR #3265 (path 18: plan limits, the copy against the server's own numbers).
 *   L1 planCopyVars (REAL): the numbers the PR states (Free 5/3/5/3/2, Pro 30/10/50/10/4, trial tools 8, Pro tools 25, 50 price alerts, 3 timeframes, 10 coins) and the coin lists, and they equal the code that enforces them
 *   L2 the nine new sentences, filled with the real planCopyVars in English: no placeholder is left, and each states the figures the PR says it states
 *   L3 wiring: FAQ and Help hand planCopyVars to their answers, the Arena lock line takes it, the Alerts page reads the caps from lib/alertCaps and no typed BTC/ETH/SOL list is left on the Arena or the Alerts seeding
 *   L4 labels: nine keys in both defaults files, registered; the placeholders of every sentence are keys planCopyVars provides
 *   L5 the held migration 20261214zw: 9 keys x en/ko/zh/ru/ar in PROD and DEV, English equals the defaults, the same placeholders in every language
 * WHAT THIS CANNOT PROVE: the pages in a browser, and that the server really enforces what the sentences say (#3266 is the server side). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { AI_LIMITS } from '../lib/limits.ts';
import { ACTIVE_ALERT_CAP } from '../lib/ownRowLimits.ts';
import { ALERT_COIN_CAP, ALERT_TF_CAP } from '../lib/alertCaps.ts';
import { FREE_SIGNAL_COINS, SIGNED_OUT_SIGNAL_COINS } from '../lib/signalCoinGate.ts';
import { planCopyVars } from '../lib/planCopyVars.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
const KEYS = ['FAQ_Q_FREE_TRIAL_A2', 'HELP_Q_TRIAL_A2', 'FAQ_Q_FREE_VS_PRO_A3', 'HELP_Q_AI_LIMIT_A2', 'FAQ_Q_ALERT_TF_CAP_A2', 'HELP_Q_SET_ALERTS_A2', 'ALERTS_SQUEEZE_TITLE2', 'ALERTS_AUTHGATE_DESC2', 'ARENA_SIGNED_OUT_LOCK_LINE2'];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k) => String(v[k] ?? `{${k}}`));
const holders = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join(',');

test('L1. planCopyVars states the numbers the PR says, read from the code that enforces them', () => {
  const v = planCopyVars('en');
  assert.deepEqual([v.fq, v.fd, v.fc, v.fs, v.fb], [5, 3, 5, 3, 2], 'Free limits'); assert.deepEqual([v.pq, v.pd, v.pc, v.ps, v.pb], [30, 10, 50, 10, 4], 'Pro limits');
  assert.equal(v.tt, 8); assert.equal(v.trialTools, 8); assert.equal(v.pt, 25); assert.equal(v.alerts, 50); assert.equal(v.tfCap, 3); assert.equal(v.coinCap, 10);
  /* the same numbers, from the code */
  const F = AI_LIMITS.free, T = AI_LIMITS.trial, P = AI_LIMITS.pro;
  assert.deepEqual([F.quick, F.deep, F.chat, F.search, F.briefing], [v.fq, v.fd, v.fc, v.fs, v.fb]); assert.deepEqual([P.quick, P.deep, P.chat, P.search, P.briefing], [v.pq, v.pd, v.pc, v.ps, v.pb]);
  assert.equal(T.toolPool, v.tt); assert.equal(P.toolPool, v.pt); assert.equal(ACTIVE_ALERT_CAP, v.alerts); assert.equal(ALERT_TF_CAP, 3); assert.equal(ALERT_COIN_CAP, 10);
  assert.deepEqual([T.quick, T.deep, T.chat, T.briefing], [F.quick, F.deep, F.chat, F.briefing], 'the sentence says the trial has the same daily limits as Free: the code must agree');
  assert.equal(v.coins, 'BTC, ETH, and SOL'); assert.equal(v.signedOut, 'BTC'); assert.deepEqual([...FREE_SIGNAL_COINS], ['btc', 'eth', 'sol']); assert.deepEqual([...SIGNED_OUT_SIGNAL_COINS], ['btc']);
  for (const loc of ['ko', 'zh', 'ru', 'ar', 'vi', 'xx-invalid']) { const w = planCopyVars(loc); assert.ok(/BTC/.test(String(w.coins)) && /ETH/.test(String(w.coins)) && /SOL/.test(String(w.coins)), `${loc}: the coin list lost a coin`); assert.equal(w.signedOut, 'BTC'); assert.equal(w.fq, 5); }
  for (const x of Object.values(v)) assert.ok(x !== undefined && x !== null && !Number.isNaN(x as number), 'an undefined or NaN placeholder value');
});

test('L2. the new sentences, filled in English, leave no placeholder and state the figures they claim', () => {
  const v = planCopyVars('en'), out: Record<string, string> = {}; for (const k of KEYS) { out[k] = fill(EN[k], v); assert.ok(!/\{\w+\}/.test(out[k]), `${k}: a placeholder is left: ${out[k].slice(0, 120)}`); }
  assert.match(out.FAQ_Q_FREE_TRIAL_A2, /14 days of Pro/); assert.match(out.FAQ_Q_FREE_TRIAL_A2, /8 runs a day/); assert.match(out.FAQ_Q_FREE_TRIAL_A2, /cover BTC, ETH, and SOL; Pro covers every coin/); assert.match(out.FAQ_Q_FREE_TRIAL_A2, /one trial per person/); assert.match(out.FAQ_Q_FREE_TRIAL_A2, /disposable email/);
  assert.match(out.HELP_Q_TRIAL_A2, /up to 50 active price alerts/); assert.match(out.HELP_Q_TRIAL_A2, /8 runs a day/); assert.match(out.HELP_Q_TRIAL_A2, /one trial per person/);
  assert.match(out.HELP_Q_AI_LIMIT_A2, /Free: 5 Quick reads, 3 Deep reads, 5 chat messages, 3 live searches and 2 briefings a day/); assert.match(out.HELP_Q_AI_LIMIT_A2, /plus 8 AI tool runs/); assert.match(out.HELP_Q_AI_LIMIT_A2, /Pro: 30 Quick, 10 Deep, 50 chat messages, 10 live searches, 4 briefings and 25 AI tool runs a day/);
  assert.match(out.FAQ_Q_FREE_VS_PRO_A3, /signals on BTC, ETH, and SOL/); assert.match(out.FAQ_Q_FREE_VS_PRO_A3, /5 Quick and 3 Deep AI reads, 5 chat messages, 3 live searches and 2 briefings a day/); assert.match(out.FAQ_Q_FREE_VS_PRO_A3, /up to 50 active price alerts/);
  assert.match(out.FAQ_Q_ALERT_TF_CAP_A2, /Up to 3 at a time, from 8 timeframes \(1 minute to 1 day\), and up to 10 coins/); assert.match(out.HELP_Q_SET_ALERTS_A2, /up to 3 timeframes and 10 coins/);
  assert.match(out.ARENA_SIGNED_OUT_LOCK_LINE2, /signals cover BTC only\. Sign up free for BTC, ETH, and SOL/);
  assert.match(EN.ALERTS_SQUEEZE_TITLE2, /at your level \(70 by default\)/); assert.ok(!/>=/.test(EN.ALERTS_SQUEEZE_TITLE2), 'the squeeze title is a fixed threshold again');
  assert.match(EN.ALERTS_AUTHGATE_DESC2, /part of Pro/); assert.match(EN.ALERTS_AUTHGATE_DESC2, /14-day free trial includes them/);
  const tfs = /export const EMA_SIGNAL_TFS = \[([^\]]*)\]/.exec(read('lib/ribbonCandles.ts')); assert.equal(tfs![1].split(',').length, 8, 'the sentence says "from 8 timeframes"'); assert.equal(/'1m'/.test(tfs![1]) && /'1d'/.test(tfs![1]), true);
});

test('L3. wiring: the answers get planCopyVars, the Arena line takes it, the Alerts page reads the caps from lib, no typed coin list is left', () => {
  for (const [p, ks] of [['app/(main)/faq/page.tsx', ['FAQ_Q_FREE_VS_PRO_A3', 'FAQ_Q_FREE_TRIAL_A2', 'FAQ_Q_ALERT_TF_CAP_A2']], ['app/(main)/help/page.tsx', ['HELP_Q_TRIAL_A2', 'HELP_Q_SET_ALERTS_A2', 'HELP_Q_AI_LIMIT_A2']]] as const) {
    const s = strip(read(p)); assert.ok(/const planVars = planCopyVars\(locale\);/.test(s), `${p}: no planVars`); assert.ok(/\{t\(item\.aKey, planVars\)\}/.test(s), `${p}: the answers do not take the plan variables`);
    for (const k of ks) assert.ok(s.includes(`'${k}'`), `${p} no longer opens ${k}`);
  }
  const ema = strip(read('components/EMASignal.tsx')); assert.ok(/t\('ARENA_SIGNED_OUT_LOCK_LINE2', planCopyVars\(locale\)\)/.test(ema));
  const alerts = strip(read('app/(main)/alerts/page.tsx')); assert.ok(/import \{ ALERT_COIN_CAP, ALERT_TF_CAP \} from '@\/lib\/alertCaps';/.test(alerts), 'the Alerts page does not read the caps from lib/alertCaps'); assert.ok(!/const ALERT_COIN_CAP\s*=|const ALERT_TF_CAP\s*=/.test(alerts), 'a second definition of the caps is back on the page');
  /* RE-ANCHORED for #3581 (Q2/Q8): the default mutes are written by the server. The rule is unchanged: the free coins come from FREE_SIGNAL_COINS, no BTC/ETH/SOL list is typed anywhere, and the page no longer filters the coins itself, it asks the server. */
  const defaults = strip(read('lib/alertDefaults.ts')); assert.ok(/!\(FREE_SIGNAL_COINS as readonly string\[\]\)\.includes\(c\)/.test(defaults), 'the default mutes (lib/alertDefaults.ts) do not use FREE_SIGNAL_COINS');
  assert.ok(/seedDefaults:\s*true/.test(alerts), 'the Alerts page does not ask the server to write the default mutes'); assert.ok(!/FREE_SIGNAL_COINS/.test(alerts), 'the Alerts page filters the free coins itself again');
  for (const [n, s] of [['the Alerts page', alerts], ['lib/alertDefaults.ts', defaults]] as const) assert.ok(!/\['btc', 'eth', 'sol'\]/.test(s), `a typed BTC/ETH/SOL list is back in ${n}`);
  const arena = strip(read('app/(main)/arena/page.tsx')); assert.ok(/!\(FREE_SIGNAL_COINS as readonly string\[\]\)\.includes\(selectedCoin\)/.test(arena), 'the Arena layers lock does not use FREE_SIGNAL_COINS'); assert.ok(!/\['btc', 'eth', 'sol'\]\.includes/.test(arena), 'a typed BTC/ETH/SOL list is back on the Arena');
  assert.ok(/title: t\('ALERTS_SQUEEZE_TITLE2'\)/.test(alerts.replace(/\s+/g, ' ')) || /t\('ALERTS_SQUEEZE_TITLE2'\)/.test(alerts), 'the squeeze title is not the new label'); assert.ok(/t\('ALERTS_AUTHGATE_DESC2'\)/.test(alerts));
});

test('L4. the labels: nine new keys in both defaults files and registered; every placeholder is one planCopyVars provides', () => {
  const reg = strip(read('lib/labelKeys.ts')); const provided = new Set(Object.keys(planCopyVars('en')));
  for (const k of KEYS) { assert.ok(EN[k], `${k} missing`); assert.equal(REST[k], EN[k], `${k} differs between en and rest`); assert.ok(reg.includes(`'${k}'`), `${k} not registered`); for (const h of EN[k].match(/\{(\w+)\}/g) ?? []) assert.ok(provided.has(h.slice(1, -1)), `${k}: {${h.slice(1, -1)}} is not a variable planCopyVars provides`); }
  /* ALERTS_SQUEEZE_TITLE2 and ALERTS_AUTHGATE_DESC2 are read without variables */
  assert.equal(holders(EN.ALERTS_SQUEEZE_TITLE2), ''); assert.equal(holders(EN.ALERTS_AUTHGATE_DESC2), '');
});

test('L5. the held migration 20261214zw: nine keys x five locales in PROD and DEV, English equals the defaults, the same placeholders in every language', () => {
  const f = readdirSync(new URL('supabase/migrations/', root)).find((x) => /^20261214zw_labels_plan_limits_copy\.sql$/.test(x)); assert.ok(f, 'CONTROL: the migration is missing');
  const sql = read(`supabase/migrations/${f}`); assert.ok(/NOT YET APPLIED TO ANY DATABASE/.test(sql), 'the header must say it is held');
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV'); assert.ok(p >= 0 && d > p);
  const parse = (b: string) => { const m = new Map<string, Map<string, string>>(); for (const r of b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})',(E?)'((?:[^']|'')*)'\)/g)) { if (!m.has(r[1])) m.set(r[1], new Map()); const k = m.get(r[1])!; assert.equal(k.has(r[2]), false, `${r[1]}/${r[2]} twice`); k.set(r[2], r[4].replace(/''/g, "'")); } return m; };
  /* RE-ANCHORED for #3415 (2026-12-19): this migration is held, and a LATER held migration (20261219b, hidden-pages wording) rewrites some of its keys. The default is then the LATER migration's English; this one's stays as the history it is. */
  const laterEnglish = (key: string): string[] | undefined => { let out: string[] | undefined; for (const g of readdirSync(new URL('supabase/migrations/', root)).filter((x) => x > f!).sort()) { const t = read(`supabase/migrations/${g}`); const m = [...t.matchAll(new RegExp(`\\('${key}','en',E?'((?:[^']|'')*)'\\)`, 'g'))]; if (m.length) out = m.map((x) => x[1].replace(/''/g, "'")); } return out; };
  const prod = parse(sql.slice(p, d)), dev = parse(sql.slice(d)); const migKeys = [...prod.keys()].sort();
  assert.equal(migKeys.length, 9, `the migration carries ${migKeys.length} keys (the PR body says 11 but names 9): ${migKeys.join(', ')}`);
  for (const k of KEYS) assert.ok(migKeys.includes(k), `${k} has no rows in the migration`);
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
    assert.deepEqual([...b.keys()].sort(), migKeys, `${name}: keys differ from PROD`);
    for (const k of migKeys) { const loc = b.get(k)!; assert.deepEqual([...loc.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name} ${k}: locales`); if (EN[k]) { const later = laterEnglish(k); if (later === undefined) assert.equal(loc.get('en'), EN[k], `${name} ${k}: stored English differs from the default`); else for (const e of later) assert.equal(e, EN[k], `${name} ${k}: a LATER migration rewrites this key (PROD and DEV rows) and its English differs from the default`); } const want = holders(loc.get('en')!); for (const [l, v] of loc) { assert.ok(v.trim().length > 0, `${k}/${l} empty`); assert.equal(holders(v), want, `${name} ${k}/${l}: placeholders ${want} -> ${holders(v)}`); } }
  }
  for (const [k, loc] of prod) for (const [l, v] of loc) assert.equal(dev.get(k)?.get(l), v, `${k}/${l} differs between PROD and DEV`);
});
