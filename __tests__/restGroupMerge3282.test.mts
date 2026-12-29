/* QA: PR #3282 (dev merged into release/rest-group, 12 conflicted files). Both sides' behaviour has to survive each resolution; these read the merged files.
 *   M1  Alerts: the muted-until line keeps the Unmute button AND prints the time in the page language (dateLocale(locale)); Unmute clears that one type
 *   M2  alert-prefs route: clearing a mute returns before the cap check; the cap check still runs when an alert is turned on; both refusals keep their shape
 *   M3  Telegram webhook: the link reply (already / connectedReply) uses the page button from the group (pageButton), no old alertsButton() / upgradeButton() is left
 *   M4  GrokChat: the rate-limit refusal puts the question back WITHOUT a retry and prints the reset time in the page language, never the server's English; the other put-backs keep a retry
 *   M5  Briefing: the daily limit (reset time in the page language), 503 (unavailable), 504 and 502 branches are all there, in that order, and no server text is shown
 *   M6  Arena: the stale re-run keeps its note while the page settles, drops it for another coin or timeframe after the settle time, never re-runs on the page that wrote it; the saved read carries tf and mode
 *   M7  migration 20261209a: ONE file, the 3 keys x 5 languages x 2 blocks = 30 rows, NOT YET APPLIED, English equal to the defaults
 * WHAT THIS CANNOT PROVE: any of it drawn on a screen, or the timing of the settle wait in a real browser (the runner pictures and the page-2 runs show the stale note on its own PRs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/* comments are removed only where they START a line or follow code after whitespace: a '/*' inside a string (a path glob) must not swallow the code after it */
const strip = (s: string) => s.replace(/^[ 	]*\/\*[\s\S]*?\*\//gm, '').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/^[ 	]*\/\/.*$/gm, '').replace(/[ 	]\/\/ .*$/gm, '');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

test('M1. Alerts: the muted-until line has its Unmute button and the time follows the page language', () => {
  const s = strip(read('app/(main)/alerts/page.tsx'));
  assert.ok(/t\('ALERTS_TYPE_MUTED_UNTIL', \{ time: new Date\(typeMutes\[c\.key\]\)\.toLocaleTimeString\(dateLocale\(locale\), \{ hour: '2-digit', minute: '2-digit' \}\) \}\)/.test(s), 'the muted-until time does not follow the page language');
  assert.ok(/data-testid=\{`type-unmute-\$\{c\.key\}`\} onClick=\{\(\) => clearTypeMute\(c\.key\)\}/.test(s), 'the Unmute button no longer clears that one type');
  assert.ok(/const \{ t, locale \} = useLabels\(\)/.test(s) && /useUndoDelete\(\)/.test(s), 'the page lost the locale or the undo hook in the merge');
  assert.ok(/clearTypeMute: true/.test(s), 'the Unmute call no longer sends clearTypeMute');
});

test('M2. alert-prefs: clearing a mute comes first, the cap still guards turning alerts on', () => {
  const s = strip(read('app/api/alert-prefs/route.ts'));
  const clear = s.indexOf('if (clearTypeMute === true)'); const cap = s.indexOf('await capRefusal(db, userId, key)');
  assert.ok(clear > 0 && cap > clear, `order: clear ${clear}, cap ${cap}`);
  const capBlock = s.slice(s.lastIndexOf('\n', cap - 80), cap + 260); assert.ok(/muted/.test(capBlock) && /error: refusal\.error, cap: refusal\.cap \}, \{ status: 400 \}/.test(capBlock), 'the cap refusal lost its shape or its muted guard');
  assert.ok(/isTypeMuteRuleKey\(key\)/.test(s) && /error: 'key required' \}, \{ status: 400 \}/.test(s), 'clearing a mute no longer checks the key is a type-mute rule');
});

