/* QA tooling (#1413): the measuring tools refuse a page that is not the one asked for. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gotoRoute, INTENDED_REDIRECTS } from '../qa/goto-route.mjs';

const pageThatLandsOn = (path: string) => {
  let at = 'about:blank';
  return { goto: async (url: string) => { at = new URL(path, url).href; return 'response'; }, url: () => at };
};

test('the page asked for passes, with a query or a trailing slash', async () => {
  assert.equal(await gotoRoute(pageThatLandsOn('/refund?design=terminal'), 'https://x.test/refund?design=terminal'), 'response');
  await gotoRoute(pageThatLandsOn('/about'), 'https://x.test/about/');
  await gotoRoute(pageThatLandsOn('/'), 'https://x.test/');
});

test('a redirect to another page throws; the redirects the site means to have pass', async () => {
  await assert.rejects(gotoRoute(pageThatLandsOn('/terms'), 'https://x.test/refund'), /asked for \/refund and landed on \/terms/);
  await gotoRoute(pageThatLandsOn('/markets'), 'https://x.test/prices');
  await assert.rejects(gotoRoute(pageThatLandsOn('/terms'), 'https://x.test/prices'), /landed on \/terms/);
  assert.deepEqual(INTENDED_REDIRECTS, { '/prices': '/markets' });
});

test('the six measuring tools that listed /refund navigate through it', () => {
  for (const tool of ['platform-audit', 'tap-targets', 'token-surfaces', 'canvas-measure', 'spec-conformance', 'canvas-diff']) {
    const src = readFileSync(new URL(`../qa/${tool}.mjs`, import.meta.url), 'utf8');
    assert.match(src, /import \{ gotoRoute \} from '\.\/goto-route\.mjs';/, `${tool}: no import`);
    assert.match(src, /await gotoRoute\(page, /, `${tool}: not used`);
    const direct = [...src.matchAll(/page\.goto\(([^\n]*)/g)].filter((m) => !m[1].startsWith("'file:///"));
    assert.equal(direct.length, 0, `${tool}: still calls page.goto on a site route`);
  }
});
