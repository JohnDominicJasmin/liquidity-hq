/* A LABEL SHIPPED IN CAPITALS READS AS A SHOUT (#2875 G5): "QUIET HOURS" becomes "Quiet hours". Only a string that is entirely capitals is changed, so a label that is
   already in sentence case, a mixed one, and a script without capitals (Arabic, Chinese, Korean) pass through untouched, in whatever language or database row it arrives. */
export function sentenceCase(s: string, locale?: string): string {
  const lower = s.toLocaleLowerCase(locale);
  if (s === lower || s !== s.toLocaleUpperCase(locale)) return s;
  return lower.charAt(0).toLocaleUpperCase(locale) + lower.slice(1);
}
