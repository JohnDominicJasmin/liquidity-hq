/* QA: PR #2917, /api/labels tags its answer and says "you already have it" (304) when the browser sends the tag back. The REAL route and cache run over a stand-in database.
 * WHAT IT CANNOT PROVE: that the tag survives the hosting edge, or that a browser sends it back. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { __labelsTestSeam } from '@/lib/labelsServer';
import { GET } from '../app/api/labels/route.ts';

let value = 'Sign in';
let broken = false;
const admin = () => {
  const q = { select: () => q, in: () => q, order: () => q, range: async () => (broken ? { data: null, error: { message: 'down' }, count: null } : { data: [{ key: 'NAV_SIGN_IN', locale: 'en', value }], error: null, count: 1 }) };
  return { from: () => q } as never;
};
const reset = () => __labelsTestSeam(admin);
after(() => __labelsTestSeam());
const ask = (tag?: string) => GET(new NextRequest('https://liquidity-hq.com/api/labels?locale=en', { headers: tag ? { 'if-none-match': tag } : {} }));

test('the same table has the same tag, and a browser that holds it gets an empty 304', async () => {
  value = 'Sign in'; broken = false; reset();
  const first = await ask();
  const tag = first.headers.get('etag')!;
  assert.equal(first.status, 200);
  assert.match(tag, /^"[^"]+"$/);
  assert.deepEqual(await first.json(), { NAV_SIGN_IN: 'Sign in' });
  assert.match(first.headers.get('content-type') ?? '', /application\/json/);
  assert.equal((await ask()).headers.get('etag'), tag);
  for (const held of [tag, `W/${tag}`, `"other", W/${tag}`]) {
    const again = await ask(held);
    assert.equal(again.status, 304, `${held} was not recognised`);
    assert.equal(await again.text(), '');
    assert.equal(again.headers.get('etag'), tag);
    assert.match(again.headers.get('cache-control') ?? '', /s-maxage=60/);
  }
  assert.equal((await ask('"other"')).status, 200);
});

test('an edited word gives a new tag and the full table', async () => {
  value = 'Sign in'; broken = false; reset();
  const tag = (await ask()).headers.get('etag')!;
  value = 'Log in'; reset();
  const next = await ask(tag);
  assert.equal(next.status, 200);
  assert.notEqual(next.headers.get('etag'), tag);
  assert.deepEqual(await next.json(), { NAV_SIGN_IN: 'Log in' });
});

test('a failed read stays no-store with no tag, and never answers 304', async () => {
  broken = true; reset();
  const res = await ask('*');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('etag'), null);
});
