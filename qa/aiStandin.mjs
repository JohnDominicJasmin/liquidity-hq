/* THE AI STAND-IN FOR THE SERVER (QA, 26 Dec, PM's conditions): answers api.x.ai from memory so the REAL /api/grok route (reservation, refund, parsing) runs on the runner and no request ever leaves for x.ai.
 * FAILS CLOSED: a host that is not api.x.ai is not handled here (returns null: the intercept treats every x.ai host itself); an x.ai path or a mode this file does not know answers 502 and is logged as refused; this module never calls fetch.
 * The answers have the exact shape the route reads today (lib/xaiAnswer.ts): Quick = POST /v1/chat/completions -> { choices: [{ message: { content }, finish_reason }], usage }; Deep = POST /v1/responses -> { status, output: [{ type: 'message', content: [{ text }] }], usage }.
 * The mode is read, per request, from a JSON file the spec writes ({ "mode": "ok|cut|empty|contradict|slow|down|netfail", "text"?, "delayMs"? }); every request is logged as one JSON line to a file that stays on the runner. */
import { appendFileSync, readFileSync } from 'node:fs';

export const MODES = ['ok', 'cut', 'empty', 'contradict', 'slow', 'down', 'netfail'];
const OK_TEXT = 'SIGNAL: BULLISH\nCONFIDENCE: 72\nCOUNTED: bullish: 3 (EMA stack, RSI, volume) | bearish: 1 (funding)\nCATALYSTS:\n- None in the input\nCHART_ANALYSIS: higher lows on the chart.\nREASONING: momentum is with the buyers.';
const CONTRADICT_TEXT = 'SIGNAL: BULLISH\nCONFIDENCE: 90\nCOUNTED: bullish: 0 () | bearish: 4 (EMA stack, RSI, volume, funding)\nCATALYSTS:\n- None in the input\nCHART_ANALYSIS: lower highs on the chart.\nREASONING: sellers are in control.';
const json = (status, body) => ({ status, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const refused = (why) => json(502, { error: `qa stand-in refused: ${why}` });

/** A CONTRADICTING ANSWER BUILT FROM THE REQUEST'S OWN NUMBERS (PM 26 Dec): every sentence of the reasoning says price is on the WRONG side of EMA 9 for the Last Close and EMA 9 the request carries (close above EMA 9 -> "below", close below -> "above"). Null when the request has no such numbers. */
export function contradictionFrom(body) {
  const num = (re) => { const m = re.exec(typeof body === 'string' ? body.replace(/\\n/g, '\n') : ''); return m ? Number(m[1].replace(/,/g, '')) : null; };
  const close = num(/Last Close:\s*\$([\d,]+(?:\.\d+)?)/), ema9 = num(/EMA 9:\s*\$([\d,]+(?:\.\d+)?)/);
  if (close == null || ema9 == null || !(ema9 > 0) || Math.abs(close - ema9) / ema9 < 0.002) return null;
  const wrong = close > ema9 ? 'below' : 'above';
  return `SIGNAL: BULLISH\nCONFIDENCE: 80\nCOUNTED: bullish: 3 (EMA stack, RSI, volume) | bearish: 1 (funding)\nCATALYSTS:\n- None in the input\nCHART_ANALYSIS: Price sits ${wrong} EMA 9 on this chart, which marks the trend.\nREASONING: Price is ${wrong} EMA 9 right now and that decides the trend. The last candle closed ${wrong} EMA 9 so the move is confirmed.`;
}

export function readMode(file) {
  try { const m = JSON.parse(readFileSync(file, 'utf8')); return m && typeof m === 'object' ? m : { mode: 'ok' }; } catch { return { mode: 'ok' }; }
}

/** @returns null when the URL is not api.x.ai (not this module's business), else { status, body, headers } or { delay, then } or { throws } */
export function standinPlan(url, method, modeFile, log, body) {
  let u; try { u = new URL(url); } catch { return null; }
  if (u.hostname !== 'api.x.ai') return null;
  const m = readMode(modeFile); const mode = String(m.mode ?? 'ok');
  const path = u.pathname;
  const entry = { t: Date.now(), kind: 'request', method, path, mode, ...(typeof body === 'string' ? { body: body.slice(0, 200_000) } : {}) };   /* the request body stays in this file on the runner; specs print flags, never the text */
  const finish = (plan, extra = {}) => { try { log?.({ ...entry, ...extra }); } catch { /* the log must never break a read */ } return plan; };
  if (method !== 'POST' || (path !== '/v1/chat/completions' && path !== '/v1/responses')) return finish(refused(`unknown x.ai path ${method} ${path}`), { kind: 'refused' });
  if (!MODES.includes(mode)) return finish(refused(`unknown mode ${mode}`), { kind: 'refused' });
  const deep = path === '/v1/responses';
  const built = mode === 'contradict' ? contradictionFrom(body) : null;
  if (mode === 'contradict') entry.contradictionBuilt = built != null;   /* logged: false means the request carried no numbers to contradict */
  const text = typeof m.text === 'string' ? m.text : (mode === 'contradict' ? (built ?? CONTRADICT_TEXT) : OK_TEXT);
  const answer = (content, cut) => (deep
    ? json(200, { model: 'grok-4.3', status: cut ? 'incomplete' : 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: content }] }], usage: { input_tokens: 1200, output_tokens: 320 }, citations: [] })
    : json(200, { model: 'grok-4.3', choices: [{ message: { content }, finish_reason: cut ? 'length' : 'stop' }], usage: { prompt_tokens: 1200, completion_tokens: 320 } }));
  if (mode === 'ok' || mode === 'contradict') return finish(answer(text, false));
  if (mode === 'cut') return finish(answer(text.slice(0, 60), true));
  if (mode === 'empty') return finish(answer('', false));
  if (mode === 'down') return finish(json(503, { error: 'qa stand-in: provider unavailable' }));
  if (mode === 'netfail') return finish({ throws: 'fetch failed' });
  return finish({ delay: Number(m.delayMs) > 0 ? Number(m.delayMs) : 300_000, then: answer(text, false) });   // slow
}

export function standinLogger(file) { return (e) => { try { appendFileSync(file, JSON.stringify(e) + '\n'); } catch { /* none */ } }; }
