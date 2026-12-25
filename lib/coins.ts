/* The coins this app serves, DERIVED from what the exchanges trade (#1263, #1600).
 *
 * This file used to hold five hand-written maps - COINS, BINANCE_SYMS, BYBIT_SYMS, COIN_DEC,
 * COIN_LABELS - that had to agree with each other, 50 entries each. Adding a coin meant five
 * edits and getting one wrong was silent. The owner asked for "as many coins as possible" on
 * 2026-10-20 and again on 2026-10-30; a list that has to be typed is a list that stays at 50.
 *
 * Now `scripts/generate-coins.mjs` writes `coinUniverse.generated.ts` from both exchanges and
 * everything below is derived from it. Adding a coin is a regeneration, not an edit.
 *
 * THE SELECTION RULE is the failover guarantee expressed as a list: an instrument qualifies
 * when BOTH Bybit and Binance trade it as a USDT perpetual. Bybit is the default source and
 * Binance the failover (lib/klinesFailover.ts), so a single-venue coin has no second source.
 * Two exceptions are kept deliberately and marked `oneVenue` - see the generator's header.
 *
 * WHAT THE HAND TABLE GOT WRONG, found by generating it: `pepe` and `bonk` were recorded as
 * Bybit-only, and Binance lists `1000PEPEUSDT` and `1000BONKUSDT` too. They have had no
 * failover for as long as that comment has been there, for no reason.
 */
import { COIN_UNIVERSE, type CoinRow } from './coinUniverse.generated.ts';
import { hlMultiplier } from './hyperliquid.ts';

/* A coin id is now any string the generated universe contains, not a closed union.
 *
 * It was a hand-written union of 50 literals, and that is what made the list unextendable:
 * a generated list cannot produce a compile-time union, and `Record<CoinId, …>` demanded an
 * entry per literal. Measured before changing it - of 21 `Record<CoinId, …>` uses across the
 * app, 19 are `Partial<…>` and need no change at all, and the only two total ones were
 * COIN_DEC and COIN_LABELS, both in this file. So widening costs almost nothing elsewhere. */
export type CoinId = string;

const BY_ID = new Map<string, CoinRow>(COIN_UNIVERSE.map(r => [r.id, r]));

/** EVERY instrument in the generated universe: the crypto both venues cover (463) plus Binance's
 * TradFi contracts - stocks, funds, commodities, FX and pre-IPO references (235) - opt-in.
 *
 * Nothing renders this by default. It is here for the surfaces that are SUPPOSED to offer the
 * whole market, and each of those is a visual decision the owner signs off on one at a time.
 * Import it deliberately; do not reach for it because it is the bigger number. */
export const UNIVERSE_COINS: CoinId[] = COIN_UNIVERSE.map(r => r.id);

/* WHAT THE APP RENDERS, and why this is an EDITORIAL list rather than the top 50 of the
 * universe. This was `COIN_UNIVERSE.map(...)` - all 463 - and that was wrong in two ways that
 * only showed up when the landing page was measured rather than reasoned about.
 *
 * ONE: 76 references to `COINS` across 23 files all silently became 463. The landing ticker
 * rendered 448 symbols instead of 50 (+163 KB of markup on `/`, measured by the landing gate).
 * `CorrelationTerminal` builds an N-by-N matrix and fetches klines per coin: 463 requests and
 * 214,369 cells. `BriefingTerminal` puts a row per coin into an AI prompt that has a
 * 64,000-character cap. None of that was chosen; it followed from one list changing length.
 *
 * TWO, and worse because it is invisible: slicing the front of a universe sorted by turnover
 * does NOT give back the 50 coins this app has been running. Measured against `origin/dev` -
 * 18 coins leave and 18 arrive. Leaving: atom bonk dydx etc fil gmt gmx jup ldo mana pyth
 * render rune sand sei spx stx wif. Arriving: birb fartcoin hbar lit lsk parti pengu q qnt soph
 * strk trump useless xaut xmr xpl zec zro. **Users hold alerts on the coins in the first list.**
 * Their alerts would have stopped firing with nothing anywhere reporting it - the cron would
 * have logged a healthy run over a different 50.
 *
 * So membership stays editorial and the DATA stays generated. The ids below are the hand-written
 * list this app shipped with; symbols, decimals, labels and price multipliers for them all come
 * from the generated universe, so adding a coin here is still one edit rather than five.
 *
 * Every id is asserted to exist in the universe at module load - see below. */
const RENDERED_IDS: readonly string[] = [
  'btc', 'eth', 'sol', 'xrp', 'bnb', 'hype', 'near', 'sui',
  'doge', 'avax', 'link', 'ada', 'dot', 'atom', 'wif', 'pepe', 'bonk',
  'ltc', 'bch', 'trx', 'xlm', 'etc', 'fil',
  'arb', 'op', 'apt', 'sei', 'inj', 'tia',
  'aave', 'uni', 'ldo', 'rune', 'gmx', 'crv',
  'stx', 'jup', 'wld', 'render', 'tao', 'fet',
  'ondo', 'pyth', 'ena', 'dydx',
  'sand', 'mana', 'gmt',
  'xau', 'spx',
];

/* A CURATED ID THAT THE UNIVERSE DOES NOT CARRY IS A BUILD ERROR, not a silently shorter list.
 * Dropping it quietly is the failure this whole comment is about: the app would render 49 coins
 * and nothing would say which one went. Today the count is 0. */
const MISSING = RENDERED_IDS.filter(id => !BY_ID.has(id));
if (MISSING.length) {
  throw new Error(
    `lib/coins.ts: ${MISSING.length} curated coin(s) are absent from the generated universe: ` +
    `${MISSING.join(', ')}. Regenerate with scripts/generate-coins.mjs, or remove them here - ` +
    `but decide, because they are rendered and alerted on today.`,
  );
}

/** The coins the app renders, in the order it has always rendered them. */
export const COINS: CoinId[] = [...RENDERED_IDS];

