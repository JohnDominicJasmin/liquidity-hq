/* QA: PR #3375 (the browser's connect-src follows a LOCAL Supabase URL's own protocol). next.config.ts is loaded with a given NEXT_PUBLIC_SUPABASE_URL and the connect-src directive is read.
 *   S1  a deployed https URL: https and wss entries, and NO http:// or ws:// entry at all
 *   S2  http://127.0.0.1:54321 and http://localhost:54321/ (trailing slash): http and ws entries, and NOT https/wss for that host
 *   S3  look-alikes stay https and wss and get no http/ws: http://127.0.0.1.evil.com, http://localhost.evil.com, https://127.0.0.1:54321 (https loopback is not "local")
 *   S4  no URL set: no Supabase entry
 * WHAT THIS CANNOT PROVE: the browser enforcing it (the local-database proof run on GitHub does). */
import test from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';

/* next.config.ts wraps its config in withSentryConfig; under plain Node the package's entry is built for Next's bundler, so a stand-in returns the config unchanged. */
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs' || specifier === '@sentry/nextjs/config') return { url: 'data:text/javascript,' + encodeURIComponent('export const withSentryConfig = (c) => c; export const captureException = () => {}; export default {};'), shortCircuit: true };
     return next(specifier, context);
   }`));

let n = 0;
async function connectSrc(url: string | undefined): Promise<string[]> {
  if (url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  const cfg = (await import(`../next.config.ts?x=${Date.now()}-${n++}`)).default as { headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>> };
  const csp = (await cfg.headers()).flatMap((h) => h.headers).find((h) => h.key.toLowerCase() === 'content-security-policy');
  assert.ok(csp, 'no Content-Security-Policy header is sent');
  const d = csp.value.split(';').map((s) => s.trim()).find((s) => s.startsWith('connect-src '));
  assert.ok(d, 'no connect-src directive');
  return d.split(/\s+/).slice(1);
}
const plain = (e: string[]) => e.filter((x) => /^(https?|wss?):\/\//.test(x) && !/(posthog|sentry|binance|bybit|okx|hyperliquid|coinbase|deribit|coingecko|cloudflare|whop|xai|x\.ai|alternative|finnhub|yahoo|blockchain|glassnode|llama)/i.test(x));

test('S1. a deployed https URL gets https and wss, and no http or ws entry anywhere', async () => {
  const e = await connectSrc('https://abc.supabase.co');
  assert.ok(e.includes('https://abc.supabase.co') && e.includes('wss://abc.supabase.co'), 'the https and wss entries are missing');
  assert.deepEqual(e.filter((x) => /^(http|ws):\/\//.test(x)), [], 'a plain http or ws entry appeared on a deployed URL');
});

test('S2. a loopback http URL gets http and ws for that host, and not https or wss', async () => {
  for (const url of ['http://127.0.0.1:54321', 'http://localhost:54321/']) {
    const host = new URL(url).host; const e = await connectSrc(url);
    assert.ok(e.includes(`http://${host}`) && e.includes(`ws://${host}`), `${url}: http and ws entries are missing`);
    assert.ok(!e.includes(`https://${host}`) && !e.includes(`wss://${host}`), `${url}: an https or wss entry for the local host is still there`);
  }
});

test('S3. look-alikes and https loopback stay https/wss and get no http/ws', async () => {
  for (const url of ['http://127.0.0.1.evil.com', 'http://localhost.evil.com', 'https://127.0.0.1:54321']) {
    const host = url.replace(/^https?:\/\//, ''); const e = await connectSrc(url);
    assert.ok(e.includes(`https://${host}`) && e.includes(`wss://${host}`), `${url}: the https and wss entries are missing`);
    assert.ok(!e.includes(`http://${host}`) && !e.includes(`ws://${host}`), `${url}: an http or ws entry was added for a host that is not local`);
  }
});

test('S4. with no Supabase URL there is no Supabase entry', async () => {
  const e = await connectSrc(undefined);
  assert.deepEqual(e.filter((x) => /127\.0\.0\.1|localhost|supabase/i.test(x)), [], 'a Supabase entry is present without a URL');
  assert.ok(e.includes("'self'"), "connect-src lost 'self'");
  void plain;
});
