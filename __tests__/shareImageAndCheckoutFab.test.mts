/* #1633 / #1606 (#1636): the share image a posted link shows, and the Ask AI button kept off the embedded checkout.
 *
 * WHAT THIS PINS: every image the page metadata names for link previews (Open Graph and Twitter) is a file that exists under public/, and none
 * is the old icon-512.jpg (a 404 on every page); the rule hiding .gchat-fab lives only in /upgrade's embedded-checkout branch (it appears with
 * the embed and goes with it, and the fallback link keeps the button), and nothing global hides the button.
 *
 * WHAT IT CANNOT PROVE: how a social network renders the preview (each caches it), the 1200x630 share image (owner's, not built yet), or the
 * computed style in a browser (the qa photos at 390/360 on #1606 are that check). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { appPath } from './_appPath.mts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const stripTsComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const publicFile = (urlPath: string) => new URL(`../public${urlPath}`, import.meta.url);

test('I1. every preview image in the root metadata is a real file under public/, and none is the old icon-512.jpg', () => {
  const src = stripTsComments(read(appPath('app/layout.tsx')));
  /* THE IMAGES MAY BE A LITERAL ARRAY OR A NAMED CONSTANT (#2748 moves them to OG_IMAGES in lib/seo.ts, shared by the root, /learn and /[locale]): follow the name to its array, as I2 follows metadataBase */
  const seo = stripTsComments(read('lib/seo.ts'));
  const imagesOf = (key: string): string | null => {
    const m = new RegExp(`${key}:\\s*\\{[\\s\\S]*?images:\\s*(\\[[\\s\\S]*?\\]|[A-Za-z_$][\\w$]*)`).exec(src); if (!m) return null; if (m[1].startsWith('[')) return m[1];
    const c = new RegExp(`export const ${m[1]}\\s*=\\s*(\\[[\\s\\S]*?\\]);`).exec(seo); return c ? c[1] : null;
  };
  const og = imagesOf('openGraph'); const tw = imagesOf('twitter');
  assert.ok(og, 'openGraph.images not found');
  assert.ok(tw, 'twitter.images not found: a Twitter/X card with no image');
  const urls = [...`${og} ${tw}`.matchAll(/['"](\/[^'"]+\.(?:png|jpe?g|webp))['"]/g)].map((m) => m[1]);
  assert.ok(urls.length >= 2, `expected an Open Graph and a Twitter image path, found ${JSON.stringify(urls)}`);
  for (const u of urls) assert.ok(existsSync(publicFile(u)), `${u} is named as a share image but public${u} does not exist (a 404 preview)`);
  assert.ok(!/icon-512\.jpg/.test(src), 'the 404 image /icons/icon-512.jpg is back in the metadata');
});

/* The one file that renders `<html>`/`<body>`: the root layout today, and
   `components/RootDocument.tsx` once #1740's route groups land, because two root layouts
   cannot each own the document. Named rather than sniffed - see designSwitchRemoved for why
   a "file containing <html>" locator picks the wrong file. */
const SHELL = existsSync(new URL('../components/RootDocument.tsx', import.meta.url))
  ? 'components/RootDocument.tsx'
  : appPath('app/layout.tsx');

test('I2. metadataBase is the production origin, so the relative preview paths resolve to absolute URLs', () => {
  const ORIGIN = /new URL\('https:\/\/liquidity-hq\.com'\)/;
  const layout = stripTsComments(read(appPath('app/layout.tsx')));

  const m = /metadataBase:\s*([^,\n}]+)/.exec(layout);
  assert.ok(m, 'metadataBase is not set in the root metadata - relative preview paths would resolve against the request host');
  const value = m[1].trim();

  /* SET INLINE - the shape on a single-root tree. */
  if (ORIGIN.test(value)) return;

  /* SET VIA A CONSTANT - the shape once the document moves into a shared shell, where the
     layout reads `metadataBase: ROOT_METADATA_BASE`. Asserting only the literal would have
     read as "metadataBase is wrong" when it is correct and indirect, so follow the
     indirection instead of matching one spelling of it. */
  assert.match(value, /^[A-Za-z_$][\w$]*$/, `metadataBase is neither the literal origin nor a plain identifier: ${value}`);
  const shell = stripTsComments(read(SHELL));
  assert.match(
    shell,
    new RegExp(`\\b(?:const|let|var)\\s+${value}\\s*=\\s*new URL\\('https://liquidity-hq\\.com'\\)`),
    `metadataBase is \`${value}\`, but ${SHELL} does not define it as new URL('https://liquidity-hq.com')`,
  );
});

test('F1. /upgrade hides the Ask AI button inside the embedded-checkout branch only (it goes when the embed closes or falls back)', () => {
  const src = read(appPath('app/upgrade/page.tsx'));
  const branch = src.indexOf('{embed && accountEmail && !embedFailed ? (');
  const rule = src.indexOf(`<style>{'.gchat-fab{display:none !important}'}</style>`);
  const embedEl = src.indexOf('<WhopCheckoutEmbed', branch);
  const elseBranch = src.indexOf(') : (', branch);
  assert.ok(branch > 0, 'the embedded-checkout branch was not found');
  assert.ok(rule > 0, 'the rule hiding .gchat-fab is gone: the button covers the Address field again at 390 (#1606)');
  assert.ok(branch < rule && rule < embedEl, 'the rule is not inside the embed branch, next to the embed');
  assert.ok(elseBranch < 0 || rule < elseBranch, 'the rule sits in the fallback branch, so it hides the button when there is no form to cover');
  assert.equal(src.split('.gchat-fab{display:none').length - 1, 1, 'the hide rule appears more than once on /upgrade');
});

test('F2. the floating Ask AI button is hidden only where the tab bar carries it: the phone media block (under 768 px), never globally', () => {
  /* RE-PINNED for #3320 (owner, 2026-12-14): on phones Ask AI is the sixth tab, so the floating button is off there. Anywhere else a hidden button means no way to the chat. */
  const css = read(appPath('app/globals.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const phone = /@media \(max-width: 767px\) \{\s*\[data-design="terminal"\] \.gchat-fab \{ display: none !important; \}/;
  assert.equal((css.match(new RegExp(phone.source, 'g')) ?? []).length, 1, 'the phone rule that hands Ask AI to the tab bar is gone or doubled');
  assert.ok(!/\.gchat-fab\s*\{[^}]*display\s*:\s*none/.test(css.replace(phone, '@media (max-width: 767px) {')), 'globals.css hides .gchat-fab outside the phone block');
  assert.match(read('components/TerminalNav.tsx'), /data-testid="tab-ask-ai"/, 'the floating button is hidden on phones and the tab bar has no Ask AI');
});
