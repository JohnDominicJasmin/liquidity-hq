/* THE BRIEFING'S DATA, BUILT ON THE SERVER (PM, R row 3). The browser sends only the per-coin readings its page computed from the exchange streams, as numbers and
 * known words; every other figure is read by the server itself (lib/briefingServerData.ts), from the same routes the page reads, and every line of the prompt is
 * written here. No text from the request reaches the prompt.
 *
 * A NUMBER OUT OF ITS RANGE IS DROPPED AS MISSING, never cut to the limit. The ranges are the bounds of what the page can produce, set wide on purpose: a small
 * coin's funding or volume ratio far from normal is exactly what a briefing should name.
 *   change      above -100 and at most 100,000 (% over 24 h): a price cannot fall more than 100%; the upper bound only refuses garbage.
 *   fundingRate between -1 and 1 (a fraction per 8 h, 1 = 100%): the page scales each venue's interval to 8 h (fundingScaleTo8h), so a 1-hour coin at its cap
 *               reads several percent per 8 h; 100% per 8 h is beyond every venue's cap.
 *   rsi14       0 to 100: RSI's own scale.
 *   volRatio    0 to 1,000: the last closed candle's volume over the average of the window (lib MarketProvider), which includes that candle.
 *   squeeze     score 0 to 100 (computeSqueezeScore caps at 100), side LONG_SQ, SHORT_SQ or NEUTRAL.
 *   price       above 0: only "is this coin priced", the same filter the page applies before listing a coin. */
import { COINS, COIN_LABELS, type CoinId } from './coins.ts';
import { notableSignals, notableEnglish } from './briefingSignals.ts';
import { cvdSourceExists } from './cvdRule.ts';
import { signedUsd } from './numberFormat.ts';
import { INDICATOR_SETTINGS_RULE, INDICATOR_SETTINGS_SHAPE } from './indicatorSettingsText.ts';

export const BRIEFING_RANGES = {
  change: { min: -100, max: 100_000, minOpen: true },
  fundingRate: { min: -1, max: 1, minOpen: false },
  rsi14: { min: 0, max: 100, minOpen: false },
  volRatio: { min: 0, max: 1_000, minOpen: false },
  squeezeScore: { min: 0, max: 100, minOpen: false },
} as const;

/** The page's "most crowded positioning" floor: a squeeze score of 40 or more (components/BriefingTerminal.tsx TOP_SETUP_MIN_SCORE). */
export const BRIEFING_TOP_SETUP_MIN = 40;

type OiTrend = 'strong_up' | 'weak_up' | 'strong_down' | 'weak_down';
const OI_TRENDS: ReadonlySet<string> = new Set(['strong_up', 'weak_up', 'strong_down', 'weak_down']);

export interface BriefingCoin {
  priced: boolean;
  change: number | null;
  fundingRate: number | null;
  rsi14: number | null;
  volRatio: number | null;
  oiTrend: OiTrend | null;
  /** 'none' = CVD measured, no divergence; null = not measured. */
  cvd: 'bullish' | 'bearish' | 'none' | null;
  squeeze: { dir: 'LONG_SQ' | 'SHORT_SQ' | 'NEUTRAL'; score: number } | null;
}

function inRange(v: unknown, r: { min: number; max: number; minOpen: boolean }): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (r.minOpen ? v <= r.min : v < r.min) return null;
  return v > r.max ? null : v;
}

/** The readings the browser sent, reduced to known coins, numbers in range and known words. `refused` counts the values dropped (not their content). */
export function parseBriefingCoins(raw: unknown): { coins: Partial<Record<CoinId, BriefingCoin>>; refused: number; usable: number } {
  const coins: Partial<Record<CoinId, BriefingCoin>> = {};
  let refused = 0, usable = 0;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { coins, refused, usable };
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(COINS as string[]).includes(id) || !v || typeof v !== 'object') { refused++; continue; }
    const r = v as Record<string, unknown>;
    const num = (k: string, range: { min: number; max: number; minOpen: boolean }) => {
      if (r[k] == null) return null;
      const n = inRange(r[k], range);
      if (n == null) refused++;
      return n;
    };
    const sq = r.squeeze as Record<string, unknown> | null | undefined;
    let squeeze: BriefingCoin['squeeze'] = null;
    if (sq != null) {
      const score = sq && typeof sq === 'object' ? inRange(sq.score, BRIEFING_RANGES.squeezeScore) : null;
      const dir = sq && typeof sq === 'object' && (sq.dir === 'LONG_SQ' || sq.dir === 'SHORT_SQ' || sq.dir === 'NEUTRAL') ? sq.dir : null;
      if (score != null && dir) squeeze = { dir, score }; else refused++;
    }
    const oi = r.oiTrend == null ? null : typeof r.oiTrend === 'string' && OI_TRENDS.has(r.oiTrend) ? r.oiTrend as OiTrend : (refused++, null);
    const cvd = r.cvd == null ? null : r.cvd === 'bullish' || r.cvd === 'bearish' || r.cvd === 'none' ? r.cvd : (refused++, null);
    const price = r.price == null ? null : typeof r.price === 'number' && Number.isFinite(r.price) && r.price > 0 ? r.price : (refused++, null);
    const coin: BriefingCoin = {
      priced: price != null,
      change: num('change', BRIEFING_RANGES.change),
      fundingRate: num('fundingRate', BRIEFING_RANGES.fundingRate),
      rsi14: num('rsi14', BRIEFING_RANGES.rsi14),
      volRatio: num('volRatio', BRIEFING_RANGES.volRatio),
      oiTrend: oi,
      cvd,
      squeeze,
    };
    if (coin.change != null || coin.fundingRate != null || coin.rsi14 != null || coin.volRatio != null || coin.oiTrend != null || coin.cvd != null || coin.squeeze != null) usable++;
    coins[id as CoinId] = coin;
  }
  return { coins, refused, usable };
}

