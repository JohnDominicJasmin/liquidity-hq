/* QA: PR #3307, an unknown squeeze score is sent to the AI as "unavailable", never "0/100".
 *   T1  every place that puts the score into AI context text is guarded by sq.enough
 *   T2  CONTROL: the three places are found, so T1 is not passing on an empty search
 * Structure only: the context builders live inside components. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const files = ['app/(main)/arena/page.tsx', 'components/GrokChat.tsx'];
const uses = files.flatMap((f) => read(f).split('\n').filter((l) => /sq\.score\s*(\+\s*'\/100|\}\/100)/.test(l)).map((l) => ({ f, l: l.trim() })));

test('T2. CONTROL: the three score-to-text places are found', () => {
  assert.equal(uses.length, 3, uses.map((u) => u.f + ': ' + u.l).join('\n'));
});

test('T1. each of them says unavailable when there are too few inputs', () => {
  for (const { f, l } of uses) {
    assert.match(l, /sq\.enough \?/, `${f}: the score is sent without asking whether it is known: ${l}`);
    assert.match(l, /'(Score )?unavailable'/, `${f}: no "unavailable" word: ${l}`);
  }
});
