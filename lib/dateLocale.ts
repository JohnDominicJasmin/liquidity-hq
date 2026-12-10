/* THE LANGUAGE A DATE IS WRITTEN IN (142qe1, QA live round 11): a date, weekday or clock formatted with `undefined` takes the BROWSER's language, so a Korean
   page in an English browser read "Thu, Dec 10". Dates follow the page's language instead. Only the language changes: the instant is still shown on the
   customer's own clock (no timeZone is ever set here), so nothing is pinned to one zone.
   English keeps the browser's own regional form (en-GB day-month order, 24-hour clocks) when the browser is English too, so an English page does not change;
   an English page in a non-English browser is written in English. Arabic keeps Western digits like the rest of the app. */
export function dateLocale(locale: string): string | undefined {
  if (locale === 'en') {
    const nav = typeof navigator !== 'undefined' ? navigator.language : '';
    return !nav || nav.toLowerCase().startsWith('en') ? undefined : 'en';
  }
  return locale === 'ar' ? 'ar-u-nu-latn' : locale;
}