/* WHAT THE ALERT CRON SCANS. It is `COINS`, deliberately and not a slice.
 *
 * `app/api/telegram/alert/route.ts` fetches 300 klines PER COIN on every run - `checkRSI` alone
 * is `runBatched(COINS.map(...))` - so the scan's cost tracks this list's length. Keeping it
 * equal to what the app renders means a user can only hold an alert on a coin the cron actually
 * looks at. The two drifting apart is how an alert goes quiet without an error.
 *
 * It was `COINS.slice(0, 50)` of the 463-long universe, which held the COST at 50 while silently
 * changing WHICH 50 - see the measurement above. Cost was the only thing that version checked.
 *
 * THE RIGHT ANSWER IS SMALLER THAN THIS and is the next change, not this one: scan the union of
 * coins at least one recipient has NOT muted. Mute keys are already `coin:<id>` and today's two
 * recipients have muted 46 and 47 coins each, so the real working set is about four. That would
 * be cheaper than today at any list length. It needs `mutedByUser` threaded into the check
 * functions, a refactor of a 2,400-line route. */
export const SCAN_LIMIT = 50;
/* NOTHING IMPORTS THIS YET, DELIBERATELY. It was wired through the alert cron and /api/funding
   in an earlier version of this branch and taken back out: `SCANNED_COINS` IS `COINS` - the same
   array, the same 50 ids - so the rename changed no behaviour and only moved a name that QA's
   `planKindOfRow` S5 pins by literal text, parking the whole PR behind a string match for a seam
   that is not load-bearing yet.
 *
   THE NAME EXISTS SO THE SEAM IS FINDABLE. Rename the call sites in the change where the two
   sets actually diverge - that is when the pin genuinely needs moving and when it is worth QA's
   step 0. **Two places must move together on that day:** the cron in
   `app/api/telegram/alert/route.ts`, and `app/api/alerts/preview/route.ts`, which shows the user
   which coins they would be alerted about. If the preview keeps reading the rendered list while
   the cron reads the scan set, **the preview advertises coins nothing is watching and nothing
   fails** - the same silent shape as the 18 coins an earlier version of this branch dropped. */
export const SCANNED_COINS: CoinId[] = COINS;

/* BYBIT SYMBOL -> COIN ID, FOR THE WHOLE UNIVERSE. Read this map; never iterate it.
 *
 * It exists so one bulk response can be indexed. `/api/proxy?type=bybit-tickers` returns every
 * instrument in a single call, so walking THAT list and asking "is this one of ours" costs
 * nothing extra and gives price and 24h change for all 463. Walking OUR list and asking the
 * exchange per coin is the 462-request fan-out this file spent a commit removing.
 *
 * The distinction is the whole reason this is a reverse map rather than a second symbol table:
 * the loop is bounded by the response, not by us, so no new call site can turn it into work.
 * If you find yourself writing `Object.keys(UNIVERSE_SYM_TO_COIN)` as a work list, use COINS. */
export const UNIVERSE_SYM_TO_COIN: Record<string, string> = Object.fromEntries(
  COIN_UNIVERSE.filter(r => r.bybit).map(r => [r.bybit as string, r.id]),
);

/** The row behind a coin, or undefined for an id this build does not serve. */
export function coinRow(coin: string): CoinRow | undefined {
  return BY_ID.get(coin);
}

/* ── TRADFI: stocks, funds, commodities, FX and pre-IPO references (owner, 2026-11-12) ─────────
 *
 * Binance lists these as TRADIFI_PERPETUAL and the generator now carries them (see its header). A
 * row has `kind` and `ticker`; a plain crypto coin has neither. Two things callers must know:
 *
 *   - THE ID IS NOT ALWAYS THE TICKER. A ticker that clashes with a crypto base takes Bybit's own
 *     `<ticker>stock` form (`catstock`, because `cat` is a memecoin), so show `coinLabel(id)`, never
 *     `id.toUpperCase()`, on a surface that can hold one of these.
 *   - THEY ARE UNIVERSE-ONLY. None is in `COINS`, so none is scanned, alerted on, or offered an AI
 *     read - the same coverage line every other non-curated coin sits behind. */
export type CoinKind = NonNullable<CoinRow['kind']>;

/** What kind of instrument a coin id is, or undefined for a plain crypto coin. */
export function coinKind(coin: string): CoinKind | undefined {
  return BY_ID.get(coin)?.kind;
}

/** A warning the app must show for this row (see the generator's TRADFI_CAVEAT), or undefined. */
export type CoinCaveat = NonNullable<CoinRow['caveat']>;
export function coinCaveat(coin: string): CoinCaveat | undefined {
  return BY_ID.get(coin)?.caveat;
}

/* THE CURRENCY SIGN FOR A COIN'S PRICE. Everything is quoted in dollars except the Hong Kong listings Binance
 * quotes in Hong Kong dollars, which print "HK$". A price for one of those rows must NEVER carry a bare "$":
 * 396 HK$ read as $396 is wrong by a currency (HK0700 is 7.84x its own USD-quoted TENCENT). Every surface that
 * writes a literal "$" in front of a selected coin's price goes through this; a surface that does not is a
 * defect on those four rows. */
export function currencyPrefix(coin: string | null | undefined): string {
  return coin != null && BY_ID.get(coin)?.caveat === 'hkd' ? 'HK$' : '$';
}

const idsOfKind = (kinds: readonly CoinKind[]): CoinId[] =>
  COIN_UNIVERSE.filter(r => r.kind && kinds.includes(r.kind)).map(r => r.id);

/** The Arena's three TradFi category tabs. A pre-IPO reference and a "Tokenized asset" (an equity whose
 *  stock-vs-fund status is unconfirmed) sit with Stocks, each labelled as what it is on its row; FX sits
 *  with Commodities, whose tab says so. */
export const TRADFI_CATEGORY_COINS: { stocks: CoinId[]; etfs: CoinId[]; commodities: CoinId[] } = {
  stocks: idsOfKind(['stock', 'asset', 'preipo']),
  etfs: idsOfKind(['etf']),
  commodities: idsOfKind(['commodity', 'fx']),
};

