/* QA: PR #3237: the page's language is saved on the account once, and sent with the sign-up and magic-link requests. LanguageSync saves it once per account when the saved settings have been read (settingsLoadStatus 'ready'), the user is signed in, settings.language is empty and the page is not English;
 * the login page passes options.data.lang for non-English only. G1-G2 run the guard lines (cut from the component) over a grid; G3 the login page's three requests; G4 what must stay as it was. WHAT THIS CANNOT PROVE: the components in a browser, Auth keeping the metadata, or the email template.*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SYNC = read('components/LanguageSync.tsx');
const a = SYNC.indexOf('if (!user || settingsLoadStatus'); assert.ok(a > 0, 'CONTROL: the save effect was not found');
const effect = SYNC.slice(a, SYNC.indexOf('saveLanguage(locale);', a) + 'saveLanguage(locale);'.length);   /* LIST 2 (X1): the write goes through useSaveLanguage, which saves the setting and the account metadata together */
const GUARD1 = "if (!user || settingsLoadStatus !== 'ready' || settings.language) return;"; const GUARD2 = "if (savedFirstLanguageFor.current === user.id) return;"; const GUARD_EN = "if (locale === 'en') return;";

type S = { user: { id: string } | null; status: string; language: string | null; locale: string };
function runEffects(states: S[]) {
  const saved: string[] = []; const ref = { current: null as string | null };
  const body = new Function('state', 'savedFirstLanguageFor', 'saveLanguage', 'const { user, settingsLoadStatus, locale } = state; const settings = { language: state.language };\n' + effect);
  for (const s of states) body(s, ref, (l: string) => saved.push(`${s.user?.id}:${l}`));
  return saved;
}
const base: S = { user: { id: 'u1' }, status: 'ready', language: null, locale: 'ko' };
const withStatus = (s: S) => ({ ...s, settingsLoadStatus: s.status }) as unknown as S;

test('G1. the guards are exactly the ones in the component, and the effect saves the page\'s language through update()', () => {
  assert.ok(effect.includes(GUARD1) && effect.includes(GUARD2) && effect.includes(GUARD_EN), 'a guard changed: ' + effect.slice(0, 260));
  assert.ok(effect.endsWith('saveLanguage(locale);') && effect.includes('savedFirstLanguageFor.current = user.id;'), 'the account is not marked before the save');
  assert.ok(effect.indexOf(GUARD_EN) < effect.indexOf('saveLanguage(locale);'), 'English must be turned away before the save');
});
test('G2. saves once per user id; not when a language is already set; not for English; not before the settings are read; not signed out; another account saves again', () => {
  const R = (...ss: S[]) => runEffects(ss.map(withStatus));
  assert.deepEqual(R(base), ['u1:ko']);
  assert.deepEqual(R(base, base, { ...base, locale: 'ko' }), ['u1:ko'], 'saved twice for one account');
  assert.deepEqual(R({ ...base, language: 'ru' }), [], 'overwrote a saved language');
  assert.deepEqual(R({ ...base, language: '' }), ['u1:ko'], 'an empty string is not a language');
  assert.deepEqual(R({ ...base, locale: 'en' }), [], 'English was saved');
  for (const st of ['idle', 'loading', 'error', 'timeout', 'failed']) assert.deepEqual(R({ ...base, status: st }), [], `saved while ${st}`);
  assert.deepEqual(R({ ...base, user: null }), [], 'saved with nobody signed in');
  assert.deepEqual(R(base, { ...base, user: { id: 'u2' } }), ['u1:ko', 'u2:ko'], 'a second account on this browser was skipped');
  assert.deepEqual(R({ ...base, status: 'loading' }, base), ['u1:ko'], 'it did not wait for ready and then save');
  for (const l of ['ko', 'zh', 'ru', 'ar', 'vi', 'pt-BR']) assert.deepEqual(R({ ...base, locale: l }), [`u1:${l}`], l);
});
test('G3. the login page sends the language with the sign-up and the two magic-link requests for non-English only, and the formula is exactly that', () => {
  const L = read('app/(main)/login/page.tsx'); const line = L.split('\n').find((x) => x.includes('const langData ='))!; assert.ok(line, 'langData is gone');
  assert.ok(line.includes("locale !== 'en' ? { data: { lang: locale } } : {}"), line);
  const langData = (locale: string) => (locale !== 'en' ? { data: { lang: locale } } : {});
  assert.deepEqual(langData('ko'), { data: { lang: 'ko' } }); assert.deepEqual(langData('en'), {}); assert.deepEqual(Object.keys(langData('en')), []);
  assert.equal(L.split('...langData').length - 1, 3, 'the language must ride on exactly the sign-up and the two magic-link requests');
  for (const call of ['sb.auth.signUp({', 'sb.auth.signInWithOtp({']) { let from = 0, n = 0; for (;;) { const at = L.indexOf(call, from); if (at < 0) break; n++; assert.ok(L.slice(at, at + 700).includes('...langData'), `${call} at ${at} does not carry the language`); from = at + 1; } assert.ok(n >= 1, call); }
  assert.ok(L.includes('const { t, locale } = useLabels();'), 'the page does not read the locale');
});
test('G4. the password reset and the plain re-send of a sign-up link are unchanged (no language), the account metadata write is best effort, and English is never written to it', () => {
  const L = read('app/(main)/login/page.tsx'); for (const m of L.matchAll(/sb\.auth\.resend\(\{[^)]*\)/g)) assert.ok(!m[0].includes('langData'), 'the sign-up resend carries the language: ' + m[0].slice(0, 80));
  assert.ok(!read('app/(main)/forgot-password/page.tsx').includes('langData'), 'the password reset request carries the language');
  const save = read('lib/useSaveLanguage.ts');   /* LIST 2 (X1): one place writes the setting and the metadata together; the pickers may save English, the first-save effect never does (guard above) */
  assert.ok(/auth\.updateUser\(\{ data: \{ lang: l \} \}\)\.catch\(/.test(save), 'the metadata write is not best effort'); assert.ok(save.includes('update({ language: l });') && save.includes('writeLanguageMeta(l);') && save.includes('if (!user) return;'), 'the setting and the metadata are not written together, signed in only');
  assert.equal(SYNC.includes('auth.updateUser('), false, 'LanguageSync writes the metadata itself again (it must go through useSaveLanguage)');
});