/** The trader's settings line, only in the exact shape the app builds (lib/indicatorSettingsText.ts); anything else is dropped. */
export function briefingSettingsLine(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 200);
  return s && INDICATOR_SETTINGS_SHAPE.test(s) ? s : undefined;
}

/** What the server read itself. Each figure is the value with its own time, or null when the read failed, was late or had nothing. */
export interface BriefingServerData {
  fng: { value: number; label: string; day: string } | null;
  btcDom: { pct: number; at: number | null } | null;
  dxy: { price: number; chg: number | null; asOf: number | null } | null;
  jpy: { rate: number; asOf: number | null; source: string | null } | null;
  etf: { flowM: number; day: string } | null;
  /** null = the calendar could not be read or is older than a day. */
  econ: { events: Array<{ type: string; name: string; at: number; impact: string; actual?: string; estimate?: string; previous?: string }>; writtenAt: number } | null;
  /** null = the news could not be read. */
  news: { items: Array<{ tag: string; headline: string; source: string; at: number }>; stale: boolean } | null;
}

function hToHM(h: number): string {
  if (h < 0.017) return 'NOW';
  const totalMins = Math.round(h * 60);
  if (totalMins < 60) return `${totalMins}m`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}
const utcHM = (ms: number) => new Date(ms).toISOString().slice(11, 16) + ' UTC';
const utcDayHM = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
function ago(ms: number, now: number): string {
  const m = Math.max(0, Math.round((now - ms) / 60_000));
  return m < 1 ? 'just now' : m < 90 ? `${m} minutes ago` : m < 48 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
}
const MISSING = '- (could not be read right now)';

