import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { BACKUP_TABLES, EXCLUDED_TABLES, unclassifiedTables } from '@/lib/backupTables';
import { verifyDump } from '@/lib/backupVerify';
import { backupCopyName, encryptBackup } from '@/lib/backupEnvelope';
import { uploadToB2 } from '@/lib/b2Upload';
import { reportHealth } from '@/lib/apiHealth';

export const dynamic = 'force-dynamic';

/* A nightly export of the data that cannot be recreated (#1413).
 *
 * ── WHY, AND WHY IT DID NOT NEED A PAID PLAN ───────────────────────────────
 *
 * Production has no backups. `CONTRIBUTING.md` says that if a destructive migration ships there
 * is no recovery path, and that is accurate today. `docs/OWNER-BLOCKERS.md` recorded backups as
 * deferred to a ~$25/month Supabase upgrade, which has been read ever since as "backups are
 * impossible until he pays". **The database is 32 MB.** A nightly dump of the irreplaceable
 * tables is a few megabytes and costs nothing. The deferral was about point-in-time recovery,
 * which is a different product from "a copy of the rows exists somewhere else".
 *
 * ── READ-ONLY, AND STRUCTURALLY SO ─────────────────────────────────────────
 *
 * This route issues SELECT only. No DDL, no delete, no upsert, nothing that writes to the shared
 * database. The only write it can perform is to the backup destination.
 *
 * ── THE 1000-ROW TRAP, which would have made this worse than useless ───────
 *
 * PostgREST caps a plain `.select()` at 1000 rows. A backup that silently returns the first 1000
 * of a 56,941-row table is not a partial backup - it is a file that LOOKS like a backup, restores
 * cleanly, and loses everything after row 1000. This project has already been bitten by that cap
 * producing truncated sums. So every read here is paginated with `.range()` and **each table's
 * count is checked against the number of rows actually fetched**; a mismatch fails the whole run
 * rather than writing a short file.
 *
 * ── MODES ──────────────────────────────────────────────────────────────────
 *
 *   ?mode=count   (default)  row counts only. Nothing is read into memory, nothing leaves the
 *                            database, nothing is written. This is the mode to run first and the
 *                            mode that answers "what would a backup contain".
 *   ?mode=export             builds the dump and writes it to the destination. The file carries a manifest (`counts`, rows per table) next to `tables`.
 *   ?mode=verify             READ ONLY. Reads the newest file of the bucket and checks it (lib/backupVerify.ts): fresh (under 36 hours), every table present, each count equal to the file's own
 *                            manifest, no primary key twice. Answers with table names, integers and fixed codes only; any failure is an error status, so a scheduler shows it red.
 *
 * Default is `count` on purpose: a route that exports customer data by default is one wrong curl
 * away from putting that data somewhere nobody intended.
 *
 * ── DESTINATION ────────────────────────────────────────────────────────────
 *
 * Supabase Storage, private bucket, named by BACKUP_BUCKET. If that variable is unset the export
 * returns its manifest and checksum WITHOUT writing anywhere, so the route is safe to deploy
 * before the destination exists.
 *
 * It is the same vendor as the database, and that limitation is stated rather than hidden: this
 * protects against OUR mistakes - a destructive migration, a bad delete, a dropped column - which
 * is the failure this project has actually been close to. It does NOT protect against losing the
 * Supabase account itself. A second vendor would, and the free plan's two-project cap is already
 * spent on dev and prod, so that needs either the owner's money or a different provider. Named
 * here so nobody reads this route as more protection than it is.
 */

/** PostgREST's page size. Kept below the 1000 cap so a page is never silently clipped. */
const PAGE = 900;

/* Chain one `.order()` per key column. A composite primary key ordered on its first column only
   is not deterministic - rows sharing that value can come back in any order between pages, which
   is the drift the ordering exists to stop. `labels` (key, locale) and `muted_alerts`
   (user_id, key) are both composite. */
