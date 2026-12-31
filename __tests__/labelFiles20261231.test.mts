/* QA (1 Jan): the label files 20261231a to 20261231n (#3778, rows 322-334 and the owner's orders of 31 Dec). They are read from the files themselves, so a row that goes missing, doubles, loses a placeholder or drifts from the shipped English turns a cell red.
 *   L1  the fourteen files a to n exist, in letter order, and every one is held ("NOT YET APPLIED TO ANY DATABASE"); i and j are the data and function files, the other twelve are label files
 *   L2  rows per file (PROD block and DEV block alike) and English keys per file: 4/64/16/49/4/4/63/4/16/5/4/10 rows, 243 in all
 *   L3  one row per key and language across all twelve files, and no row twice inside a block
 *   L4  every English row (PROD and DEV) equals lib/labelDefaults.en.json, word for word (56 keys)
 *   L5  every {placeholder} is the same set in en, ko, zh, ru (and ar where the key has an ar row)
 *   L6  every key has en, ko, zh and ru; ar rows exist only in d (9 keys), g (7), l (1) and n (2)
 *   L7  no em dash in any row of any language, and none in the English defaults of those keys
 *   L8  item 5 (EU, EEA, UK withdrawal): the owner's exact English for the withdrawal text, the Terms sentences, the purchase note, the renewal and tax notes, the two Privacy texts: default and held row alike
 *   L9  rows 322, 324, 328: Help and About say what the Dashboard and the map show (no 50 markets, no 65, in any language); funding says "per 8 h"; the language note for a mixed list exists in en, ko, zh, ru and not in ar
 *   L10 PM order of 31 Dec: the no-trial notice words, the /upgrade new-account line, the set-up step's description line
 *   L11 rows 331-333: the FAQ data-sources answer, About's two rewritten rows (the value of the Bybit row stays), the funding value of the risk card
 * WHAT IT CANNOT PROVE: that the files were run on a database, that the ko, zh, ru and ar wording is good (only that the placeholders and the language set are right), the pictures. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const dir = new URL('supabase/migrations/', root);
const EN = JSON.parse(readFileSync(new URL('lib/labelDefaults.en.json', root), 'utf8')) as Record<string, string>;
const files = readdirSync(dir).filter((f) => /^20261231[a-o]_/.test(f)).sort();
const labelFiles = files.filter((f) => /_labels_/.test(f));
const sqlOf = (f: string) => readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n');
const letter = (f: string) => f.charAt(8);

type Rows = Map<string, Map<string, string>>;   // key -> locale -> value
const ROW = /\('([A-Za-z0-9_]+)','([a-z]{2}(?:-[A-Z]{2})?)',(E?)'((?:[^']|'')*)'\)/g;
function parse(block: string): { rows: Rows; n: number } {
  const rows: Rows = new Map(); let n = 0;
  for (const m of block.matchAll(ROW)) { n++; if (!rows.has(m[1])) rows.set(m[1], new Map()); rows.get(m[1])!.set(m[2], m[4].replace(/''/g, "'")); }
  return { rows, n };
}
function blocks(f: string) {
  const sql = sqlOf(f);
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('============ DEV');
  assert.ok(p >= 0 && d > p, `${f}: the PROD / DEV block markers were not found: the layout changed`);
  return { prod: parse(sql.slice(p, d)), dev: parse(sql.slice(d)) };
}
const parsed = new Map(labelFiles.map((f) => [letter(f), blocks(f)] as const));
const valueOf = (l: string, key: string, loc: string) => parsed.get(l)!.prod.rows.get(key)?.get(loc);
const devValueOf = (l: string, key: string, loc: string) => parsed.get(l)!.dev.rows.get(key)?.get(loc);

/* an escaped em dash, so no editor or tool turns the character into something else */
const EM_DASH = '—';

test('labelFiles20261231 L1. the fourteen files (a to e, g to o; f was dropped) exist in order and are all held; twelve are label files', () => {
  assert.equal(files.map(letter).join(''), 'abcdeghijklmno', `files found: ${files.join(', ')}`);
  for (const f of files) assert.ok(/NOT YET APPLIED TO ANY DATABASE/.test(sqlOf(f)), `${f} lost its "NOT YET APPLIED TO ANY DATABASE" header`);
  assert.equal(labelFiles.map(letter).join(''), 'abcdeghklmno', `label files: ${labelFiles.join(', ')}`);
  assert.ok(/_data_/.test(files[7]) && letter(files[7]) === 'i', 'i is the data file');
  assert.ok(/_extend_subscription/.test(files[8]) && letter(files[8]) === 'j', 'j is the function file');
});

