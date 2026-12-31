/* Which chat messages silently cost a LIVE SEARCH instead of a chat message.
 *
 * Extracted from GrokChat.tsx for #382. It lived inside a `.tsx` component,
 * which meant the one piece of logic that decides which of a user's two daily
 * quotas gets spent could not be tested without a JSX loader - so it never was.
 *
 * The behaviour is unchanged. What changed is that it is now visible: the chat
 * panel reads this to tell the user, before they send, which quota the message
 * in the box will bill (#384). The route bills the mode it is handed
 * (`app/api/grok-chat/route.ts:117`), so this function and that column have to
 * agree or the meter lies.
 */

import { COIN_UNIVERSE } from './coinUniverse.generated.ts';

// Auto-enable live search when message clearly needs current web data
export const SEARCH_TRIGGERS = [
  // Questions about why / what
  'why', 'what happened', 'happening', 'reason', 'cause', 'catalyst',
  // Time-anchored
  'today', 'right now', 'just now', 'recently', 'yesterday', 'this week', 'latest',
  // News / narrative
  'news', 'narrative', 'breaking', 'announcement',
  // People / institutions
  'trump', 'elon', 'powell', 'jerome', 'blackrock', 'saylor',
  // Macro events
  'fed', 'fomc', 'cpi', 'ppi', 'nfp', 'jobs', 'inflation', 'gdp',
  'rate cut', 'rate hike', 'interest rate', 'tariff', 'sanction',
  // Geo / political
  'war', 'conflict', 'russia', 'ukraine', 'china', 'japan', 'boj', 'yen',
  // Crypto-specific events
  'etf', 'sec', 'regulation', 'hack', 'exploit', 'halving',
  'binance', 'coinbase', 'bybit', 'okx',
  'liquidation', 'liquidated', 'whale',
  'dump', 'dumping', 'pump', 'pumping', 'crash', 'crashing', 'rally',
  'stablecoin', 'usdt', 'usdc',
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* WORD BOUNDARIES, not substrings (#387).
 *
 * This matched with `includes` until 2026-08-13, so `is the trend upward` spent
 * a live search because `upward` contains `war`. Every collision found came
 * from a three-letter entry: why fed cpi ppi nfp gdp war boj yen etf sec okx.
 *
 * The owner's decision on #385 - that auto-escalation stays because those
 * questions genuinely need live data - is about MEANING. `upward` has no
 * meaning relationship to war, so this fixes the mechanism rather than
 * reopening the ruling.
 *
 * The trailing `s?` is load-bearing and the boundary alone is not enough:
 *
 *     \betf\b     does NOT match "ETFs"   - `s` is a word char, no boundary
 *     \betfs?\b   matches "ETF" and "ETFs"
 *     \bcpi\b     ALREADY matches "CPI's" - the apostrophe is a boundary
 *
 * Built once at module load, not per call - this runs on every keystroke now
 * that the chat panel prices the message in the box (#386).
 */
const TRIGGER_RE = new RegExp(
  `\\b(?:${SEARCH_TRIGGERS.map(escapeRe).join('|')})s?\\b`,
  'i',
);

/**
 * True when this message will be sent as a live search, spending
 * `chat_search_count` rather than `chat_count`.
 *
 * Matches whole words only. `__tests__/searchTriggers.test.mts` pins both
 * directions - the questions that must still escalate, and the ones that must
 * not - so a future edit to the list cannot quietly widen either.
 */
/* A COIN PAIR IS NOT THE STABLECOIN WORD (PM, item V): "BTC/USDT", "BTCUSDT", "BTC-USDT" and "BTC USDT" (USDC the same) name a market, so they are taken out before
   the words are matched; "is USDT safe" or "USDT supply" still trigger. Only the tickers this app tracks count as the left half, so "is USDT" is not a pair. */
const PAIR_TICKERS = [...new Set(COIN_UNIVERSE.flatMap(r => [r.id, r.ticker ?? '']).filter(Boolean).map(t => t.toLowerCase()))]
  .sort((a, b) => b.length - a.length).map(escapeRe).join('|');
const PAIR_RE = new RegExp(`\\b(?:${PAIR_TICKERS})\\s*[-/ ]?\\s*(?:usdt|usdc)\\b`, 'gi');
const withoutPairs = (text: string): string => text.replace(PAIR_RE, ' ');

/* THE WORDS THAT MAKE A QUESTION ABOUT NEWS, for the AI's own follow-up chips: no time words
   ("right now", "today"), which our own texts use for an ordinary read, and no market words ("whale", "pump"), which the chat's data already covers. */
export const NEWS_TRIGGERS = [
  'why', 'what happened', 'reason', 'cause', 'catalyst',
  'news', 'narrative', 'breaking', 'announcement',
  'trump', 'elon', 'powell', 'jerome', 'blackrock', 'saylor',
  'fed', 'fomc', 'cpi', 'ppi', 'nfp', 'inflation', 'gdp',
  'rate cut', 'rate hike', 'interest rate', 'tariff', 'sanction',
  'war', 'conflict', 'russia', 'ukraine', 'china', 'japan', 'boj',
  'etf', 'sec', 'regulation', 'hack', 'exploit', 'halving',
];
const NEWS_RE = new RegExp(`\\b(?:${NEWS_TRIGGERS.map(escapeRe).join('|')})s?\\b`, 'i');

/** Where a question came from. `typed`: the reader wrote it (or changed one we filled in): every trigger word counts. `news`: a News card's question about a
 *  story: it searches, in every language (the story is the news). `followup`: the AI's own follow-up chips: only the news words count. `own`: any other
 *  question the app wrote (the quick chips, the Arena's question, an explain button, a whale card): it never starts a live search by itself. */
export type QuestionOrigin = 'typed' | 'news' | 'followup' | 'own';

export function needsLiveSearch(text: string, origin: QuestionOrigin = 'typed'): boolean {
  if (origin === 'own') return false;
  if (origin === 'news') return true;
  const t = withoutPairs(text);
  return origin === 'followup' ? NEWS_RE.test(t) : TRIGGER_RE.test(t);
}

/* Plurals are stored, not derived. The first version of this appended "s" to
 * the unit and shipped `10 searchs left` to the one surface a user reads while
 * deciding whether to spend a scarce quota (QA, on #385). English is not
 * regular enough for `+ 's'` and a second unit would have hit the same wall. */
const QUOTA_UNITS = {
  search:  { one: 'search',  many: 'searches' },
  message: { one: 'message', many: 'messages' },
} as const;

/**
 * The quota line beside the Fast/Live control: `40 messages left`,
 * `1 search left`, `No searches left`.
 *
 * Negative remaining is treated as none rather than rendered - the counters are
 * server-side and a clock skew or a limit lowered mid-day can make used exceed
 * limit, and `-2 searches left` is worse than useless.
 */
export function quotaLabel(remaining: number, willSearch: boolean): string {
  const u = willSearch ? QUOTA_UNITS.search : QUOTA_UNITS.message;
  if (remaining <= 0)  return `No ${u.many} left`;
  if (remaining === 1) return `1 ${u.one} left`;
  return `${remaining} ${u.many} left`;
}
