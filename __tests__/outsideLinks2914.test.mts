/* QA: PR #2914, links from outside are checked before they can be clicked. The REAL /api/config route runs with a stand-in database; the news side is read from the source
 * together with the real address check it uses. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSafeHttpUrl } from '../lib/safeUrl.ts';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa_fixture_service_role_key_not_real'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'qa_fixture_anon_key_not_real';
let link: unknown = null;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== SUPABASE) throw new Error(`stray request ${url}`);
  return new Response(JSON.stringify([{ key: 'announcement_banner', value: { text: 'QA banner', link } }]), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

let copy = 0;
const bannerLink = async (value: unknown) => {
  link = value;
  const { GET } = (await import(`../app/api/config/route.ts?qa=${++copy}`)) as typeof import('../app/api/config/route.ts');
  const body = (await (await GET()).json()) as { announcementBanner: { text: string; link: string | null } | null };
  assert.equal(body.announcementBanner?.text, 'QA banner', 'CONTROL: the banner was not served');
  return body.announcementBanner!.link;
};

test('the banner keeps our own pages and web addresses, and drops everything else to plain text', async () => {
  assert.equal(await bannerLink('/upgrade'), '/upgrade');
  assert.equal(await bannerLink('https://example.test/post'), 'https://example.test/post');
  for (const bad of ['javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', '//other.example/x', '/\\other.example/x', 'upgrade', 12, null]) assert.equal(await bannerLink(bad), null, `${String(bad)} stays a link`);
});

test('a news story keeps its link only when it is a web address', () => {
  assert.equal(isSafeHttpUrl('https://example.test/a'), true);
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//other.example', '', null]) assert.equal(isSafeHttpUrl(bad as string), false, String(bad));
  const src = readFileSync(new URL('../components/NewsProvider.tsx', import.meta.url), 'utf8');
  assert.equal((src.match(/pushAlert\(row\.headline/g) ?? []).length, 1, 'CONTROL: stored rows are pushed from somewhere else too');
  assert.match(src, /pushAlert\(row\.headline, [^\n]*isSafeHttpUrl\(row\.link\) \? row\.link \?\? undefined : undefined/, 'a stored row\'s link reaches the screen unchecked');
});
