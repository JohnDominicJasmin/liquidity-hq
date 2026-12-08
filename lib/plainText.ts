/* PLAIN LABEL TEXT (owner-approved polish, #2875). Many stored strings join parts with a middle dot, glue a link arrow to a word or
 * lead with an emoji. They live in the label table in every language, so they are tidied where a label becomes text rather than rewritten
 * row by row: dots become commas; a link arrow or an emoji at either end is dropped. A label that is ONLY such a mark is left as it is
 * (it is an icon), and marks between two words are left alone.
 *
 * WHAT STAYS: direction marks (up, down and diagonal arrows, triangles) say which way something moved without relying on colour, and the
 * copyright, registered and trademark signs are not decoration. "Emoji" therefore means a character that is drawn as one, never a plain
 * text symbol. */
const KEEP = '[\\u00A9\\u00AE\\u2122\\u2190-\\u21FF\\u25A0-\\u25FF\\u2900-\\u297F\\u2B00-\\u2BFF\\u{1F4C8}\\u{1F4C9}\\u{1F53A}-\\u{1F53D}]';
const EMOJI = `(?!${KEEP})(?:\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F)\\uFE0F?`;
const MARK = `(?:[\\u2190\\u2192]\\uFE0F?|${EMOJI})`;
const AT_ENDS = new RegExp(`^(?:\\s*${MARK})+\\s*|\\s*(?:${MARK}\\s*)+$`, 'gu');

export function plainText(text: string): string {
  const tidied = text
    .replace(AT_ENDS, '')
    .replace(/^\s*·\s*|\s*·\s*$/g, '')
    .replace(/\s*·\s*/g, ', ');
  return tidied.trim() ? tidied : text;
}
