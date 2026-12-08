/* QA: PR #2941, pressing on from a translated home page keeps its language. The real save function runs against a stand-in storage; the press handler is cut from
 * components/LandingContent.tsx and run. The browser behaviour is covered by a separate run. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { saveLocaleIfNoneChosen } from '../lib/labels.ts';
import { offeredLocaleFromPath } from '../lib/locales.ts';

const store = new Map<string, string>(); let blocked = false;
const fake = { getItem: (k: string) => { if (blocked) throw new Error('blocked'); return store.get(k) ?? null; }, setItem: (k: string, v: string) => { if (blocked) throw new Error('blocked'); store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true });
after(() => { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete (globalThis as { localStorage?: unknown }).localStorage; });
beforeEach(() => { store.clear(); blocked = false; });

test('a language is saved only when none was ever chosen; English counts as a choice', () => {
  saveLocaleIfNoneChosen('ko');
  assert.deepEqual([...store.values()], ['ko']);
  saveLocaleIfNoneChosen('zh');
  assert.deepEqual([...store.values()], ['ko'], 'a stored choice was replaced');
  store.clear(); const key = 'lhq_lang_v1'; store.set(key, 'en'); saveLocaleIfNoneChosen('ru');
  assert.equal(store.get(key), 'en');
  store.clear(); blocked = true;
  assert.doesNotThrow(() => saveLocaleIfNoneChosen('ko'));
  assert.equal(store.size, 0);
});

test('only a press on a link into the app saves: not the home pages, not outside addresses, not a plain element', () => {
  const src = readFileSync(new URL('../components/LandingContent.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const from = src.indexOf('const keep = (e: MouseEvent) => {'); const to = src.indexOf('saveLocaleIfNoneChosen(locale);\n    };', from);
  assert.ok(from >= 0 && to > from, 'CONTROL: the press handler was not found');
  const code = (nodeModule as unknown as { stripTypeScriptTypes: (c: string) => string }).stripTypeScriptTypes(src.slice(from, to) + 'saveLocaleIfNoneChosen(locale);\n    };');
  const saved: string[] = [];
  const keep = new Function('offeredLocaleFromPath', 'saveLocaleIfNoneChosen', 'locale', `${code}\nreturn keep;`)(offeredLocaleFromPath, (l: string) => saved.push(l), 'ko') as (e: unknown) => void;
  const press = (href: string | null) => keep({ target: { closest: () => (href === null ? null : { getAttribute: () => href }) } });
  for (const href of [null, '/', '/ko', '/zh', '/ru', '#pricing', 'https://t.me/x', 'mailto:a@example.test']) press(href);
  assert.deepEqual(saved, [], 'saved for a press that does not go into the app');
  for (const href of ['/login', '/learn', '/dashboard', '/upgrade?plan=pro']) press(href);
  assert.deepEqual(saved, ['ko', 'ko', 'ko', 'ko']);
});
