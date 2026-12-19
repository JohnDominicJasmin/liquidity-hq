// Public glossary content for /learn (Tier 2 #14). Written as standalone
// reference entries - NOT extracted from the in-context <Tip> tooltips
// scattered across the app, which assume surrounding UI and read as
// fragments outside it. Slugs exist now so a future per-term page
// (/learn/[slug]) is a data change, not a rewrite.

import { SHOW_PERFORMANCE_STATS } from './flags.ts';
// Type-only, so this module stays runtime-dependency-free: it keeps `t()`'s guarantee that a
// label key which does not exist is a build error rather than a raw key on screen.
import type { LabelKey } from './labelKeys.ts';
import { isHiddenRoute } from './hiddenRoutes.ts';

export interface GlossaryEntry {
  slug: string;
  term: string;
  definition: string;
}

export interface GlossaryCategory {
  key: string;
  label: string;
  entries: GlossaryEntry[];
}

const ALL_GLOSSARY: GlossaryCategory[] = [
  {
    key: 'momentum',
    label: 'Momentum & Technicals',
    entries: [
      {
        slug: 'rsi',
        term: 'RSI (Relative Strength Index)',
        definition: 'A 0-100 momentum gauge built from recent gains vs. losses. Traders often read above roughly 70 as overbought (stretched upward) and below 30 as oversold (stretched downward). It measures how stretched a move is, not where price is headed next - a strong trend can stay overbought for a long time.',
      },
      {
        slug: 'ema-ribbon',
        term: 'EMA Ribbon',
        definition: 'A set of exponential moving averages (fast, mid, slow) plotted together. When they fan out in order and price holds above or below all of them, traders often read that as a clean trend. When they tangle together, they often read it as choppy, directionless price. A "ribbon strategy" waits for price to pull back into the ribbon\'s value zone with the trend still intact before entering.',
      },
      {
        slug: 'choppiness-index',
        term: 'Choppiness Index',
        definition: 'A 0-100 score for whether a market is trending or range-bound, independent of direction. High readings mean price is moving a lot but not covering real ground (whipsaw risk); low readings mean price is genuinely trending. Used as a warning label on other signals, not a standalone trade trigger.',
      },
      {
        slug: 'vwap',
        term: 'VWAP (Volume-Weighted Average Price)',
        definition: "The average price an asset has traded at, weighted by how much volume traded at each price. LiquidityHQ's VWAP covers the last 25 hours (100 fifteen-minute candles) and does not reset at midnight. Traders often read price above VWAP as buyers being in control of that average, and below it as sellers. Often used as a dynamic support/resistance line.",
      },
    ],
  },
  {
    key: 'order-flow',
    label: 'Order Flow & Positioning',
    entries: [
      {
        slug: 'open-interest',
        term: 'Open Interest (OI)',
        definition: 'The total number of futures/perpetual contracts currently open (not yet closed). Traders often read rising OI with rising price as new money entering long, a real trend. Rising OI with falling price is often read as new shorts piling in. Falling OI means positions are closing, not opening, which is often read as a weaker, more fragile move in either direction.',
      },
      {
        slug: 'cvd',
        term: 'CVD (Cumulative Volume Delta)',
        definition: 'A running total of aggressive buy volume minus aggressive sell volume (market orders that took liquidity, not passive limit orders). When price rises but CVD is flat or falling, traders often read it as buyers running out of steam: a bearish divergence worth watching, not a prediction.',
      },
      {
        slug: 'long-short-ratio',
        term: 'Long/Short Ratio',
        definition: 'The split between long and short positions currently open on an exchange, usually shown as a percentage. A heavy skew toward one side (e.g. 65%+ long) means the crowd is crowded into one trade, which traders watch because a crowded trade is what gets liquidated if price moves the other way.',
      },
      {
        slug: 'funding-rate',
        term: 'Funding Rate',
        definition: "A periodic payment between long and short traders on a perpetual futures contract, designed to keep its price tethered to the spot price. Contracts pay every 8, 4 or 1 hours; LiquidityHQ shows every rate per 8 hours. Positive funding means longs pay shorts (the market is long-heavy); negative means shorts pay longs (short-heavy). Extreme funding in either direction signals an overcrowded, fragile position that's expensive to hold.",
      },
      {
        slug: 'liquidation',
        term: 'Liquidation',
        definition: 'The forced closure of a leveraged position when losses eat through the trader\'s margin. Exchanges do this automatically to prevent the account from going negative. A cluster of liquidations at nearby price levels can cascade - each forced close pushes price further, triggering the next cluster.',
      },
      {
        slug: 'squeeze-score',
        term: 'Squeeze / Flush Score',
        definition: 'A composite 0-100 score blending funding rate, the long/short ratio, taker buy/sell pressure and volume spikes to estimate how overcrowded one side of the market is. A high score on the short side means shorts are overpaying and overcrowded - fuel for a squeeze (a sharp move up that forces them to buy back). A high score on the long side signals the mirror case: a flush risk to the downside.',
      },
      {
        slug: 'whale-trade',
        term: 'Whale Trade',
        definition: 'A single large trade (this app flags trades above a per-coin dollar threshold, e.g. $5M+ on BTC), distinct from the steady flow of smaller retail orders. A large trade can move the market, but one trade does not show who made it or why.',
      },
      {
        slug: 'accumulation',
        term: 'Accumulation',
        definition: 'A pattern where large players appear to be steadily building a position - typically open interest and price both rising while the move stays orderly rather than explosive, suggesting size is being absorbed rather than chased.',
      },
      {
        slug: 'distribution',
        term: 'Distribution',
        definition: "The mirror of accumulation: price still grinding up, but flow underneath (sellers hitting bids, a weakening taker-buy ratio, top traders leaning out) suggests large players may be selling into strength rather than adding. Open interest falling while price rises is usually short covering and is not counted. Traders often watch it as a possible warning near a local top; it does not predict one.",
      },
      {
        slug: 'carry-arb',
        term: 'Carry Arbitrage',
        definition: 'A delta-neutral approach that aims to collect an extreme funding rate: go long spot and short the equivalent perpetual (or the reverse when funding is very negative), so the position has little exposure to the price direction. It still carries costs and risks: trading fees, the gap between the spot and perpetual prices, and liquidation of the short side if price rises sharply.',
      },
    ],
  },
  {
    key: 'sentiment',
    label: 'Sentiment & Macro',
    entries: [
      {
        slug: 'fear-greed-index',
        term: 'Fear & Greed Index',
        definition: 'A 0-100 sentiment gauge built from volatility, momentum, social activity, and other inputs. Traders often read low readings (extreme fear) as maximum pessimism and high readings (extreme greed) as euphoria, and some use it as a contrarian input. It is not a timing tool, and extremes can last for weeks.',
      },
      {
        slug: 'btc-dominance',
        term: 'BTC Dominance',
        definition: 'Bitcoin\'s share of the total crypto market capitalization. It rises when Bitcoin gains faster than the rest of the market, or the rest falls, and falls in the opposite case. Traders often read rising dominance as money rotating out of altcoins into Bitcoin (a "risk-off" tell within crypto) and falling dominance as altcoins outperforming ("alt season"); the number alone does not show where money moved.',
      },
      {
        slug: 'dxy',
        term: 'DXY (US Dollar Index)',
        definition: 'A measure of the US dollar\'s strength against a basket of other major currencies (heavily weighted toward the Euro and Yen). A strong dollar has often coincided with weaker crypto and other risk assets, and a weakening dollar with stronger ones, but the link is not constant. The composition matters - dollar weakness driven by yen strength (a carry-trade unwind) behaves very differently than dollar weakness from broad risk appetite.',
      },
      {
        slug: 'contrarian-signal',
        term: 'Contrarian Signal',
        definition: 'A setup where the crowd is positioned so heavily one way (via funding, long/short ratio, or sentiment) that traders watch for the opposite move to what the crowd expects - because an overcrowded trade is exactly the fuel for a squeeze or flush against it.',
      },
      {
        slug: 'confluence',
        term: 'Confluence',
        definition: 'When multiple independent signals point the same direction at the same time (e.g. RSI oversold, funding negative, and a support cluster all aligning). Confluence doesn\'t guarantee a move; traders often give agreement across unrelated signals more weight than any single signal, but we have not measured how much more.',
      },
    ],
  },
  {
    key: 'risk',
    label: 'Risk & Position Sizing',
    entries: [
      {
        slug: 'leverage',
        term: 'Leverage',
        definition: 'Borrowed exposure that lets a trader control a larger position than their actual collateral (margin) would otherwise allow. Higher leverage means smaller price moves cause bigger percentage swings in the account - it amplifies both gains and losses, and moves the liquidation price closer to entry.',
      },
      {
        slug: 'notional-value',
        term: 'Notional Value',
        definition: 'The full size of a leveraged position (margin × leverage), before accounting for the collateral actually put up. Profit and loss are calculated against the notional value, not the margin - which is exactly why leverage amplifies returns in both directions.',
      },
      {
        slug: 'maintenance-margin',
        term: 'Maintenance Margin',
        definition: 'The minimum percentage of a position\'s notional value an exchange requires to be kept as collateral at all times. If the account\'s margin falls below this level, the position gets liquidated. Set by the exchange per asset and often tiered by position size.',
      },
      {
        slug: 'risk-reward-ratio',
        term: 'R:R Ratio (Risk:Reward)',
        definition: 'How much a trade stands to make relative to how much it risks, expressed as a multiple (e.g. 2R means the target profit is twice the distance to the stop-loss). A trade needs a lower win rate to be profitable long-term the higher its R:R - the two numbers only mean something together, not separately.',
      },
      {
        slug: 'expected-value',
        term: 'Expected Value (EV)',
        definition: 'The average outcome per trade if the same setup were taken many times, calculated as (win rate × average win) minus (loss rate × average loss). A positive EV means the math favors taking the trade over a large enough sample, even if any single instance can still lose.',
      },
      {
        slug: 'breakeven-win-rate',
        term: 'Breakeven Win Rate',
        definition: 'The minimum win rate a given risk:reward ratio needs just to break even over many trades. A 2R setup needs to win about 33% of the time to break even; a 1R setup needs 50%. Below that win rate the setup loses money, before fees.',
      },
      {
        slug: 'roe',
        term: 'ROE (Return on Equity)',
        definition: 'Profit or loss expressed as a percentage of the actual margin (collateral) put up, rather than the full notional position size. Because leverage multiplies exposure, ROE is typically a much larger percentage swing than the underlying price move itself.',
      },
    ],
  },
  {
    key: 'lhq',
    label: 'LiquidityHQ Concepts',
    entries: [
      {
        slug: 'raid-probability-meter',
        term: 'Conditions score',
        definition: "The 0-100 score on the Market Read card. It adds points for the session window (up to 30), the day of the week (15), Fear & Greed (25) and funding (30), so about 45 of the 100 come from the time of week, not from market data. A smart-money word sits beside it. It describes conditions; it is not a probability that any move will happen.",
      },
      {
        slug: 'smart-money-score',
        term: 'Smart Money Score',
        definition: "A composite read of current market positioning: up to six readings (the Coinbase premium, exchange net flow, taker flow, the open interest trend, funding and the long/short share) each scored from -2 to +2 and added into a word from Bearish to Bullish. The tile says how many of the six were read. It describes positioning; it does not measure what institutions are doing.",
      },
      {
        slug: 'alert-outcome-tracking',
        term: 'Alert Outcome Tracking',
        definition: 'LiquidityHQ logs the price at the moment each directional alert fires, then checks back 24 and 48 hours later to record whether price moved the way the alert implied, misses included. The record is kept for our own checks; it is not a backtest, and it does not predict how future alerts will do.',
      },
      {
        slug: 'session-windows',
        term: 'Session Windows (Sunday window, US session, London, Quiet hours)',
        // The Sunday window and the quiet hours are fixed in UTC; the US session and London are those markets' own hours and follow their daylight saving (lib/session.ts, lib/sessionClock.ts), so the text states both.
        definition: 'Recurring windows in the trading day/week that traders often watch: the "Sunday window" (Sunday 15:00-19:00 UTC) and the "US session" (daily 14:00-17:00 New York time: 18:00-21:00 UTC in US summer time, 19:00-22:00 UTC in winter) for raid and liquidity activity, "London" (weekdays 08:00-11:00 London time: 07:00-10:00 UTC in UK summer time, 08:00-11:00 UTC in winter) for the London open, and the "Quiet hours" (weekdays 04:00-07:00 UTC), which tend to be quiet. We have not measured how much more raid activity falls in these windows. Windows named after a market follow that market\'s clock and its daylight saving. See the Hours page to check these against your own local time.',
      },
    ],
  },
];

