/**
 * AUD-11 (#1185): exactly one <h1> in the SERVER HTML of every public page.
 *
 * `seo.spec.ts` counts h1 in the rendered DOM and only that the number of pages without one does not grow. A page can have its h1 drawn by
 * client JavaScript (nothing in the HTML a crawler reads) or two of them (one in the server HTML, one added later), and neither is visible there.
 * This reads the raw response, with no browser and no script run, the way a crawler does: GETs only, nothing written.
 */
import { test, expect } from '@playwright/test';

/** Tags only: the page's data payload is inside <script>, where an "<h1" in a string is not a heading. */
const countH1 = (html: string): number => (html.replace(/<script[\s\S]*?<\/script>/gi, '').match(/<h1[\s>]/gi) ?? []).length;

test('every page in the sitemap has exactly one <h1> in the server HTML', async ({ request }) => {
  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status(), 'sitemap.xml must be served').toBe(200);
  const paths = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  expect(paths.length, 'the sitemap lists no pages, so nothing was checked').toBeGreaterThan(10);

  const wrong: string[] = [];
  const unreadable: string[] = [];
  for (const p of [...new Set(paths)]) {
    const res = await request.get(p, { maxRedirects: 3 });
    if (res.status() !== 200) { unreadable.push(`${p} -> ${res.status()}`); continue; }
    const n = countH1(await res.text());
    if (n !== 1) wrong.push(`${p}: ${n} <h1>`);
  }
  test.info().annotations.push({ type: 'checked', description: `${paths.length} sitemap pages` });
  expect(unreadable, 'pages the sitemap lists that did not answer 200').toEqual([]);
  expect(wrong, 'pages whose server HTML does not carry exactly one <h1>').toEqual([]);
});

test('the counter itself: a heading drawn by script, or two headings, is caught', () => {
  expect(countH1('<main><div id="root"></div><script>document.body.innerHTML="<h1>late</h1>"</script></main>')).toBe(0);
  expect(countH1('<h1>a</h1><section><h1 class="x">b</h1></section>')).toBe(2);
  expect(countH1('<h1>only</h1><script>"<h1>in data</h1>"</script>')).toBe(1);
  expect(countH1('<h10>not a heading</h10>')).toBe(0);
});
