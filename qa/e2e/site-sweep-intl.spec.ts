/* SWEEP, the languages: /, /ko, /zh, /ru at 390 (dark and light) and the five app pages in ko, zh and ru at 390. Signed out. See qa/e2e/_sweep.ts for the checks and the table format. Dispatch: -f spec=site-sweep-intl -f project=desktop. */
import { test } from '@playwright/test';
import { SWEEP_ON, SWEEP_SKIP_REASON, setOrigin, runGroup, visitor } from './_sweep';

test.skip(!SWEEP_ON, SWEEP_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

for (const theme of ['dark', 'light'] as const) test(`SWEEP intl paths 390 ${theme}`, async ({ browser, request, baseURL }) => {
  test.setTimeout(40 * 60_000); setOrigin(baseURL);
  for (const lang of ['ko', 'zh', 'ru'] as const) await runGroup(`intl ${lang} ${theme}`, () => visitor(browser, { w: 390, h: 844, theme, lang }), [`/${lang}`], request, { who: 'out', w: 390, theme, lang });
  await runGroup(`intl en ${theme}`, () => visitor(browser, { w: 390, h: 844, theme, lang: 'en' }), ['/'], request, { who: 'out', w: 390, theme, lang: 'en' });
});
for (const lang of ['ko', 'zh', 'ru'] as const) test(`SWEEP intl pages ${lang} 390 dark`, async ({ browser, request, baseURL }) => {
  test.setTimeout(40 * 60_000); setOrigin(baseURL);
  await runGroup(`intl pages ${lang}`, () => visitor(browser, { w: 390, h: 844, theme: 'dark', lang }), ['/arena', '/news', '/alerts', '/upgrade', '/terms'], request, { who: 'out', w: 390, theme: 'dark', lang });
});