/* BINANCE SYMBOL -> COIN ID, for the universe rows Bybit does not list at all (18 today: the pre-IPO
 * references, a few commodities and the Hong Kong shares). The Bybit bulk ticker is what prices every
 * other universe coin, so these would have no price without a second source. They are read with one
 * small request naming exactly these symbols - never the whole market. The curated Binance-only coin
 * (`fet`) is excluded: it is priced by the curated path. */
export const UNIVERSE_BINANCE_ONLY: Record<string, string> = Object.fromEntries(
  COIN_UNIVERSE
    .filter(r => !r.bybit && r.binance && !RENDERED_IDS.includes(r.id))
    .map(r => [r.binance as string, r.id]),
);

/* THESE TWO MAPS COVER WHAT THE APP RENDERS, NOT THE WHOLE UNIVERSE, and that is load-bearing
 * rather than tidy.
 *
 * 29 call sites iterate them wholesale - `Object.values(BINANCE_SYMS)`, `Object.keys(BYBIT_SYMS)`,
 * `Object.entries(...)` - and every one of them is a fan-out. Built over all 463 they became:
 *
 *   MarketProvider        one WebSocket subscription per symbol, 462 streams instead of 50
 *                         a 7,828-character GET for the 24h poll, up from about 860 - close
 *                         enough to the usual 8 KB request-line cap to fail in some proxy paths
 *                         462 concurrent requests in the open-interest fan-out
 *   telegram/alert        runBatched over BYBIT_SYMS at 300 klines per coin, TWICE
 *   bybitFanout, LiqFeed  the same multiplication again
 *
 * `SCANNED_COINS` was supposed to be what held the cron's cost down, and it does not reach any of
 * this: those loops never mention COINS. **A bound that the hot paths do not go through is not a
 * bound.** Keeping the maps at the rendered list is what actually holds it, because the fan-outs
 * read the map.
 *
 * The universe is still reachable per-coin through `coinRow(id)`, which is how an opt-in surface
 * gets a symbol for an instrument outside the rendered 50 - one id at a time, deliberately,
 * rather than by iterating a map that something else also iterates. */
/* FOUR COINS THE GENERATOR FOUND ON BINANCE ARE HELD BACK, each for a reason that has to be
 * closed before the failover is worth having. The hand table excluded all four and was right to,
 * even though its stated reason covered only two of them.
 *
 *   pepe, bonk  Binance lists them as 1000PEPEUSDT / 1000BONKUSDT, so every price read from
 *               Binance is 1000x the per-token price the rest of the app uses. The row carries
 *               `binanceMult` for exactly this and `binancePriceFactor` exists to apply it -
 *               and it has ZERO call sites. Adding the symbols before the factor is applied is
 *               the Bybit bug again: silent, two coins, and it put PEPE and BONK alert outcomes
 *               at +/-100,000% last time, dragging the Track Record average to -126%.
 *
 * `spx` and `hype` WERE held here on a suspected ticker collision and are now released, because
 * the identities were checked against both venues' instrument metadata rather than reasoned
 * about, and both venues agree:
 *
 *     SPXUSDT   bybit baseCoin=SPX  $0.3622    binance baseAsset=SPX  $0.3628    0.17% apart
 *     HYPEUSDT  bybit baseCoin=HYPE $90.059    binance baseAsset=HYPE $90.131    0.08% apart
 *
 * So the failover is safe for both, and those two coins gain a second source they have never
 * had. **SPX turned out to be a different problem entirely** - it is SPX6900, a memecoin, and
 * the app was calling it the S&P 500. That is fixed at the label and in the classifier, not here.
 *
 * This is the one place a generated list is overridden by hand, so it names each coin and what
 * would remove it from the list rather than being a bare exclusion set. */
const BINANCE_HOLD = new Set(['pepe', 'bonk']);

export const BINANCE_SYMS: Record<string, string> = Object.fromEntries(
  RENDERED_IDS
    .filter(id => !BINANCE_HOLD.has(id))
    .map(id => [id, BY_ID.get(id)?.binance])
    .filter(([, s]) => s) as [string, string][],
);

/* ── BINANCE_SYMS IS A **FUTURES** MAP, AND USING IT FOR A SPOT CALL IS A REAL DEFECT ──────────
 *
 * `scripts/generate-coins.mjs` builds the `binance` column from `fapi/v1/exchangeInfo` - FUTURES
 * only. It never asks `api/v3/exchangeInfo`, so a symbol in `BINANCE_SYMS` is proof of a futures
 * listing and says NOTHING about spot.
 *
 * `SPXUSDT` is the live case. Measured 2026-11-05 against both endpoints:
 *
 *     binance FUTURES exchangeInfo : SPXUSDT present
 *     binance SPOT    exchangeInfo : SPXUSDT ABSENT
 *
 * ── WHY ONE MISSING SYMBOL COST ALL 46 ─────────────────────────────────────────────────────────
 *
 * Binance's batched `api/v3/ticker/24hr?symbols=[...]` fails the WHOLE request on one unlisted
 * symbol - `400 {"code":-1121,"msg":"Invalid symbol."}`. QA measured it and ran the control:
 *
 *     all 46 symbols      -> HTTP 400, -1121
 *     the same 46 less SPX -> HTTP 200, 45 entries
 *
 * The 200 on retry is what makes it a DATA error rather than a batch-size or weight limit.
 *
 * ── IT HAD NO SYMPTOM, WHICH IS WHY IT LASTED ──────────────────────────────────────────────────
 *
 * `lib/marketSnapshotData.ts` falls back to the futures ticker whenever the spot result is empty,
 * and the spot result was ALWAYS empty. So the app always had prices and `source` was permanently
 * `'futures'`. Three costs, none of them visible:
 *
 *   1. Every 24h volume in the app has been the degraded figure. That file's own comment says
 *      "Perp volume is not identical to spot volume for the same pair, so this is a degraded
 *      answer rather than an equal one - which is why it is a fallback and not the default."
 *      It has been the default in practice.
 *   2. The weight budgeted as "Weight 80 either way" bought a 400 on every TTL expiry.
 *   3. The independent-bucket protection was gone in one direction: the fallback exists because
 *      spot and futures fail independently (found with spot 418 while futures answered). With spot
 *      permanently dead, a futures failure dropped straight to the Bybit single-shot at #1236.
 *
 * ── WHY SPX IS NOT SIMPLY REMOVED FROM BINANCE_SYMS ────────────────────────────────────────────
 *
 * Because its futures listing is REAL. Dropping it from the map would lose a working source to fix
 * a problem that only exists on the other market. The venue fact differs per market, so the map
 * has to differ per market - the same reasoning that split `bybitMult` from `binanceMult`.
 *
 * `BINANCE_HOLD`'s comment already considered SPX and set it aside: "SPX turned out to be a
 * different problem entirely - it is SPX6900, a memecoin, and the app was calling it the S&P 500.
 * That is fixed at the label and in the classifier, not here." That was right about the label and
 * incomplete about the consequences: it also poisons the spot batch, which the fallback absorbed.
 *
 * ── HAND-MAINTAINED, AND GUARDED AT GENERATION ─────────────────────────────────────────────────
 *
 * `scripts/generate-coins.mjs` now fetches `api/v3/exchangeInfo` and REFUSES TO WRITE THE FILE if
 * any symbol left in this map is not spot-listed, or if a symbol held out here has started trading
 * on spot. So a future delisting cannot silently degrade the batch again, and this list cannot rot
 * into excluding something that works - the same "refuse rather than go quietly wrong" mechanism
 * the OKX agreement check already uses. */