test('labelFiles20261231 L2. rows per file in the PROD and DEV blocks, and English keys per file', () => {
  const want: Record<string, [number, number]> = { a: [4, 1], b: [64, 16], c: [16, 4], d: [49, 10], e: [4, 1], g: [63, 14], h: [4, 1], k: [16, 4], l: [5, 1], m: [4, 1], n: [10, 2], o: [15, 3] };
  let total = 0;
  for (const [l, [rows, enKeys]] of Object.entries(want)) {
    const b = parsed.get(l); assert.ok(b, `CONTROL: label file ${l} was not parsed`);
    assert.equal(b!.prod.n, rows, `${l}: PROD rows`); assert.equal(b!.dev.n, rows, `${l}: DEV rows`);
    assert.equal([...b!.prod.rows.values()].filter((loc) => loc.has('en')).length, enKeys, `${l}: English keys`);
    total += b!.prod.n;
  }
  assert.equal(total, 254);
});

test('labelFiles20261231 L3. one row per key and language across all twelve files, and none twice inside a block', () => {
  const seen = new Map<string, string>();
  for (const [l, b] of parsed) {
    let distinct = 0;
    for (const [k, loc] of b.prod.rows) for (const lc of loc.keys()) {
      distinct++; const id = `${k}|${lc}`;
      assert.ok(!seen.has(id), `${id} is in file ${seen.get(id)} and in file ${l}`); seen.set(id, l);
    }
    assert.equal(distinct, b.prod.n, `${l}: a key and language appears twice inside the PROD block`);
    let devDistinct = 0; for (const loc of b.dev.rows.values()) devDistinct += loc.size;
    assert.equal(devDistinct, b.dev.n, `${l}: a key and language appears twice inside the DEV block`);
  }
  assert.equal(seen.size, 254);
});

test('labelFiles20261231 L4. every English row, PROD and DEV, equals the shipped default word for word', () => {
  let compared = 0;
  for (const [l, b] of parsed) for (const [name, rows] of [['PROD', b.prod.rows], ['DEV', b.dev.rows]] as const) for (const [k, loc] of rows) {
    const en = loc.get('en'); if (en === undefined) continue;
    assert.ok(k in EN, `${l} ${name} ${k}: no shipped default`);
    assert.equal(en, EN[k], `${l} ${name} ${k}: the held English differs from the shipped default`);
    compared++;
  }
  assert.equal(compared, 116, 'CONTROL: 58 English keys in each of the two blocks');
});

test('labelFiles20261231 L5. the {placeholders} of a key are the same in en, ko, zh, ru and ar', () => {
  const phs = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).slice().sort().join(',');
  let withPh = 0;
  for (const [l, b] of parsed) for (const [name, rows] of [['PROD', b.prod.rows], ['DEV', b.dev.rows]] as const) for (const [k, loc] of rows) {
    const en = loc.get('en'); if (en === undefined) continue;
    const want = phs(en); if (want) withPh++;
    for (const [lc, v] of loc) assert.equal(phs(v), want, `${l} ${name} ${k}/${lc}: the placeholders differ from the English ones (${want || 'none'})`);
  }
  assert.equal(withPh, 2 * 14, 'CONTROL: 14 English keys carry a placeholder, in each of the two blocks');
});

test('labelFiles20261231 L6. every key has en, ko, zh, ru; ar rows only where the file says (d 9, g 7, l 1, n 2, o 3)', () => {
  const ar: Record<string, number> = { d: 9, g: 7, l: 1, n: 2, o: 3 };
  for (const [l, b] of parsed) {
    let arRows = 0;
    for (const [k, loc] of b.prod.rows) {
      for (const lc of ['en', 'ko', 'zh', 'ru']) assert.ok((loc.get(lc) ?? '').length > 0, `${l} ${k}: no ${lc} row`);
      for (const lc of loc.keys()) assert.ok(['en', 'ko', 'zh', 'ru', 'ar'].includes(lc), `${l} ${k}: unexpected language ${lc}`);
      if (loc.has('ar')) arRows++;
    }
    assert.equal(arRows, ar[l] ?? 0, `${l}: ar rows`);
  }
  assert.equal(valueOf('d', 'CHANGELOG_ENGLISH_NOTE3', 'ar'), undefined, 'the language note has no ar row (it never had one)');
  assert.equal(valueOf('g', 'UPGRADE_CHECKOUT_TAX_NOTE', 'ar'), undefined, 'the new tax note has no ar row');
});

