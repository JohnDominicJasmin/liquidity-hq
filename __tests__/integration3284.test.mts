/* QA: PR #3284 (the rest group merged into dev, with the payments group inside; 15 conflicts). The hard resolutions are read as source, since a screen test cannot run here.
 *   I1  Alerts: deleting an alert goes off the screen, is deleted on the server when the Undo time runs out, Undo puts back ONLY that row at its place in the CURRENT list, a refused or failed delete puts it back with its reason; the request carries the 15 s deadline
 *   I2  Alerts: "Replace oldest alert" deletes the oldest (with the deadline, in a try with a catch) and only then adds the new one
 *   I3  Journal: deleting a rule or a thesis saves the CURRENT list when the Undo time runs out; Undo puts back one row into the current list
 *   I4  Change email: one POST to /api/account/email with the 30 s deadline; sent = the neutral line naming the typed address (never says the address exists); "sign in again" is remembered; a pending change is shown from the account
 *   I5  the held migration 20261215c: NOT YET APPLIED, ACCOUNT_EMAIL_CHANGE_SENT3 in five languages, PROD and DEV equal, {email} kept, English equal to the default
 * WHAT THIS CANNOT PROVE: any of it drawn on a screen (the full browser run on the PR head does that), or the server side of the email change (accountRoutes pins).
 * NOT A PIN, A FINDING: the price box. The merged Alerts page fills the box with the LIVE price until the visitor types (paPriceTyped), the rest group's behaviour; #2989 (PM, 2026-12-10) makes the box start EMPTY. Both cannot hold; nothing here asserts either. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/^[ \t]*\/\/.*$/gm, '').replace(/[ \t]\/\/ .*$/gm, '');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const ALERTS = strip(read('app/(main)/alerts/page.tsx'));
const block = (s: string, from: string, len: number) => { const i = s.indexOf(from); assert.ok(i > 0, `CONTROL: ${from.slice(0, 40)} not found`); return s.slice(i, i + len); };

test('I1. alert delete: off the screen, the server delete SENT AT ONCE, Undo asks the server to put it back, failures restore with the reason, 15 s deadlines', () => {
  /* RE-ANCHORED 2026-12-26 (#3625, PM): the delete used to go out when the Undo time ran out and was lost when the page closed (QA run 51863563398). Now it is sent in the same handler as the toast, and the Undo asks for the row back (PATCH restore). */
  const d = block(ALERTS, 'const deletePriceAlert = (id: number) => {', 900);
  assert.ok(/const putItBack = \(\) => setPriceAlerts\(prev => putBack\(prev, item, index, a => a\.id\)\);/.test(d), 'Undo does not put back one row into the current list');
  assert.ok(/setPriceAlerts\(prev => prev\.filter\(a => a\.id !== id\)\);/.test(d), 'the row is not taken off the screen first');
  const sent = d.indexOf('const sent = removePriceAlert(id, putItBack);'), start = d.indexOf('undo.start(');
  assert.ok(sent >= 0 && start > sent, 'the server delete is not sent before the toast timer starts');
  assert.ok(/undo\.start\(\(\) => sent\.then\(\(\) => undefined\), \(\) => \{ void restorePriceAlert\(id, sent, putItBack\); \}, 'alert'\)/.test(d), 'the toast\'s time-up step does more than wait for the delete, or the Undo does not ask the server to put the row back');
  const r = block(ALERTS, 'const removePriceAlert = async (id: number, putItBack: () => void): Promise<boolean> => {', 900);
  assert.ok(/method: 'DELETE'/.test(r) && /signal: deadlineSignal\(15_000\)/.test(r), 'the delete has no 15 s deadline');
  assert.ok(/if \(!res\.ok\) \{ putItBack\(\); setPaError\(/.test(r) && /\} catch \{\s*putItBack\(\);\s*setPaError\(t\('ALERTS_REMOVE_ALERT_FAILED'\)\);/.test(r), 'a refused or failed delete does not put the row back with its reason');
  const u = block(ALERTS, 'const restorePriceAlert = async (id: number, sent: Promise<boolean>, putItBack: () => void) => {', 1200);
  assert.ok(/method: 'PATCH'/.test(u) && /restore: true/.test(u) && /signal: deadlineSignal\(15_000\)/.test(u), 'the put-back is not a PATCH { restore: true } with a 15 s deadline');
  assert.ok(u.indexOf('await sent') >= 0 && u.indexOf('await sent') < u.indexOf('fetch('), 'the put-back is sent before the delete has answered');
  assert.ok(/UNDO_FAILED/.test(u), 'a refused put-back does not say UNDO_FAILED');
});

