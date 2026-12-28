/* WHICH HEADLINES ARE ABOUT A COIN (row 242, owner: BTC follows liquidity, the smaller coins and meme coins follow news and hype). Pure: a coin id and
 * a headline in, true or false out; the Arena read puts the picked coin's headlines first and the Deep search asks about the coin by name.
 *
 * A HEADLINE COUNTS ONLY BY A WHOLE NAME OR TICKER.
 *  - Tickers match in CAPITALS, as a whole word (not inside a longer word, not before a hyphen), or as a cashtag ($SOL): "SOL" does not match
 *    "solution", "OP" does not match "OP-ED", and "NEAR" does not match "Near" in a title-case headline.
 *  - A ticker that is also a common abbreviation in the news counts only as a cashtag: DOGE (the US department), DOT (the transport department), GMT
 *    (the time zone) and APT (the hacking groups). SPX6900 is quoted by its full ticker, so the S&P 500's "SPX" never matches it.
 *  - Names match as whole words or phrases, any case. A name that is an ordinary word is left out (Avalanche, Optimism, Stellar, Cosmos, Stacks,
 *    Jupiter, Render, Near, Curve, Fetch); the ticker or a longer phrase ("Render Network", "NEAR Protocol", "Curve Finance") stands in for it.
 *  - A coin outside this table is matched by its ticker only. */
import { COIN_LABELS } from './coins.ts';
import { ageText, utcStamp } from './promptTime.ts';
import { FEEDS } from './newsFeeds.ts';

/** The news sources that are crypto newsrooms (lib/newsFeeds.ts cat 'crypto'). */
export const CRYPTO_NEWS_SOURCES: ReadonlySet<string> = new Set(FEEDS.filter(f => f.cat === 'crypto').map(f => f.source));

/** Names a headline may use for each of the 50 (whole words or phrases, any case). */
export const COIN_NEWS_NAMES: Readonly<Record<string, readonly string[]>> = {
  btc: ['Bitcoin'], eth: ['Ethereum', 'Ether'], sol: ['Solana'], xrp: ['Ripple', 'XRP Ledger'], bnb: ['BNB Chain'], hype: ['Hyperliquid'],
  near: ['NEAR Protocol'], sui: ['Sui'], doge: ['Dogecoin'], avax: [], link: ['Chainlink'], ada: ['Cardano'], dot: ['Polkadot'], atom: ['Cosmos Hub'],
  wif: ['dogwifhat'], pepe: ['Pepe'], bonk: ['Bonk'], ltc: ['Litecoin'], bch: ['Bitcoin Cash'], trx: ['Tron'], xlm: [], etc: ['Ethereum Classic'],
  fil: ['Filecoin'], arb: ['Arbitrum'], op: ['OP Mainnet'], apt: ['Aptos'], sei: ['Sei'], inj: ['Injective'], tia: ['Celestia'], aave: ['Aave'],
  uni: ['Uniswap'], ldo: ['Lido'], rune: ['THORChain'], gmx: [], crv: ['Curve Finance'], stx: [], jup: [], wld: ['Worldcoin'],
  render: ['Render Network'], tao: ['Bittensor'], fet: ['Fetch.ai', 'Artificial Superintelligence Alliance'], ondo: ['Ondo'], pyth: ['Pyth'],
  ena: ['Ethena'], dydx: ['dYdX'], sand: ['The Sandbox'], mana: ['Decentraland'], gmt: ['STEPN'], xau: ['Gold'], spx: ['SPX6900'],
};

/** Tickers that are also common abbreviations in the news: these count only as a cashtag. */
export const CASHTAG_ONLY: ReadonlySet<string> = new Set(['DOGE', 'DOT', 'GMT', 'APT']);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The ticker a coin is quoted by (BTC, SPX6900). */
export function coinTicker(coin: string): string {
  return (COIN_LABELS[coin] ?? coin).toUpperCase();
}

/** The coin's first name for a search, or its ticker when it has none (Bitcoin, Solana; AVAX). */
export function coinSearchName(coin: string): string {
  return COIN_NEWS_NAMES[coin]?.[0] ?? coinTicker(coin);
}

