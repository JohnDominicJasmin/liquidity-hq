/* QA tooling pin: a helper that does `import 'server-only'` must still load under `node --test`. The package throws in plain Node (it exists to make a bundler refuse a client import), so qa/alias-hooks.mjs resolves it to an empty module.
 *   S1 a module that imports it loads and runs   S2 the same specifier from a file on disk, relative to any parent, resolves the same way   S3 nothing else changed: an ordinary missing package still fails with its own error */
import test from 'node:test';
import assert from 'node:assert/strict';

test('S1. a module that imports server-only loads', async () => {
  const m = await import('data:text/javascript,' + encodeURIComponent("import 'server-only'; export const ok = 42;")) as { ok: number };
  assert.equal(m.ok, 42);
});
test('S2. the specifier resolves to an empty module wherever it is imported from', async () => {
  const specifier = 'server-only'; const empty = await import(specifier) as Record<string, unknown>; assert.deepEqual(Object.keys(empty), [], 'server-only is not an empty module here');
  const viaTs = await import('../lib/tables.ts'); assert.ok(viaTs.T, 'the alias hook broke an ordinary import');
});
test('S3. a package that is really missing still fails with its own error', async () => {
  const missing = 'definitely-not-a-package-qa-pin';
  await assert.rejects(() => import(missing), (e: { code?: string }) => e.code === 'ERR_MODULE_NOT_FOUND');
});
