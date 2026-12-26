// A fixed USD snapshot, never a live query during play. Global rank
// includes assets outside the selected board. The 27 original markets retain their historical ranks.
// The current board reranks its 22 networks using these same market caps.
// CoinGecko, except Namecoin (CoinPaprika). Snapshot 2026-12-25.
export const SNAPSHOT = '2026-12-25'
export const MARKET_SOURCE = 'https://www.coingecko.com/en'
export const BOARD_VERSION = 'markets-v4-2026-12-25'
// EOS uses its successor Vaulta (A) on the same mainnet. BTS's most recent
// available update in the snapshot was 2026-12-23. See README for attribution.
const data = [
  ['BitShares', 'BTS', 263907, 4059],
  ['Hive', 'HIVE', 15730967, 824],
  ['EOS', 'EOS', 96469684, 230],
  ['Peercoin', 'PPC', 8440107, 1157],
  ['Namecoin', 'NMC', 10407594, 3116, 'CoinPaprika'],
  ['Litecoin', 'LTC', 3278171537, 24],
  ['Cosmos', 'ATOM', 526212493, 93],
  ['Polygon', 'POL', 601123917, 87],
  ['Arbitrum', 'ARB', 762189128, 72],
  ['Polkadot', 'DOT', 957141549, 67],
  ['Algorand', 'ALGO', 968731463, 66],
  ['Sui', 'SUI', 2410114576, 34],
  ['Avalanche', 'AVAX', 2633600666, 29],
  ['NEAR', 'NEAR', 2918392400, 27],
  ['Stellar', 'XLM', 4204315092, 21],
  ['Cardano', 'ADA', 4857639411, 18],
  ['Chainlink', 'LINK', 6063630598, 16],
  ['Monero', 'XMR', 7441138830, 15],
  ['Dogecoin', 'DOGE', 7818381373, 13],
  ['Zcash', 'ZEC', 13645315186, 11],
  ['TRON', 'TRX', 27246229781, 9],
  ['Solana', 'SOL', 36290258195, 7],
  ['XRP Ledger', 'XRP', 51613568373, 6],
  ['BNB Chain', 'BNB', 61157725721, 5],
  ['Ethereum', 'ETH', 192135078710, 2],
  ['Bitcoin Cash', 'BCH', 3731041624, 22],
  ['Bitcoin', 'BTC', 993418795086, 1],
]
// The light-blue, pioneers and gold trios have fixed seats. Price depends on
// the space. Compute rank separately so the historical layout never changes it.
const ranked = data.slice().sort((a, b) => b[2] - a[2])
export const MARKETS = Object.freeze(
  data.map((entry, i) => {
    const [name, symbol, cap, globalRank, source = 'CoinGecko'] = entry
    return Object.freeze({
      name,
      symbol,
      cap,
      globalRank,
      source,
      rank: ranked.indexOf(entry) + 1,
      price: 80 + i * 10,
      rent: 32 + i * 4,
    })
  }),
)
export function capLabel(value) {
  if (value < 1e6) return '$' + (value / 1e3).toFixed(1) + 'K'
  return value >= 1e9 ? '$' + (value / 1e9).toFixed(2) + 'B' : '$' + (value / 1e6).toFixed(1) + 'M'
}
