import test from 'node:test';
import assert from 'node:assert/strict';

/* QA: THE FIRE LOG WITHOUT THE FOUR NEW COLUMNS (#3573, migration 20261224b adds the nullable columns source, entry, stop and target to lhq_alert_fires). A DEPLOY THAT RUNS BEFORE ITS MIGRATION MUST NOT STOP THE FIRE LOG: PM's
 * statement is "the code retries without them". The rule as the code's own comment states it (lib/alertOutcomes.ts, persistAlertFires): the two metric columns (metric_value, threshold_kind) go together; source, entry, stop and target are
 * left out ONE BY ONE, ONLY WHEN THE ERROR NAMES THEM, so a missing one never costs the others; the database names ONE missing column per error, so the insert is tried again until it works or no known column is named; an error that
 * names no known column is not retried; a fire that could not be stored is counted FAILED, never stored; and the function never throws (it must not break the alert cron).
 * The REAL persistAlertFires runs; only the network is faked, in the style of alertFiresLog.test.mts (a fake fetch plays PostgREST and records every insert body). Expected values come from the rule above, never from what the code sent.
 *   S1  an error naming `source` (either wording: Postgres "column ... does not exist", PostgREST "Could not find the ... column") retries WITHOUT source ONLY: entry, stop, target and the metric pair are still sent; the fire is counted stored
 *   S2  the same for entry alone, stop alone, target alone: only that column leaves, the other three stay
 *   S3  all four missing, one error per attempt (in either order): five inserts, each retry drops exactly the one named so far, the last has none of the four and everything else; stored; with two fires every row loses the column
 *   S4  metric_value AND source missing together (either order): both metric columns go together, source goes on its own error; stored
 *   S5  an error that is not about a known column is NOT retried and is counted failed: permission denied, a duplicate key, a column that is not one of ours, and messages that only CONTAIN a column's letters (resources, stopped,
 *       entrypoint, target_session_attrs) - the match is on the whole word
 *   S6  a retry that keeps failing is counted failed, not stored: the retry's own error, a database that keeps naming `source`, a network failure; the function never throws and the number of inserts is bounded
 *   S7  CONTROL: with every column present the first insert carries all four values (and the metric pair) and is stored; a fire with none of the four sends none of them (no key at all), and a non-finite number is not sent
 * WHAT THIS CANNOT PROVE: PostgREST's real wording for a missing column (both documented shapes are used here), the real table, or that the migration was applied. */
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stub.supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub-key';
const { persistAlertFires } = await import('../lib/alertOutcomes.ts');

type Row = Record<string, unknown>;
type Insert = { body: Row[]; status: number };
/** answers: the Nth insert gets answers[N] (the last one repeats); `throwOnInsert` plays a network failure */
function fakeDb(o: { answers: Array<{ status: number; message?: string; code?: string }>; throwOnInsert?: boolean }) {
  const inserts: Insert[] = []; let n = 0; const real = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (method === 'GET') return json([]);
    if (o.throwOnInsert) throw new TypeError('fetch failed');
    const body = JSON.parse(init?.body ?? '[]') as Row[];
    const ans = o.answers[Math.min(n++, o.answers.length - 1)];
    inserts.push({ body, status: ans.status });
    void input;
    return ans.status >= 400 ? json({ message: ans.message ?? 'boom', code: ans.code ?? '42703' }, ans.status) : new Response(null, { status: 201 });
  }) as typeof fetch;
  return { inserts, restore: () => { globalThis.fetch = real; } };
}
const NEW = { source: 'binance-futures', entry: 101.5, stop: 99.25, target: 104.75 };
const fire = (over: Row = {}) => ({ ruleKey: 'rsi', coin: 'BTC', dir: 'short', label: 'x', price: 100, metricValue: 71.2, thresholdKind: 'rsi_ob', ...NEW, ...over }) as never;
/** the two wordings a missing column comes in: Postgres itself, and PostgREST's schema cache */
const pg = (c: string) => ({ status: 400, code: '42703', message: `column "${c}" of relation "lhq_alert_fires" does not exist` });
const rest = (c: string) => ({ status: 400, code: 'PGRST204', message: `Could not find the '${c}' column of 'lhq_alert_fires' in the schema cache` });
const WORDINGS: Array<[string, (c: string) => { status: number; code: string; message: string }]> = [['Postgres', pg], ['PostgREST', rest]];
const OK = { status: 201 };
const FOUR = ['source', 'entry', 'stop', 'target'] as const;
const keep = ['rule_key', 'coin', 'dir', 'label', 'price_at_fire'] as const;
/** every insert body must still carry the plain columns (a retry never costs those) */
const carriesPlain = (b: Row) => keep.every((k) => k in b) && b.price_at_fire === 100 && b.rule_key === 'rsi';
const sent = (b: Row) => FOUR.filter((c) => c in b);

