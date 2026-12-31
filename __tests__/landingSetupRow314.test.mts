/* QA (1 Jan): the landing page's "setup" evidence row has no hover text (#3778, row 314 of #3767). It was English on every landing and only for a mouse; the row's note already says how many of the three signals are in.
 *   H1  the setup row in components/LandingTerminal.tsx carries no `title` (its `title:` is undefined, and it is the only `title:` inside the row), while the note still says "N of 3" through the translated notes
 *   H2  "Signals in" is written nowhere in the components, the landing dictionaries or the app pages
 *   H3  the row renderer still takes its hover text from the row (other rows may have one), so the removal is the row's, not the renderer's
 * WHAT IT CANNOT PROVE: the landing page at 390/768/1280 in the five languages (the browser cells). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const L = read('components/LandingTerminal.tsx');

test('landingSetupRow314 H1. the setup row has no hover text, and keeps its translated "N of 3" note', () => {
  const a = L.indexOf('{ label: lr.rows.setup,'); const z = L.indexOf('},', L.indexOf('title:', a));
  assert.ok(a > 0 && z > a, 'CONTROL: the setup row was not found');
  const row = L.slice(a, z + 2);
  assert.equal((row.match(/\btitle:/g) ?? []).length, 1, 'the row must have no title but the explicit undefined');
  assert.ok(/title: undefined \},$/.test(row), 'the row\'s title is not undefined');
  assert.ok(row.includes("lr.notes.nOf3.replace('{n}', String(sq.signalsPresent))"), 'the note no longer says how many signals are in (translated)');
  assert.ok(row.includes('state: (d && sq.signalsPresent >= 1) ? undefined : (feedPending ?'), 'CONTROL: the row\'s state rule moved (this cell cut the right row)');
});

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
    const rel = `${dir}/${name}`; const st = statSync(new URL(`../${rel}`, import.meta.url));
    if (st.isDirectory()) { if (name !== 'node_modules') walk(rel, out); } else if (/\.(tsx?|json)$/.test(name)) out.push(rel);
  }
  return out;
}
test('landingSetupRow314 H2. "Signals in" is written nowhere in the components, the i18n dictionaries or the app pages', () => {
  const files = [...walk('components'), ...walk('lib/i18n'), ...walk('app/(main)')];
  assert.ok(files.length > 100 && files.includes('components/LandingTerminal.tsx'), `CONTROL: the scan covered ${files.length} files, including the landing page`);
  const hits = files.filter((f) => /Signals in\b/.test(read(f)));
  assert.deepEqual(hits, [], `"Signals in" is back in ${hits.join(', ')}`);
});

test('landingSetupRow314 H3. the row renderer still reads the hover text from the row', () => {
  assert.ok(L.includes('<div key={row.label} title={row.title} style='), 'the renderer no longer passes the row\'s own title (other rows may carry one)');
  assert.ok(L.includes('title?: string; state?:'), 'the row type lost its optional title');
});
