import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The /news header names the outlets the page reads (label NEWS_SOURCE_LIST2: "BBC · Al Jazeera · ..."). Outlet names are brand names, the same in every language, so a line that is ONLY those names
 *  (any separator, trailing separator allowed) is not English prose. Any other word on the line (a sentence, a different name) makes it a finding again. QA sweep, 26 Dec: the line was flagged on ko, zh and ru. */
export const outletNames = (): string[] => { const d = JSON.parse(readFileSync(join(process.cwd(), 'lib/labelDefaults.en.json'), 'utf8')) as Record<string, string>; return String(d.NEWS_SOURCE_LIST2 ?? '').split('·').map((s) => s.trim()).filter(Boolean); };
export const isOutletLine = (line: string, names: string[] = outletNames()): boolean => {
  if (names.length < 5) return false;   // the label was not read: never allow anything
  const parts = line.split(/\s*[,·]\s*/).map((s) => s.trim()).filter(Boolean);
  return parts.length >= 3 && parts.every((p) => names.includes(p));
};