const cache = new Map<string, RegExp[]>();
function patterns(coin: string): RegExp[] {
  const hit = cache.get(coin);
  if (hit) return hit;
  const t = coinTicker(coin);
  const out: RegExp[] = [new RegExp(`(?<![A-Za-z0-9])\\$${esc(t)}(?![A-Za-z0-9])`, 'i')];   // the cashtag, any case
  if (!CASHTAG_ONLY.has(t)) out.push(new RegExp(`(?<![A-Za-z0-9$-])${esc(t)}(?![A-Za-z0-9-])`));   // the ticker in capitals, a whole word
  for (const n of COIN_NEWS_NAMES[coin] ?? []) out.push(new RegExp(`(?<![A-Za-z0-9])${esc(n)}(?![A-Za-z0-9])`, 'i'));
  cache.set(coin, out);
  return out;
}

/** True when the headline is about the coin by a whole name or ticker. */
export function headlineIsAbout(coin: string, headline: string): boolean {
  return patterns(coin).some(re => re.test(headline));
}

/** The headlines for a read: the coin's own first (newest first), then the crypto newsrooms' (newest first), then the rest (newest first), `total` in all.
 *  World news stays possible, it only comes last. `about` says how many are the coin's. The coin's own come from `items` (the 6-hour list) as before; only
 *  when there are fewer than OWN_TOP_UP of them does `ownPool` (the crypto stories of the last 7 days, row 242) top them up to that many, newest first. The
 *  filler comes only from `items`, so an old market story never fills a gap and a coin with plenty of recent stories keeps the wider market. */
export const OWN_TOP_UP = 5;
export function headlinesForRead<T extends { headline: string; ts: number; source?: string | null }>(coin: string, items: readonly T[], total = 15, ownPool: readonly T[] = []): { picked: T[]; about: number } {
  const newest = [...items].sort((a, b) => b.ts - a.ts);
  const key = (n: T) => `${n.ts}|${n.headline}`;
  const own = newest.filter(n => headlineIsAbout(coin, n.headline)).slice(0, total);
  if (own.length < OWN_TOP_UP) {
    const have = new Set(own.map(key));
    const older = [...ownPool].sort((a, b) => b.ts - a.ts);
    for (const n of older) {
      if (own.length >= Math.min(OWN_TOP_UP, total)) break;
      if (!headlineIsAbout(coin, n.headline) || have.has(key(n))) continue;
      have.add(key(n)); own.push(n);
    }
    own.sort((a, b) => b.ts - a.ts);
  }
  const others = newest.filter(n => !own.includes(n));
  const rest = [...others.filter(n => CRYPTO_NEWS_SOURCES.has(n.source ?? '')), ...others.filter(n => !CRYPTO_NEWS_SOURCES.has(n.source ?? ''))].slice(0, total - own.length);
  return { picked: [...own, ...rest], about: own.length };
}

/** The read's news field: the coin's headlines first under "About X (n):", then the market's under "Market, crypto sources first:", 15 in all, each line
 *  with its UTC time, age and source; with no headline about the coin it says so plainly and that none may be invented. `ts` is in seconds. */
export function coinNewsText(coin: string, items: ReadonlyArray<{ headline: string; ts: number; source?: string | null }>, nowMs: number, total = 15,
  ownPool: ReadonlyArray<{ headline: string; ts: number; source?: string | null }> = []): string {
  const tk = coinTicker(coin);
  const { picked, about } = headlinesForRead(coin, items, total, ownPool);
  const line = (n: { headline: string; ts: number; source?: string | null }) => `- [${utcStamp(n.ts * 1000)}, ${ageText(nowMs - n.ts * 1000)} | ${n.source || 'news feed'}] ${n.headline}`;
  return [
    about > 0 ? `About ${tk} (${about}):` : `No headline in the feed is about ${tk}. Do not invent one.`,
    ...picked.slice(0, about).map(line),
    ...(picked.length > about ? ['Market, crypto sources first:', ...picked.slice(about).map(line)] : []),
  ].join('\n');
}
