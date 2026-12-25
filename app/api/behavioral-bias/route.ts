import { NextRequest, NextResponse } from 'next/server';
import { xaiFetch } from '@/lib/xai';
import { recordAiCall } from '@/lib/aiCallLog';
import { T } from '@/lib/tables';
import { incrementToolUsage, rateLimitMessage, refundToolUsage, todayUtc, blockedResponse } from '@/lib/aiUsage';
import { requireProPlan, hasProFeatures } from '@/lib/entitlements';
import { apiError } from '@/lib/apiError';
import { getUserCompatForBilledCall } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { answerWasCutOff } from '@/lib/xaiAnswer';
import { isRoundPrice, stopLossNumber } from '@/lib/roundPrice';
import { bearerToken } from '@/lib/bearerToken';
import { localDateTime } from '@/lib/dailySummaryPrefs';
import { flaggedBiasSets, flaggedBlock } from '@/lib/biasFlags';
import { readJsonCapped } from '@/lib/requestBody';
import { resolveToolLocale, withToolLanguage } from '@/lib/toolLanguage';

const GROK_KEY = process.env.GROK_API_KEY ?? '';

function sb(token: string) {
  return userClient(token);
}

/** The customer's own calendar date of an instant (their zone from Settings; UTC when unknown). */
function dayOf(iso: unknown, timeZone: string | null): string {
  const ms = Date.parse(String(iso ?? ''));
  return Number.isFinite(ms) ? localDateTime(timeZone, ms).date : '';
}