const BINANCE_SPOT_HOLD = new Set(['spx']);

/**
 * Binance **spot** symbols. Use this for `api.binance.com` / `api/v3/*`; use `BINANCE_SYMS` for
 * `fapi.binance.com`.
 *
 * Deliberately a separate export rather than a filter at the call site, so a new spot consumer gets
 * it right by reaching for the obvious name instead of rediscovering -1121.
 */
export const BINANCE_SPOT_SYMS: Record<string, string> = Object.fromEntries(
  Object.entries(BINANCE_SYMS).filter(([id]) => !BINANCE_SPOT_HOLD.has(id)),
);

/** Which Binance klines source a coin's Binance symbol belongs to: 'binance' (spot) when the coin is spot-listed, 'binance-futures' when it is futures-only (SPX). A futures-only coin asked of spot is a 400 on every call
 *  (-1121), so every caller that builds a `/api/market/klines?source=...&symbol=BINANCE_SYMS[coin]` URL takes the source from here. */
export function binanceKlineSource(coin: string): 'binance' | 'binance-futures' {
  return BINANCE_SPOT_SYMS[coin] ? 'binance' : 'binance-futures';
}

/** Coins with a Binance futures listing but no spot one - for a health or diagnostic surface. */
export const BINANCE_SPOT_EXCLUDED: string[] = Object.keys(BINANCE_SYMS)
  .filter(id => BINANCE_SPOT_HOLD.has(id));

// Bybit linear perp symbols - includes the 1000x meme listings and the synthetics.
export const BYBIT_SYMS: Record<string, string> = Object.fromEntries(
  RENDERED_IDS.map(id => [id, BY_ID.get(id)?.bybit]).filter(([, s]) => s) as [string, string][],
);

/* OKX USDT-swap instrument ids - `BTC-USDT-SWAP`. The THIRD venue (#1651), and a partial map by
 * design: OKX does not list every rendered coin, so a coin absent from here simply has no OKX
 * fallback, exactly as a coin absent from BINANCE_SYMS has no Binance one.
 *
 * NO HOLD LIST AND NO MULTIPLIER, unlike its two neighbours. `BINANCE_HOLD` exists because Bybit
 * and Binance quote some memecoins per 1000 tokens and the two venues disagree about which; OKX
 * quotes every one of them per token and lists no `1000X` instrument at all. That is not taken on
 * trust - `scripts/generate-coins.mjs` re-measures every venue pair on every generation and refuses
 * to write the file if OKX ever disagrees by more than 2x, so the day OKX changes how it quotes
 * something, the generator stops rather than this map going quietly wrong.
 *
 * FROM THE GENERATED COLUMN, NEVER DERIVED FROM THE ID. `<ID>-USDT-SWAP` is right for most coins
 * and wrong for the ones that matter: OKX's `BB` and `QNT` name different assets than Bybit's and
 * Binance's do, by factors of 1266 and 0.16. The generator drops the column for those rows; a
 * derivation here would have put them back. */
export const OKX_SYMS: Record<string, string> = Object.fromEntries(
  RENDERED_IDS.map(id => [id, BY_ID.get(id)?.okx]).filter(([, s]) => s) as [string, string][],
);

/* ── HYPERLIQUID NAMES, AND A REFUSED NAME GETS NO ENTRY RATHER THAN A WRONG PRICE ─────────────
 *
 * The FOURTH venue (#1651 D4). Hyperliquid names an instrument by its bare base - `BTC`, not
 * `BTCUSDT` - and prefixes its 1000x listings with `k`: `kPEPE`, `kBONK`.
 *
 * HAND-LISTED RATHER THAN DERIVED FROM THE ID, for the reason `OKX_SYMS` is read from a generated
 * column: a venue naming a DIFFERENT asset by a ticker we already use is the `BB`/`QNT` problem,
 * which was off by factors of 1266 and 0.16. `name.toUpperCase()` would be right for 46 of these
 * and silently wrong on the day it is not.
 *
 * VERIFIED, NOT ASSUMED. Every entry's Hyperliquid price was measured against Binance or Bybit
 * per-token on 2026-11-06. All 48 agree to within **0.11%** - max disagreement `bonk` and `gmx` at
 * 0.11%, and none without a reference. `scripts/generate-coins.mjs` re-measures this on every
 * generation and refuses to write the file if any pair disagrees by more than 5%, so a collision
 * arriving later stops the generator rather than reaching this map.
 *
 * `mana` and `xau` are absent: Hyperliquid lists neither. A coin missing here simply has no
 * Hyperliquid fallback, exactly as one missing from `BINANCE_SYMS` has no Binance one.
 *
 * ── THE FILTER IS THE POINT, AND IT IS WHY THIS IS NOT A PLAIN LITERAL ────────────────────────
 *
 * `hlMultiplier` returns `null` for a `k`-prefixed name whose multiplier is not VERIFIED, and for
 * any name on `HL_REFUSED` - today `kDOGS`, whose implied multiplier measured 4390 and then 4611
 * hours apart, so no constant converts it. Those names are dropped here, so the map cannot hand a
 * caller a name it must not price.
 *
 * That ordering is the contract PM/DevOps asked to see demonstrated first: **a null multiplier
 * reaches the user as "no Hyperliquid source", never as a price at x1.** A caller cannot get it
 * wrong by forgetting to check, because the entry does not exist. Proven by mutation rather than
 * by assertion - see the PR: adding `kDOGS` to `HL_MULTIPLIER` does not re-admit it, and planting
 * a refusal for a rendered coin drops that coin out of this map.
 *
 * No rendered coin is refused today, which is exactly why the mutation test matters: there is no
 * live instance to notice a regression by. */
