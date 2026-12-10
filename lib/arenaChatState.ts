/* WHAT THE ARENA IS SHOWING, FOR THE CHAT (owner chart <-> chat sweep, 2026-12-10). The chat panel is mounted once for the whole app, so it cannot see the Arena page's state. The Arena publishes the
 * few facts a question about the chart needs and the chat reads them AT SEND TIME (never seeded once): the chart's timeframe, the latest AI read for the SAME coin and timeframe, the picked strategy's own
 * call, and the latest Buy/Sell marker. Plain data; the server (lib/chatPrompt.ts) validates every field again and words them. Cleared when the Arena page unmounts. */

export interface ArenaChatRead { signal: string; confidence: number; reasoning: string; analyzedAt: number; tf: string }
export interface ArenaChatStrategyCall { verdict: 'buy' | 'sell' | 'wait'; reason: string }
export interface ArenaChatMarker { dir: 'long' | 'short'; ts: number; source: 'strategy' | 'ema' }
export interface ArenaChatState {
  coin: string;
  tf: string;
  strategyId: string | null;
  read: ArenaChatRead | null;
  strategyCall: ArenaChatStrategyCall | null;
  marker: ArenaChatMarker | null;
}

let current: ArenaChatState | null = null;

/** The Arena's latest facts (null on leaving the page). */
export function publishArenaChatState(state: ArenaChatState | null): void {
  current = state;
}

/** The latest facts, read when a message is sent. */
export function currentArenaChatState(): ArenaChatState | null {
  return current;
}
