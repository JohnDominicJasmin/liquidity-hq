import type { LabelKey } from '@/lib/labelKeys';
import { isHiddenRoute } from './hiddenRoutes.ts';

/* The app pages each glossary term is shown on or calculated by (the per-term pages at /learn/<term>, #1185 SEO backlog). Named with the navigation's own labels, so the
   link text is already translated. A term with no entry here links only to its category's tool. Every target is a public, indexable page. */
export type TermAppLink = { path: string; labelKey: LabelKey };

const ALL_TERM_APP_LINKS: Record<string, TermAppLink[]> = {
  rsi: [{ path: '/arena', labelKey: 'NAV_ARENA' }, { path: '/scanner', labelKey: 'NAV_SETUP_SCANNER' }],
  'ema-ribbon': [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  'choppiness-index': [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  vwap: [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  'open-interest': [{ path: '/liq', labelKey: 'NAV_LIQUIDATION_MAP' }],
  cvd: [{ path: '/arena', labelKey: 'NAV_ARENA' }, { path: '/briefing', labelKey: 'NAV_BRIEFING' }],
  'long-short-ratio': [{ path: '/scanner', labelKey: 'NAV_SETUP_SCANNER' }],
  'funding-rate': [{ path: '/funding', labelKey: 'NAV_FR_HISTORY' }, { path: '/scanner', labelKey: 'NAV_SETUP_SCANNER' }],
  liquidation: [{ path: '/liq', labelKey: 'NAV_LIQUIDATION_MAP' }],
  'squeeze-score': [{ path: '/scanner', labelKey: 'NAV_SETUP_SCANNER' }],
  'whale-trade': [{ path: '/liq', labelKey: 'NAV_LIQUIDATION_MAP' }],
  accumulation: [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  distribution: [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  'carry-arb': [{ path: '/funding', labelKey: 'NAV_FR_HISTORY' }],
  'fear-greed-index': [{ path: '/briefing', labelKey: 'NAV_BRIEFING' }],
  'btc-dominance': [{ path: '/briefing', labelKey: 'NAV_BRIEFING' }, { path: '/markets', labelKey: 'NAV_MARKETS' }],
  dxy: [{ path: '/briefing', labelKey: 'NAV_BRIEFING' }, { path: '/econ-calendar', labelKey: 'NAV_ECON_CALENDAR' }],
  'contrarian-signal': [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  confluence: [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  leverage: [{ path: '/calc', labelKey: 'NAV_CALCULATORS' }],
  'notional-value': [{ path: '/calc', labelKey: 'NAV_CALCULATORS' }],
  'maintenance-margin': [{ path: '/calc', labelKey: 'NAV_CALCULATORS' }],
  'risk-reward-ratio': [{ path: '/calc', labelKey: 'NAV_CALCULATORS' }],
  'expected-value': [{ path: '/calc', labelKey: 'NAV_CALCULATORS' }],
  'breakeven-win-rate': [{ path: '/calc', labelKey: 'NAV_CALCULATORS' }],
  roe: [{ path: '/calc', labelKey: 'NAV_CALCULATORS' }],
  'raid-probability-meter': [{ path: '/playbook', labelKey: 'NAV_PLAYBOOK' }, { path: '/hours', labelKey: 'NAV_BEST_HOURS' }],
  'smart-money-score': [{ path: '/arena', labelKey: 'NAV_ARENA' }],
  'alert-outcome-tracking': [{ path: '/alerts', labelKey: 'NAV_ALERTS' }],
  'session-windows': [{ path: '/hours', labelKey: 'NAV_BEST_HOURS' }],
};

/* A hidden page (lib/hiddenRoutes.ts) is never linked; a term left with no link falls back to its category's tool. */
export const TERM_APP_LINKS: Record<string, TermAppLink[]> = Object.fromEntries(
  Object.entries(ALL_TERM_APP_LINKS).map(([slug, links]) => [slug, links.filter(l => !isHiddenRoute(l.path))] as const).filter(([, links]) => links.length > 0),
);
