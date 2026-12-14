/* A COIN IS FOUND BY ITS NAME TOO (142ck): the search boxes matched the ticker only, so "bitcoin" found nothing. Names for the coins the app renders (lib/coins.ts); a coin
 * with no name here is still found by its ticker. Proper names, so they are not translated. */
const NAMES: Readonly<Record<string, string>> = {
  btc: 'bitcoin', eth: 'ethereum ether', sol: 'solana', xrp: 'ripple', bnb: 'binance coin', hype: 'hyperliquid', near: 'near protocol', sui: 'sui',
  doge: 'dogecoin', avax: 'avalanche', link: 'chainlink', ada: 'cardano', dot: 'polkadot', atom: 'cosmos', wif: 'dogwifhat', pepe: 'pepe', bonk: 'bonk',
  ltc: 'litecoin', bch: 'bitcoin cash', trx: 'tron', xlm: 'stellar lumens', etc: 'ethereum classic', fil: 'filecoin',
  arb: 'arbitrum', op: 'optimism', apt: 'aptos', sei: 'sei', inj: 'injective', tia: 'celestia',
  aave: 'aave', uni: 'uniswap', ldo: 'lido', rune: 'thorchain', gmx: 'gmx', crv: 'curve',
  stx: 'stacks', jup: 'jupiter', wld: 'worldcoin', render: 'render', tao: 'bittensor', fet: 'fetch.ai',
  ondo: 'ondo', pyth: 'pyth network', ena: 'ethena', dydx: 'dydx',
  sand: 'the sandbox', mana: 'decentraland', gmt: 'stepn', xau: 'gold', spx: 'spx6900',
};

/** Does this coin answer to what was typed: part of its ticker or of its name. An empty search matches every coin. */
export function coinMatches(coinId: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const id = coinId.toLowerCase();
  return id.includes(q) || (NAMES[id]?.includes(q) ?? false);
}
