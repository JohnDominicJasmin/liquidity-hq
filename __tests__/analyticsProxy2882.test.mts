/* QA: PR #2882 (owner item #122), analytics through /ingest. The REAL proxy runs; what it would send on is read from the headers Next uses to carry a rewrite.
 * WHAT IT CANNOT PROVE: that Next on a live host actually forwards the request this way, or that the analytics service accepts it. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy.ts';

const saved = { gate: process.env.SITE_GATE_PASSWORD, host: process.env.NEXT_PUBLIC_POSTHOG_HOST };
delete process.env.SITE_GATE_PASSWORD; delete process.env.NEXT_PUBLIC_POSTHOG_HOST;
after(() => { if (saved.gate !== undefined) process.env.SITE_GATE_PASSWORD = saved.gate; else delete process.env.SITE_GATE_PASSWORD; if (saved.host !== undefined) process.env.NEXT_PUBLIC_POSTHOG_HOST = saved.host; });

const FIXTURE_PASSWORD = ['not', 'a', 'real', 'password'].join('-');
const SENT = { cookie: 'sb-access=secret; lhq_gate=1', authorization: 'Bearer secret-token', 'proxy-authorization': 'Basic abc', 'x-cron-secret': 'cron', 'x-origin-auth': 'origin', 'user-agent': 'qa-browser', 'content-type': 'application/json' };
const run = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`https://liquidity-hq.com${path}`, { headers }));
const forwarded = (res: ReturnType<typeof run>) => {
  const names = (res.headers.get('x-middleware-override-headers') ?? '').split(',').filter(Boolean);
  return Object.fromEntries(names.map((n) => [n, res.headers.get(`x-middleware-request-${n}`)]));
};

test('no cookie or credential header is among the headers passed on, the ordinary ones are, and the host is the analytics host', () => {
  for (const path of ['/ingest/e/?ip=1', '/ingest/static/array.js', '/ingest/flags/?v=2', '/ingest/s/']) {
    const res = run(path, SENT);
    const sent = forwarded(res);
    for (const name of ['cookie', 'authorization', 'proxy-authorization', 'x-cron-secret', 'x-origin-auth']) assert.ok(!(name in sent), `${name} is passed on for ${path}`);
    assert.ok(!JSON.stringify([...res.headers]).includes('secret'), `a private value appears in what is passed on for ${path}`);
    assert.equal(sent['user-agent'], 'qa-browser'); assert.equal(sent['content-type'], 'application/json');
    assert.equal(sent.host, new URL(res.headers.get('x-middleware-rewrite')!).host);
  }
});

test('events go to the ingestion host, scripts and remote config to the assets host, path and query kept', () => {
  const to = (path: string) => run(path).headers.get('x-middleware-rewrite');
  assert.equal(to('/ingest/e/?ip=1&ver=2'), 'https://us.i.posthog.com/e/?ip=1&ver=2');
  assert.equal(to('/ingest/static/array.js'), 'https://us-assets.i.posthog.com/static/array.js');
  assert.equal(to('/ingest/array/phc_x/config.js'), 'https://us-assets.i.posthog.com/array/phc_x/config.js');
  assert.equal(to('/ingest//evil.example/x'), 'https://us.i.posthog.com//evil.example/x', 'a path can never choose the host');
  process.env.NEXT_PUBLIC_POSTHOG_HOST = 'https://eu.i.posthog.com/';
  try {
    assert.equal(to('/ingest/e/'), 'https://eu.i.posthog.com/e/'); assert.equal(to('/ingest/static/a.js'), 'https://eu-assets.i.posthog.com/static/a.js');
  } finally { delete process.env.NEXT_PUBLIC_POSTHOG_HOST; }
});

test('nothing else is rewritten or has its request headers touched', () => {
  for (const path of ['/', '/about', '/api/health', '/ingestion', '/api/news/ingest', '/api/market/ingest', '/ingest']) {
    const res = run(path, SENT);
    assert.equal(res.headers.get('x-middleware-rewrite'), null, `${path} is rewritten`);
    assert.equal(res.headers.get('x-middleware-override-headers'), null, `${path} has its request headers rewritten`);
  }
});

test('a trailing slash still redirects everywhere except under /ingest, keeping the query', () => {
  for (const [from, to] of [['/about/', '/about'], ['/arena/?coin=eth', '/arena?coin=eth'], ['/ko/', '/ko'], ['/about///', '/about']]) {
    const res = run(from);
    assert.equal(res.status, 308, from);
    assert.equal(new URL(res.headers.get('location')!).pathname + new URL(res.headers.get('location')!).search, to);
    assert.equal(new URL(res.headers.get('location')!).host, 'liquidity-hq.com');
  }
  for (const path of ['/', '/ingest/e/', '/ingest/s/']) assert.notEqual(run(path).status, 308, path);
});

test('behind the site password, /ingest asks for it like everything else', () => {
  process.env.SITE_GATE_PASSWORD = FIXTURE_PASSWORD;
  try {
    assert.equal(run('/ingest/e/').status, 401);
    assert.equal(run('/about/').status, 401, 'the redirect must not come before the gate');
    const ok = run('/ingest/e/', { authorization: `Basic ${Buffer.from(`qa:${FIXTURE_PASSWORD}`).toString('base64')}` });
    assert.ok(ok.headers.get('x-middleware-rewrite'));
    assert.ok(!('authorization' in forwarded(ok)), 'the gate password is passed on');
  } finally { delete process.env.SITE_GATE_PASSWORD; }
});