/** Entries that describe a win/loss track record are not shown while SHOW_PERFORMANCE_STATS is off (owner, 2026-10-16, #1574).
 *  They stay in ALL_GLOSSARY, so turning the flag on brings them back with no other change. */
const STATS_ENTRY_SLUGS = new Set(['alert-outcome-tracking']);

export const GLOSSARY: GlossaryCategory[] = SHOW_PERFORMANCE_STATS
  ? ALL_GLOSSARY
  : ALL_GLOSSARY.map(c => ({ ...c, entries: c.entries.filter(e => !STATS_ENTRY_SLUGS.has(e.slug)) }));

/** One tool page per glossary category (#1740, the internal-linking half).
 *
 *  WHY PER CATEGORY RATHER THAN PER TERM. Five links instead of roughly twenty, which is most of the
 *  internal-linking value at a fifth of the visual noise - and category-to-tool is a defensible mapping
 *  where term-to-tool would be a judgement call 29 times over. PM's decision, 2026-11-08.
 *
 *  EVERY TARGET IS INDEXABLE AND THAT WAS CHECKED, NOT ASSUMED. Linking a public page to a `noindex`
 *  one passes no ranking value, so this would have been decoration. Measured on production: all five
 *  return 200 with no robots tag. And checked against `lib/seo.ts` rather than the tracker, because
 *  #1789's `noindex` work is merged on `dev` and not yet released - the nine pages it covers are
 *  alerts, arena, backtest, briefing, dashboard, journal, live-tracking, research and settings, and
 *  none of these five is among them.
 *
 *  `labelKey` is an EXISTING nav label, so the tool's name arrives already translated into ko, zh and
 *  ru. Only the sentence around it is new copy. */
const ALL_CATEGORY_TOOL: Record<string, { path: string; labelKey: LabelKey }> = {
  momentum:     { path: '/scanner',       labelKey: 'NAV_SETUP_SCANNER' },
  'order-flow': { path: '/liq',           labelKey: 'NAV_LIQUIDATION_MAP' },
  sentiment:    { path: '/econ-calendar', labelKey: 'NAV_ECON_CALENDAR' },
  risk:         { path: '/calc',          labelKey: 'NAV_CALCULATORS' },
  lhq:          { path: '/playbook',      labelKey: 'NAV_PLAYBOOK' },
};

/* A category whose tool page is hidden (lib/hiddenRoutes.ts) shows no tool link. */
export const CATEGORY_TOOL: Record<string, { path: string; labelKey: LabelKey }> = Object.fromEntries(
  Object.entries(ALL_CATEGORY_TOOL).filter(([, tool]) => !isHiddenRoute(tool.path)),
);

export const GLOSSARY_FLAT: GlossaryEntry[] = GLOSSARY.flatMap(c => c.entries);
