import type { BackupTable } from './backupTables.ts';

/* THE CHECK OF A BACKUP FILE, as a pure function (#1413, mode=verify of /api/backup).
 *
 * A backup nobody has checked is not a backup. This reads a parsed dump and says, per table and for the file as a whole, whether it is fresh, complete and sound. It answers with table names
 * (from the BACKUP_TABLES list, never from the file), integers and FIXED CODES, and nothing else: no row, no key, no value and no error text from the file or from the database can reach the answer,
 * so the answer is safe to show to a scheduler and to a log. It fails closed: anything it cannot prove is a failure.
 *
 * WHAT IT PROVES: the file is JSON of the expected shape; it was taken less than MAX_DUMP_AGE_HOURS ago (the job runs once a day); every table of the list is present as an array; each table's row count
 * equals the count the export wrote into the file's own manifest (`counts`); no primary-key tuple repeats; every row is an object.
 * WHAT IT DOES NOT PROVE: that the rows fit the live column types (the temporary-table restore of the next step does), and that the file matches the database today (the export already refused a short read). */

/** A dump older than this is a backup job that stopped, whatever its rows say. */
export const MAX_DUMP_AGE_HOURS = 36;

export type VerifyTableCode = 'OK' | 'TABLE_MISSING' | 'NOT_AN_ARRAY' | 'BAD_ROW' | 'NO_MANIFEST_COUNT' | 'COUNT_MISMATCH' | 'DUPLICATE_KEYS';
export type VerifyReason = 'not_a_dump' | 'bad_taken_at' | 'too_old' | 'no_manifest' | 'table_problem' | null;

