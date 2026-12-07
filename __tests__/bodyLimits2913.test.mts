/* QA: PR #2913, no API route reads a request body without a size limit, and a provider notice over the limit is refused before anything else happens. The REAL webhook routes
 * run; any network call fails the test. WHAT IT CANNOT PROVE: that every route's limit is above what real use sends. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server';
import { MAX_API_BODY_BYTES, readCappedText } from '../lib/requestBody.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? files(p) : /route\.ts$/.test(n) ? [p] : []; });
const calls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => { calls.push(String(input instanceof Request ? input.url : input)); throw new Error('no network in this test'); }) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

test('no API route reads a body without the size limit', () => {
  const direct: string[] = []; let capped = 0;
  for (const file of files(path.join(ROOT, 'app', 'api'))) {
    const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    if (/\b(req|request)\.(json|text|arrayBuffer|formData|blob)\(/.test(src)) direct.push(path.relative(ROOT, file));
    if (/readJsonCapped\(|readCappedText\(/.test(src)) capped++;
  }
  assert.deepEqual(direct, []);
  assert.ok(capped >= 15, `CONTROL: only ${capped} routes use the capped reader`);
});

test('the reader refuses an over-size body, with or without a declared length', async () => {
  const stream = (n: number) => new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < n; i += 1000) c.enqueue(new Uint8Array(Math.min(1000, n - i)).fill(97)); c.close(); } });
  const req = (n: number) => new Request('http://localhost/x', { method: 'POST', body: stream(n), duplex: 'half' } as RequestInit & { duplex: 'half' });
  assert.equal((await readCappedText(req(5000), 5000))?.length, 5000);
  assert.equal(await readCappedText(req(5001), 5000), null);
});

for (const name of ['boomfi', 'whop', 'lemonsqueezy'] as const) {
  test(`${name} notice over the limit: 413, and nothing is read from or written to anywhere`, async () => {
    const { POST } = (await import(`../app/api/${name}/webhook/route.ts`)) as { POST: (r: NextRequest) => Promise<Response> };
    calls.length = 0;
    const res = await POST(new NextRequest(`https://liquidity-hq.com/api/${name}/webhook`, { method: 'POST', body: 'a'.repeat(MAX_API_BODY_BYTES + 1) }));
    assert.equal(res.status, 413);
    assert.deepEqual(calls, []);
  });
}