test('M3. Telegram webhook: the group\'s page button everywhere, no old button helper left', () => {
  const s = strip(read('app/api/telegram/webhook/route.ts'));
  assert.equal(/\balertsButton\(|\bupgradeButton\(/.test(s), false, 'an old alertsButton() or upgradeButton() is left');
  assert.ok(/function pageButton\(path: '\/alerts' \| '\/upgrade'\)/.test(s), 'pageButton is gone');
  assert.ok(/already = !!linked\?\.length/.test(s) && /if \(already && codeRow\?\.user_id\) \{ const r = await connectedReply\(admin, codeRow\.user_id, false\); await finish\(r\.text, r\.extra\); \}/.test(s), 'a used link no longer answers with the connected reply');
  assert.equal([...s.matchAll(/was already used\. Press Connect Telegram in the app for a new one\.', pageButton\('\/alerts'\)/g)].length, 2, 'an expired-link reply lost its Alerts button (there are two)');
  assert.ok(/extra: pageButton\('\/upgrade'\)/.test(s) && /const done = await connectedReply\(admin, claimed\.user_id, true\)/.test(s), 'the Free-plan or claim reply changed');
});

test('M4. GrokChat: the rate-limit refusal puts the question back with no retry and names the reset time in the page language', () => {
  const s = strip(read('components/GrokChat.tsx'));
  const i = s.indexOf("t('CHAT_RATE_LIMIT_RESETS'"); assert.ok(i > 0, 'CONTROL: the rate-limit line is gone'); const blk = s.slice(i - 260, i + 320);
  assert.ok(/putBack\(false\);/.test(blk), 'the rate-limit refusal does not put the question back without a retry');
  assert.ok(/time: nextResetLocalTime\(locale\)/.test(blk), 'the reset time does not follow the page language');
  assert.equal(/j\??\.error|data\.error|j\.message/.test(blk), false, 'the server\'s English reaches the screen on a rate limit');
  assert.ok(/putBack\(true\); setShowLoginModal\(true\)/.test(s) && /\n      putBack\(true\);/.test(s), 'the sign-in and network put-backs lost their retry');
  assert.ok(/CHAT_RATE_LIMIT_RESETS/.test(EN.CHAT_RATE_LIMIT_RESETS ? 'CHAT_RATE_LIMIT_RESETS' : '') && /\{time\}/.test(EN.CHAT_RATE_LIMIT_RESETS) && /\{what\}/.test(EN.CHAT_RATE_LIMIT_RESETS), 'the label lost a placeholder');
});

test('M5. Briefing: limit, 503, 504 and 502 branches, no server text', () => {
  const s = strip(read('components/BriefingTerminal.tsx')); const i = s.indexOf("data.code === 'RATE_LIMIT'"); assert.ok(i > 0); const b = s.slice(i, i + 900);
  const order = ["t('BRIEFING_LIMIT', { resetTime: nextResetLocalTime(locale) })", "res.status === 503", "t('AI_ERR_UNAVAILABLE')", "res.status === 504", "t('BRIEFING_TOO_SLOW')", "res.status === 502 && !data.code", "t('BRIEFING_EMPTY')"].map((k) => b.indexOf(k));
  assert.ok(order.every((x) => x > 0) && order.every((x, k) => k === 0 || x > order[k - 1]), `the branches are missing or out of order: ${order}`);
  assert.equal(/setBriefErr\(data\.error|setBriefErr\(e\.message/.test(s), false, 'server or exception text reaches the screen');
});

test('M6. Arena: the stale re-run settles, drops a changed coin or timeframe, never runs on the page that wrote the note; the saved read carries tf and mode', () => {
  const s = strip(read('app/(main)/arena/page.tsx'));
  assert.ok(/const STALE_SETTLE_MS = 8000;/.test(s) && /const STALE_RERUN_MIN_AGE_MS = 3000;/.test(s) && /const STALE_RELOAD_WINDOW_MS = 120_000;/.test(s), 'a stale-run constant changed');
  const at = s.indexOf('if (staleRerunDone.current || !user || planUnsettled || !tfReady) return;'); assert.ok(at > 0, 'CONTROL: the re-run effect is gone'); const e = s.slice(at, at + 2600);
  const order = ['typeof pending.at === \'number\' && pending.at >= staleMountedAt.current', 'Date.now() - (pending.at ?? 0) > STALE_RELOAD_WINDOW_MS', 'pending.coin !== selectedCoin || pending.tf !== readTf', 'Date.now() - staleMountedAt.current > STALE_SETTLE_MS', 'runGate[kind].locked || runGate[kind].disabled', 'age < STALE_RERUN_MIN_AGE_MS', 'runStrategy(kind, strategySelection)'].map((k) => e.indexOf(k));
  assert.ok(order.every((x) => x > 0) && order.every((x, k) => k === 0 || x > order[k - 1]), `the re-run steps are missing or out of order: ${order}`);
  assert.ok(/JSON\.stringify\(\{ kind: mode, coin: selectedCoin, tf: readTf, at: Date\.now\(\) \}\)/.test(s), 'the note no longer records coin, timeframe and mode');
  assert.ok(/tf: readTf, mode: mode === 'deep' \? \('deep' as const\) : \('quick' as const\)/.test(s), 'the saved read lost its timeframe or mode');
  assert.equal([...s.matchAll(/t\('ARENA_STALE_SETTINGS_NOTICE'\)/g)].length, 2, 'the stale note is not on both reads');
  assert.ok(/data-testid="arena-stale-run-again"/.test(s), 'the Run again button lost its test id');
});

test('M7. migration 20261209a: one file, 30 rows (3 keys x 5 languages x 2 projects), NOT YET APPLIED, English equal to the defaults', () => {
  const sql = read('supabase/migrations/20261209a_labels_arena_stale.sql'); assert.match(sql, /NOT YET APPLIED|not yet applied/i);
  const p = sql.indexOf('insert into lhq_labels'), d = sql.indexOf('insert into lhq_dev_labels'); assert.ok(p > 0 && d > p);
  const rows = (b: string) => [...b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)];
  const P = rows(sql.slice(p, d)), D = rows(sql.slice(d)); assert.equal(P.length + D.length, 30, `rows: ${P.length} + ${D.length}`);
  for (const [name, R] of [['PROD', P], ['DEV', D]] as const) {
    assert.deepEqual([...new Set(R.map((r) => r[1]))].sort(), ['ARENA_READ_STALE_CLIENT', 'ARENA_STALE_RUN_AGAIN', 'ARENA_STALE_SETTINGS_NOTICE'], `${name}: keys`);
    for (const k of new Set(R.map((r) => r[1]))) { assert.deepEqual(R.filter((r) => r[1] === k).map((r) => r[2]).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name}: ${k} locales`); assert.equal(R.find((r) => r[1] === k && r[2] === 'en')![3].replace(/''/g, "'"), EN[k], `${name}: ${k} English differs from the default`); }
  }
});
