/* THE REPLY LANGUAGE OF THE AI TOOLS (path 10 hunt, PM 2026-12-11). The Arena read and the chat state their language; the journal, research and hypothesis tools sent English prompts, so a Korean, Chinese or Russian customer
 * read an English report. The locale comes from the request body and only selects one of the fixed names below: nothing the client sends reaches the prompt as text. The section headers and the fixed words the page parses
 * (HOLDS, CONFIRMED, ...) stay in English; English adds nothing. */
const NAMES: Record<string, string> = { ko: 'Korean', zh: 'Simplified Chinese', ru: 'Russian', ar: 'Arabic' };

/** One of the languages above, or 'en'. A closed list checked by own key: '__proto__' and 'toString' are not languages. */
export function resolveToolLocale(v: unknown): string {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(NAMES, v) ? v : 'en';
}

/** The prompt with the language instruction appended, last. Unchanged for English. */
export function withToolLanguage(prompt: string, locale: string): string {
  const name = Object.prototype.hasOwnProperty.call(NAMES, locale) ? NAMES[locale] : undefined;
  if (!name) return prompt;
  return `${prompt}\n\nWrite the text of every section in ${name}. Keep the section headers exactly as written above, in English, and keep every fixed word the format asks for (such as HOLDS, WEAKENED, INVALIDATED, CANNOT TELL, CONFIRMED, DISCONFIRMED, UNCLEAR, MET, NOT MET) in English. Keep numbers, prices, dates and ticker symbols as they are.`;
}
