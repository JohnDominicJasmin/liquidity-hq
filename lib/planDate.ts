/* A PLAN DATE WITH THE MONTH IN WORDS (worldwide audience: 12/29 and 29/12 read differently). The app's language chooses the words; for English the visitor's own English
 * region chooses the order ("Dec 29, 2026" or "29 Dec 2026"). */
export function formatPlanDate(value: string | number | Date, appLocale: string): string {
  const browser = typeof navigator !== 'undefined' ? navigator.language : '';
  const locale = appLocale === 'en' ? (browser.startsWith('en') ? browser : 'en') : appLocale;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value));
}
