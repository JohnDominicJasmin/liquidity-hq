/* The alert rules the track record counts (components/AlertOutcomes.tsx), in the order it lists them. The public results route
   (app/api/alert-outcomes/route.ts) asks for exactly these, so no other row (a strategy fire, `strat_<id>_<tf>`) takes a place in its window. */
export const ALERT_OUTCOME_RULES = ['squeeze', 'ema_cross', 'distribution', 'rsi', 'whales'] as const;
