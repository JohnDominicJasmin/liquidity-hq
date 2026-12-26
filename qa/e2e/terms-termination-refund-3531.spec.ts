import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { getGuarded, gotoGuarded } from './_shared';

/* QA: PR #3531 (migration 20261223b), the Terms, section Termination names the refund rule in five languages.
 *   A  /api/labels?locale=<en|ko|zh|ru|ar> serves, for TERMS_SECTION_TERMINATION_BODY, exactly the value written in the DEV block of the migration file
 *      (the rows only exist once the migration is applied: on the runner database after qa/localdb/apply-label-migrations.mjs; on the shared databases after PM applies it).
 *      Red means the row was not applied (the old text is still served), not a layout problem.
 *   B  /terms in English shows both owner-approved sentences (breach: no refund of the current billing period; service withdrawn entirely: unused portion refunded).
 * Read-only: GET requests only. Expected values come from the migration file, not from the page. */
const FILE = 'supabase/migrations/20261223b_labels_terms_termination_refund.sql';
const KEY = 'TERMS_SECTION_TERMINATION_BODY';
const sql = readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
const dev = sql.slice(sql.indexOf('-- ===================== DEV ====================='));
const rows: Record<string, string> = {};
/* ONLY THE ROWS OF KEY (25 Dec: the DEV block of this migration ALSO holds rows of a second key, the refund text, after these; keyed by language alone the later row overwrote the Russian expectation and the spec went red against a correct page) */
for (const m of dev.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) if (m[1] === KEY) rows[m[2]] = m[3].replace(/''/g, "'");
const S1 = 'If we terminate or suspend your account for a breach of these Terms, you are not entitled to a refund of the current billing period.';
const S2 = 'If we withdraw the service entirely, we will refund the unused portion of any period you have paid for.';

test('the migration file carries five languages (the expectation itself)', () => {
  expect(Object.keys(rows).sort()).toEqual(['ar', 'en', 'ko', 'ru', 'zh']);
});

for (const locale of ['en', 'ko', 'zh', 'ru', 'ar']) {
  test(`A ${locale}: /api/labels serves the Termination body written in the migration`, async ({ request }) => {
    const res = await getGuarded(request, `/api/labels?locale=${locale}`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    const labels = (body.labels ?? body) as Record<string, string>;
    expect(labels[KEY], `${locale}: the served value is not the migration's (row not applied?). served starts: ${String(labels[KEY]).slice(0, 80)}`).toBe(rows[locale]);
  });
}

test('B en: /terms shows the two refund sentences in the Termination section', async ({ page }) => {
  await gotoGuarded(page, '/terms');
  const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  expect(text, 'breach sentence missing').toContain(S1);
  expect(text, 'withdrawn-service sentence missing').toContain(S2);
});
