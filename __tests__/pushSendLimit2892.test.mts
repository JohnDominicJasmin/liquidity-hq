/* QA: PR #2892, every browser push send has a time limit. Read from the source, plus the sending library's own handling of the option.
 * WHAT IT CANNOT PROVE: that a notification still arrives on a device (a manual check). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUSH_SEND_TIMEOUT_MS } from '../lib/pushEndpoint.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []; });

test('the limit is ten seconds', () => { assert.equal(PUSH_SEND_TIMEOUT_MS, 10_000); });

test('every send passes the limit', () => {
  const calls: { file: string; args: string }[] = [];
  for (const file of [...files(path.join(ROOT, 'app')), ...files(path.join(ROOT, 'lib'))]) {
    const src = readFileSync(file, 'utf8');
    for (let at = src.indexOf('.sendNotification('); at >= 0; at = src.indexOf('.sendNotification(', at + 1)) {
      let depth = 0, end = src.indexOf('(', at);
      for (; end < src.length; end++) { if (src[end] === '(') depth++; else if (src[end] === ')' && --depth === 0) break; }
      calls.push({ file: path.relative(ROOT, file), args: src.slice(at, end) });
    }
  }
  assert.ok(calls.length >= 2, 'CONTROL: the two known senders were not found');
  for (const c of calls) assert.match(c.args, /\{\s*timeout:\s*PUSH_SEND_TIMEOUT_MS\s*\}/, `${c.file} sends without the time limit`);
});

test('the sending library puts the limit on the request', () => {
  const webpush = createRequire(import.meta.url)('web-push') as { generateRequestDetails: (s: unknown, p: unknown, o: unknown) => { timeout?: number }; generateVAPIDKeys: () => { publicKey: string; privateKey: string } };
  const keys = webpush.generateVAPIDKeys();
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/qa-not-real', keys: { p256dh: keys.publicKey, auth: 'cXFxcXFxcXFxcXFxcXFxcQ' } };
  const options = { vapidDetails: { subject: 'mailto:qa@example.test', ...keys } };
  assert.equal(webpush.generateRequestDetails(sub, 'x', { ...options, timeout: PUSH_SEND_TIMEOUT_MS }).timeout, 10_000);
  assert.equal(webpush.generateRequestDetails(sub, 'x', options).timeout, undefined, 'CONTROL: without the option the library sets no limit');
});