test('I2. Replace oldest alert: delete the oldest with a deadline inside a try, then add', () => {
  const r = block(ALERTS, 'const removeOldestAndAdd = async () => {', 1000);
  assert.ok(/if \(!oldestAlert\) return;/.test(r) && /try \{/.test(r) && /method: 'DELETE'/.test(r) && /signal: deadlineSignal\(15_000\)/.test(r), 'the delete lost its deadline or its try');
  const del = r.indexOf("method: 'DELETE'"), add = r.indexOf('await addPriceAlert()'); assert.ok(del > 0 && add > del, 'the new alert is added before the oldest is gone'); /* RE-ANCHORED 2026-12-25 (#3589 J4): the add is now `if (await addPriceAlert()) return;` and a failed add creates the removed alert again; the order (delete first, then add) is the rule */ const r2 = block(ALERTS, 'const removeOldestAndAdd = async () => {', 2800); assert.ok(/if \(await addPriceAlert\(\)\) return;/.test(r2) && /coin: removed\.coin, target_price: removed\.target_price/.test(r2), 'a failed add no longer puts the removed alert back'); assert.equal([...r.matchAll(/addPriceAlert\(/g)].length, 1, 'the new alert is added from more than one place in the replace step');
  assert.ok(/if \(!res\.ok\) \{ setPaError\(t\('ALERTS_REMOVE_ALERT_FAILED'\)\); setPaAdding\(false\); return; \}/.test(r) && /\} catch \{\s*setPaError\(t\('ALERTS_REMOVE_ALERT_FAILED'\)\); setPaAdding\(false\); return;/.test(r), 'a failed delete does not stop before the add, or leaves the form on "Adding..."');
});

test('I3. Journal: a deleted rule or thesis saves the current list after the Undo time; Undo puts back one row', () => {
  const j = strip(read('components/TradeJournal.tsx'));
  assert.ok(/undo\.start\(\(\) => persistRules\(currentRules\(\)\), \(\) => persistRules\(putBack\(currentRules\(\), item, index, r => r\.id\)\), 'rule'\)/.test(j), 'rule delete or its Undo changed');
  assert.ok(/undo\.start\(\(\) => saveTheses\(currentTheses\(\)\), \(\) => saveTheses\(putBack\(currentTheses\(\), item, index, th => th\.id\)\), 'thesis'\)/.test(j), 'thesis delete or its Undo changed');
  assert.ok(/showRules\(rules\.filter\(r => r\.id !== id\)\);/.test(j) && /showTheses\(theses\.filter\(th => th\.id !== id\)\);/.test(j), 'the row is not taken off the screen first');
  assert.ok(/\{undo\.inlineFor\('rule'\)\}/.test(j) && /\{undo\.inlineFor\('thesis'\)\}/.test(j), 'the inline Undo spots are gone');
});

test('I4. Change email: one POST with a deadline, a neutral sent line naming the typed address, sign-in-again remembered, a pending change shown', () => {
  const c = strip(read('components/ChangeEmail.tsx'));
  assert.equal([...c.matchAll(/fetch\('\/api\/account\/email'/g)].length, 1, 'not exactly one request');
  assert.ok(/method: 'POST'/.test(c) && /signal: deadlineSignal\(30_000\)/.test(c), 'the request is not a POST with the 30 s deadline');
  assert.ok(/if \(r\.ok\) \{ setSentTo\(next\); setValue\(''\); \}/.test(c) && /t\('ACCOUNT_EMAIL_CHANGE_SENT4', \{ email: sentTo \}\)/.test(c), 'the sent line does not name the typed address');   // #3583 K3: SENT4, worded to hold with "secure email change" on or off
  assert.ok(/code === 'recent_signin_required'/.test(c) && /sessionStorage\.setItem\(REOPEN_KEY, `email:\$\{next\}`\)/.test(c) && /setNeedsSignIn\(true\)/.test(c), 'sign-in-again is not remembered');
  assert.ok(/data-testid="email-change-pending"/.test(c) && /new_email/.test(c), 'a pending change is not shown');
  assert.equal(/friendlyAuthError/.test(c), false, 'a client-side auth error text is back');
  assert.ok(/\{email\}/.test(EN.ACCOUNT_EMAIL_CHANGE_SENT3) && /^If \{email\} can be used/.test(EN.ACCOUNT_EMAIL_CHANGE_SENT3) && /^If \{email\} can be used/.test(EN.ACCOUNT_EMAIL_CHANGE_SENT4), 'the sent line no longer says "if ... can be used" (it must not confirm the address exists)');
  assert.ok(read('lib/labelKeys.ts').includes("'ACCOUNT_EMAIL_CHANGE_SENT3'") && read('lib/labelKeys.ts').includes("'ACCOUNT_EMAIL_CHANGE_SENT4'"), 'the key is not registered');
});

test('I5. held migration 20261215c: NOT YET APPLIED, SENT3 x five languages in PROD and DEV, {email} kept, English equal to the default', () => {
  const sql = read('supabase/migrations/20261215c_labels_email_change_names_address.sql'); assert.match(sql, /NOT YET APPLIED/);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p);
  for (const [name, b] of [['PROD', sql.slice(p, d)], ['DEV', sql.slice(d)]] as const) {
    const rows = [...b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)];
    assert.deepEqual([...new Set(rows.map((r) => r[1]))], ['ACCOUNT_EMAIL_CHANGE_SENT3'], `${name}: keys`);
    assert.deepEqual(rows.map((r) => r[2]).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: locales`);
    assert.equal(rows.find((r) => r[2] === 'en')![3].replace(/''/g, "'"), EN.ACCOUNT_EMAIL_CHANGE_SENT3, `${name}: English differs from the default`);
    for (const r of rows) assert.ok(r[3].includes('{email}'), `${name}: ${r[2]} lost {email}`);
    for (const r of rows.filter((x) => x[2] !== 'en')) assert.notEqual(r[3], rows.find((x) => x[2] === 'en')![3], `${name}: ${r[2]} is English`);
    assert.match(b, /on conflict \(key, locale\) do update set value = excluded\.value/, `${name}: not an upsert`);
  }
});
