/* QA: PR #3206: a server log line never names an account. Every console.log / info / warn / error / debug call under app/ and lib/ is scanned; an id may appear only as logId(id), the short one-way tag.
 * WHAT THIS CANNOT PROVE: values passed as a plain argument to a logger from another variable, or logs written by a library. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { logId } from '../lib/logId.ts';

const ROOT = new URL('../', import.meta.url);
const files: string[] = [];
const walk = (rel: string) => { for (const e of readdirSync(new URL(rel + '/', ROOT), { withFileTypes: true })) { if (e.name.startsWith('.') || e.name === 'node_modules') continue; const p = `${rel}/${e.name}`; if (e.isDirectory()) walk(p); else if (/\.(ts|tsx|mts)$/.test(e.name)) files.push(p); } };
walk('app'); walk('lib');
const ID = /\$\{[^}]*\b(userId|user_id|uid|accountId|account_id|user\.id|session\.user\.id|row\.user_id|u\.user_id)\b[^}]*\}/;
const CALL = /console\.(?:log|info|warn|error|debug)\(([\s\S]*?)\);/g;

test('L1. CONTROL: the scan sees the console calls it is meant to read', () => {
  const n = files.reduce((s, f) => s + [...readFileSync(new URL(f, ROOT), 'utf8').matchAll(CALL)].length, 0);
  assert.ok(files.length > 300 && n > 100, `CONTROL: ${files.length} files, ${n} console calls`);
});

test('L2. no console call under app/ or lib/ puts an account id in its text, except as logId(...)', () => {
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
    for (const m of src.matchAll(CALL)) {
      const stripped = m[1].replace(/logId\([^)]*\)/g, 'TAG');
      if (ID.test(stripped)) bad.push(`${f}:${src.slice(0, m.index).split('\n').length}: ${m[1].replace(/\s+/g, ' ').slice(0, 130)}`);
    }
  }
  assert.deepEqual(bad, [], 'a log line names an account');
});

test('L3. logId is eight hex characters of a one-way hash: stable, different per account, empty-safe, and not the id', () => {
  const id = '77777777-7777-4777-8777-777777777777';
  assert.equal(logId(id), createHash('sha256').update(id).digest('hex').slice(0, 8));
  assert.match(logId(id), /^[0-9a-f]{8}$/); assert.equal(logId(id), logId(id)); assert.notEqual(logId(id), logId(id.replace('7777', '8888')));
  assert.ok(!id.includes(logId(id)), 'the tag is part of the id');
  assert.equal(logId(null), 'none'); assert.equal(logId(undefined), 'none'); assert.equal(logId(''), 'none');
});
