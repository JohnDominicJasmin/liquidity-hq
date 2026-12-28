/* QA, #3707 (#1185): "Only long BTC/ETH" checks the DIRECTION too. The real functions are cut out of components/TradeJournal.tsx (ruleSessionName, ruleAlso, ruleViolated, conditionViolated and the RULE_PRESETS list) and run, with the types stripped.
 *   R1 the quick-add rule as the form stores it now (with `also`): BTC Short and SOL Long break it, BTC Long and ETH Long do not, ETH Short breaks it
 *   R2 the same rule as it was stored BEFORE (no `also`, recognised by name, field and value): the same answers
 *   R3 a custom rule is untouched: the quick-add's name with other coins, or the same coins under another name, gets no second condition; a rule switched off is never broken
 *   R4 a second condition stored on the rule is the one that counts (not the preset's)
 *   R5 the summary of the rule names both conditions, separated by "; " (read from the source of ruleSummary) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const SRC = readFileSync(new URL('../components/TradeJournal.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (s: string) => string }).stripTypeScriptTypes;
const upTo = (from: string, to: string, label: string) => { const a = SRC.indexOf(from); assert.ok(a >= 0, `CONTROL: ${label} was not found`); const b = SRC.indexOf(to, a); assert.ok(b > a, `CONTROL: the end of ${label} was not found`); return SRC.slice(a, b); };
const sessionPart = upTo('const RULE_SESSION_OF_LIVE', 'type RuleFields', 'the live-session table');
const fnPart = upTo('function ruleAlso(', '/* Human-readable rule summary', 'the rule functions');
const presets = upTo('const RULE_PRESETS', '];\n', 'the rule presets') + '];\n';
const types = 'type RuleFields = { coin: string; direction: string; setup_type: string; leverage: number; session: string };\ntype RuleCondition = { field: string; operator: string; value: string };\n';
const code = strip(`${types}${sessionPart}${presets}${fnPart}`.replace(/const RULE_PRESETS: [^=]*=/, 'const RULE_PRESETS =')) + '\nreturn { ruleViolated, RULE_PRESETS };';
const load = new Function(`${code}`)() as { ruleViolated: (r: Record<string, unknown>, f: Record<string, unknown>) => boolean; RULE_PRESETS: Array<Record<string, unknown>> };
const quick = load.RULE_PRESETS.find((p) => p.name === 'Only long BTC/ETH')!; assert.ok(quick, 'CONTROL: the quick-add rule is in the presets');
const F = (coin: string, direction: string) => ({ coin, direction, setup_type: 'Other', leverage: 1, session: '' });
const ANSWERS: Array<[string, string, boolean]> = [['btc', 'LONG', false], ['eth', 'LONG', false], ['btc', 'SHORT', true], ['eth', 'SHORT', true], ['sol', 'LONG', true], ['sol', 'SHORT', true]];

test('R1. the quick-add rule as stored now: the direction is checked', () => {
  assert.deepEqual(quick.also, { field: 'direction', operator: 'is', value: 'LONG' }, 'the preset carries its second condition');
  for (const [coin, dir, broken] of ANSWERS) assert.equal(load.ruleViolated({ id: 'x', ...quick }, F(coin, dir)), broken, `${coin} ${dir}`);
});
test('R2. the same rule stored before this change (no `also`) gives the same answers', () => {
  const old = { id: 'x', name: quick.name, field: quick.field, operator: quick.operator, value: quick.value, enabled: true };
  assert.ok(!('also' in old));
  for (const [coin, dir, broken] of ANSWERS) assert.equal(load.ruleViolated(old, F(coin, dir)), broken, `old shape: ${coin} ${dir}`);
});
test('R3. a custom rule is untouched, a rule switched off is never broken', () => {
  const custom1 = { id: 'c1', name: 'Only long BTC/ETH', field: 'coin', operator: 'is', value: 'btc,eth,sol', enabled: true };   // the quick-add name, other coins
  const custom2 = { id: 'c2', name: 'My coins', field: 'coin', operator: 'is', value: 'btc,eth', enabled: true };                // the quick-add coins, other name
  for (const r of [custom1, custom2]) { assert.equal(load.ruleViolated(r, F('btc', 'SHORT')), false, `${r.name} ${r.value}: BTC SHORT is allowed, nothing was added to it`); assert.equal(load.ruleViolated(r, F('doge', 'LONG')), true, `${r.name}: DOGE is outside it`); }
  assert.equal(load.ruleViolated({ id: 'x', ...quick, enabled: false }, F('btc', 'SHORT')), false, 'a rule switched off is never broken');
});
test('R4. a second condition stored on the rule is the one that counts', () => {
  const r = { id: 'x', name: 'Mine', field: 'coin', operator: 'is', value: 'btc', enabled: true, also: { field: 'direction', operator: 'is', value: 'SHORT' } };
  assert.equal(load.ruleViolated(r, F('btc', 'SHORT')), false); assert.equal(load.ruleViolated(r, F('btc', 'LONG')), true);
});
test('R5. the summary names both conditions, separated by "; "', () => {
  assert.match(SRC, /return also \? `\$\{conditionLabel\(r, t\)\}; \$\{conditionLabel\(also, t\)\}` : conditionLabel\(r, t\);/, 'the summary of a rule with a second condition');
});