const HL_NAMES: Readonly<Record<string, string>> = {
  btc: 'BTC',    eth: 'ETH',    sol: 'SOL',    xrp: 'XRP',    bnb: 'BNB',
  hype: 'HYPE',  near: 'NEAR',  sui: 'SUI',    doge: 'DOGE',  avax: 'AVAX',
  link: 'LINK',  ada: 'ADA',    dot: 'DOT',    atom: 'ATOM',  wif: 'WIF',
  pepe: 'kPEPE', bonk: 'kBONK', ltc: 'LTC',    bch: 'BCH',    trx: 'TRX',
  xlm: 'XLM',    etc: 'ETC',    fil: 'FIL',    arb: 'ARB',    op: 'OP',
  apt: 'APT',    sei: 'SEI',    inj: 'INJ',    tia: 'TIA',    aave: 'AAVE',
  uni: 'UNI',    ldo: 'LDO',    rune: 'RUNE',  gmx: 'GMX',    crv: 'CRV',
  stx: 'STX',    jup: 'JUP',    wld: 'WLD',    render: 'RENDER', tao: 'TAO',
  fet: 'FET',    ondo: 'ONDO',  pyth: 'PYTH',  ena: 'ENA',    dydx: 'DYDX',
  sand: 'SAND',  gmt: 'GMT',    spx: 'SPX',
};

/**
 * Hyperliquid instrument names for the coins this app renders.
 *
 * Only coins whose multiplier is known: a name `hlMultiplier` refuses is absent, so there is
 * nothing to price at the wrong scale. Use `hlMultiplier(HL_SYMS[coin])` to convert.
 */
export const HL_SYMS: Record<string, string> = Object.fromEntries(
  RENDERED_IDS
    .map(id => [id, HL_NAMES[id]])
    .filter(([, name]) => typeof name === 'string' && hlMultiplier(name as string) !== null),
);

/* SECOND PRICE SOURCE FOR ROWS THE PRIMARY FEEDS CAN LEAVE EMPTY (#1263, owner: the scanner showed a bare dash).
 *
 * Hyperliquid, price and 24h change only, ONLY for rows where its instrument is the SAME asset at the SAME unit as the row's own venue.
 * Each name below was checked against Binance's last price on 2026-11-13: one sample per row, NOT a time series.
 *     fet    FET               +0.08%        copper  xyz:COPPER    -0.21%     natgas xyz:NATGAS    -0.12%
 *     xpd    xyz:PALLADIUM     -0.18%        xpt     xyz:PLATINUM  -0.17%     oura   xyz:OURA      +0.11%
 *     strc   xyz:STRC          -0.16%
 * All inside 0.5%. A row not listed here has no proven second source and says "Unavailable" when its own feed fails. Rows that were
 * looked at and left out: anthropic, openai, moonshot (Bybit's quote differs by 0.55-1.3% and nothing says it is the same reference),
 * dis, frhc, payp, hk0625, hk0700, hk0992, hk1810 (no Hyperliquid instrument). Adding a row needs the same proof first.
 * The server route (app/api/market/price-backup) is the only reader of this map. */
export const HL_PRICE_BACKUP: Record<string, string> = {
  fet: 'FET', copper: 'xyz:COPPER', natgas: 'xyz:NATGAS', xpd: 'xyz:PALLADIUM', xpt: 'xyz:PLATINUM', oura: 'xyz:OURA', strc: 'xyz:STRC',
};

/* Names listed here but dropped by the refusal filter above - empty today, and exported so the
   generator and a test can assert that a refusal actually removes something rather than trusting
   that it would. An entry here is not a bug; it is the filter working, and worth seeing. */
export const HL_SYMS_REFUSED: string[] = Object.entries(HL_NAMES)
  .filter(([, name]) => hlMultiplier(name) === null)
  .map(([id, name]) => `${id} -> ${name}`);

/* IS THERE A SECOND SOURCE FOR THIS COIN? ANSWERED FROM THE SHIPPED MAPS, not from the
 * generated row, and the difference was a lie about the one thing this function exists to say.
 *
 * It used to read `BY_ID.get(coin)?.oneVenue`, which is what the EXCHANGES list. The failover
 * reads `BINANCE_SYMS`, which is what WE ship - and those disagree for `pepe` and `bonk`:
 *
 *     generated row   { id: 'pepe', bybit: '1000PEPEUSDT', binance: '1000PEPEUSDT', oneVenue: false }
 *     shipped maps    bybit = 1000PEPEUSDT   binance = ABSENT   (held back, see BINANCE_HOLD)
 *     old answer      isSingleVenue('pepe') === false   -> "yes, there is a failover"
 *
 * So a caller asked "is there a second source?", was told yes, and would have found out there
 * was not **during an outage** - which is the exact moment this function exists to prevent. The
 * irony is that pepe and bonk are the two coins whose Binance listing was the discovery that
 * justified generating this file at all; the editorial map then dropped them for a display
 * reason and nothing told the flag. Found by QA's fixtures, not by me.
 *
 * Deriving it from the two maps means it cannot disagree with them, because they ARE the answer.
 * An id in neither map is not served at all, so there is no failover for it either - `true` is
 * the honest answer and `coinRow(id)` is how you ask the different question of whether the
 * exchanges list it. */