test('labelFiles20261231 L7. no em dash in any row of any language, and none in the English defaults of those keys', () => {
  let rows = 0;
  for (const [l, b] of parsed) for (const loc of [...b.prod.rows.values(), ...b.dev.rows.values()]) for (const [lc, v] of loc) { rows++; assert.ok(!v.includes(EM_DASH), `${l} ${lc}: a row has an em dash: ${v.slice(0, 60)}`); }
  assert.equal(rows, 508, 'CONTROL: 254 rows in each block');
  for (const [, b] of parsed) for (const k of b.prod.rows.keys()) assert.ok(!(EN[k] ?? '').includes(EM_DASH), `${k}: the English default has an em dash`);
});

/* ITEM 5 (owner via PM, 31 Dec): the exact English. */
const EU_BODY = 'If you live in the EU, the EEA or the UK, you can withdraw from your subscription within 14 days of your first payment, without giving a reason. Write to support@liquidity-hq.com. You asked us to start right away, so we keep the share of the price for the days you had Pro and return the rest through Whop to the payment method you used, within 14 days. Pro ends when you withdraw. Nothing in this policy removes a right that the law in your country gives you.';
const TERMS_REFUNDS_END = 'Customers in the EU, the EEA and the UK have a 14-day right of withdrawal, described in the Refund Policy.';
const TERMS_BILLING_END = 'Whop is the seller on your receipt and adds the tax that applies in your country.';
const PURCHASE_NOTE = 'Pro starts as soon as your payment is recorded. By paying, you ask us to start right away. Customers in the EU, the EEA and the UK can still withdraw within 14 days and pay only for the days used. Details are in the Refund Policy.';
const RENEW_MONTHLY = 'Renews every month at {price} until you cancel. You can cancel anytime in Settings.';
const RENEW_ANNUAL = 'Renews every year at {price} until you cancel. You can cancel anytime in Settings.';
const TAX_NOTE = 'Any tax for your country is shown at checkout before you pay.';
const PRIVACY_TRANSFER = 'Your account data is stored in South Korea and the site runs from Singapore. Our providers may also process it in other countries, under their data protection terms.';
const PRIVACY_PAYMENT_RECORDS = 'Payment records, with the email address used to pay, are kept as long as tax law requires.';

test('labelFiles20261231 L8. item 5: the owner\'s exact English, in the default and in the held row (PROD and DEV)', () => {
  const heldEn = (k: string) => { const a = valueOf('g', k, 'en'), b = devValueOf('g', k, 'en'); assert.equal(a, b, `${k}: PROD and DEV differ`); assert.ok(a, `${k}: no held en row in file g`); return a!; };
  for (const [k, want] of [['REFUND_SECTION_EU_WITHDRAWAL_BODY', EU_BODY], ['UPGRADE_PURCHASE_TERMS_NOTE', PURCHASE_NOTE], ['UPGRADE_RENEWAL_NOTE_MONTHLY', RENEW_MONTHLY], ['UPGRADE_RENEWAL_NOTE_ANNUAL', RENEW_ANNUAL], ['UPGRADE_CHECKOUT_TAX_NOTE', TAX_NOTE], ['PRIVACY_SECTION_INTERNATIONAL_USERS_BODY', PRIVACY_TRANSFER]] as const) {
    assert.equal(EN[k], want, `${k}: the shipped default is not the owner's wording`); assert.equal(heldEn(k), want, `${k}: the held row is not the owner's wording`);
  }
  for (const [k, end] of [['TERMS_SECTION_REFUNDS_BODY', TERMS_REFUNDS_END], ['TERMS_SECTION_BILLING_BODY', TERMS_BILLING_END]] as const) {
    assert.ok(EN[k].endsWith(end), `${k}: the default does not end with the added sentence`); assert.ok(heldEn(k).endsWith(end), `${k}: the held row does not end with the added sentence`);
    assert.equal(EN[k].split(end).length - 1, 1, `${k}: the added sentence is there once`);
  }
  assert.ok(EN.TERMS_SECTION_REFUNDS_BODY.startsWith('Because cancelling always preserves the paid time you have already bought'), 'the Terms refunds text kept its first sentence');
  assert.ok(EN.TERMS_SECTION_BILLING_BODY.startsWith('Payments are processed by Whop, which acts as the merchant of record'), 'the Terms billing text kept its first sentence');
  assert.ok(EN.PRIVACY_SECTION_DATA_RETENTION_BODY.includes(PRIVACY_PAYMENT_RECORDS) && heldEn('PRIVACY_SECTION_DATA_RETENTION_BODY').includes(PRIVACY_PAYMENT_RECORDS), 'the deletion text says which records stay');
  /* the renewal notes name the price once and say nothing the old ones said about keeping Pro */
  for (const k of ['UPGRADE_RENEWAL_NOTE_MONTHLY', 'UPGRADE_RENEWAL_NOTE_ANNUAL']) assert.equal(EN[k].split('{price}').length - 1, 1, `${k}: {price} once`);
  /* the withdrawal title and the other three refund-page texts that point at it */
  assert.equal(EN.REFUND_SECTION_EU_WITHDRAWAL_TITLE, 'EU, EEA and UK customers: your right of withdrawal');
  assert.ok(/withdraw within 14 days of their first payment, as described below\.$/.test(EN.REFUND_SECTION_NO_REFUNDS_BODY2), 'the no-refunds text points at the section below');
  assert.ok(/described below\.$/.test(EN.REFUND_SECTION_CANCELLATION_BODY), 'the cancellation text points at the section below');
  assert.ok(/If you live in the EU, the EEA or the UK, you can withdraw within 14 days of your first payment\. See the Refund Policy\.$/.test(EN.FAQ_Q_CANCEL_PLAN_A), 'the FAQ cancel answer points at the policy');
  assert.ok(/^The paid time that is left is not refunded\. If you live in the EU, the EEA or the UK and first paid less than 14 days ago, write to support@liquidity-hq\.com before you delete your account\.$/.test(EN.ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED), 'the delete-account line');
});