export interface VerifyTable { table: string; rows: number; manifest: number | null; ok: boolean; code: VerifyTableCode }
export interface VerifyResult {
  ok: boolean;
  reason: VerifyReason;
  takenAt: string | null;
  ageHours: number | null;
  maxAgeHours: number;
  tables: VerifyTable[];
  totalRows: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The identity of a row under a composite key (the same shape the export uses for its own uniqueness check). */
function rowKey(row: Record<string, unknown>, cols: readonly string[]): string {
  return JSON.stringify(cols.map(c => row[c]));
}

/** Verifies a parsed dump. `tables` is the list the dump must contain. The dump's per-table arrays are released as they are checked, to keep the memory of a large file low, unless `keep` is set (the restore check that follows needs them). */
export function verifyDump(dump: unknown, tables: readonly BackupTable[], nowMs: number, opts: { keep?: boolean } = {}): VerifyResult {
  const fail = (reason: VerifyReason, extra: Partial<VerifyResult> = {}): VerifyResult =>
    ({ ok: false, reason, takenAt: null, ageHours: null, maxAgeHours: MAX_DUMP_AGE_HOURS, tables: [], totalRows: 0, ...extra });

  if (!isObject(dump) || !isObject(dump.tables)) return fail('not_a_dump');
  const takenMs = typeof dump.takenAt === 'string' ? Date.parse(dump.takenAt) : NaN;
  // A date that does not parse, or one in the future, cannot show the file is fresh.
  if (!Number.isFinite(takenMs) || takenMs > nowMs + 5 * 60_000) return fail('bad_taken_at');
  const takenAt = new Date(takenMs).toISOString();
  const ageHours = Math.max(0, Math.floor((nowMs - takenMs) / 3_600_000));

  const manifest = isObject(dump.counts) ? dump.counts : null;
  const bag = dump.tables as Record<string, unknown>;
  const out: VerifyTable[] = [];
  let totalRows = 0;

  for (const { table, orderBy } of tables) {
    const rows = bag[table];
    const m = manifest && typeof manifest[table] === 'number' && Number.isInteger(manifest[table]) ? (manifest[table] as number) : null;
    if (rows === undefined) { out.push({ table, rows: 0, manifest: m, ok: false, code: 'TABLE_MISSING' }); continue; }
    if (!Array.isArray(rows)) { out.push({ table, rows: 0, manifest: m, ok: false, code: 'NOT_AN_ARRAY' }); bag[table] = undefined; continue; }
    const n = rows.length;
    totalRows += n;
    let code: VerifyTableCode = 'OK';
    if (!rows.every(isObject)) code = 'BAD_ROW';
    else if (m === null) code = 'NO_MANIFEST_COUNT';
    else if (m !== n) code = 'COUNT_MISMATCH';
    else if (new Set((rows as Record<string, unknown>[]).map(r => rowKey(r, orderBy))).size !== n) code = 'DUPLICATE_KEYS';
    out.push({ table, rows: n, manifest: m, ok: code === 'OK', code });
    if (!opts.keep) bag[table] = undefined; // released: the next table is checked with this one already collectable
  }

  const base = { takenAt, ageHours, maxAgeHours: MAX_DUMP_AGE_HOURS, tables: out, totalRows };
  if (ageHours > MAX_DUMP_AGE_HOURS) return { ok: false, reason: 'too_old', ...base };
  if (manifest === null) return { ok: false, reason: 'no_manifest', ...base };
  if (out.some(t => !t.ok)) return { ok: false, reason: 'table_problem', ...base };
  return { ok: true, reason: null, ...base };
}

/* ── MODE B: THE ROWS ARE WRITTEN BACK, INTO TEMPORARY COPIES (the database function lhq_backup_verify_table, supabase/migrations/20261223c) ──────────────────────────────────────────────────────────────────
 * One call per table, in order, so only one table's rows are on the wire at a time. The function never touches a live table (see its header); this side only passes a table of the fixed list and its rows, and turns the
 * answer into table name, integer and a FIXED CODE: any code the database sends that is not in RESTORE_CODES becomes INSERT_FAILED, so nothing the database says can reach the answer. */

export const RESTORE_CODES = ['OK', 'TABLE_NOT_ALLOWED', 'NOT_AN_ARRAY', 'EXTRA_KEYS', 'NOT_NULL', 'DUPLICATE_KEY', 'CHECK_FAILED', 'BAD_VALUE', 'OUT_OF_RANGE', 'INSERT_FAILED', 'ROWS_MISMATCH', 'RPC_FAILED', 'NOT_CHECKED'] as const;
export type RestoreCode = typeof RESTORE_CODES[number];
export interface RestoreTable { table: string; rows: number; ok: boolean; code: RestoreCode }
export interface RestoreResult { ok: boolean; tables: RestoreTable[] }

/** The most the whole restore check may take: Render closes a request after about 30 seconds. */
export const RESTORE_BUDGET_MS = 25_000;

export async function restoreCheck(
  dump: unknown,
  tables: readonly BackupTable[],
  call: (table: string, rows: unknown[]) => Promise<unknown>,
  budgetMs: number = RESTORE_BUDGET_MS,
  clock: () => number = Date.now,
): Promise<RestoreResult> {
  const bag = (isObject(dump) && isObject(dump.tables) ? dump.tables : {}) as Record<string, unknown>;
  const started = clock();
  const out: RestoreTable[] = [];
  for (const { table } of tables) {
    const rows = bag[table];
    if (!Array.isArray(rows)) { out.push({ table, rows: 0, ok: false, code: 'NOT_AN_ARRAY' }); continue; }
    if (clock() - started > budgetMs) { out.push({ table, rows: rows.length, ok: false, code: 'NOT_CHECKED' }); bag[table] = undefined; continue; }
    let code: RestoreCode = 'RPC_FAILED';
    try {
      const ans = await call(table, rows);
      if (isObject(ans) && ans.ok === true) code = ans.rows === rows.length ? 'OK' : 'ROWS_MISMATCH';
      else if (isObject(ans) && typeof ans.code === 'string') code = (RESTORE_CODES as readonly string[]).includes(ans.code) && ans.code !== 'OK' ? (ans.code as RestoreCode) : 'INSERT_FAILED';
    } catch { code = 'RPC_FAILED'; }
    out.push({ table, rows: rows.length, ok: code === 'OK', code });
    bag[table] = undefined; // released before the next table goes out
  }
  return { ok: out.every(t => t.ok), tables: out };
}
