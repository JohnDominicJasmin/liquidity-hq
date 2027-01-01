/* QA (1 Jan): the set-up's first step is optional (#3778, the owner's order of 31 Dec, item 1). The functions are cut out of components/OnboardingFlow.tsx and RUN with stand-in state, so the pins follow behaviour, not wording.
 *   S1  the first step can go on with nothing chosen (canNext), the second still needs a trading style
 *   S2  the country: pressing the chosen one again clears it, pressing another stores that one's ENGLISH name, the list closes and focus returns to the opener
 *   S3  the account range: pressing the chosen one again clears it, another stores its range id
 *   S4  both labels carry the "(optional)" mark, the step's line is ONBOARDING_FLOW_DESC_PROFILE2, the old line key is kept for the old code, the next button is held only by canNext
 *   S5  nothing is guessed from the browser: no Intl.Locale, no navigator, country starts '', range starts null, a restored draft falls back to '' and null
 *   S6  what is saved: no country -> null, no range -> no account_range key at all, the dollar field account_size is never written by set-up
 *   S7  every reader of the two values: the files that read them are exactly the known ones, and each treats a missing value as none (null / no line), never as a country or as 0
 * WHAT IT CANNOT PROVE: the pictures of the step, a real save to a database, how the Settings page looks with no range. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('components/OnboardingFlow.tsx');
const KEYS = read('lib/labelKeys.ts');

function lineWith(src: string, needle: string): string {
  const hits = src.split('\n').filter((l) => l.includes(needle));
  assert.equal(hits.length, 1, `CONTROL: expected one line with ${needle}, found ${hits.length}`);
  return hits[0].trim();
}

test('setupOptional1231 S1. the first step goes on with nothing chosen; the second step still needs a trading style', () => {
  const a = SRC.indexOf('  function canNext() {'); const b = SRC.indexOf('\n  }\n', a);
  assert.ok(a >= 0 && b > a, 'CONTROL: canNext was not found');
  const code = SRC.slice(a, b + 4);
  const canNext = (step: number, tradeStyle: string | null) => new Function('step', 'tradeStyle', `${code}\nreturn canNext();`)(step, tradeStyle) as boolean;
  assert.equal(canNext(0, null), true, 'step 0 with no answer must go on');
  assert.equal(canNext(0, 'scalp'), true);
  assert.equal(canNext(1, null), false, 'step 1 still needs a trading style');
  for (const s of ['scalp', 'swing', 'both', 'learning']) assert.equal(canNext(1, s), true, s);
  assert.ok(SRC.includes('disabled={!canNext() || saving}'), 'the next button is held by canNext and the save only');
});

test('setupOptional1231 S2. the country: the chosen one pressed again clears it, another stores its English name, the list closes, focus returns', () => {
  const line = lineWith(SRC, "onChange(isActive ? '' : c.name)");
  assert.ok(line.startsWith('onClick={') && line.endsWith('}'), `unexpected shape: ${line}`);
  const expr = line.slice('onClick={'.length, -1);
  const run = (isActive: boolean, name: string) => {
    const calls: string[] = []; let focused = 0;
    const f = new Function('isActive', 'c', 'onChange', 'setOpen', 'triggerRef', `return (${expr});`)(isActive, { name }, (v: string) => calls.push(`change:${JSON.stringify(v)}`), (v: boolean) => calls.push(`open:${v}`), { current: { focus: () => { focused++; } } }) as () => void;
    f(); return { calls, focused };
  };
  assert.deepEqual(run(true, 'Brazil'), { calls: ['change:""', 'open:false'], focused: 1 }, 'the chosen country pressed again clears it');
  assert.deepEqual(run(false, 'Brazil'), { calls: ['change:"Brazil"', 'open:false'], focused: 1 }, 'another country stores its English name');
  assert.ok(SRC.includes('const isActive = value === c.name;'), 'the active option is found by the stored name');
  assert.ok(SRC.includes('<CountrySelect value={country} onChange={setCountry} />'), 'the picker writes the country state');
});

test('setupOptional1231 S3. the account range: the chosen one pressed again clears it, another stores its id', () => {
  const line = lineWith(SRC, 'setAcct(acct === o.value');
  const expr = line.slice('onClick={'.length, -1);
  assert.ok(line.startsWith('onClick={') && line.endsWith('}'), `unexpected shape: ${line}`);
  const press = (acct: string | null, value: string) => { const got: unknown[] = []; (new Function('acct', 'o', 'setAcct', `return (${expr});`)(acct, { value }, (v: unknown) => got.push(v)) as () => void)(); return got; };
  assert.deepEqual(press('5k25k', '5k25k'), [null], 'the picked range pressed again clears it');
  assert.deepEqual(press(null, '5k25k'), ['5k25k']); assert.deepEqual(press('1k5k', '5k25k'), ['5k25k'], 'another range replaces it');
  for (const id of ['1k5k', '5k25k', '25k100k', '100kplus']) assert.ok(SRC.includes(`{ value: '${id}',`), `the range ${id} is offered`);
  assert.ok(SRC.includes('function AcctGrid({ acct, setAcct }: { acct: Acct | null; setAcct: (v: Acct | null) => void })'), 'the grid can set the range back to none');
});

test('setupOptional1231 S4. both fields carry the optional mark; the step line is the new key; the old key stays for the old code', () => {
  assert.ok(SRC.includes(`{t('ONBOARDING_FLOW_COUNTRY_LABEL')} <span className="opt">{t('ONBOARDING_FLOW_OPTIONAL')}</span>`), 'the country label has no optional mark');
  assert.ok(SRC.includes(`{t('ONBOARDING_FLOW_ACCOUNT_RANGE_LABEL')} <span className="opt">{t('ONBOARDING_FLOW_OPTIONAL')}</span>`), 'the range label has no optional mark');
  assert.ok(SRC.includes(`{t('ONBOARDING_FLOW_DISPLAY_NAME_LABEL')} <span className="opt">{t('ONBOARDING_FLOW_OPTIONAL')}</span>`), 'the name label kept its optional mark');
  assert.equal(SRC.split("t('ONBOARDING_FLOW_OPTIONAL')").length - 1, 3, 'three optional marks on the first step');
  assert.ok(SRC.includes("{ titleKey: 'ONBOARDING_FLOW_TITLE_PROFILE', descKey: 'ONBOARDING_FLOW_DESC_PROFILE2' },"), 'step 0 is described by ONBOARDING_FLOW_DESC_PROFILE2');
  assert.ok(!SRC.includes("descKey: 'ONBOARDING_FLOW_DESC_PROFILE'"), 'step 0 still uses the old line');
  for (const k of ['ONBOARDING_FLOW_DESC_PROFILE', 'ONBOARDING_FLOW_DESC_PROFILE2', 'ONBOARDING_FLOW_OPTIONAL']) assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`);
});

test('setupOptional1231 S5. nothing is guessed from the browser: no region from the language, both answers start empty', () => {
  assert.ok(!/Intl\.Locale/.test(SRC), 'a region is read from the language again (Intl.Locale)');
  assert.ok(!/\bnavigator\b/.test(SRC), 'the browser is read (navigator)');
  assert.ok(!/\.region\b/.test(SRC), 'a .region is read');
  assert.ok(/new Intl\.DisplayNames\(\[locale\], \{ type: 'region' \}\)\.of\(c\.code\)/.test(SRC), 'CONTROL: the list still shows region NAMES (DisplayNames), which is not a guess');
  assert.ok(SRC.includes("const [country,     setCountry]    = useState('');"), 'the country does not start empty');
  assert.ok(SRC.includes('const [acct,        setAcct]       = useState<Acct | null>(null);'), 'the range does not start as none');
  assert.ok(SRC.includes("setCountry(kept.country ?? ''); setAcct(kept.acct ?? null);"), 'a restored draft without them falls back to none');
});

test('setupOptional1231 S6. what is saved: no country is null, no range is no key, the dollar field is never written', () => {
  const m = /saveNow\(\{([\s\S]*?)\n      \}, signal\)/.exec(SRC); assert.ok(m, 'CONTROL: the settings save call was not found');
  const build = (country: string, acct: string | null, tradeStyle: string | null) =>
    new Function('displayName', 'country', 'tradeStyle', 'acct', 'beginner', 'tfMap', `return {${m![1]}\n};`)('', country, tradeStyle, acct, false, { scalp: '5m', swing: '4h', both: '15m', learning: '15m' }) as Record<string, unknown>;
  const none = build('', null, 'swing');
  assert.equal(none.country, null, 'no country must save as null, not a name'); assert.ok(!('account_range' in none), 'no range must not be sent at all');
  assert.equal(none.display_name, null); assert.equal(none.trading_style, 'swing'); assert.equal(none.default_tf, '4h');
  const full = build('Brazil', '25k100k', 'scalp');
  assert.equal(full.country, 'Brazil'); assert.equal(full.account_range, '25k100k'); assert.equal(full.default_tf, '5m');
  assert.ok(!('account_size' in none) && !('account_size' in full), 'set-up must not write a dollar figure');
  assert.ok(!/account_size|accountSize/.test(SRC), 'set-up does not mention the dollar field');
});

const walk = (d: URL): URL[] => readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).flatMap((e) => (e.isDirectory() ? (/^(node_modules|\.next|\.git)$/.test(e.name) ? [] : walk(new URL(`${e.name}/`, d))) : /\.(tsx?|mts)$/.test(e.name) ? [new URL(e.name, d)] : []));
const sources = ['app/', 'components/', 'lib/'].flatMap((sub) => walk(new URL(sub, root))).map((u) => [decodeURIComponent(u.href.replace(root.href, '')), readFileSync(u, 'utf8')] as const).filter(([rel]) => rel !== 'lib/changelog.ts');

test('setupOptional1231 S7. the readers of country and account range: the known files only, and each treats a missing value as none', async () => {
  assert.ok(sources.length > 300, `CONTROL: only ${sources.length} source files were read`);
  const rangeFiles = sources.filter(([, s]) => /account_range/.test(s)).map(([r]) => r).sort();
  assert.deepEqual(rangeFiles, ['app/(main)/settings/page.tsx', 'app/api/settings/route.ts', 'components/OnboardingFlow.tsx', 'lib/settings.ts'], 'a new file reads the account range: say what it does when it is missing');
  const countryFiles = sources.filter(([, s]) => /\.country\b|\bcountry\s*:|'country'|"country"/.test(s)).map(([r]) => r).sort();
  assert.deepEqual(countryFiles, ['app/api/settings/route.ts', 'components/OnboardingFlow.tsx', 'lib/settings.ts'], 'a new file reads the country: say what it does when it is missing');
  /* lib/settings.ts: the default and the row mapping are null, the stored values pass through */
  const { rowToSettings, DEFAULT_SETTINGS } = await import('../lib/settings.ts');
  assert.equal(DEFAULT_SETTINGS.country, null); assert.equal(DEFAULT_SETTINGS.account_range, null);
  for (const row of [{}, { country: null, account_range: null }, { country: undefined }]) { const s = rowToSettings(row); assert.equal(s.country, null, JSON.stringify(row)); assert.equal(s.account_range, null, JSON.stringify(row)); }
  const filled = rowToSettings({ country: 'Brazil', account_range: '5k25k' }); assert.equal(filled.country, 'Brazil'); assert.equal(filled.account_range, '5k25k');
  /* the settings page shows its "You picked" line only for a known range */
  const page = read('app/(main)/settings/page.tsx');
  assert.ok(page.includes('{settings.account_range && ACCOUNT_RANGE_LABELS[settings.account_range] && ('), 'the Settings line is not held back for a missing range');
  assert.equal(page.split('settings.account_range').length - 1, 3, 'the Settings page reads the range in three places only (the guard, the label, the line)');
  /* the save route: a null range is accepted, an unknown one is refused, country is an allowed field with no check of its own */
  const route = read('app/api/settings/route.ts');
  const cond = /if \(('account_range' in payload && payload\.account_range !== null && ![^\n]*\.includes\(String\(payload\.account_range\)\))\) \{/.exec(route); assert.ok(cond, 'CONTROL: the account_range check was not found');
  const refused = (payload: Record<string, unknown>) => new Function('payload', `return ${cond![1]};`)(payload) as boolean;
  assert.equal(refused({ account_range: null }), false); assert.equal(refused({}), false); assert.equal(refused({ account_range: '100kplus' }), false); assert.equal(refused({ account_range: 'big' }), true);
  assert.ok(/'display_name', 'country', 'trading_challenge', 'language',/.test(route), 'country is an allowed field');
  assert.equal(route.split('country').length - 1, 1, 'the route has no check of its own on the country');
  /* the dollar field has its own default and is not tied to the range */
  assert.equal(DEFAULT_SETTINGS.account_size, 1000); assert.equal(rowToSettings({ account_range: null }).account_size, 1000, 'a missing range leaves the dollar field at its own default, not 0');
});