test('labelFiles20261231 L9. rows 322, 324, 328: Help and About say what the Dashboard and the map show; funding says per 8 h; the mixed-list note exists', () => {
  const keys322 = ['HELP_Q_FIRST_LOOK_A', 'ABOUT_STEP1_TEXT', 'ABOUT_STEP2_TEXT'] as const;
  assert.equal(EN.HELP_Q_FIRST_LOOK_A, 'Start with the Dashboard: it shows the market conditions score and how each coin is moving. Then open the Liquidation Map for the coin you are interested in, to see where the estimated liquidation levels sit and how large the measured liquidations of the last 24 hours were.');
  assert.equal(EN.ABOUT_STEP1_TEXT, 'shows the market conditions score and how each coin is moving.');
  assert.equal(EN.ABOUT_STEP2_TEXT, 'shows estimated liquidation levels, and how large the measured liquidations of the last 24 hours were.');
  for (const k of keys322) {
    for (const lc of ['en', 'ko', 'zh', 'ru', 'ar']) {
      const v = valueOf('d', k, lc); assert.ok(v, `${k}/${lc}: no held row`);
      assert.ok(!/50|65/.test(v!), `${k}/${lc}: still names 50 markets or the 65 score`);
    }
    assert.ok(!/50 markets|\b65\b|dense|density/i.test(EN[k]), `${k}: the English still says 50 markets, 65 or dense`);
  }
  /* funding is a rate per 8 hours on Markets and the Briefing */
  assert.equal(EN.MARKETS_SIGNAL_LONGS_OVERCROWDED, 'Funding {pct} per 8 h: longs paying'); assert.equal(EN.MARKETS_SIGNAL_SHORTS_SQUEEZED, 'Funding {pct} per 8 h: shorts paying');
  assert.equal(EN.MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT, 'Longs paying {pct} / 8 h'); assert.equal(EN.MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT, 'Shorts paying {pct} / 8 h');
  assert.equal(EN.BRIEFING_TAG_FR_POS, 'FR +{value}% per 8 h'); assert.equal(EN.BRIEFING_TAG_FR_NEG_VALUE, 'FR {value}% per 8 h');
  /* the language note for a list that is partly translated: new key, four languages, no ar */
  assert.equal(EN.CHANGELOG_ENGLISH_NOTE3, 'Some release notes are in your language. The rest are in English.');
  for (const lc of ['en', 'ko', 'zh', 'ru']) assert.ok(valueOf('d', 'CHANGELOG_ENGLISH_NOTE3', lc), `CHANGELOG_ENGLISH_NOTE3/${lc}: no held row`);
  assert.equal(EN.CHANGELOG_ENGLISH_NOTE, 'The release notes are written in English.');
  assert.equal(EN.CHANGELOG_ENGLISH_NOTE2, 'The newest release notes are in your language. Older notes are in English.');
});