type Orderable = { order: (c: string, o?: { ascending?: boolean }) => Orderable };
function ordered<T extends Orderable>(q: T, cols: readonly string[]): T {
  return cols.reduce((acc, c) => acc.order(c, { ascending: true }), q as Orderable) as T;
}

/** The identity of a row under a composite key, for the uniqueness assertion. */
function rowKey(row: unknown, cols: readonly string[]): string {
  const r = row as Record<string, unknown>;
  return JSON.stringify(cols.map(c => r[c]));
}

interface TableResult {
  table: string;
  rows: number;
  expected: number | null;
  ok: boolean;
  note?: string;
}

/** The second copy (see the call). 'off' when B2_KEY_ID, B2_APP_KEY, B2_BUCKET, BACKUP_PUBKEY or BACKUP_SIGNKEY is missing. Never throws. */
async function secondCopy(payload: Buffer, takenAt: string, sha256: string): Promise<{ state: 'off' } | { state: 'written'; bytes: number; fileId: string; sha256: string } | { state: 'failed'; reason: string }> {
  const keyId = process.env.B2_KEY_ID, appKey = process.env.B2_APP_KEY, bucket = process.env.B2_BUCKET, pub = process.env.BACKUP_PUBKEY, signKey = process.env.BACKUP_SIGNKEY;
  if (!keyId || !appKey || !bucket || !pub || !signKey) {
    reportHealth('backup-offsite', 'other', true, 'off: not configured');
    return { state: 'off' };
  }
  try {
    const res = await uploadToB2({ keyId, appKey, bucket, name: backupCopyName(takenAt), body: encryptBackup(payload, pub, signKey, takenAt) });
    if (!res.ok) { reportHealth('backup-offsite', 'other', false, `upload failed: ${res.reason}`); return { state: 'failed', reason: res.reason }; }
    reportHealth('backup-offsite', 'other', true, `written ${res.bytes} bytes, sha256 ${sha256}, file ${res.fileId.slice(0, 24)}`, res.bytes);
    return { state: 'written', bytes: res.bytes, fileId: res.fileId, sha256 };
  } catch (e) {
    const reason = e instanceof Error ? e.name : 'unknown';   // e.g. a malformed BACKUP_PUBKEY
    reportHealth('backup-offsite', 'other', false, `not written: ${reason}`);
    return { state: 'failed', reason };
  }
}

/** mode=verify: check the newest backup in the bucket. Read only. The answer holds table names, integers and fixed codes, never a row, a key, a bucket name or an error text. Any problem is an error status. */
async function verifyNewestBackup() {
  const checkedAt = new Date().toISOString();
  const fail = (reason: string, status: number) => NextResponse.json({ mode: 'verify', ok: false, reason, checkedAt }, { status });
  const bucket = process.env.BACKUP_BUCKET;
  if (!bucket) return fail('bucket_not_set', 500);
  const admin = getSupabaseAdmin();
  // Names are `backup-<UTC timestamp>.json`, so the first of a name-descending page is the newest.
  const { data: listed, error: listErr } = await admin.storage.from(bucket).list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } });
  if (listErr) return fail('bucket_unreadable', 502);
  const newest = (listed ?? []).filter(f => /^backup-.*\.json$/.test(f.name))[0];
  if (!newest) return fail('no_file', 500);
  const { data: blob, error: dlErr } = await admin.storage.from(bucket).download(newest.name);
  if (dlErr || !blob) return fail('download_failed', 502);
  const bytes = blob.size;
  let dump: unknown;
  try { dump = JSON.parse(await blob.text()); } catch { return fail('not_json', 500); }
  const result = verifyDump(dump, BACKUP_TABLES, Date.now());
  return NextResponse.json({ mode: 'verify', file: newest.name, bytes, checkedAt, ...result }, { status: result.ok ? 200 : 500 });
}