export function isSingleVenue(coin: string): boolean {
  return !(BYBIT_SYMS[coin] && BINANCE_SYMS[coin]);
}

/* Reverse of BINANCE_SYMS - given a Binance symbol, which coin it is. Shared across every
 * #1077 server-side failover route that fans out over BINANCE_SYMS and needs that coin's
 * Bybit equivalent, or needs to discover there isn't one.
 * app/api/market/klines/route.ts still keeps its own local copy rather than importing this -
 * out of scope here, not overlooked. */
export const BINANCE_SYM_TO_COIN: Record<string, string> = Object.fromEntries(
  Object.entries(BINANCE_SYMS).map(([coin, sym]) => [sym, coin]),
);

/* Decimal places for display, from each exchange's own tick size rather than a hand table.
 *
 * 45 of the previous 50 hand-written values are kept. Five differ because the
 * exchange disagrees with what was typed, and the exchange is the authority on its own tick:
 *
 *     sol  3 -> 2     near 4 -> 3     dot  3 -> 4
 *     dydx 4 -> 5     gmt  5 -> 6
 *
 * Two of those show MORE precision than before and three show less. The three that show
 * less are cases where the hand table displayed a digit the venue does not quote.
 *
 * btc would have been a sixth (2 -> 1) and is pinned below instead. */
/* BTC IS PINNED AT TWO DECIMALS AND THE OTHER FIVE FOLLOW THE VENUE. PM's call, and the reason
 * is about reading rather than about correctness: Bybit quotes BTC to a 0.1 tick, so one decimal
 * is what the exchange says - but a BTC price that suddenly shows one decimal place reads as
 * BROKEN, not as precise, on a product whose whole claim is accurate numbers. The other five
 * move: more precision cannot make a number wrong, and dropping a digit the venue does not quote
 * is a correction.
 *
 * This is the only hand override of generated data outside BINANCE_HOLD, and it is a display
 * choice, not a data claim - the price itself is untouched. Remove the line to adopt the tick. */
const DEC_PIN: Record<string, number> = { btc: 2 };

export const COIN_DEC: Record<string, number> = Object.fromEntries(
  COIN_UNIVERSE.map(r => [r.id, DEC_PIN[r.id] ?? r.dec]),
);

/* ONE LABEL IS OVERRIDDEN, BECAUSE THE TICKER LIES.
 *
 * `SPXUSDT` is SPX6900, a memecoin. Checked against both venues' instrument metadata rather
 * than assumed: Bybit baseCoin=SPX at $0.3622, Binance baseAsset=SPX at $0.3628, 0.17% apart,
 * same asset. **The S&P 500 is around 6,800.** The control that makes this readable is XAUUSDT
 * on the same venue at $3,886 - real gold - so Bybit does list genuine synthetics and $0.36 is
 * not an artefact of how these are quoted.
 *
 * Rendering it as `SPX` beside `XAU` asserts "this is the S&P 500" to anyone reading the two
 * together, and this app separately carries the REAL index as `store.macro.spx` from Yahoo
 * ^GSPC, labelled SPX in the macro strip. One product, one name, two different things, nothing
 * on screen telling them apart - and the alert cron fires on the memecoin.
 *
 * So the coin is labelled SPX6900 and the macro strip keeps SPX, which is correct for it. */
const LABEL_OVERRIDE: Record<string, string> = { spx: 'SPX6900' };

/** Display label. The ticker is the label for every instrument, so this is derived rather
 *  than listed - a generated coin cannot arrive without one. */
export const COIN_LABELS: Record<string, string> = Object.fromEntries(
  COIN_UNIVERSE.map(r => [r.id, LABEL_OVERRIDE[r.id] ?? r.ticker ?? r.id.toUpperCase()]),
);

/* Bybit quotes the low-unit-price meme perps per 1000 tokens - 1000PEPEUSDT, 1000BONKUSDT -
   so ANY price read from those symbols is 1000x the per-token price every other part of this
   app uses. Multiply by this factor to convert.

   This existed as an inline `sym.startsWith('1000') ? 0.001 : 1` in two places and was missed
   in a third: app/api/alert-outcomes/resolve recorded price_24h straight from Bybit while
   price_at_fire was already normalised, giving PEPE and BONK outcomes of ±100,000%. That
   dragged the Alert Track Record's average 24h move to -126% when the real median across
   6,201 fires is +0.28%.

   The factor is now DERIVED from the symbol the exchange returned and carried in the generated
   row, so a new 1000x listing cannot arrive without it. The string test is kept as the
   fallback for an id the universe does not know.

   Any new code reading a price, kline or level from BYBIT_SYMS must apply this. The failure is
   silent and only shows up on the 1000x coins. */
export function bybitPriceFactor(coin: string): number {
  const row = BY_ID.get(coin);
  if (row) return row.bybitMult;
  return BYBIT_SYMS[coin]?.startsWith('1000') ? 0.001 : 1;
}

/* THE SAME CONVERSION FOR BINANCE, AND IT IS NOT ALWAYS THE SAME NUMBER.
 *
 * Four instruments are quoted in different units by the two venues - `sats` is 10000SATS on
 * Bybit and 1000SATS on Binance, and toshi, tag and turbo are 1000x on Bybit and 1x on Binance.
 * A single factor describes one venue and is out by 10x to 1000x on the other.
 *
 * That matters precisely because of the failover: both venues are required so that a Bybit
 * outage has a second source, so a coin converted with the wrong venue's factor becomes wrong at
 * exactly the moment the fallback is used. Three of the four were safe only because of which
 * direction the conversion ran in, which is luck rather than design. Found by QA's step-0
 * fixtures; the per-venue split is the fix that closes the class rather than the instance. */
export function binancePriceFactor(coin: string): number {
  return BY_ID.get(coin)?.binanceMult ?? 1;
}

/** Same conversion when only the symbol is in hand, not the coin id. */