function buildBiasPrompt(trades: Record<string, unknown>[], timeZone: string | null): string {
  const closed = trades.filter(t => t.result !== 'OPEN');

  const wins   = closed.filter(t => t.result === 'WIN');
  const losses = closed.filter(t => t.result === 'LOSS');

  /* An average of nothing is "-" (not available), never $0.00 or 0R: a model reads 0R as break-even. */
  /* A TRADE WITH NO P&L RECORDED IS LEFT OUT OF THE AVERAGE, never counted as $0 (path 10 hunt): a $0 in the denominator pulled every average toward zero, while the R averages below already skipped them. */
  const winsUsd   = wins.map(t => t.pnl_usd).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const lossesUsd = losses.map(t => t.pnl_usd).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgWinUsd  = winsUsd.length ? winsUsd.reduce((s, v) => s + v, 0) / winsUsd.length : null;
  const avgLossUsd = lossesUsd.length ? Math.abs(lossesUsd.reduce((s, v) => s + v, 0) / lossesUsd.length) : null;
  const avgWinR    = wins.filter(t => t.pnl_r != null).length
    ? wins.reduce((s, t) => s + ((t.pnl_r as number) ?? 0), 0) / wins.filter(t => t.pnl_r != null).length
    : null;
  const avgLossR   = losses.filter(t => t.pnl_r != null).length
    ? Math.abs(losses.reduce((s, t) => s + ((t.pnl_r as number) ?? 0), 0) / losses.filter(t => t.pnl_r != null).length)
    : null;
  const usd = (v: number | null) => (v == null ? '-' : `$${v.toFixed(2)}`);
  const rr  = (v: number | null) => (v == null ? '-' : `${v.toFixed(2)}R`);

  /* Round-number stops, relative to the price's size (#1631): two or fewer significant digits. The old `sl % 100 === 0` counted a stop of 0
     and could never match a coin priced under 100. */
  const roundStops = closed.filter(t => {
    const sl = stopLossNumber(t.stop_loss);
    return sl !== null && isRoundPrice(sl);
  }).length;
  /* A loss bigger than 1R means the trade lost more than its planned stop: the one sign of holding a loser that this log can show. */
  const beyondStop = losses.filter(t => typeof t.pnl_r === 'number' && (t.pnl_r as number) < -1).length;

  /* A trade placed AFTER a loss: the previous trade (by logging time) ended as a loss, and the loss was already known when this trade was placed. The close time (closed_at, recorded from 2026-12 on) says when it was known. An older
     trade has no close time: for it the order is only by when the trades were logged, so the previous trade may still have been open, and the prompt says so. "Same day" is the customer's own day (their zone from Settings, UTC when unknown). */
  const sortedByDate = [...closed].sort((a, b) =>
    new Date(a.created_at as string).getTime() - new Date(b.created_at as string).getTime(),
  );
  let afterLossKnownClose = 0, afterLossUnknownClose = 0;
  sortedByDate.forEach((t, i) => {
    if (i === 0) return;
    const prev = sortedByDate[i - 1];
    if (prev.result !== 'LOSS') return;
    if (dayOf(t.created_at, timeZone) !== dayOf(prev.created_at, timeZone)) return;
    const closedAt = Date.parse(String(prev.closed_at ?? ''));
    if (Number.isFinite(closedAt)) {
      if (closedAt <= Date.parse(String(t.created_at))) afterLossKnownClose++;   // the loss had closed before this trade was placed
    } else {
      afterLossUnknownClose++;
    }
  });
  const revengeCount = afterLossKnownClose + afterLossUnknownClose;
  const noCloseTime = closed.filter(t => !t.closed_at).length;

  const tradeLines = closed.map(t => [
    `Date: ${dayOf(t.created_at, timeZone) || '-'}`,
    `Coin: ${(t.coin as string)?.toUpperCase()}`,
    `Direction: ${t.direction}`,
    `Setup: ${t.setup_type}`,
    `Entry: $${t.entry_price}`,
    `SL: ${stopLossNumber(t.stop_loss) !== null ? '$' + t.stop_loss : 'no stop'}`,
    `Exit: ${t.exit_price != null ? '$' + t.exit_price : '-'}`,
    `Leverage: ${t.leverage ?? 1}x`,
    `Result: ${t.result}`,
    `P&L USD: ${t.pnl_usd != null ? '$' + (t.pnl_usd as number).toFixed(2) : '-'}`,
    `R: ${t.pnl_r != null ? (t.pnl_r as number).toFixed(2) + 'R' : '-'}`,
    t.notes ? `Notes: ${t.notes}` : '',
  ].filter(Boolean).join(' | ')).join('\n');

  return [
    'You are a trading psychology specialist. Analyze this crypto trader\'s history specifically for cognitive and behavioral biases. Be brutal and specific - use actual trade dates and coins as evidence.',
    '',
    `SUMMARY STATS (your last 500 trades at most): ${closed.length} closed trades | ${wins.length} wins | ${losses.length} losses`,
    `SAMPLE SIZE: ${closed.length} closed trades. ${closed.length < 20 ? 'This is a small sample: say when a pattern rests on fewer than about 20 trades, call it an early signal, and do not state a bias as established.' : 'Say when a pattern rests on fewer than about 20 trades.'}`,
    `Avg win: ${usd(avgWinUsd)} (${rr(avgWinR)}) | Avg loss: ${usd(avgLossUsd)} (${rr(avgLossR)}). A "-" means not available (no such trades, or no R recorded), not zero.`,
    `Round-number stop losses (two or fewer significant digits, e.g. 64000, 3500, 2.5, 0.12): ${roundStops} trades | Same-day trades after a loss: ${revengeCount} (${afterLossKnownClose} placed after the loss had closed, ${afterLossUnknownClose} after a trade whose close time is not recorded)`,
    `Losses larger than 1R (lost more than the planned stop): ${beyondStop}`,
    '',
    flaggedBlock(flaggedBiasSets(closed, t => dayOf(t.created_at, timeZone))),
    '',
    '=== TRADE LOG ===',
    tradeLines,
    '',
    '=== BIAS ANALYSIS TASKS ===',
    '',
    'Use only numbers that are in this log or are sums of numbers in it. Never estimate, project or invent a dollar figure.',
    '',
    '1. DISPOSITION_EFFECT - The disposition effect is holding losing trades too long and closing winning trades too early.',
    '   - This log has no holding times, so the effect cannot be measured directly. Say so.',
    '   - What the log can show: losses larger than 1R (the trade lost more than its planned stop) and winners closed below their typical R. Cite 2-3 specific trades.',
    '   - Call it an indication, not a measurement. Average loss R being larger than average win R alone is not the disposition effect.',
    '',
    '2. OVERTRADING - Does the trader overtrade, especially after losses?',
    `   - There are ${revengeCount} trades placed on the same day (the trader's own day) as a previous losing trade. ${noCloseTime > 0 ? `${noCloseTime} of the ${closed.length} trades have no recorded close time (logged before close times were kept), so for those the previous trade may still have been open when the next was placed: say so rather than calling them revenge trades.` : ''}`,
    '   - Name specific dates with multiple trades and show whether they were worse than average.',
    '   - Identify if there are concentrated losing streaks from rapid re-entry.',
    '',
    '3. MOMENTUM_CHASING - Does the trader chase moves after they\'ve already happened?',
    '   - Look at setup_type: are there late Breakout entries or longs after existing bullish setups?',
    '   - Look at notes for any "FOMO", "already moving", or similar language.',
    '   - Identify any pattern of entering after a gap or very fast move.',
    '',
    '4. ANCHORING_BIAS - Is the trader anchored to round numbers or entry price for risk management?',
    `   - ${roundStops} stop losses are at round numbers (two or fewer significant digits). Flag specific ones.`,
    '   - Are take-profits or targets placed at psychologically round numbers?',
    '   - Does the trader\'s stop loss placement appear based on $ amounts rather than price structure?',
    '',
    '5. PNL_IMPACT - Report the FLAGGED TRADES figures above for each bias exactly as given (the server added them up: do not recompute, round or estimate them). Say which flagged set has the lowest logged P&L.',
    '   Format: "Flagged trades: [Disposition Effect: N trades, $X] [Overtrading: N trades, $Y] [Momentum Chasing: N trades, $Z] [Anchoring: N trades, $W]"',
    '   These are the logged P&L of the flagged trades, not what any bias cost the trader and not what the trader would have made without it. Never use the words cost or drag. The sets overlap: never add them together.',
    '',
    '6. PRIORITY_FIX - The one behavioral fix that would most improve results. Specific and actionable.',
    '',
    'Output using EXACTLY these headers (no markdown bold, no extra text before each header):',
    'DISPOSITION_EFFECT:',
    '[analysis + specific examples]',
    'OVERTRADING:',
    '[analysis + specific examples]',
    'MOMENTUM_CHASING:',
    '[analysis + specific examples]',
    'ANCHORING_BIAS:',
    '[analysis + specific examples]',
    'PNL_IMPACT:',
    '[the flagged trades and their logged P&L, per bias, as given above]',
    'PRIORITY_FIX:',
    '[the single highest-impact behavioral change with specific instructions]',
  ].join('\n');
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: authData } = await getUserCompatForBilledCall(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  /* The reply language, from the page (an empty or older body is English). */
  const toolLocale = resolveToolLocale(((await readJsonCapped(req, 1_024)).value as { locale?: unknown } | null)?.locale);

  // Pro-only. /upgrade sells the one-shot AI tools as a Pro feature
  // (UPGRADE_PRO_FEATURE_TOOL_POOL); this route is one of them. Without this
  // check a free account could still spend real xAI budget here, which is
  // what the pricing page says it cannot. Trial users pass - hasProFeatures
  // covers isTrial.
  const plan = await requireProPlan(token, authData.user.id, 'Behavioral Bias analysis is a Pro feature.');
  if (!plan.ok) return plan.response;

  if (!GROK_KEY) return NextResponse.json({ error: 'AI service not configured' }, { status: 503 });

  /* THE NEWEST 500, NOT THE OLDEST (PM audit B7). This read ascending with limit 500, so a trader with more than 500 trades was analysed on their
     FIRST 500 and the prompt called that their history. Newest first, then turned back into chronological order for the prompt. */
  const { data: newestFirst, error } = await sb(token)
    .from(T.trades)
    .select('*')
    .eq('user_id', authData.user.id)
    .order('created_at', { ascending: false })
    .limit(500);
  const trades = newestFirst ? [...newestFirst].reverse() : newestFirst;

  if (error) return NextResponse.json({ error: 'Failed to load trades' }, { status: 500 });
  if (!trades || trades.length === 0) return NextResponse.json({ error: 'NO_TRADES' }, { status: 400 });

  const closed = trades.filter((t: Record<string, unknown>) => t.result !== 'OPEN');
  if (closed.length < 5) return NextResponse.json({ error: 'NEED_MORE_TRADES', count: closed.length }, { status: 400 });

  /* RESERVE ONLY ONCE THERE IS SOMETHING TO ANALYSE (U2). It used to reserve before the trades were loaded, so a read error, no trades or fewer than 5 closed trades (all answered without an AI call) still cost a use AND a
     slot of the shared tool pool, repeatably up to the cap. A reserved use is given back when nothing reached the user (a failed or unusable xAI answer, a thrown call, an empty answer), exactly as /api/grok does; nothing is given back once xAI answered 2xx (the tokens are billed). */
  const role = plan.tier;
  const reservedOn = todayUtc();
  const usageResult = await incrementToolUsage(authData.user.id, 'behavioralBias', role, reservedOn);
  if (usageResult.blocked) {
    return blockedResponse(usageResult.reason, rateLimitMessage(usageResult.reason, usageResult.limit, 'bias reports'));
  }

  /* The customer's zone for "same day" (Settings; UTC when none is saved or the read fails). */
  let timeZone: string | null = null;
  try {
    const { data: st } = await sb(token).from(T.user_settings).select('timezone').eq('user_id', authData.user.id).maybeSingle();
    timeZone = typeof st?.timezone === 'string' && st.timezone ? st.timezone : null;
  } catch { timeZone = null; }
  const prompt = buildBiasPrompt(trades as Record<string, unknown>[], timeZone);

  const res = await xaiFetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
    body: JSON.stringify({
      model: 'grok-4.3',
      messages: [{ role: 'user', content: withToolLanguage(prompt, toolLocale) }],
      max_tokens: 1400,
    }),
    /* A network throw used to escape as a bare 500 with the use kept (#1631). It is given back, and answered like a non-2xx. */
  }).catch((e: unknown) => e instanceof Error ? e : new Error(String(e)));

  if (res instanceof Error) {
    await refundToolUsage(authData.user.id, 'behavioralBias', reservedOn);
    return apiError('behavioral-bias', res, 502, 'AI service error');
  }
  if (!res.ok) {
    await refundToolUsage(authData.user.id, 'behavioralBias', reservedOn);
    const err = await res.json().catch(() => ({})) as { error?: string };
    return apiError('behavioral-bias', err.error ?? 'upstream AI error', 502, 'AI service error');
  }

  /* A 2xx WHOSE BODY IS NOT JSON is a failed answer: the use is given back and the page gets JSON (PM route audit, 2026-11-20); it used to throw unhandled after the use was spent. */
  const data = await res.json().catch(() => null);
  if (!data) {
    await refundToolUsage(authData.user.id, 'behavioralBias', reservedOn);
    return apiError('behavioral-bias', 'unreadable AI answer', 502, 'AI service error');
  }
  await recordAiCall({ userId: authData.user.id, callType: 'behavioral_bias', model: data.model ?? 'grok-4.3', usage: data.usage });
  const text: string = data.choices?.[0]?.message?.content ?? '';
  /* An empty or cut-off answer is not a report (#1631), as on thesis-check, strategy-research and pine-script: the use is given back. */
  if (!text.trim() || answerWasCutOff(data)) {
    /* "Nothing was charged" only when the refund landed (it allows 20 a day, U9). */
    const refunded = (await refundToolUsage(authData.user.id, 'behavioralBias', reservedOn)) !== null;
    return NextResponse.json({ error: refunded ? 'The AI answer was incomplete. Nothing was charged. Try again.' : 'The AI answer was incomplete. Try again.', code: 'AI_INCOMPLETE', refunded }, { status: 502 });
  }

  return NextResponse.json({ analysis: text, tradeCount: closed.length });
}
