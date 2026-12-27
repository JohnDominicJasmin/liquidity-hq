/* QA, #3671 row 243: the settings route takes strategy_chips only as null or { added: string[], replaced: string[] } (a malformed one is a 400), the database caps it too, and the page reads it back through readStrategyChips.
 *   S1  the validation block OF THE ROUTE'S OWN SOURCE is run on each payload (the route needs a session and a database, so the block between its markers is cut out of app/api/settings/route.ts and executed): null and the two lists pass; everything else is a 400 "Invalid strategy_chips"
 *   S2  the column is allowed in the route (ALLOWED), granted in the migration for both projects, nullable jsonb, capped as an object of at most 2,000 characters in both blocks, and the defaults/reader know it
 *   S3  the migration is additive and not yet applied (the order note names "before the deploy")
 * WHAT THIS CANNOT PROVE: that the real route answers 400 on the runner or that the migration runs: the first is the browser/API cell after the release, the second is the apply on dev then prod. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const route = read('app/api/settings/route.ts');
const start = route.indexOf("if ('strategy_chips' in payload) {"); assert.ok(start > 0, 'the strategy_chips check is not in the route any more');
let depth = 0, end = -1; for (let i = route.indexOf('{', start); i < route.length; i++) { if (route[i] === '{') depth++; else if (route[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } } }
const block = route.slice(start, end);
/* the block as a function of `payload`; NextResponse is a stand-in that returns { body, status } */
/* the route file is TypeScript: the block is transpiled with the compiler first (the same way mtfAlignmentNoDash2576 runs a component) */
const js = ts.transpileModule(`function check(payload: Record<string, unknown>, NextResponse: unknown) {\n${block}\nreturn undefined;\n}\nmodule.exports = check;`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} as unknown }; new Function('module', 'exports', js)(mod, mod.exports);
const check = mod.exports as (p: Record<string, unknown>, r: { json: (b: unknown, o: { status: number }) => { body: unknown; status: number } }) => { body: unknown; status: number } | undefined;
const NR = { json: (body: unknown, o: { status: number }) => ({ body, status: o.status }) };
const run = (v: unknown) => check({ strategy_chips: v }, NR);

test('S1. the route\'s own check: null and { added, replaced } pass; everything else is a 400 "Invalid strategy_chips"', () => {
  for (const ok of [null, { added: [], replaced: [] }, { added: ['bollinger'], replaced: [] }, { added: ['bollinger'], replaced: ['macd'] }, { added: Array.from({ length: 20 }, (_, i) => `c${i}`), replaced: [] }, { added: ['x'.repeat(40)], replaced: [] }])
    assert.equal(run(ok), undefined, `should pass: ${JSON.stringify(ok).slice(0, 80)}`);
  for (const bad of [[], ['a'], 'x', 1, true, {}, { added: [] }, { replaced: [] }, { added: 'a', replaced: [] }, { added: [1], replaced: [] }, { added: ['a'], replaced: [null] }, { added: [{}], replaced: [] }, { added: [], replaced: [], extra: 1 }, { added: Array.from({ length: 21 }, (_, i) => `c${i}`), replaced: [] }, { added: ['x'.repeat(41)], replaced: [] }, { added: [], replaced: Array.from({ length: 21 }, () => 'a') }, undefined]) {
    const r = run(bad); assert.ok(r, `should be refused: ${JSON.stringify(bad)?.slice(0, 80)}`); assert.equal(r!.status, 400); assert.deepEqual(r!.body, { error: 'Invalid strategy_chips' });
  }
  assert.equal(check({ arena_strategy: 'x' }, NR), undefined, 'a payload without the key is not checked');
});

test('S2. the column: allowed in the route, granted for both projects, nullable jsonb, capped (an object, 2,000 characters) in both blocks; the reader and the defaults know it', () => {
  const allowed = /const ALLOWED = \[([\s\S]*?)\];/.exec(route)?.[1] ?? ''; assert.ok(allowed.includes("'strategy_chips'"), 'strategy_chips is not in ALLOWED');
  const sql = read('supabase/migrations/20261228a_user_settings_strategy_chips.sql'); const prod = sql.slice(0, sql.indexOf('-- ── dev')), dev = sql.slice(sql.indexOf('-- ── dev')).split('\n').map((l) => l.replace(/^--\s?/, '')).join('\n');
  for (const [name, block, table] of [['prod', prod, 'lhq_user_settings'], ['dev', dev, 'lhq_dev_user_settings']] as const) {
    assert.match(block, new RegExp(`alter table ${table} add column if not exists strategy_chips jsonb;`), `${name}: the column`);
    assert.match(block, new RegExp(`add constraint ${table}_strategy_chips_len check \\(strategy_chips is null or \\(jsonb_typeof\\(strategy_chips\\) = 'object' and length\\(strategy_chips::text\\) <= 2000\\)\\)`), `${name}: the cap`);
    assert.match(block, new RegExp(`grant insert \\(strategy_chips\\), update \\(strategy_chips\\) on public\\.${table} to authenticated;`), `${name}: the grant`);
  }
  const settings = read('lib/settings.ts'); assert.match(settings, /strategy_chips:\s+\{ added: string\[\]; replaced: string\[\] \} \| null;/); assert.match(settings, /strategy_chips:\s+null,/, 'the default is null'); assert.match(settings, /strategy_chips: readStrategyChips\(row\.strategy_chips\)/, 'a row is read through the defensive reader');
});

test('S3. the migration is additive, writes nothing, and says it goes in BEFORE the deploy', () => {
  const sql = read('supabase/migrations/20261228a_user_settings_strategy_chips.sql');
  assert.match(sql, /ADDITIVE; nothing is written by applying it/); assert.match(sql, /APPLY BEFORE the deploy/); assert.ok(!/\b(drop|delete|truncate)\b/i.test(sql.replace(/^--.*$/gm, '')), 'no destructive statement');
  assert.ok(!/\binsert\s+into\b|\bupdate\s+lhq_/i.test(sql.replace(/^--.*$/gm, '')), 'no data written');
});
