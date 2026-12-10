import type { LabelKey } from './labelKeys.ts';
import { SESSION_KEYS } from './sessionText.ts';

/* THE MARKET READ'S AND THE SESSION BADGE'S ENGLISH, TRANSLATED AT THE POINT OF DISPLAY (#1185, PM 2026-11-13: /ru dashboard still showed "Decent conditions - be selective", "High greed", "Friday",
 * "Long-heavy", "Leaning bear", "NY Session"). `lib/marketRead.ts` and `lib/session.ts` compute with English strings, and the AI-prompt builders read those same strings, so they are NOT changed; the
 * components that SHOW them pass each string through `trText`, which swaps an exactly-known English string for its label and leaves anything else untouched. Keys that already existed are reused
 * (days, funding sides, Bullish/Bearish, Fear & Greed); the rest are new MARKET_READ_TXT_* and SESSION_NAME_* keys, in the label table with the English as the default. */
const KEYS: Record<string, LabelKey> = {
  ...SESSION_KEYS,
  'Fear & Greed': 'BRIEFING_FNG_LABEL',
  'Funding': 'SETUP_SCANNER_STAT_FUNDING',
  'Neutral': 'FUNDING_NEUTRAL_LABEL',
  'Sunday': 'HOURS_DAY_SUN',
  'Monday': 'HOURS_DAY_MON',
  'Tuesday': 'HOURS_DAY_TUE',
  'Wednesday': 'HOURS_DAY_WED',
  'Thursday': 'HOURS_DAY_THU',
  'Friday': 'HOURS_DAY_FRI',
  'Saturday': 'HOURS_DAY_SAT',
  'Long-heavy': 'MARKET_READ_FUND_LONG',
  'Short-heavy': 'MARKET_READ_FUND_SHORT',
  'Bullish': 'MULTI_TF_ALIGNMENT_BIAS_BULLISH',
  'Bearish': 'MULTI_TF_ALIGNMENT_BIAS_BEARISH',
  'Longs overcrowded': 'MARKET_READ_TXT_LONGS_OVERCROWDED',
  'Reading the market…': 'MARKET_READ_TXT_READING_MARKET',
  'Strong conditions': 'MARKET_READ_TXT_COND_GOOD',
  'Mixed conditions': 'MARKET_READ_TXT_COND_MID',
  'Weak conditions': 'MARKET_READ_TXT_COND_WEAK',
  'Time of week, Fear & Greed and funding all score high right now.': 'MARKET_READ_TXT_SUB2_GOOD',
  'Some of these readings score high and some do not.': 'MARKET_READ_TXT_SUB2_MID',
  'Fear & Greed and funding lean opposite ways right now.': 'MARKET_READ_TXT_SUB2_MIXED',
  'Most of these readings score low right now.': 'MARKET_READ_TXT_SUB2_WEAK',
  'Session': 'MARKET_READ_TXT_SESSION',
  'Other hours': 'MARKET_READ_TXT_OTHER_HOURS',
  'Waiting for {items} data before giving a read.': 'MARKET_READ_TXT_WAITING',
  'and': 'MARKET_READ_TXT_AND',
  'Day': 'MARKET_READ_TXT_DAY',
  'Smart money': 'MARKET_READ_TXT_SMART_MONEY',
  'Extreme fear': 'MARKET_READ_TXT_FNG_EXTREME_FEAR',
  'Fear': 'MARKET_READ_TXT_FNG_FEAR',
  'Mild fear': 'MARKET_READ_TXT_FNG_MILD_FEAR',
  'Greed': 'MARKET_READ_TXT_FNG_GREED',
  'High greed': 'MARKET_READ_TXT_FNG_HIGH_GREED',
  'Extreme greed': 'MARKET_READ_TXT_FNG_EXTREME_GREED',
  'Reading…': 'MARKET_READ_TXT_READING',
  'Not available': 'MARKET_READ_TXT_NOT_AVAILABLE',
  'Leaning bull': 'MARKET_READ_TXT_LEANING_BULL',
  'Leaning bear': 'MARKET_READ_TXT_LEANING_BEAR',
  'Shorts overcrowded': 'MARKET_READ_TXT_SHORTS_OVERCROWDED',
  'All 3 crowd signals show heavy long positioning.': 'MARKET_READ_TXT_CROWD_ALL3_BEAR',
  '2 of 3 crowd signals show heavy long positioning.': 'MARKET_READ_TXT_CROWD_LEAN_LONG',
  'All 3 crowd signals show heavy short positioning.': 'MARKET_READ_TXT_CROWD_ALL3_BULL',
  '2 of 3 crowd signals show heavy short positioning.': 'MARKET_READ_TXT_CROWD_LEAN_SHORT',
  'God Tier': 'SESSION_NAME_GOD',
  'Prime': 'SESSION_NAME_PRIME2',
  'Mon Evening': 'SESSION_NAME_MON_EVE',
  'NY Session': 'SESSION_NAME_NY2',
  'London Open': 'SESSION_NAME_LONDON',
  'Pre-NY': 'SESSION_NAME_PRE_NY',
  'Asia Session': 'SESSION_NAME_ASIA',
  'Dead Zone': 'SESSION_NAME_DEAD',
  'Ask AI': 'GROK_FAB_LABEL',
};

type T = (key: LabelKey, vars?: Record<string, string | number>) => string;

/** The visitor's-language text for a string `lib/marketRead.ts` / `lib/session.ts` produced, or the string itself when it is not a known one. */
export function trText(t: T, s: string): string {
  const key = KEYS[s];
  if (key) return t(key);
  // "Wednesday (UTC)": the weekday translated, the zone name as it is (UTC is the same in every language).
  const utcDay = s.match(/^(.+) \(UTC\)$/);
  if (utcDay && KEYS[utcDay[1]]) return `${t(KEYS[utcDay[1]])} (UTC)`;
  const pts = s.match(/^(\d+) of (\d+) points$/);
  if (pts) return t('MARKET_READ_TXT_POINTS', { n: pts[1], max: pts[2] });
  const fngPts = s.match(/^(\d+), (\d+) of (\d+) points$/);
  if (fngPts) return `${fngPts[1]}, ${t('MARKET_READ_TXT_POINTS', { n: fngPts[2], max: fngPts[3] })}`;
  const readOf = s.match(/^(\d+) of (\d+) read$/);
  if (readOf) return t('MARKET_READ_TXT_READ_OF', { n: readOf[1], m: readOf[2] });
  const w = s.match(/^Waiting for (.+) data before giving a read\.$/);
  if (w) {
    const items = w[1].split(' and ').map(x => (x === 'Fear & Greed' ? t('BRIEFING_FNG_LABEL') : x === 'funding' ? t('SETUP_SCANNER_STAT_FUNDING') : x));
    return t('MARKET_READ_TXT_WAITING', { items: items.join(' ' + t('MARKET_READ_TXT_AND') + ' ') });
  }
  return s;
}
