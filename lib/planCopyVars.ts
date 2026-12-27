import { AI_LIMITS } from './limits.ts';
import { ACTIVE_ALERT_CAP } from './ownRowLimits.ts';
import { ALERT_COIN_CAP, ALERT_TF_CAP } from './alertCaps.ts';
import { FREE_SIGNAL_COINS, SIGNED_OUT_SIGNAL_COINS } from './signalCoinGate.ts';
import { FOUNDING_SEATS, PRICES, usd } from './pricing.ts';

/* THE NUMBERS AND COIN LISTS THE HELP, FAQ AND LOCK LINES STATE, read from the code that enforces them (path 18). A copy sentence takes these as
   {placeholders}, so a limit changed in lib/limits.ts, lib/ownRowLimits.ts, lib/alertCaps.ts or lib/signalCoinGate.ts changes the sentence too.
   `fq` / `pq` = Quick reads a day on Free / Pro, then d(eep), c(hat), s(earch), b(riefing); `tt` = the trial's tool runs, `pt` = Pro's. */
function listOf(coins: readonly string[], locale: string): string {
  const upper = coins.map(c => c.toUpperCase());
  try { return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(upper); } catch { return upper.join(', '); }
}

export function planCopyVars(locale: string): Record<string, string | number> {
  const F = AI_LIMITS.free, T = AI_LIMITS.trial, P = AI_LIMITS.pro;
  return {
    fq: F.quick, fd: F.deep, fc: F.chat, fs: F.search, fb: F.briefing,
    pq: P.quick, pd: P.deep, pc: P.chat, ps: P.search, pb: P.briefing,
    tt: T.toolPool ?? 0, pt: P.toolPool ?? 0, trialTools: T.toolPool ?? 0,
    alerts: ACTIVE_ALERT_CAP, tfCap: ALERT_TF_CAP, coinCap: ALERT_COIN_CAP,
    coins: listOf(FREE_SIGNAL_COINS, locale), signedOut: listOf(SIGNED_OUT_SIGNAL_COINS, locale),
    /* #1630: the prices, from lib/pricing.ts: founding (first {seats}) and standard, monthly and yearly. */
    seats: FOUNDING_SEATS, fm: usd(PRICES.founding.monthly), fa: usd(PRICES.founding.annual), sm: usd(PRICES.standard.monthly), sa: usd(PRICES.standard.annual),
  };
}