test('S1. an error naming source retries WITHOUT source only; entry, stop, target and the metric pair stay; stored', async () => {
  for (const [name, say] of WORDINGS) {
    const db = fakeDb({ answers: [say('source'), OK] });
    try {
      const t = await persistAlertFires([fire()]);
      assert.deepEqual(t, { attempted: 1, deduped: 0, stored: 1, failed: 0 }, `${name}: the fire was lost although only source is missing`);
      assert.equal(db.inserts.length, 2, `${name}: expected the insert and one retry`);
      assert.deepEqual(sent(db.inserts[0].body[0]), ['source', 'entry', 'stop', 'target'], `${name}: the first insert must carry all four`);
      assert.deepEqual(sent(db.inserts[1].body[0]), ['entry', 'stop', 'target'], `${name}: the retry must drop source and ONLY source`);
      assert.equal(db.inserts[1].body[0].entry, 101.5); assert.equal(db.inserts[1].body[0].stop, 99.25); assert.equal(db.inserts[1].body[0].target, 104.75);
      assert.equal(db.inserts[1].body[0].metric_value, 71.2, `${name}: a missing source took the metric columns with it`); assert.equal(db.inserts[1].body[0].threshold_kind, 'rsi_ob');
      assert.ok(carriesPlain(db.inserts[1].body[0]), `${name}: the retry lost a plain column`);
    } finally { db.restore(); }
  }
});

test('S2. entry alone, stop alone, target alone: only that column leaves and the other three stay', async () => {
  for (const [name, say] of WORDINGS) for (const missing of ['entry', 'stop', 'target'] as const) {
    const db = fakeDb({ answers: [say(missing), OK] });
    try {
      const t = await persistAlertFires([fire()]);
      assert.deepEqual(t, { attempted: 1, deduped: 0, stored: 1, failed: 0 }, `${name} ${missing}: the fire was lost`);
      assert.equal(db.inserts.length, 2, `${name} ${missing}: expected one retry`);
      assert.deepEqual(sent(db.inserts[1].body[0]), FOUR.filter((c) => c !== missing), `${name} ${missing}: the retry must drop ${missing} and only ${missing}`);
      assert.equal(db.inserts[1].body[0].metric_value, 71.2, `${name} ${missing}: the metric pair went with it`);
      assert.ok(carriesPlain(db.inserts[1].body[0]));
    } finally { db.restore(); }
  }
});