/** The whole context the AI reads, in English. `receivedAt` is when the server received the page's readings. */
export function buildBriefingContext(coins: Partial<Record<CoinId, BriefingCoin>>, srv: BriefingServerData, receivedAt: number, settings?: string): string {
  const now = receivedAt;
  const lines = [
    `Time: ${utcHM(now)}`,
    `Fear & Greed: ${srv.fng ? `${srv.fng.value} - ${srv.fng.label || '-'} (daily value, ${srv.fng.day})` : MISSING}`,
    `BTC Dominance: ${srv.btcDom ? `${srv.btcDom.pct.toFixed(1)}%${srv.btcDom.at ? ` (as of ${utcDayHM(srv.btcDom.at)})` : ''}` : MISSING}`,
    `DXY: ${srv.dxy ? `${srv.dxy.price.toFixed(2)} (${srv.dxy.chg != null ? (srv.dxy.chg >= 0 ? '+' : '') + srv.dxy.chg.toFixed(2) + '%' : '-'} 1d${srv.dxy.asOf ? `, quote of ${utcDayHM(srv.dxy.asOf)}` : ''})` : MISSING}`,
    `USD/JPY (Yen Watch): ${srv.jpy ? `${srv.jpy.rate.toFixed(2)} (rate${srv.jpy.asOf ? ` as of ${ago(srv.jpy.asOf, now)}` : ''}${srv.jpy.source ? `, source ${srv.jpy.source}` : ''})` : MISSING}`,
    `BTC ETF Flow (latest settled US session${srv.etf ? ' ' + srv.etf.day : ''}): ${srv.etf ? signedUsd(srv.etf.flowM, 'M', 0) : MISSING}`,
    '',
    `COINS (readings from the reader's open page, received by the server at ${utcHM(now)}; 24h change | FR per 8 h | RSI 15m | CVD divergence | OI trend):`,
  ];
  const missingCoins: string[] = [];
  for (const id of COINS) {
    const c = coins[id];
    if (!c) { missingCoins.push(id.toUpperCase()); continue; }
    const chg = c.change != null ? (c.change >= 0 ? '+' : '') + c.change.toFixed(2) + '%' : '-';
    const fr = c.fundingRate != null ? (c.fundingRate * 100).toFixed(3) + '%' : '-';
    const rsi = c.rsi14 != null ? Math.round(c.rsi14) : '-';
    const cvd = !cvdSourceExists(id) ? 'unavailable' : c.cvd ?? '-';
    lines.push(`${id.toUpperCase()}: ${chg} | FR ${fr} | RSI ${rsi} | CVD ${cvd} | OI trend (60 min) ${c.oiTrend ?? '-'}`);
  }
  if (missingCoins.length) lines.push(`No reading from the page for: ${missingCoins.join(', ')}.`);

  const top = COINS.flatMap(id => { const c = coins[id]; return c?.priced && c.squeeze && c.squeeze.dir !== 'NEUTRAL' && c.squeeze.score >= BRIEFING_TOP_SETUP_MIN ? [{ id, sq: c.squeeze }] : []; })
    .sort((a, b) => b.sq.score - a.sq.score).slice(0, 3);
  /* "No coin scores 40" is a claim only about coins whose score was read: none read says so, some missing says how many. */
  const scored = COINS.filter(id => coins[id]?.priced && coins[id]?.squeeze).length;
  const unscored = COINS.length - scored;
  if (scored === 0) {
    lines.push('', 'MOST CROWDED POSITIONING: the squeeze scores could not be read right now.');
  } else if (top.length) {
    lines.push('', `MOST CROWDED POSITIONING (squeeze score ${BRIEFING_TOP_SETUP_MIN} or more; the score says how one-sided funding, long/short share, taker flow and volume are, not which way price will go):`);
    top.forEach(({ id, sq }) => lines.push(`  ${COIN_LABELS[id] ?? id.toUpperCase()}: ${sq.dir === 'SHORT_SQ' ? 'shorts crowded' : 'longs crowded'}, squeeze score ${sq.score}/100`));
  } else {
    lines.push('', `MOST CROWDED POSITIONING: no coin scores ${BRIEFING_TOP_SETUP_MIN} or more right now.`);
  }
  if (scored > 0 && unscored > 0) lines.push(`(${unscored} of ${COINS.length} coins have no squeeze score in this data.)`);
  const notable = COINS.flatMap(id => {
    const c = coins[id];
    if (!c?.priced) return [];
    const items = notableSignals({ rsi14: c.rsi14, fundingRate: c.fundingRate, volRatio: c.volRatio, oiTrend: c.oiTrend, cvdDivergence: c.cvd === 'bullish' || c.cvd === 'bearish' ? c.cvd : null });
    return items.length ? [{ id, items }] : [];
  }).sort((a, b) => b.items.length - a.items.length).slice(0, 10);
  if (notable.length) {
    lines.push('', 'NOTABLE SIGNALS (the page lists these; cut-offs: 15-minute RSI 70 or above or 30 or below, funding 0.05% or above or -0.03% or below per 8 h, volume 1.5x or more, strong open interest moves over 60 minutes, CVD divergence):');
    notable.forEach(r => lines.push(`  ${COIN_LABELS[r.id] ?? r.id.toUpperCase()}: ${r.items.map(notableEnglish).join('; ')}`));
  }
  if (settings) lines.push('', `Trader's chart settings: ${settings}.`, INDICATOR_SETTINGS_RULE);

  if (!srv.econ) {
    lines.push('', 'MACRO EVENTS: the economic calendar is unavailable right now, so no events are listed (this does not mean none are scheduled).');
  } else {
    const urgent = srv.econ.events.filter(e => { const lh = (e.at - now) / 3600000; return lh > -6 && lh < 24; }).slice(0, 8);
    if (!urgent.length) {
      lines.push('', `MACRO EVENTS: no high-impact events in the last 6 h or the next 24 h in the calendar (written ${utcDayHM(srv.econ.writtenAt)}).`);
    } else {
      lines.push('', `MACRO EVENTS (recent + upcoming; calendar written ${utcDayHM(srv.econ.writtenAt)}):`);
      for (const e of urgent) {
        const lh = (e.at - now) / 3600000;
        /* Y2: the figures as the calendar shows them, from the same snapshot; an event that is over without an actual says the data has none (a speech or minutes never get one). */
        const figs = [e.estimate && `estimate ${e.estimate}`, e.previous && `previous ${e.previous}`].filter(Boolean).join(', ');
        if (lh < 0) lines.push(`  ⚡ JUST RELEASED: ${e.type} - ${e.name} (${Math.round(-lh * 60)}m ago; ${e.actual ? `actual ${e.actual}` : 'no figure in this data'}${figs ? `, ${figs}` : ''})`);
        else lines.push(`  ${e.type}: ${e.name} in ${hToHM(lh)} (${e.impact} impact${figs ? `; ${figs}` : ''})`);
      }
    }
  }
  if (!srv.news) {
    lines.push('', 'RECENT MARKET NEWS: could not be read right now (this does not mean there is none).');
  } else if (!srv.news.items.length) {
    lines.push('', `RECENT MARKET NEWS: no war or politics headline in the last 12 h${srv.news.stale ? ' (the news list could not be refreshed; this is the last list read)' : ''}.`);
  } else {
    lines.push('', `RECENT MARKET NEWS${srv.news.stale ? ' (the news list could not be refreshed; these are the last stories read)' : ''}:`);
    srv.news.items.slice(0, 4).forEach(e => lines.push(`  ${e.tag}: ${e.headline} (${e.source}, ${ago(e.at, now)})`));
  }
  return lines.join('\n');
}