export async function GET(req: Request) {
  if (!checkCronAuth(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const mode = new URL(req.url).searchParams.get('mode') ?? 'count';
  if (mode !== 'count' && mode !== 'export' && mode !== 'verify') {
    return NextResponse.json({ error: 'mode must be count, export or verify' }, { status: 400 });
  }

  if (mode === 'verify') return verifyNewestBackup();

  const admin = getSupabaseAdmin();
  const startedAt = new Date().toISOString();
  const results: TableResult[] = [];
  const dump: Record<string, unknown[]> = {};
  /** The manifest written into the file: rows per table as they were put into it. */
  const counts: Record<string, number> = {};

  for (const { table, orderBy } of BACKUP_TABLES) {
    const { count, error: countErr } = await admin.from(table).select('*', { count: 'exact', head: true });
    if (countErr) {
      results.push({ table, rows: 0, expected: null, ok: false, note: `count failed: ${countErr.message}` });
      continue;
    }
    const expected = count ?? 0;

    /* VERIFY THE ORDER KEY EXISTS, in both modes. A wrong `orderBy` is silent in the worst way -
       PostgREST rejects an unknown column, but only on a request that actually orders, so an
       export would be the first thing to discover it. `mode=count` therefore does one ordered
       single-row read per table, which makes the cheap mode the one that validates the config. */
    const { error: orderErr } = await ordered(admin.from(table).select('*'), orderBy).range(0, 0);
    if (orderErr) {
      results.push({ table, rows: 0, expected, ok: false, note: `orderBy [${orderBy.join(', ')}] rejected: ${orderErr.message}` });
      continue;
    }

    if (mode === 'count') {
      results.push({ table, rows: expected, expected, ok: true });
      continue;
    }

    /* Paginate, ORDERED. The 1000-row cap is why this is a loop; the `.order()` is why the loop
       is correct. Without a deterministic order Postgres may return the same row on two pages
       and omit another, and the totals still add up - so the count check below would pass over a
       dump holding duplicates and missing records. That is worse than an unchecked backup,
       because the file reports itself sound. Found by the automated security review. */
    const rows: unknown[] = [];
    /* A READ FAILURE ENDS THIS TABLE, it does not fall through to the checks below.
     *
     * It used to `break`, which left the inner loop and then ran the count and uniqueness block
     * on the partial rows - pushing a SECOND entry for the same table. Both said the export
     * failed, so no data was ever at risk, but the one a reader acts on ("SHORT READ - fetched
     * 300 of 56941") is the symptom and the one that says why ("read failed at 300: ...") was
     * buried above it. **The cause hidden under the symptom, in the output of the run that most
     * needs reading.** Found by QA on review. */
    let readFailed = false;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await ordered(admin.from(table).select('*'), orderBy).range(from, from + PAGE - 1);
      if (error) {
        results.push({ table, rows: rows.length, expected, ok: false, note: `read failed at ${from}: ${error.message}` });
        readFailed = true;
        break;
      }
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
    if (readFailed) continue;

    /* TWO CHECKS, because the count alone is the one that was defeatable. The second asserts the
       order key is actually unique across what we fetched - if it is not, paging on it can still
       drift, and a duplicate key is the symptom. */
    const keys = rows.map(r => rowKey(r, orderBy));
    const distinct = new Set(keys).size;
    /* A LIVE TABLE CHANGES WHILE IT IS READ (PM B-pick D10, 2026-12-10). The count was taken BEFORE the paging, and the rule was
       `rows.length === expected`: one insert or delete in that window made the equality fail and the whole export was refused ("short_read")
       although the dump was complete. The count is taken again AFTER the read, and what is refused is a read that is SHORT BY MORE THAN THE
       TABLE MOVED: fewer rows than the smaller of the two counts, less the drift between them. The failure this check exists for (the 1000-row cap:
       "fetched 900 of 56941") is far outside that bound, and the uniqueness check below still catches a drifting page order. More rows than
       counted are rows inserted during the read, not a short dump. A drift is reported on the table's line, never turned into a refusal. */
    const { count: countAfter, error: afterErr } = await admin.from(table).select('*', { count: 'exact', head: true });
    const after = afterErr || countAfter == null ? expected : countAfter;
    const drift = Math.abs(after - expected);
    const floor = Math.min(expected, after) - drift;
    const countOk = rows.length >= floor;
    const uniqueOk = distinct === rows.length;
    const ok = countOk && uniqueOk;
    results.push({
      table, rows: rows.length, expected, ok,
      ...(countOk ? {} : { note: `SHORT READ - fetched ${rows.length} of ${expected} (count after the read: ${after})` }),
      ...(countOk && !uniqueOk ? { note: `DUPLICATE KEYS - ${rows.length} rows, ${distinct} distinct [${orderBy.join(', ')}]` } : {}),
      ...(countOk && uniqueOk && (drift > 0 || rows.length !== expected) ? { note: `table changed during the read: counted ${expected}, fetched ${rows.length}, counted again ${after}` } : {}),
    });
    dump[table] = rows;
    counts[table] = rows.length;
  }

  const allOk = results.every(r => r.ok);
  const totalRows = results.reduce((a, r) => a + r.rows, 0);

  const body: Record<string, unknown> = {
    mode,
    startedAt,
    finishedAt: new Date().toISOString(),
    ok: allOk,
    tables: results,
    totalRows,
    excluded: EXCLUDED_TABLES.map(t => t.table),
    unclassified: unclassifiedTables(),
  };

  if (mode === 'count') return NextResponse.json(body);

  if (!allOk) {
    /* Never write a dump that is known to be short. */
    return NextResponse.json({ ...body, written: false, reason: 'short_read' }, { status: 500 });
  }

  const payload = JSON.stringify({ takenAt: startedAt, counts, tables: dump });
  const bytes = Buffer.byteLength(payload);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const sha256 = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');


  const bucket = process.env.BACKUP_BUCKET;
  if (!bucket) {
    /* Deployable before the destination exists: prove the read, report the size, write nothing. The second copy still runs (below). */
    body.offsite = await secondCopy(Buffer.from(payload), startedAt, sha256);
    return NextResponse.json({ ...body, written: false, reason: 'BACKUP_BUCKET not set', bytes, sha256 });
  }

  /* FAIL CLOSED IF THE BUCKET IS PUBLIC. Everything in this payload is customer or payment data,
     and `push_subscriptions` carries `auth` and `p256dh`, which are credentials. A bucket created
     public by accident would publish all of it at a guessable URL, and nothing downstream would
     notice. Checked on every run rather than assumed at setup, because a bucket's visibility can
     be changed later by someone who is not looking at this file. */
  const { data: bucketInfo, error: bucketErr } = await admin.storage.getBucket(bucket);
  if (bucketErr || !bucketInfo) {
    body.offsite = await secondCopy(Buffer.from(payload), startedAt, sha256);   // the main copy cannot be written: the second one still is
    return NextResponse.json({ ...body, written: false, reason: `bucket unreadable: ${bucketErr?.message ?? 'not found'}`, bytes, sha256 }, { status: 502 });
  }
  if (bucketInfo.public) {
    body.offsite = await secondCopy(Buffer.from(payload), startedAt, sha256);   // the main copy is refused: the second one still is written
    return NextResponse.json({ ...body, written: false, reason: 'REFUSED - bucket is public', bytes, sha256 }, { status: 500 });
  }

  const name = `backup-${startedAt.replace(/[:.]/g, '-')}.json`;
  const { error: upErr } = await admin.storage.from(bucket).upload(name, payload, {
    contentType: 'application/json', upsert: false,
  });
  if (upErr) {
    body.offsite = await secondCopy(Buffer.from(payload), startedAt, sha256);   // the main upload failed: the second copy is the one that exists
    return NextResponse.json({ ...body, written: false, reason: `upload failed: ${upErr.message}`, bytes, sha256 }, { status: 502 });
  }

  /* THE SECOND COPY, ENCRYPTED, AT ANOTHER PROVIDER (Backblaze B2). Runs AFTER the main copy is stored (PM): a hanging provider cannot hold the main copy back. Independent of it: it never fails this backup and never answers a visitor with
     an error. Without its five values it is off, and says so in the health table. Its own receipt (ok, size, file id) is the daily check: the job watch alarms
     when no copy has arrived for 36 h (lib/scheduledJobs.json 'backup-offsite'). */
  body.offsite = await secondCopy(Buffer.from(payload), startedAt, sha256);

  /* RETENTION, BY DAY **AND** AGE - and counting FILES was a way to destroy every backup.
   *
   * The first version kept the newest 14 files and deleted the rest. If this route ran 15 times
   * in an hour - a retry loop, a misconfigured schedule, someone curling it - the fifteenth run
   * would delete every genuine nightly copy and leave fourteen made in the same hour. **A
   * retention rule that counts files assumes the files are spread over time, and nothing was
   * enforcing that.** Flagged by the automated security review, twice: the first fix added an age
   * floor but still counted files, which narrows the window without closing it.
   *
   * Counting DAYS cannot be fooled that way - a burst occupies one slot however many files it
   * writes. So: keep the newest file per UTC day for the last KEEP_DAYS days, and on top of that
   * a file must also be older than the age floor before it can be removed. The two conditions
   * fail in opposite directions, which is the point: a burst of exports cannot age anything out,
   * and a long quiet period cannot leave zero. */
  const KEEP_DAYS = 14;
  const minAgeMs = 7 * 86_400_000;
  let pruned = 0;

  /* Page the listing. `list` caps at 100 per call, and a cap that hides the OLDEST files is the
     one direction that matters here - those are exactly the ones retention is deciding about. */
  const backups: { name: string; created_at?: string | null }[] = [];
  let listTruncated = false;
  /* NO FIXED PAGE CAP. This read `page < 20`, which stopped at 2,000 objects - and because the
     listing is name-descending, the files it hid were the OLDEST, which are exactly the ones
     retention decides about. A cap in that direction means nothing past 2,000 is ever pruned
     and nothing says so. The bound below is a runaway guard at 100,000 objects, an order of
     magnitude past anything a nightly job can produce, and hitting it is REPORTED rather than
     silently truncating the decision. Raised by QA on review. */
  for (let page = 0; ; page++) {
    if (page >= 1000) { listTruncated = true; break; }
    const { data } = await admin.storage.from(bucket).list('', {
      limit: 100, offset: page * 100, sortBy: { column: 'name', order: 'desc' },
    });
    const batch = (data ?? []).filter(f => f.name.startsWith('backup-'));
    backups.push(...batch);
    if (!data || data.length < 100) break;
  }

  /* One survivor per day, newest first - the listing is name-descending and the name carries
     the ISO timestamp, so the first file seen for a day is that day's newest. */
  const keptPerDay = new Map<string, string>();
  for (const f of backups) {
    const day = (f.created_at ?? f.name.slice(7, 17)).slice(0, 10);
    if (!keptPerDay.has(day)) keptPerDay.set(day, f.name);
  }
  const protectedDays = [...keptPerDay.keys()].sort().reverse().slice(0, KEEP_DAYS);
  const protectedNames = new Set(protectedDays.map(d => keptPerDay.get(d) as string));

  const stale = backups
    .filter(f => !protectedNames.has(f.name))
    .filter(f => {
      const created = Date.parse(f.created_at ?? '');
      /* Unparseable timestamp means we cannot show it is old enough, so it stays. */
      return Number.isFinite(created) && Date.now() - created > minAgeMs;
    })
    .map(f => f.name);

  if (stale.length) {
    const { error: delErr } = await admin.storage.from(bucket).remove(stale);
    if (!delErr) pruned = stale.length;
  }

  return NextResponse.json({ ...body, written: true, file: name, bytes, sha256, keepDays: KEEP_DAYS, kept: protectedNames.size, listed: backups.length, pruned,
    ...(listTruncated ? { listTruncated: true } : {}) });
}