test('S3. all four missing, one error per attempt, in either order: each retry drops exactly the one named so far; the last has none of the four; stored', async () => {
  for (const order of [['source', 'entry', 'stop', 'target'], ['target', 'stop', 'entry', 'source']] as const) for (const [name, say] of WORDINGS) {
    const db = fakeDb({ answers: [...order.map((c) => say(c)), OK] });
    try {
      const t = await persistAlertFires([fire(), fire({ coin: 'ETH' })]);
      assert.deepEqual(t, { attempted: 2, deduped: 0, stored: 2, failed: 0 }, `${name} ${order.join(',')}: the fires were lost`);
      assert.equal(db.inserts.length, 5, `${name} ${order.join(',')}: expected the insert and four retries, got ${db.inserts.length}`);
      for (let i = 0; i < 5; i++) {
        const gone = order.slice(0, i);
        for (const row of db.inserts[i].body) assert.deepEqual(sent(row), FOUR.filter((c) => !gone.includes(c)), `${name} ${order.join(',')}: insert ${i + 1} must lack exactly [${gone.join(', ')}] on every row`);
      }
      const last = db.inserts[4].body;
      assert.equal(last.length, 2, 'both fires are in the last insert'); assert.deepEqual(last.map((r) => r.coin), ['BTC', 'ETH']);
      for (const row of last) { assert.deepEqual(sent(row), []); assert.ok(carriesPlain(row)); assert.equal(row.metric_value, 71.2, 'the metric pair is still there: only the four were missing'); }
    } finally { db.restore(); }
  }
});

test('S4. metric_value AND source missing together, in either order: the metric pair goes together, source on its own error; stored', async () => {
  for (const [name, say] of WORDINGS) for (const order of [['metric_value', 'source'], ['source', 'metric_value'], ['threshold_kind', 'source']] as const) {
    const db = fakeDb({ answers: [...order.map((c) => say(c)), OK] });
    try {
      const t = await persistAlertFires([fire()]);
      assert.deepEqual(t, { attempted: 1, deduped: 0, stored: 1, failed: 0 }, `${name} ${order.join(',')}: the fire was lost`);
      assert.equal(db.inserts.length, 3, `${name} ${order.join(',')}: expected the insert and two retries`);
      const has = (i: number, c: string) => c in db.inserts[i].body[0];
      const metricAt = order[0] === 'source' ? 2 : 1, sourceAt = order[0] === 'source' ? 1 : 2;   /* the insert from which each is gone */
      for (let i = 0; i < 3; i++) {
        assert.equal(has(i, 'metric_value') || has(i, 'threshold_kind'), i < metricAt, `${name} ${order.join(',')}: insert ${i + 1}: the metric pair is ${i < metricAt ? 'still sent' : 'gone, both of them'}`);
        assert.equal(has(i, 'metric_value'), has(i, 'threshold_kind'), `${name} ${order.join(',')}: insert ${i + 1}: the metric columns must go together`);
        assert.equal(has(i, 'source'), i < sourceAt, `${name} ${order.join(',')}: insert ${i + 1}: source is ${i < sourceAt ? 'still sent' : 'gone'}`);
        assert.ok(has(i, 'entry') && has(i, 'stop') && has(i, 'target'), `${name} ${order.join(',')}: insert ${i + 1} lost entry, stop or target although only the metric pair and source are missing`);
        assert.ok(carriesPlain(db.inserts[i].body[0]));
      }
    } finally { db.restore(); }
  }
});

test('S5. an error that is not about a known column is NOT retried and is counted failed (the match is on the whole word)', async () => {
  const unrelated: Array<{ status: number; message: string; code?: string }> = [
    { status: 403, code: '42501', message: 'permission denied for table lhq_alert_fires' },
    { status: 409, code: '23505', message: 'duplicate key value violates unique constraint "lhq_alert_fires_pkey"' },
    { status: 400, code: '42703', message: 'column "rule_key_typo" of relation "lhq_alert_fires" does not exist' },
    { status: 503, message: 'canceling statement due to a lack of resources' },                    /* "resources" contains the letters of source */
    { status: 503, message: 'the pooler stopped the connection' },                               /* "stopped" contains stop */
    { status: 503, message: 'upstream entrypoint unreachable' },                                 /* "entrypoint" contains entry */
    { status: 400, code: '08P01', message: 'target_session_attrs does not match any server' },    /* "target_session_attrs" contains target */
    { status: 500, message: 'database is down' },
  ];
  for (const ans of unrelated) {
    const db = fakeDb({ answers: [ans, OK] });
    try {
      const t = await persistAlertFires([fire(), fire({ coin: 'ETH' })]);
      assert.deepEqual(t, { attempted: 2, deduped: 0, stored: 0, failed: 2 }, `"${ans.message}": must be counted failed, not stored`);
      assert.equal(db.inserts.length, 1, `"${ans.message}": must NOT be retried (it names no known column), got ${db.inserts.length} inserts`);
      assert.deepEqual(sent(db.inserts[0].body[0]), ['source', 'entry', 'stop', 'target']);
    } finally { db.restore(); }
  }
});

