/* #3534 on the runner's throwaway local stack (real database, real storage): GET /api/backup?mode=export writes a file with a manifest, ?mode=verify checks the newest file read only.
 * Steps: private bucket made here; verify on an empty bucket; export; verify the export (200); the written file carries `counts` equal to its rows; then newer files that are the same file with ONE fault each
 * (a table gone, a count changed, a repeated key, no manifest, too old) must each answer 500 with their own code; a public bucket is refused by the export; the answers never carry a row value or the bucket name.
 * Local stack only: it makes a bucket on the local storage and removes it at the end; nothing touches the dev or production project. Prints "[BKP3534] ...". */
import { test, expect } from '@playwright/test';
import { KEY, LOCAL, LOCAL_ONLY_REASON, DB_URL } from './_pay3583';
import { SUPABASE_URL } from './_auth';

test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.skip(!process.env.BACKUP_BUCKET, 'needs the workflow input storage=true (local storage service, practice cron secret and bucket name)');
test.describe.configure({ mode: 'serial', retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'API only: one project is enough'); });
const say = (s: string) => console.log(`[BKP3534] ${s}`);
const BUCKET = process.env.BACKUP_BUCKET || 'qa-backups-3534';
const SECRET = process.env.CRON_SECRET || 'qa-cron-secret-not-real';
const store = (path: string, init?: RequestInit) => fetch(`${SUPABASE_URL.replace(/\/$/, '')}/storage/v1/${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, ...(init?.headers as Record<string, string> | undefined) } });
const putFile = async (name: string, body: string) => { const r = await store(`object/${BUCKET}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-upsert': 'true' }, body }); expect(r.ok, `upload of ${name}: HTTP ${r.status}`).toBe(true); };
const rmFile = async (name: string) => { await store(`object/${BUCKET}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [name] }) }); };
const NEWER = (tag: string) => `backup-9999-12-31T23-59-5${tag}-000Z.json`;
type Verify = { mode: string; ok: boolean; reason: string | null; file?: string; bytes?: number; tables?: { table: string; rows: number; manifest: number | null; ok: boolean; code: string }[]; totalRows?: number; ageHours?: number };

test('BKP: export then verify on the local stack, then one fault per file', async ({ request }) => {
  void DB_URL;
  const H = { 'x-cron-secret': SECRET };
  /* the bucket: private, empty */
  await store(`bucket/${BUCKET}`, { method: 'DELETE' }).catch(() => undefined);
  const made = await store('bucket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }) });
  expect(made.ok, `the private bucket is made: HTTP ${made.status}`).toBe(true);
  const names: string[] = [];
  try {
    /* the gate */
    for (const [label, headers] of [['no secret', {}], ['wrong secret', { 'x-cron-secret': 'nope' }]] as const) { const r = await request.get('/api/backup?mode=verify', { headers }); say(`gate (${label}): HTTP ${r.status()}`); expect(r.status(), label).toBe(401); }
    /* an empty bucket */
    const empty = await request.get('/api/backup?mode=verify', { headers: H }); const eb = await empty.json() as Verify; say(`empty bucket: HTTP ${empty.status()} ${JSON.stringify({ ok: eb.ok, reason: eb.reason })}`);
    expect(empty.status()).toBe(500); expect(eb.reason).toBe('no_file');
    /* the export */
    const exp = await request.get('/api/backup?mode=export', { headers: H, timeout: 300_000 }); const eo = await exp.json() as { ok: boolean; written?: boolean; reason?: string; bytes?: number; totalRows?: number; tables?: { table: string; ok: boolean; rows: number; note?: string }[] };
    say(`export: HTTP ${exp.status()} ok ${eo.ok} written ${eo.written} reason ${eo.reason ?? '-'} bytes ${eo.bytes} rows ${eo.totalRows}; tables not ok: ${JSON.stringify((eo.tables ?? []).filter(t => !t.ok).map(t => `${t.table}: ${t.note ?? ''}`))}`);
    expect(exp.status(), `the export answered ${JSON.stringify(eo).slice(0, 400)}`).toBe(200); expect(eo.written, 'the export wrote a file').toBe(true);
    /* the file in the bucket */
    const listed = await (await store(`object/list/${BUCKET}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: '', limit: 100, sortBy: { column: 'name', order: 'desc' } }) })).json() as { name: string }[];
    const mine = listed.map(f => f.name).filter(n => /^backup-.*\.json$/.test(n)); say(`files in the bucket: ${mine.length}`); expect(mine.length).toBe(1); names.push(mine[0]);
    const raw = await (await store(`object/${BUCKET}/${mine[0]}`)).text(); const file = JSON.parse(raw) as { takenAt: string; counts: Record<string, number>; tables: Record<string, Record<string, unknown>[]> };
    const tnames = Object.keys(file.tables); const countsOk = tnames.every(t => file.counts[t] === file.tables[t].length);
    say(`the written file: ${tnames.length} tables, takenAt present ${!!file.takenAt}, manifest present ${!!file.counts}, every count equals its rows: ${countsOk}`);
    expect(file.counts, 'the export wrote a manifest').toBeTruthy(); expect(countsOk, 'every manifest count equals its table').toBe(true);
    /* verify the export */
    const v = await request.get('/api/backup?mode=verify', { headers: H }); const vb = await v.json() as Verify; const vt = vb.tables ?? [];
    say(`verify of the export: HTTP ${v.status()} ok ${vb.ok} file ${vb.file === mine[0]} bytes ${vb.bytes} tables ${vt.length} (OK ${vt.filter(t => t.ok).length}) rows ${vb.totalRows} age ${vb.ageHours} h; not ok: ${JSON.stringify(vt.filter(t => !t.ok).map(t => `${t.table} ${t.code}`))}`);
    expect(v.status(), JSON.stringify(vb).slice(0, 400)).toBe(200); expect(vb.ok).toBe(true); expect(vt.length).toBe(tnames.length);
    /* a value of a real row, to prove no answer carries one */
    const sample = (() => { for (const t of tnames) for (const r of file.tables[t]) for (const val of Object.values(r)) if (typeof val === 'string' && val.length >= 8 && !/^\d{4}-\d\d-\d\d/.test(val)) return val; return ''; })();
    say(`a row value is held back for the leak check: ${sample ? `${sample.length} characters` : 'none found (empty tables)'}`);
    const answers: string[] = [JSON.stringify(vb)];
    /* one fault per file; each is a NEWER file than the export, removed after its check */
    const fault = async (tag: string, label: string, change: (f: typeof file) => void, expectReason: string, expectCode?: { table: string; code: string }) => {
      const copy = JSON.parse(raw) as typeof file; change(copy); const name = NEWER(tag); names.push(name); await putFile(name, JSON.stringify(copy));
      const r = await request.get('/api/backup?mode=verify', { headers: H }); const b = await r.json() as Verify; answers.push(JSON.stringify(b));
      const hit = expectCode ? (b.tables ?? []).find(t => t.table === expectCode.table) : undefined;
      say(`fault "${label}": HTTP ${r.status()} ok ${b.ok} reason ${b.reason} file ${b.file === name}${expectCode ? `; ${expectCode.table}: ${hit?.code}` : ''}`);
      expect(r.status(), label).toBe(500); expect(b.ok, label).toBe(false); expect(b.file, `${label}: the NEWEST file is the one checked`).toBe(name); expect(b.reason, label).toBe(expectReason);
      if (expectCode) expect(hit?.code, label).toBe(expectCode.code);
      await rmFile(name); names.pop();
    };
    const withRows = tnames.find(t => file.tables[t].length >= 1) ?? tnames[0];
    await fault('1', 'one table gone', (f) => { delete f.tables[withRows]; }, 'table_problem', { table: withRows, code: 'TABLE_MISSING' });
    await fault('2', 'one count changed', (f) => { f.counts[withRows] = (f.counts[withRows] ?? 0) + 1; }, 'table_problem', { table: withRows, code: 'COUNT_MISMATCH' });
    await fault('3', 'one row dropped and the manifest left', (f) => { if (f.tables[withRows].length === 0) f.counts[withRows] = 1; else f.tables[withRows].pop(); }, 'table_problem', { table: withRows, code: 'COUNT_MISMATCH' });
    if (file.tables[withRows].length >= 1) await fault('4', 'a row repeated, the manifest matching', (f) => { f.tables[withRows].push({ ...f.tables[withRows][0] }); f.counts[withRows] += 1; }, 'table_problem', { table: withRows, code: 'DUPLICATE_KEYS' });
    else say('fault "a row repeated": every table is empty on this database, case not run');
    await fault('5', 'no manifest', (f) => { delete (f as { counts?: unknown }).counts; }, 'no_manifest');
    await fault('6', 'taken 40 hours ago', (f) => { f.takenAt = new Date(Date.now() - 40 * 3_600_000).toISOString(); }, 'too_old');
    /* not JSON, and a file that is not a dump */
    for (const [tag, label, body, reason] of [['7', 'not JSON', '{"takenAt": "2026-12-27T10:00:00Z", "tables": {', 'not_json'], ['8', 'JSON that is not a dump', '[1,2,3]', 'not_a_dump']] as const) {
      const name = NEWER(tag); names.push(name); await putFile(name, body); const r = await request.get('/api/backup?mode=verify', { headers: H }); const b = await r.json() as Verify; answers.push(JSON.stringify(b));
      say(`fault "${label}": HTTP ${r.status()} reason ${b.reason}`); expect(r.status(), label).toBe(500); expect(b.reason, label).toBe(reason); await rmFile(name); names.pop();
    }
    /* after the faults are removed the export's own file is the newest again and verifies */
    const again = await request.get('/api/backup?mode=verify', { headers: H }); const ab = await again.json() as Verify; say(`after the faults are removed: HTTP ${again.status()} ok ${ab.ok} file is the export's: ${ab.file === mine[0]}`); expect(again.status()).toBe(200); expect(ab.file).toBe(mine[0]);
    /* nothing in any answer carries a row value or the bucket name */
    const all = answers.join('\n'); if (sample) expect(all.includes(sample), 'a row value reached an answer').toBe(false); expect(all.includes(BUCKET), 'the bucket name reached an answer').toBe(false);
    say(`leak check over ${answers.length} answers: row value ${sample ? (all.includes(sample) ? 'FOUND' : 'absent') : 'n/a'}, bucket name ${all.includes(BUCKET) ? 'FOUND' : 'absent'}`);
    /* read only: the bucket still holds exactly the export's file */
    const after = (await (await store(`object/list/${BUCKET}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: '', limit: 100 }) })).json() as { name: string }[]).map(f => f.name).filter(n => /^backup-/.test(n));
    say(`files in the bucket at the end: ${JSON.stringify(after)}`); expect(after).toEqual([mine[0]]);
    /* the export refuses a public bucket (the guard the verify mode sits beside) */
    const pub = await store(`bucket/${BUCKET}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ public: true }) });
    if (pub.ok) { const rp = await request.get('/api/backup?mode=export', { headers: H, timeout: 300_000 }); const pb = await rp.json() as { written?: boolean; reason?: string }; say(`export into a PUBLIC bucket: HTTP ${rp.status()} written ${pb.written} reason ${pb.reason}`); expect(rp.status()).toBe(500); expect(pb.written).toBe(false); }
    else say(`could not make the bucket public (HTTP ${pub.status}): the public-bucket refusal was not run`);
  } finally {
    for (const n of names) await rmFile(n).catch(() => undefined);
    await rmFile(names[0] ?? '').catch(() => undefined);
    const lst = await store(`object/list/${BUCKET}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: '', limit: 100 }) }).then(r => r.json()).catch(() => []) as { name: string }[];
    for (const f of lst) await rmFile(f.name).catch(() => undefined);
    await store(`bucket/${BUCKET}`, { method: 'DELETE' }).catch(() => undefined);
  }
});
