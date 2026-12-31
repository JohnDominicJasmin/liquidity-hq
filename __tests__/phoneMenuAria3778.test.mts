/* QA (1 Jan): the two phone chart menu openers (More timeframes, Layers) announce what they are (#3778 follow-up, row 334): the list is a labelled group, not a dialog, so its opener says it expands and does NOT promise a dialog (a screen reader would announce one that is not there).
 *   A1  both openers carry aria-expanded and no aria-haspopup; the lists are role="group" and never role="dialog"
 * WHAT IT CANNOT PROVE: what a screen reader says. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const chart = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('phoneMenuAria3778 A1. the phone menu openers say aria-expanded, never aria-haspopup="dialog"; the lists are groups', () => {
  for (const [name, expanded] of [['More timeframes', "aria-expanded={phoneMenu === 'tf'}"], ['Layers', "aria-expanded={phoneMenu === 'layers'}"]] as const) {
    const at = chart.indexOf(expanded); assert.ok(at > 0, `CONTROL: the ${name} opener was not found`);
    const open = chart.lastIndexOf('<button', at), close = chart.indexOf('>', at);
    const tag = chart.slice(open, close + 1); assert.ok(tag.startsWith('<button'), `CONTROL: the ${name} opener tag was not cut out`);
    assert.equal(/aria-haspopup/.test(tag), false, `${name}: the opener promises a popup (${tag.replace(/\s+/g, ' ').slice(0, 160)})`);
  }
  assert.equal(chart.includes('aria-haspopup="dialog"'), false, 'a chart control still announces a dialog');
  const listLine = chart.split('\n').find((l) => l.includes('className={`klc-pmenu klc-pmenu-${phoneMenu}`}')); assert.ok(listLine, 'CONTROL: the phone menu list was not found');
  assert.ok(listLine!.includes('role="group"'), 'the phone menu lists are not groups');
  assert.equal(/klc-pmenu[^>\n]*role="dialog"|role="dialog"[^>\n]*klc-pmenu/.test(chart), false, 'a phone menu is a dialog again');
});
