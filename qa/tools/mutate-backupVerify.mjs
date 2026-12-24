/* Mutation check for __tests__/backupVerify3534.test.mts (and the route file). A suite green on its first run is unproven: each check in lib/backupVerify.ts is turned off and the suite must go red on the named test.
 * Run:  MUTATE_ROOT=<a worktree> node qa/tools/mutate-backupVerify.mjs   Each mutation is reverted with git. */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = process.env.MUTATE_ROOT ?? process.cwd();
const SET = process.env.MUTATE_SET ?? 'lib';   /* lib = lib/backupVerify.ts, route = app/api/backup/route.ts */
const REL = SET === 'route' ? 'app/api/backup/route.ts' : 'lib/backupVerify.ts';
const F = `${ROOT}/${REL}`;
const TESTS = (process.env.MUTATE_TESTS ?? (SET === 'route' ? '__tests__/backupVerifyRoute3534.test.mts' : '__tests__/backupVerify3534.test.mts')).split(',');

const ROUTE_M = [
  ['R1 the secret is not checked', 'if (!checkCronAuth(req)) {', 'if (false) {', ['A1']],
  ['R2 a bad mode is accepted', "if (mode !== 'count' && mode !== 'export' && mode !== 'verify') {", 'if (false) {', ['A2']],
  ['R3 an unset bucket is not noticed', "if (!bucket) return fail('bucket_not_set', 500);", '', ['B1']],
  ['R4 the list is asked oldest-first', "order: 'desc' } });", "order: 'asc' } });", ['B3']],
  ['R5 any name counts as a backup', '/^backup-.*\\.json$/.test(f.name)', 'true', ['B2']],
  ['R6 an empty bucket is not noticed', "if (!newest) return fail('no_file', 500);", '', ['B2']],
  ['R7 a missing blob is not noticed', 'if (dlErr || !blob) return', 'if (dlErr) return', ['B6']],
  ['R8 a failed check answers 200', 'status: result.ok ? 200 : 500 });\n  // The rows', 'status: 200 });\n  // The rows', ['B5']],
  ['R9 a list error is not noticed', "if (listErr) return fail('bucket_unreadable', 502);", '', ['B6']],
  ['R10 a file that is not JSON is accepted', "catch { return fail('not_json', 500); }", 'catch { dump = null; }', ['B6']],
  ['R11 restore runs on a failed file', 'if (!restore || !result.ok) return', 'if (!restore) return', ['C2']],
  ['R12 the arrays are released before the restore check', '{ keep: restore }', '{ keep: false }', ['C1']],
  ['R13 the bucket name is in the error answer', "NextResponse.json({ mode: 'verify', ok: false, reason, checkedAt }, { status })", "NextResponse.json({ mode: 'verify', ok: false, reason, checkedAt, bucket }, { status })", ['B6']],
  ['R14 a failed restore answers 200', '{ status: restored.ok ? 200 : 500 }', '{ status: 200 }', ['C1']],
];

const LIB_M = [
  // (M16 below is run on its own with MUTATE_ONLY=M16)
  ['M1 exactly 36 hours counts as too old', 'if (ageHours > MAX_DUMP_AGE_HOURS)', 'if (ageHours >= MAX_DUMP_AGE_HOURS)', ['V2']],
  ['M2 a future takenAt passes', 'takenMs > nowMs + 5 * 60_000', 'false', ['V2']],
  ['M3 no manifest no longer fails closed', 'if (manifest === null) return { ok: false, reason: \'no_manifest\', ...base };', '', ['V5']],
  ['M4 a count mismatch is not checked', "else if (m !== n) code = 'COUNT_MISMATCH';", '', ['V5']],
  ['M5 repeated keys are not checked', 'else if (new Set((rows as Record<string, unknown>[]).map(r => rowKey(r, orderBy))).size !== n) code = \'DUPLICATE_KEYS\';', '', ['V6']],
  ['M6 the key is the first column only', 'return JSON.stringify(cols.map(c => row[c]));', 'return JSON.stringify([row[cols[0]]]);', ['V6']],
  ['M7 a row that is not an object is accepted', 'if (!rows.every(isObject)) code = \'BAD_ROW\';', 'if (false) code = \'BAD_ROW\';', ['V4']],
  ['M8 the tables are not released', 'if (!opts.keep) bag[table] = undefined;', '', ['V8']],
  ['M9 a table with no count in the manifest is accepted', "else if (m === null) code = 'NO_MANIFEST_COUNT';", '', ['V5']],
  ['M10 a fractional count is a count', ' && Number.isInteger(manifest[table])', '', ['V5']],
  ['M11 a database code outside the list is passed on', "(RESTORE_CODES as readonly string[]).includes(ans.code) && ans.code !== 'OK' ? (ans.code as RestoreCode) : 'INSERT_FAILED'", '(ans.code as RestoreCode)', ['R2']],
  ['M12 the time budget is ignored', 'if (clock() - started > budgetMs)', 'if (false)', ['R3']],
  ['M13 a row count that differs from the sent rows is OK', "ans.rows === rows.length ? 'OK' : 'ROWS_MISMATCH'", "'OK'", ['R2']],
  ['M14 a table sent to the database is not released', 'bag[table] = undefined; // released before the next table goes out', '', ['R3']],
  ['M15 too_old and no_manifest swap places', "if (ageHours > MAX_DUMP_AGE_HOURS) return { ok: false, reason: 'too_old', ...base };\n  if (manifest === null) return { ok: false, reason: 'no_manifest', ...base };", "if (manifest === null) return { ok: false, reason: 'no_manifest', ...base };\n  if (ageHours > MAX_DUMP_AGE_HOURS) return { ok: false, reason: 'too_old', ...base };", ['V9']],
  ['M16 the answer echoes the file\'s date', "const takenAt = new Date(takenMs).toISOString();", "const takenAt = String(dump.takenAt);", ['V7']],
];

const M = SET === 'route' ? ROUTE_M : LIB_M;
const revert = () => execFileSync('git', ['-C', ROOT, 'checkout', '--', REL], { windowsHide: true });
let all = true;
for (const [name, from, to, expect] of M.filter((m) => !process.env.MUTATE_ONLY || m[0].startsWith(process.env.MUTATE_ONLY + " "))) {
  const raw = readFileSync(F, 'utf8'); const crlf = raw.includes('\r\n'); const src = raw.replace(/\r\n/g, '\n');
  if (!src.includes(from)) { console.log(`SKIP    ${name} - anchor not found`); all = false; continue; }
  const mutated = src.replace(from, () => to);
  writeFileSync(F, crlf ? mutated.replace(/\n/g, '\r\n') : mutated);
  let out = '', code = 0;
  try { out = execFileSync('node', ['--import', './qa/alias-register.mjs', '--test', ...TESTS], { cwd: ROOT, encoding: 'utf8', windowsHide: true, timeout: 120_000 }); }
  catch (e) { out = (e.stdout ?? '') + (e.stderr ?? ''); code = e.status ?? 1; }
  revert();
  const failed = [...out.matchAll(/^✖ (.+?) \(/gm)].map((m) => m[1]);
  const caught = expect.filter((p) => failed.some((f) => f.startsWith(p)));
  const ok = code !== 0 && caught.length === expect.length;
  if (!ok) all = false;
  console.log(`${ok ? 'CAUGHT' : 'MISSED'}  ${name}\n        want ${expect.join(', ')} | red: ${failed.length ? [...new Set(failed.map((f) => f.split(/[ .]/)[0]))].join(', ') : '(none - stayed GREEN)'}`);
}
console.log(all ? '\nAll mutations caught.' : '\nA MUTATION SURVIVED.');
