import type { LabelKey } from '@/lib/labelKeys';

/* THE GLOSSARY'S LABEL KEYS (#1185 item 74). lib/glossary.ts stays the English source (structured data and search engines read it); these
   name the translated rows. An entry not listed here shows its English. */
export const CATEGORY_LABEL_KEYS: Record<string, LabelKey> = {
  'momentum': 'LEARN_CAT_MOMENTUM',
  'order-flow': 'LEARN_CAT_ORDER_FLOW',
  'sentiment': 'LEARN_CAT_SENTIMENT',
  'risk': 'LEARN_CAT_RISK',
  'lhq': 'LEARN_CAT_LHQ',
};

export const ENTRY_LABEL_KEYS: Record<string, { term: LabelKey; definition: LabelKey }> = {
  'rsi': { term: 'LEARN_TERM_RSI', definition: 'LEARN_DEF_RSI' },
  'ema-ribbon': { term: 'LEARN_TERM_EMA_RIBBON', definition: 'LEARN_DEF_EMA_RIBBON' },
  'choppiness-index': { term: 'LEARN_TERM_CHOPPINESS_INDEX', definition: 'LEARN_DEF_CHOPPINESS_INDEX' },
  'vwap': { term: 'LEARN_TERM_VWAP', definition: 'LEARN_DEF_VWAP' },
  'open-interest': { term: 'LEARN_TERM_OPEN_INTEREST', definition: 'LEARN_DEF_OPEN_INTEREST' },
  'cvd': { term: 'LEARN_TERM_CVD', definition: 'LEARN_DEF_CVD' },
  'long-short-ratio': { term: 'LEARN_TERM_LONG_SHORT_RATIO', definition: 'LEARN_DEF_LONG_SHORT_RATIO' },
  'funding-rate': { term: 'LEARN_TERM_FUNDING_RATE', definition: 'LEARN_DEF_FUNDING_RATE' },
  'liquidation': { term: 'LEARN_TERM_LIQUIDATION', definition: 'LEARN_DEF_LIQUIDATION' },
  'squeeze-score': { term: 'LEARN_TERM_SQUEEZE_SCORE', definition: 'LEARN_DEF_SQUEEZE_SCORE' },
  'whale-trade': { term: 'LEARN_TERM_WHALE_TRADE', definition: 'LEARN_DEF_WHALE_TRADE' },
  'accumulation': { term: 'LEARN_TERM_ACCUMULATION', definition: 'LEARN_DEF_ACCUMULATION' },
  'distribution': { term: 'LEARN_TERM_DISTRIBUTION', definition: 'LEARN_DEF_DISTRIBUTION' },
  'carry-arb': { term: 'LEARN_TERM_CARRY_ARB', definition: 'LEARN_DEF_CARRY_ARB' },
  'fear-greed-index': { term: 'LEARN_TERM_FEAR_GREED_INDEX', definition: 'LEARN_DEF_FEAR_GREED_INDEX' },
  'btc-dominance': { term: 'LEARN_TERM_BTC_DOMINANCE', definition: 'LEARN_DEF_BTC_DOMINANCE' },
  'dxy': { term: 'LEARN_TERM_DXY', definition: 'LEARN_DEF_DXY' },
  'contrarian-signal': { term: 'LEARN_TERM_CONTRARIAN_SIGNAL', definition: 'LEARN_DEF_CONTRARIAN_SIGNAL' },
  'confluence': { term: 'LEARN_TERM_CONFLUENCE', definition: 'LEARN_DEF_CONFLUENCE' },
  'leverage': { term: 'LEARN_TERM_LEVERAGE', definition: 'LEARN_DEF_LEVERAGE' },
  'notional-value': { term: 'LEARN_TERM_NOTIONAL_VALUE', definition: 'LEARN_DEF_NOTIONAL_VALUE' },
  'maintenance-margin': { term: 'LEARN_TERM_MAINTENANCE_MARGIN', definition: 'LEARN_DEF_MAINTENANCE_MARGIN' },
  'risk-reward-ratio': { term: 'LEARN_TERM_RISK_REWARD_RATIO', definition: 'LEARN_DEF_RISK_REWARD_RATIO' },
  'expected-value': { term: 'LEARN_TERM_EXPECTED_VALUE', definition: 'LEARN_DEF_EXPECTED_VALUE' },
  'breakeven-win-rate': { term: 'LEARN_TERM_BREAKEVEN_WIN_RATE', definition: 'LEARN_DEF_BREAKEVEN_WIN_RATE' },
  'roe': { term: 'LEARN_TERM_ROE', definition: 'LEARN_DEF_ROE' },
  'raid-probability-meter': { term: 'LEARN_TERM_RAID_PROBABILITY_METER', definition: 'LEARN_DEF_RAID_PROBABILITY_METER' },
  'smart-money-score': { term: 'LEARN_TERM_SMART_MONEY_SCORE', definition: 'LEARN_DEF_SMART_MONEY_SCORE' },
  'session-windows': { term: 'LEARN_TERM_SESSION_WINDOWS', definition: 'LEARN_DEF_SESSION_WINDOWS' },
};
