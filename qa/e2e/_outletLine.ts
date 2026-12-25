import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The /news header names the outlets the page reads (label NEWS_SOURCE_LIST2: "BBC · Al Jazeera · ..."). Outlet names are brand names, the same in every language. RULE (PM, 26 Dec): TAKE THE OUTLET NAMES OUT OF THE LINE AND JUDGE
 *  WHAT IS LEFT: a line is allowed only when nothing but separators is left. Any other word left (a sentence after the names, a name the page does not read) keeps the line a finding. The FULL line is judged, never a cut one:
 *  the sweep used to keep 90 characters of a line, and prose after the names fell beyond the cut (planted run 51824496565 passed 5 of 5). */
export const outletNames = (): string[] => { const d = JSON.parse(readFileSync(join(process.cwd(), 'lib/labelDefaults.en.json'), 'utf8')) as Record<string, string>; return String(d.NEWS_SOURCE_LIST2 ?? '').split('·').map((s) => s.trim()).filter(Boolean); };
/** what is left of a line after every outlet name is taken out (longest names first) */
export const leftAfterOutlets = (line: string, names: string[]): string => names.slice().sort((a, b) => b.length - a.length).reduce((s, n) => s.split(n).join(' '), line);
export const isOutletLine = (line: string, names: string[] = outletNames()): boolean => {
  if (names.length < 5) return false;   // the label was not read: never allow anything
  const hits = names.filter((n) => line.includes(n)).length; if (hits < 3) return false;   // fewer than three of the page's outlets is not the outlet line
  return (leftAfterOutlets(line, names).match(/[A-Za-z0-9\u00C0-\uFFFF]/g) ?? []).length === 0;
};
