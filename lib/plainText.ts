/* PLAIN LABEL TEXT (owner-approved polish, #2875). Many stored strings join parts with a middle dot, glue an arrow to a word or lead
 * with an emoji. They live in the label table in every language, so they are tidied where a label becomes text rather than rewritten
 * row by row: dots become commas; an arrow, triangle or emoji at either end is dropped. A label that is ONLY such a mark is left as it
 * is (it is an icon), and marks between two words are left alone. */
const MARK = '(?:[\\u2190-\\u2199\\u25B2\\u25BC\\u2794]|\\p{Extended_Pictographic}\\uFE0F?)';
const AT_ENDS = new RegExp(`^(?:\\s*${MARK})+\\s*|\\s*(?:${MARK}\\s*)+$`, 'gu');

export function plainText(text: string): string {
  const tidied = text
    .replace(AT_ENDS, '')
    .replace(/^\s*\u00B7\s*|\s*\u00B7\s*$/g, '')
    .replace(/\s*\u00B7\s*/g, ', ');
  return tidied.trim() ? tidied : text;
}