/* THE VENUE SYMBOLS FOR ANY COIN THE APP OFFERS, editorial or universe (#1263, owner report).
 *
 * `BYBIT_SYMS`/`BINANCE_SYMS` are built from `RENDERED_IDS` on purpose and 17 files read them, so
 * they stay the editorial list. But Arena's selector and scanner offer all 463 `UNIVERSE_COINS`,
 * and its chart resolved symbols from those editorial maps - so for a non-core coin both came back
 * `undefined`, every fetch branch was skipped, and NO REQUEST WAS EVER MADE. Widening the kline
 * route's allowlist (#2127) could not help, because nothing was calling it.
 *
 * Use this ONLY on a surface that deliberately offers the universe. A surface that renders the
 * editorial list should keep reading the maps, so that a coin appearing where it should not is a
 * missing symbol rather than a silently working one.
 *
 * BINANCE_HOLD IS RESPECTED, and deliberately not re-derived. It holds `pepe` and `bonk` out of
 * the Binance map because `binancePriceFactor` has zero call sites, and the last time symbols were
 * added before the factor was applied it put those two coins' alert outcomes at +/-100,000% and
 * dragged the Track Record average to -126%. That is a measured incident with a hand-written list
 * naming its own exit condition; this resolver is not the place to overturn it. Such a coin still
 * charts, from Bybit. */
/** The coin's Binance FUTURES symbol (`fapi`), for funding, open interest and taker volume, from the whole universe row: a TradFi stock (`AAPLUSDT`) and the held `pepe` / `bonk` (`1000PEPEUSDT`, `1000BONKUSDT`) have one. BINANCE_SYMS (the curated map) leaves out the universe and `BINANCE_HOLD`, which only guards the SPOT mapping, so it is the wrong map for futures data. Undefined = no Binance futures listing (`xau`). */
export function binanceFuturesSymbol(coin: string): string | undefined {
  if (NO_BINANCE_FUTURES.has(coin)) return undefined;
  return BY_ID.get(coin)?.binance ?? FUTURES_ONLY_SYMBOL[coin];
}
/* TWO CORRECTIONS TO THE GENERATED ROWS, FROM QA's CHECK OF ALL 698 AGAINST BINANCE'S OWN FUTURES exchangeInfo (2026-11-19; 695 agree). `xau` and `on` have `binance: null` in the generated universe, but Binance lists and trades
 * XAUUSDT and ONUSDT perpetuals, so their funding, open interest and taker volume exist: the symbols are named here for the derivatives reads only (the charts still price them from Bybit). `anthropic` (a pre-IPO row) is the
 * reverse: the row claims ANTHROPICUSDT but Binance does not list it as TRADING, so the derivatives strategies must say "not available" rather than run and fail the read. Re-check against exchangeInfo before adding to either. */
const FUTURES_ONLY_SYMBOL: Record<string, string> = { xau: 'XAUUSDT', on: 'ONUSDT' };
/** The Binance futures symbols the generated universe leaves out and Binance does list (`xau`, `on`): the klines route admits them on `source=binance-futures`, because the derivatives strategies read taker volume from them (QA matrix 2026-12-21: XAU asked for XAUUSDT and got a 400; Binance's own fapi answers it). */
export const FUTURES_ONLY_BINANCE_SYMBOLS: readonly string[] = Object.values(FUTURES_ONLY_SYMBOL);
const NO_BINANCE_FUTURES = new Set(['anthropic']);

/** The coin's Bybit FUTURES symbol, from the universe row. A named function (not `BYBIT_SYMS`) so the Funding table reads the whole universe row, the same way `binanceFuturesSymbol` does. */
export function bybitFuturesSymbol(coin: string): string | undefined {
  return BY_ID.get(coin)?.bybit ?? undefined;
}

export function venueSymbols(coin: string): { bybit: string | null; binance: string | null } {
  const row = BY_ID.get(coin);
  if (!row) return { bybit: null, binance: null };
  return {
    bybit:   row.bybit ?? null,
    binance: BINANCE_HOLD.has(coin) ? null : (row.binance ?? null),
  };
}

/** The denomination a SYMBOL declares, from its own leading multiplier: `1000PEPEUSDT` -> 0.001,
 *  `10000SATSUSDT` -> 0.0001, `1000000MOGUSDT` -> 0.000001, anything else -> 1.
 *
 * VENUE-NEUTRAL BY NAME, and that is load-bearing rather than tidy. This was renamed from a
 * venue-named predecessor (#2135, migrated over #2136/#2137, the alias deleted here) because three
 * Arena surfaces correctly pass it a BINANCE symbol: it reads the symbol's own declared
 * denomination, which is the only reading that works for `sats`, `tag`, `toshi` and `turbo`, where
 * the two venues denominate the SAME coin differently (bybit 10000SATS vs binance 1000SATS). The
 * old name invited readers to "correct" those call sites to the venue-keyed `bybitPriceFactor`,
 * which would have silently priced those four coins out by 10x to 1000x. QA raised it.
 *
 * NOT TO BE CONFUSED WITH `bybitPriceFactor` / `binancePriceFactor`, which are genuinely
 * venue-specific: they look the coin up and read that venue's `mult` from the generated row. Use
 * those when you have a COIN ID and know the venue; use this when all you have is a symbol string
 * off a feed.
 *
 * A LEADING DIGIT IS NOT ALWAYS A MULTIPLIER (#1263). Three universe tickers begin with one -
 * `0GUSDT`, `2ZUSDT`, `4USDT` - and dividing by it gave `Infinity`, `0.5` and `0.25`. So the
 * prefix counts only as a denomination when it is a power of ten of at least 1000, which is the
 * exchanges' actual convention. Verified against all 463 generated rows: the result equals each
 * row's own `bybitMult`/`binanceMult`, where three disagreed before. */
export function symbolDenominationFactor(symbol: string): number {
  const m = /^(\d+)/.exec(symbol);
  if (!m) return 1;
  const n = Number(m[1]);
  const isDenomination = n >= 1000 && Number.isInteger(Math.log10(n));
  return isDenomination ? 1 / n : 1;
}

