/* QA: PR #3130 after Dev's commit 8bc901975 (PM decision on path 10: the token unlock tool is not listed until a real unlock-schedule source exists).
 *   T1 the Research tools component lists exactly three tools (strategy, pine, smc) and no unlock card, testid, state, runner or endpoint call.
 *   T2 the three tools call their own endpoints and the prose tools send the page language; nothing else is called.
 *   T3 the subtitle says three tools in the English defaults and in all five languages of the held migration (prod and dev blocks), and never names the unlock tool.
 *   T4 what stays: the token-unlock route still refuses with 503 UNAVAILABLE before any AI call (so a stray caller costs nothing), and its labels stay for the day a source exists.
 * WHAT THIS CANNOT PROVE: the page on screen (a picture is the proof of that), or any AI answer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const COMP = read('components/ResearchAiTools.tsx');
const code = COMP.replace(/\/\*[\s\S]*?\*\//g, '');

test('T1. the component lists exactly three tool cards and has no unlock card, testid, state, runner or ticker list', () => {
  const ids = [...code.matchAll(/data-testid="(research-[a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['research-ai-tools', 'research-tool-strategy', 'research-tool-pine', 'research-tool-smc'], 'the cards changed: ' + ids.join(', '));
  assert.ok(!/research-tool-unlock/.test(COMP), 'the unlock card testid is back');
  assert.ok(!/unlock/i.test(code.replace(/onUnlock|LockedFeatureCard|UPGRADE_GATE_UNLOCK/g, '')), 'the component still mentions unlock outside the upgrade-gate card: ' + (code.match(/.{30}unlock.{30}/gi) ?? [])[0]);
  assert.ok(!/token-unlock|tokenUnlock|TOKEN_UNLOCK|RESEARCH_TOOLS_UL_/i.test(code), 'a token-unlock endpoint, state or label is referenced');
});

test('T2. the three tools call their own endpoints and nothing else; the prose tools send the page language', () => {
  const calls = [...code.matchAll(/'(\/api\/[a-z-]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(calls)].sort(), ['/api/pine-script', '/api/smc-snapshot', '/api/strategy-research'], 'endpoints called: ' + calls.join(', '));
  assert.ok(/'\/api\/strategy-research', \{ description: srPrompt, locale \}/.test(code), 'strategy research does not send the locale');
  assert.ok(/'\/api\/smc-snapshot', \{ asset: smcAsset, tf: smcTf, locale \}/.test(code), 'the SMC read does not send the locale');
});

test('T3. the subtitle says three tools: English defaults, and all five languages in BOTH blocks of the held migration; it does not name the unlock tool', () => {
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.ok(/^Three tools/.test(en.RESEARCH_TOOLS_SUBTITLE) && !/unlock|four|4 tools/i.test(en.RESEARCH_TOOLS_SUBTITLE), en.RESEARCH_TOOLS_SUBTITLE);
  const m = read('supabase/migrations/20261211w_labels_research_ai_tools.sql');
  assert.ok(m.includes('NOT YET APPLIED'), 'the migration must stay marked held until PM applies it');
  for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('RESEARCH_TOOLS_SUBTITLE','${loc}',`).length - 1, 2, `${loc}: one row in the prod block and one in the dev block`);
  const rows = m.split('\n').filter((l) => l.startsWith("('RESEARCH_TOOLS_SUBTITLE'"));
  assert.equal(rows.length, 10);
  for (const r of rows) assert.ok(!/unlock|解锁|언락|언록|разблок|فتح/i.test(r), 'a subtitle row names the unlock tool: ' + r.slice(0, 80));
  assert.ok(/Three|三个|세 가지|Три|ثلاث/.test(rows.find((r) => r.includes("'en'")) ?? '') && rows.filter((r) => /三个|세 가지|Три|ثلاث/.test(r)).length === 8, 'every language must say three');
});

test('T4. the token-unlock route stays and refuses 503 UNAVAILABLE before any AI call; its labels stay for the day a source exists', () => {
  const r = read('app/api/token-unlock/route.ts');
  const unavailable = r.indexOf("code: 'UNAVAILABLE'"); const aiCall = r.indexOf('xaiFetch(');
  assert.ok(unavailable > 0 && aiCall > unavailable, 'the route must refuse before it calls the AI');
  assert.ok(/Token unlock data is not available yet\.[^\n]*status: 503/.test(r.replace(/\n/g, ' ')) || r.includes("'Token unlock data is not available yet.'"), 'the refusal text changed');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.ok(en.BACKTEST_TOOL_UNLOCK_LABEL && en.BACKTEST_UL_TITLE, 'the unlock labels were deleted');
});