test('labelFiles20261231 L10. PM order of 31 Dec: the no-trial notice words, the /upgrade new-account line, the set-up step line', () => {
  assert.equal(EN.NO_TRIAL_NOTICE, "You're on Free. The free trial is given once per person and not to temporary emails.");
  assert.equal(valueOf('e', 'NO_TRIAL_NOTICE', 'en'), "You're on Free. The free trial is given once per person and not to temporary emails.");
  assert.equal(EN.UPGRADE_GATE_TRIAL_LINE, 'Your first account comes with {days} days of Pro free, no card required.');   // the live key; the new-account key and its held file (f) were dropped
  assert.equal('UPGRADE_NEW_ACCOUNT_TRIAL_LINE' in EN, false, 'the dropped key is back in the defaults');
  assert.equal(EN.ONBOARDING_FLOW_DESC_PROFILE2, 'Everything on this step is optional.');
  /* the old set-up line stays as it was, so a rollback to the old code keeps the old words */
  assert.equal(EN.ONBOARDING_FLOW_DESC_PROFILE, 'Your name is optional.');
  for (const [l, k] of [['e', 'NO_TRIAL_NOTICE'], ['h', 'ONBOARDING_FLOW_DESC_PROFILE2']] as const) {
    assert.equal(parsed.get(l)!.prod.rows.size, 1, `${l}: one key`);
    for (const lc of ['en', 'ko', 'zh', 'ru']) assert.ok(valueOf(l, k, lc), `${l} ${k}/${lc}: no row`);
    assert.equal(valueOf(l, k, 'ar'), undefined, `${l} ${k}: no ar row`);
  }
});

test('labelFiles20261231 L11. rows 331-333: FAQ data sources, About\'s two rows, the risk card\'s funding value', () => {
  assert.equal(EN.FAQ_Q_DATA_SOURCES_A2, "Prices, chart candles, funding, open interest, long/short ratios and liquidations come from the exchanges Binance and Bybit. OKX is a backup for chart candles, and Hyperliquid a backup for a few prices and the source of the Arena's liquidation bands. News comes from Finnhub and the RSS feeds of news publishers, and the Fear & Greed index from Alternative.me. The Privacy Policy lists every provider. We do not guarantee the accuracy, completeness, or availability of any third-party feed.");
  assert.equal(EN.ABOUT_DATA_SOURCE_ALTCOINS_LABEL, 'Coins Binance does not list');
  assert.equal(EN.ABOUT_DATA_SOURCE_ALTCOINS_VALUE, 'Bybit REST API', 'the value of the Bybit row did not change');
  assert.equal(EN.ABOUT_DATA_SOURCE_PRICES_VALUE, 'Binance and Bybit WebSocket + REST - 50 markets (majors, alts, memes, gold). OKX is a backup for chart candles, Hyperliquid for a few prices.');
  assert.equal(EN.BTC_RISK_LEVEL_FUNDING_VALUE, '{value}% per 8 h');
  assert.equal(parsed.get('l')!.prod.rows.size, 1); assert.equal(parsed.get('m')!.prod.rows.size, 1); assert.equal([...parsed.get('n')!.prod.rows.keys()].sort().join(','), 'ABOUT_DATA_SOURCE_ALTCOINS_LABEL,ABOUT_DATA_SOURCE_PRICES_VALUE');
  for (const lc of ['en', 'ko', 'zh', 'ru', 'ar']) { assert.ok(valueOf('l', 'FAQ_Q_DATA_SOURCES_A2', lc), `FAQ_Q_DATA_SOURCES_A2/${lc}`); assert.ok(valueOf('n', 'ABOUT_DATA_SOURCE_ALTCOINS_LABEL', lc), `ALTCOINS_LABEL/${lc}`); assert.ok(valueOf('n', 'ABOUT_DATA_SOURCE_PRICES_VALUE', lc), `PRICES_VALUE/${lc}`); }
  for (const lc of ['en', 'ko', 'zh', 'ru']) assert.ok(valueOf('m', 'BTC_RISK_LEVEL_FUNDING_VALUE', lc), `BTC_RISK_LEVEL_FUNDING_VALUE/${lc}`);
  /* the FAQ answer names each exchange for what the code takes from it: exchanges first, then the two backups, then news and Fear & Greed, then Privacy and the no-guarantee line */
  const a = EN.FAQ_Q_DATA_SOURCES_A2; const order = ['Binance and Bybit', 'OKX', 'Hyperliquid', 'Finnhub', 'Alternative.me', 'Privacy Policy', 'do not guarantee'].map((s) => a.indexOf(s));
  assert.ok(order.every((i) => i >= 0) && order.every((i, n) => n === 0 || i > order[n - 1]), `the FAQ answer's order: ${order.join(',')}`);
});