/* The symbol the CHART shows, which is not always the symbol we fetch.
 *
 * klinecharts' y-axis collapses at very small values, so the 1000x meme perps are charted on
 * the exchange's own 1000x series and the label says so. Everything else in the app - ticker,
 * alerts, outcome tracking, EMA Signal card, Market Structure card, Confluence Score - is
 * per-token.
 *
 * Nothing leaks out of the chart at this scale: its two internal consumers of the last close
 * are a pixel conversion and a percentage distance to S/R, both scale-invariant. Revisit if
 * klinecharts fixes small-value axes - the fix is to delete this and re-apply
 * symbolDenominationFactor in the chart's fetches. */
/* THE SCALE THE ARENA SHOWS A PRICE IN (PM, 2026-11-20, QA drawings audit: PEPE showed two scales on one screen). A 1000x contract is charted on the exchange's own series (see above), so every price TEXT on the Arena screen (call box, Watching, EMA card entry / stop / target, the AI read) is in that same unit:
 * the multiplier that takes a per-token price to the unit of the coin's PRIMARY venue symbol (Bybit's when it lists the coin, else Binance's), which is also the series the chart draws. 1 for every ordinary coin; 1000 for 1000PEPE, 10000 for Bybit's 10000SATS. Other pages stay per-token. */
/** T3 (PM's review, 2026-12-25): candles brought to the price the Arena shows (arenaPriceUnit: a 1000x or 10000x contract's price), for every server reader
 *  that quotes or compares prices with the chart: the AI read's levels and range, its chart summary and the strategies. Unit 1 returns the same array. */
export function inArenaUnit<T extends { open: number; high: number; low: number; close: number }>(coin: string, candles: readonly T[]): T[] {
  const u = arenaPriceUnit(coin);
  return u === 1 ? (candles as T[]) : candles.map(c => ({ ...c, open: c.open * u, high: c.high * u, low: c.low * u, close: c.close * u }));
}

export function arenaPriceUnit(coin: string): number {
  const v = venueSymbols(coin);
  const sym = v.bybit ?? v.binance;
  const f = sym ? symbolDenominationFactor(sym) : 1;
  return f > 0 && f < 1 ? 1 / f : 1;
}

/* NO LONGER USED BY THE APP (#1651, PM 2026-11-20: liquidation prices are converted to per-token at the feed, lib/liqUnits.ts; kept so the helper's own pins still compile until QA re-pins). It marked a coin whose liquidation feed came in MIXED UNITS (data-integrity rule): the liquidation rows keep each event's price raw, in the contract unit of the venue that reported it, and the clusters mix both venues. Where Bybit and Binance list the coin with a DIFFERENT multiplier
 * (sats: Bybit 10000x, Binance 1000x; tag, toshi, turbo: Bybit 1000x, Binance per-token) one cluster list holds two scales, so the Arena draws no liquidation layer and quotes no liquidation note for it. Converting at ingest is tracked on #1651 (post-freeze). */
export function liqUnitsMixed(coin: string): boolean {
  const v = venueSymbols(coin);
  return !!v.bybit && !!v.binance && symbolDenominationFactor(v.bybit) !== symbolDenominationFactor(v.binance);
}

export function chartDisplaySymbol(coin: string): string {
  /* THE PREFIX THE EXCHANGE LISTS THE PERP WITH (PM, 2026-11-20): 1000PEPE, 10000SATS, 1000000MOG, not a flat "1000". */
  const prefix = /^(\d+)/.exec(venueSymbols(coin).bybit ?? '')?.[1] ?? '';
  const label = prefix && symbolDenominationFactor((venueSymbols(coin).bybit ?? '')) < 1 ? prefix : '';
  return `${label}${BY_ID.get(coin)?.ticker ?? coin.toUpperCase()}/USDT`;
}

/* The helper arrived on `dev` in #1863 with a HAND-WRITTEN COIN_LABELS beside it; this branch
   generates the map instead. Only the helper is taken across - it reads COIN_LABELS and does
   not care how the map is built, which is the property that made the two mergeable at all.
   The override above is this branch's version of the same fix: #1863 edited the literal entry,
   and here the entry is derived, so the editorial value lives in LABEL_OVERRIDE. */
/* THE ONE WAY TO RENDER A COIN'S NAME. Use this, never `id.toUpperCase()`.
 *
 * WHY A HELPER FOR A ONE-LINE LOOKUP. The label is EDITORIAL for at least one coin - `spx` is
 * SPX6900, above - and a renderer that upper-cases the id silently ignores that. Measured
 * tonight: 26 files in app/ and components/ upper-case a coin id and never import COIN_LABELS,
 * 8 do. So the rename reached 8 surfaces and missed 26, including `components/LandingTicker.tsx`
 * - the landing page. A visitor who knows what SPX means read a ticker claiming we track the
 * S&P 500.
 *
 * **Shipping a rename on 8 of 34 surfaces is worse than not shipping it**, because it turns "we
 * know this is wrong everywhere" into "we believe this is fixed", and that is where the next
 * reader stops looking.
 *
 * THIRD TIME TONIGHT for the same shape: `binancePriceFactor` with zero call sites, the universe
 * price pass missing the multiplier, and now a label override 26 renderers bypass. **A fix that
 * exists and is not applied everywhere is indistinguishable from no fix.** One function is what
 * makes the fourth instance impossible rather than merely unlikely.
 *
 * Falls back to the uppercased id, so an unknown or generated coin renders sensibly instead of
 * `undefined` - the fallback is the reason this is safe to use at every call site, including the
 * ones reading ids that are not in the curated map. */
export function coinLabel(coin: string): string {
  /* Widened on purpose: the parameter is `string` so EVERY call site can use this, including
     the ones holding an id that is not in the curated union - a generated coin, a value off a
     feed, a URL parameter. Narrowing it to CoinId would send those call sites back to
     `.toUpperCase()`, which is the bypass this function exists to remove. */
  return (COIN_LABELS as Record<string, string>)[coin] ?? coin.toUpperCase();
}
