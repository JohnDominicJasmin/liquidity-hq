/* QA: PR #2826 (#1263 owner item 67), re-anchored on #3265 (path 18). The signed-out signal lock line and its button read labels.
 *   S1 the component shows the two labels (the line is ARENA_SIGNED_OUT_LOCK_LINE2, which takes the coin lists as placeholders from planCopyVars), keeps the sign-up address, and prints neither English sentence itself
 *   S2 the shipped English, filled with the real planCopyVars, says what the lock copy says (the list punctuation may differ: "BTC, ETH, and SOL" from Intl.ListFormat, "BTC, ETH, SOL" in the code's own fallback), both keys are registered, and all five languages have held rows */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signalLockCopy } from '../lib/signalCoinGate';
import { planCopyVars } from '../lib/planCopyVars';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k) => String(v[k] ?? `{${k}}`));
const bare = (s: string) => s.replace(/,? and /g, ', ');

test('S1. the signed-out line and button are labelled, and the link is the sign-up one', () => {
  const src = read('components/EMASignal.tsx');
  assert.ok(src.includes("{t('ARENA_SIGNED_OUT_LOCK_LINE2', planCopyVars(locale))}</span>"));
  assert.ok(src.includes("{t('ARENA_SIGNED_OUT_LOCK_CTA')}</Link>"));
  assert.ok(src.includes('href={coin ? signInWallHref(') && src.includes(': copy.href} data-testid="signal-locked-link"'));
  assert.equal(/\{copy\.(text|cta)\}/.test(src), false, 'the untranslated copy is still printed');
  assert.equal(signalLockCopy('signed_out').href, '/login?signup=1&next=/arena');
});

test('S2. English matches, keys registered, five languages held', () => {
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  const copy = signalLockCopy('signed_out');
  const shown = fill(en.ARENA_SIGNED_OUT_LOCK_LINE2, planCopyVars('en'));
  assert.ok(!/\{\w+\}/.test(shown), 'a placeholder is left in the shown line: ' + shown);
  assert.equal(bare(shown), bare(copy.text), 'the label and the code\'s own fallback say different things');
  assert.ok(/signals cover BTC only/.test(shown) && /Sign up free for BTC, ETH, and SOL/.test(shown), shown);
  assert.equal(en.ARENA_SIGNED_OUT_LOCK_CTA, copy.cta);
  const keys = read('lib/labelKeys.ts');
  const sql = read('supabase/migrations/20261130j_labels_signed_out_signal_lock.sql') + read('supabase/migrations/20261214zw_labels_plan_limits_copy.sql');
  for (const k of ['ARENA_SIGNED_OUT_LOCK_LINE2', 'ARENA_SIGNED_OUT_LOCK_CTA']) {
    assert.ok(keys.includes(`'${k}'`), k);
    for (const locale of ['en', 'ko', 'zh', 'ru', 'ar']) assert.equal(sql.split(`('${k}','${locale}',`).length - 1, 2, `${k}/${locale}: PROD and DEV`);
  }
});
