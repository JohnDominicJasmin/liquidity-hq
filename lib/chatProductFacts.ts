/* WHAT THE CHAT KNOWS ABOUT LIQUIDITYHQ ITSELF (PM, S: rows 4 and 5 of the prompt audit). One fixed block, built from the code's own constants, so the chat
 * answers "what does Pro cost", "can you alert me", "where is X" and "what does my strategy signal mean" with what the app does today, and says it does not
 * know (pointing to Help) for anything else. No prices: the Pricing page has them. Server side only: the chat route appends it (app/api/grok-chat/route.ts),
 * so none of this reaches the browser bundle that imports lib/chatPrompt.ts.
 *
 * THE PAGES are the navigation's own list (components/NavDrawer.tsx) plus the footer's Pricing, Help, Refund Policy and Terms, each kept only while it is not
 * hidden (lib/hiddenRoutes.ts), with its English name from the label defaults. */
import { AI_LIMITS, ARENA_TFS, GATED_TFS, TRIAL_DAYS } from './limits.ts';
import { FREE_SIGNAL_COINS } from './signalCoinGate.ts';
import { isHiddenRoute } from './hiddenRoutes.ts';
import { STRATEGIES, strategyForTf } from './strategies/index.ts';
import EN from './labelDefaults.en.json';

const label = (k: string): string => (EN as Record<string, string>)[k] ?? k;

/** Path and English name key, in the navigation's order. Keep in step with components/NavDrawer.tsx NAV_SECTIONS. */
const PAGES: ReadonlyArray<readonly [string, string]> = [
  ['/dashboard', 'NAV_DASHBOARD'], ['/briefing', 'NAV_BRIEFING'], ['/arena', 'NAV_ARENA'], ['/markets', 'NAV_MARKETS'], ['/scanner', 'NAV_SETUP_SCANNER'],
  ['/liq', 'NAV_LIQUIDATION_MAP'], ['/funding', 'NAV_FR_HISTORY2'], ['/correlation', 'NAV_CORRELATION'], ['/research', 'NAV_RESEARCH'], ['/news', 'NAV_NEWS'],
  ['/econ-calendar', 'NAV_ECON_CALENDAR'], ['/learn', 'NAV_GLOSSARY'], ['/journal', 'NAV_JOURNAL'], ['/calc', 'NAV_CALCULATORS'], ['/alerts', 'NAV_ALERTS'],
  ['/hours', 'NAV_BEST_HOURS'], ['/playbook', 'NAV_PLAYBOOK'], ['/settings', 'NAV_SETTINGS_LABEL'], ['/about', 'NAV_ABOUT'],
  ['/upgrade', 'TAB_TITLE_UPGRADE'], ['/help', 'TNAV_HELP_LABEL'], ['/refund', 'PF_LINK_REFUND'],
];

function counts(t: 'free' | 'trial' | 'pro'): string {
  const l = AI_LIMITS[t];
  return `Quick ${l.quick}, Deep ${l.deep}, chat ${l.chat}, chat in Live mode ${l.search}, briefing ${l.briefing}`;
}

/** The fixed block. The picked strategy (an id from lib/chatPrompt.ts CHAT_STRATEGY_NAMES) adds its own rule, in the app's words. */
export function chatProductFacts(strategyId?: string, tf?: string): string {
  const freeTfs = ARENA_TFS.filter(tf => !(GATED_TFS as readonly string[]).includes(tf)).join(', ');
  const coins = FREE_SIGNAL_COINS.map(c => c.toUpperCase()).join(', ');
  const pages = PAGES.filter(([p]) => !isHiddenRoute(p)).map(([p, k]) => `${label(k)} (${p})`).join(', ');
  const tp = (t: 'trial' | 'pro') => AI_LIMITS[t].toolPool ?? 0;
  const lines = [
    '',
    '=== LIQUIDITYHQ: THE PRODUCT FACTS YOU HAVE ===',
    'For questions about LiquidityHQ itself, use only these. If the answer is not here, say you do not know and point to the Help page (/help).',
    'You cannot set, change or cancel alerts, plans or payments, and you cannot buy anything: say where the trader does it.',
    `Plans: Free and Pro. A new account gets a ${TRIAL_DAYS}-day free trial of Pro, once. Prices are on the Pricing page (/upgrade).`,
    `Free: Arena signals and AI reads on ${coins}; timeframes ${freeTfs}. ${GATED_TFS.join(', ')} are Pro.`,
    `Trial: Pro timeframes and the Pro tools; signals and AI reads on ${coins}.`,
    'Pro: every coin and every timeframe.',
    `AI uses per UTC day (Quick and Deep are the Arena's AI reads). Free and trial: ${counts('free')}. Pro: ${counts('pro')}. Tools (shared across tools): trial ${tp('trial')}, Pro ${tp('pro')}, Free none. Free and trial AI also has a monthly limit; the app says when it starts again.`,
    'Alerts: set on the Alerts page (/alerts); Telegram is connected there too.',
    'Cancelling: Settings (/settings), Subscription section. Refunds and cancelling are explained on the Refund Policy page (/refund) and in the Terms (/terms).',
    `Pages: ${pages}.`,
  ];
  const s = strategyForTf(strategyId ? STRATEGIES.find(d => d.id === strategyId) : undefined, tf);   // row 296: the rule of the timeframe the trader has open
  if (s) lines.push(`The picked strategy, ${label(s.nameKey)}, in the app's words: ${label(s.descKey)} When the trader asks what it or its signal means, explain this rule, not a textbook version.`);
  return lines.join('\n');
}
