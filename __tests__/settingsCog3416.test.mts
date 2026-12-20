/* QA: PR #3416 (owner-approved picture, 2026-12-19), the Settings cog in the top bar. Source pins on the two bars plus the CSS; the browser half is qa/e2e/settings-cog.spec.ts.
 *   C1 signed in: a link to /settings named "Settings" in the desktop bar AND in the phone header (exactly two), each carrying the same label as its tooltip
 *   C2 signed out (and while auth is loading): no cog in either bar. Both are behind the same `!authLoading && user` guard
 *   C3 the icon is IconGear, not NavSettings (that one reads as a sun), and the label key has an English default "Settings"
 *   C4 the CSS: 28 px on the desktop bar, a 44 px target on the phone header, default colour readable (txt2, not the quiet txt3), the current page in the accent colour; nothing removes the focus ring
 *   C5 planted defects, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const NAV = read('components/TerminalNav.tsx');
const CSS = read('app/globals.css');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

function navProblems(src: string): string[] {
  const bad: string[] = [];
  const links = [...src.matchAll(/(\{[^{}\n]*\bLink href="\/settings"[^\n]*tnav-cog[^\n]*<\/Link>\}?)/g)].map((m) => m[1]);
  const cogs = src.split('\n').filter((l) => l.includes('className={`tnav-cog'));
  if (cogs.length !== 2) bad.push(`${cogs.length} cog links in TerminalNav.tsx, expected 2 (desktop bar and phone header)`);
  for (const l of cogs) {
    if (!/^\s*\{!authLoading && user && <Link href="\/settings" /.test(l)) bad.push('a cog is not behind `!authLoading && user` and a plain link to /settings: ' + l.trim().slice(0, 70));
    if (!/aria-label=\{t\('NAV_SETTINGS_LABEL'\)\} title=\{t\('NAV_SETTINGS_LABEL'\)\}/.test(l)) bad.push('a cog lacks the accessible name or the tooltip from NAV_SETTINGS_LABEL');
    if (!/aria-current=\{isActive\(pathname, '\/settings'\) \? 'page' : undefined\}/.test(l)) bad.push('a cog does not say it is the current page on /settings');
    if (!/<IconGear size=\{18\} \/><\/Link>\}/.test(l)) bad.push('a cog does not draw IconGear');
    if (/NavSettings/.test(l)) bad.push('a cog draws NavSettings (it reads as a sun)');
    if (!/data-testid="tnav-settings-cog"/.test(l)) bad.push('a cog lost its test id');
  }
  if (!/import \{[^}]*\bIconGear\b[^}]*\} from '\.\/icons'/.test(src)) bad.push('IconGear is not imported from ./icons');
  void links;
  return bad;
}

function cssProblems(css: string): string[] {
  const bad: string[] = [];
  const rule = (sel: string) => css.match(new RegExp(sel.replace(/[.[\]()]/g, '\\$&') + '\\s*\\{([^}]*)\\}'))?.[1] ?? '';
  const base = rule('[data-design="terminal"] .tnav-cog');
  if (!/width: 28px; height: 28px/.test(base)) bad.push('the desktop cog is not 28 x 28');
  if (!/color: var\(--txt2\)/.test(base)) bad.push('the desktop cog colour is not --txt2 (the quiet --txt3 was too faint, owner picture)');
  if (!/flex-shrink: 0/.test(base)) bad.push('the cog can shrink');
  if (!/\.tnav-cog\.on \{ color: var\(--accent\); \}/.test(css)) bad.push('the cog on /settings is not in the accent colour');
  if (!/@media \(max-width: 767px\) \{\s*\[data-design="terminal"\] \.tnav-mhead \.tnav-cog \{ width: 44px; height: 44px;/.test(css)) bad.push('the phone cog is not a 44 x 44 target');
  const block = css.slice(css.indexOf('.tnav-cog {') - 200, css.indexOf('.tnav-cog {') + 900);
  if (/\.tnav-cog[^{]*\{[^}]*outline\s*:\s*(none|0)/.test(css)) bad.push('a .tnav-cog rule removes the outline');
  if (/\.tnav-cog[^{]*:focus[^{]*\{[^}]*outline\s*:\s*(none|0)/.test(block)) bad.push('the cog focus rule removes the outline');
  if (!/\*:focus-visible \{ outline: 2px solid var\(--accent\)/.test(css)) bad.push('the global keyboard focus ring is gone');
  return bad;
}

test('C1-C3. two links to /settings named Settings, only for a signed-in visitor, drawn with the gear', () => {
  assert.deepEqual(navProblems(NAV), []);
  assert.equal(EN.NAV_SETTINGS_LABEL, 'Settings');
});

test('C4. the cog is 28 px on the bar, a 44 px target on the phone, readable, accent on its own page, and nothing removes the focus ring', () => {
  assert.deepEqual(cssProblems(CSS), []);
});

test('C5. planted defects are caught', () => {
  const mutN = (from: string | RegExp, to: string, all = false) => { const o = all ? NAV.split(from as string).join(to) : NAV.replace(from, () => to); assert.notEqual(o, NAV, `mutation did not apply: ${String(from)}`); return o; };
  const mutC = (from: string | RegExp, to: string) => { const o = CSS.replace(from, () => to); assert.notEqual(o, CSS, `mutation did not apply: ${String(from)}`); return o; };
  const guard = '{!authLoading && user && <Link href="/settings" className={`tnav-cog';
  for (const [name, src] of [
    ['cog shown signed out (guard removed on one bar)', mutN(guard, '{!authLoading && <Link href="/settings" className={`tnav-cog')],
    ['cog shown while auth loads', mutN(guard, '{user && <Link href="/settings" className={`tnav-cog')],
    ['only one bar has the cog', mutN(/\n\s*\{!authLoading && user && <Link href="\/settings" className=\{`tnav-cog[^\n]*\n(?=[\s\S]*\{!authLoading && user && <Link href="\/settings" className=\{`tnav-cog)/, '\n')],
    ['links to another page', mutN('<Link href="/settings" className={`tnav-cog', '<Link href="/account" className={`tnav-cog', true)],
    ['draws the sun-like icon', mutN('<IconGear size={18} /></Link>', '<NavSettings size={18} /></Link>', true)],
    ['no accessible name', mutN("aria-label={t('NAV_SETTINGS_LABEL')} title={t('NAV_SETTINGS_LABEL')} aria-current", "title={t('NAV_SETTINGS_LABEL')} aria-current", true)],
    ['current page not announced', mutN("aria-current={isActive(pathname, '/settings') ? 'page' : undefined} data-testid=\"tnav-settings-cog\"", 'data-testid="tnav-settings-cog"', true)],
  ] as const) assert.notDeepEqual(navProblems(src), [], `NOT caught: nav ${name}`);
  for (const [name, css] of [
    ['phone target 28 px', mutC('width: 44px; height: 44px; margin: -3px -6px -3px 0;', 'width: 28px; height: 28px; margin: 0;')],
    ['faint colour again', mutC(/(\.tnav-cog \{[^}]*)color: var\(--txt2\)/, '$1color: var(--txt3)')],
    ['focus ring removed on the cog', mutC('[data-design="terminal"] .tnav-cog:hover,', '[data-design="terminal"] .tnav-cog:focus-visible { outline: none; }\n[data-design="terminal"] .tnav-cog:hover,')],
    ['global ring gone', mutC('*:focus-visible { outline: 2px solid var(--accent)', '*:focus-visible { outline: 0 solid var(--accent)')],
  ] as const) assert.notDeepEqual(cssProblems(css), [], `NOT caught: css ${name}`);
});