test('S6. a retry that keeps failing is counted failed, not stored; it never throws and it is bounded', async () => {
  /* the retry's own error is not about a column */
  let db = fakeDb({ answers: [rest('source'), { status: 500, message: 'database is down' }] });
  try {
    const t = await persistAlertFires([fire()]);
    assert.deepEqual(t, { attempted: 1, deduped: 0, stored: 0, failed: 1 }, 'a retry that failed was counted stored');
    assert.equal(db.inserts.length, 2, 'one retry, then it stops');
  } finally { db.restore(); }
  /* a database that keeps naming source however it is asked: not stored, not an endless loop (the code allows up to 6 retries) */
  db = fakeDb({ answers: [rest('source')] });
  try {
    const t = await persistAlertFires([fire()]);
    assert.deepEqual(t, { attempted: 1, deduped: 0, stored: 0, failed: 1 }, 'a database that never accepts the insert was counted stored');
    assert.ok(db.inserts.length >= 2 && db.inserts.length <= 7, `the insert was tried ${db.inserts.length} times: expected a few, never an endless loop (6 retries at most)`);
  } finally { db.restore(); }
  /* the third column in a row fails for another reason: failed, and what was dropped stays dropped */
  db = fakeDb({ answers: [rest('source'), rest('entry'), { status: 403, code: '42501', message: 'permission denied for table lhq_alert_fires' }] });
  try {
    const t = await persistAlertFires([fire()]);
    assert.deepEqual(t, { attempted: 1, deduped: 0, stored: 0, failed: 1 });
    assert.equal(db.inserts.length, 3, 'two retries, then the permission error ends it');
    assert.deepEqual(sent(db.inserts[2].body[0]), ['stop', 'target']);
  } finally { db.restore(); }
  /* a network failure on the insert: counted failed, nothing thrown at the alert cron */
  db = fakeDb({ answers: [OK], throwOnInsert: true });
  try {
    const t = await persistAlertFires([fire(), fire({ coin: 'ETH' })]);
    assert.deepEqual(t, { attempted: 2, deduped: 0, stored: 0, failed: 2 }, 'a network failure must be counted failed');
  } finally { db.restore(); }
});

test('S7. CONTROL: every column present is sent in the first insert and stored; a fire with none of the four sends none; a non-finite number is not sent', async () => {
  let db = fakeDb({ answers: [OK] });
  try {
    const t = await persistAlertFires([fire()]);
    assert.deepEqual(t, { attempted: 1, deduped: 0, stored: 1, failed: 0 });
    assert.equal(db.inserts.length, 1, 'nothing is missing, so there is nothing to retry');
    const b = db.inserts[0].body[0];
    assert.equal(b.source, 'binance-futures'); assert.equal(b.entry, 101.5); assert.equal(b.stop, 99.25); assert.equal(b.target, 104.75);
    assert.equal(b.metric_value, 71.2); assert.equal(b.threshold_kind, 'rsi_ob'); assert.ok(carriesPlain(b));
  } finally { db.restore(); }
  db = fakeDb({ answers: [OK] });
  try {
    const t = await persistAlertFires([fire({ source: undefined, entry: undefined, stop: undefined, target: undefined }), fire({ coin: 'ETH', entry: Number.NaN, stop: null })]);
    assert.deepEqual(t, { attempted: 2, deduped: 0, stored: 2, failed: 0 });
    assert.deepEqual(sent(db.inserts[0].body[0]), [], 'a fire that shows none of the four must not send the keys');
    assert.deepEqual(sent(db.inserts[0].body[1]), ['source', 'target'], 'NaN and null are not sent, the numbers that are real are');
  } finally { db.restore(); }
});
