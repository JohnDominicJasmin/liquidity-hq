/* QA: PR #3533, the backup restore test also fails on a dump older than 36 hours. The REAL scripts/restore-test/run.mjs is run as a child process on dump files written here (no database: it stops before the load or at the load).
 *   A1  a dump with no `takenAt`, or an unreadable one, fails with NO_TAKEN_AT and exit 1; CONTROL: a dump with a fresh `takenAt` gets PAST that check (it stops later, at the load, when no database is there)
 *   A2  the age rule, read from the source: 36 hours, strictly older fails, the failure sets the exit code, the synthetic dump is exempt, the age is whole hours, never negative
 *   A3  what the script may print: the set of console.log lines is exactly the known allowlist, and the new age line carries only two integers
 *   A4  the field it reads is the one the backup route writes (`takenAt`), as an ISO time
 *   A5  the table counts in the script, the workflow header and the runbook are the real count (BACKUP_TABLES), and no stale "sixteen" is left
 * WHAT THIS CANNOT PROVE: DUMP_TOO_OLD on a real run (there is no Postgres here: the real job has never run), or the 36-hour edge end to end. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BACKUP_TABLES } from '../lib/backupTables.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SCRIPT = fileURLToPath(new URL('../scripts/restore-test/run.mjs', import.meta.url));
const base = (t: string) => String(t).replace(/^lhq_(dev_)?/, '');
const tables = () => Object.fromEntries(BACKUP_TABLES.map((b) => [b.table, [] as unknown[]]));
const dir = mkdtempSync(path.join(tmpdir(), 'dump-age-'));
const runDump = (dump: unknown) => {
  const f = path.join(dir, `d${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(f, JSON.stringify(dump));
  const r = spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, '--file', f], { encoding: 'utf8', cwd: fileURLToPath(new URL('..', import.meta.url)) });
  assert.ifError(r.error);
  return { out: `${r.stdout}${r.stderr}`, code: r.status };
};
test.after(() => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* temp */ } });

test('A1. no takenAt (or an unreadable one) fails with NO_TAKEN_AT; a fresh one gets past it', () => {
  for (const [name, dump] of [['absent', { tables: tables() }], ['garbage', { takenAt: 'yesterday-ish', tables: tables() }], ['null', { takenAt: null, tables: tables() }]] as const) {
    const r = runDump(dump);
    assert.match(r.out, /RESTORE_TEST_FAILED NO_TAKEN_AT/, `${name}: ${r.out.slice(0, 200)}`);
    assert.equal(r.code, 1, name);
  }
  const ok = runDump({ takenAt: new Date().toISOString(), tables: tables() });
  assert.doesNotMatch(ok.out, /NO_TAKEN_AT|DUMP_SHAPE|DUMP_NOT_JSON|UNKNOWN_TABLE|TABLE_MISSING/, `a good dump was rejected before the load: ${ok.out.slice(0, 200)}`);
});

test('A2. the age rule: 36 hours, strictly older fails and fails the run, synthetic exempt, whole hours, never negative', () => {
  const s = read('scripts/restore-test/run.mjs');
  assert.match(s, /const MAX_DUMP_AGE_HOURS = 36;/);
  assert.match(s, /if \(ageHours > MAX_DUMP_AGE_HOURS\) \{ console\.log\('DUMP_TOO_OLD'\); failed = true; \}/, 'the too-old branch must print DUMP_TOO_OLD and set failed');
  assert.match(s, /ageHours = Math\.max\(0, Math\.floor\(\(Date\.now\(\) - t\) \/ 3_600_000\)\);/);
  assert.match(s, /if \(!SYNTHETIC\) \{\s*const t = Date\.parse\(String\(dump\.takenAt\)\);\s*if \(!Number\.isFinite\(t\)\) die\('NO_TAKEN_AT'\);/);
  assert.match(s, /if \(!SYNTHETIC\) \{\s*reportTotals\(ageHours,/, 'the age check must run for a real dump only');
  assert.match(s, /process\.exit\(failed \? 1 : 0\);/);
  assert.match(s, /takenAt: '2026-11-13T00:00:00\.000Z'/, 'the synthetic dump carries its fixed old date (exempt on purpose)');
});

test('A3. what the script may print is a closed list; the age line is two integers', () => {
  const s = read('scripts/restore-test/run.mjs');
  const logs: string[] = [];
  for (let at = s.indexOf('console.log('); at >= 0; at = s.indexOf('console.log(', at + 1)) { let depth = 0, end = at + 11; for (; end < s.length; end += 1) { if (s[end] === '(') depth += 1; else if (s[end] === ')') { depth -= 1; if (depth === 0) break; } } logs.push(s.slice(at + 12, end).trim()); }
  assert.deepEqual(logs.sort(), [
    "'DUMP_TOO_OLD'",
    "'LEAKY_CONTROL SENTINEL-EMAIL-labels-0@example.invalid'",
    "'RESTORE_TEST_FAILED ' + code",
    "failed ? 'RESTORE_TEST FAIL' : 'RESTORE_TEST PASS'",
    '`${table}: expected ${expected} restored ${restored} ${expected !== restored ? \'COUNT_MISMATCH\' : uniqueOk ? \'OK\' : \'DUPLICATE_KEYS\'}`',
    '`dump: age ${ageHours} hours, ${totalRows} rows in all tables`',
  ].sort(), 'a new console.log appeared: it must be an allowlisted channel');
  assert.match(s, /function reportTotals\(ageHours, totalRows\) \{\s*if \(!Number\.isInteger\(ageHours\) \|\| !Number\.isInteger\(totalRows\)\) die\('BAD_REPORT'\);/);
});

test('A4. the field read is the one the backup route writes, as an ISO time', () => {
  const route = read('app/api/backup/route.ts');
  assert.match(route, /JSON\.stringify\(\{ takenAt: startedAt,(?: counts,)? tables: dump \}\)/);   /* with or without the manifest (#3534): the field read here is takenAt either way */
  assert.match(route, /startedAt = new Date\(\)\.toISOString\(\)|const startedAt = new Date\(\)\.toISOString\(\)|startedAt\s*=\s*new Date\(\)\.toISOString\(\)/, 'startedAt is no longer an ISO time');
});

test('A5. the table counts the files state are the real count and no stale sixteen is left', () => {
  const n = BACKUP_TABLES.length;
  assert.equal(n, 19, 'the backed-up table list changed: the three files that state the count must follow');
  assert.equal(new Set(BACKUP_TABLES.map((b) => base(b.table))).size, n);
  assert.match(read('scripts/restore-test/run.mjs'), /for each of the 19 backed-up tables/);
  assert.match(read('.github/workflows/backup-restore-test.yml'), /five of the nineteen tables/);
  const doc = read('docs/INFRASTRUCTURE.md');
  assert.match(doc, /exports the 19 tables that cannot be recreated/); assert.match(doc, /with \*\*19 entries\*\*/); assert.match(doc, /all 19 `tables` entries/);
  for (const [f, text] of [['script', read('scripts/restore-test/run.mjs')], ['workflow', read('.github/workflows/backup-restore-test.yml')]] as const) assert.doesNotMatch(text, /sixteen|\b16 backed-up|of the 16 tables/i, `${f} still says sixteen`);
});
