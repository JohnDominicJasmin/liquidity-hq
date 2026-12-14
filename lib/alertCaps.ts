/* HOW MANY COINS AND TIMEFRAMES ONE ACCOUNT CAN FOLLOW ON THE ALERTS PAGE (path 18). One definition for the page's switches, the server's refusal
   (app/api/alert-prefs) and the Help and FAQ sentences that state them, so the three cannot disagree. Pure, import-free. */
/** Coins whose signal alerts can be on at once. */
export const ALERT_COIN_CAP = 10;
/** EMA Buy/Sell timeframes that can be on at once: eight at the same time is unusable. */
export const ALERT_TF_CAP = 3;
