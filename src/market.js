// A single public snapshot, never a live query during play. Global rank
// includes assets outside the selected board. Rank is 1..27 within this game.
// Source: https://www.coingecko.com/en · USD market capitalization, 2026-12-25.
export const SNAPSHOT = '2026-12-25'
export const MARKET_SOURCE = 'https://www.coingecko.com/en'
export const BOARD_VERSION = 'stake-2026-12-25'
// EOS uses its successor Vaulta (A) on the same mainnet. BTS's most recent
// available update in the snapshot was 2026-12-23. See README for attribution.
const data = [
  ['BitShares', 'BTS', 263907, 4059],
  ['Hive', 'HIVE', 15730967, 824],
  ['EOS', 'EOS', 96469684, 230],
  ['Optimism', 'OP', 147386777, 173],
  ['Cosmos', 'ATOM', 526212493, 93],
  ['Polygon', 'POL', 601123917, 87],
  ['Arbitrum', 'ARB', 762189128, 72],
  ['Polkadot', 'DOT', 957141549, 67],
  ['Algorand', 'ALGO', 968731463, 66],
  ['Sui', 'SUI', 2410114576, 34],
  ['Avalanche', 'AVAX', 2633600666, 29],
  ['NEAR', 'NEAR', 2918392400, 27],
  ['Litecoin', 'LTC', 3278171537, 24],
  ['Bitcoin Cash', 'BCH', 3731041624, 22],
  ['Stellar', 'XLM', 4204315092, 21],
  ['Cardano', 'ADA', 4857639411, 18],
  ['Chainlink', 'LINK', 6063630598, 16],
  ['Monero', 'XMR', 7441138830, 15],
  ['Dogecoin', 'DOGE', 7818381373, 13],
  ['Zcash', 'ZEC', 13645315186, 11],
  ['Hyperliquid', 'HYPE', 16180608512, 10],
  ['TRON', 'TRX', 27246229781, 9],
  ['Solana', 'SOL', 36290258195, 7],
  ['XRP Ledger', 'XRP', 51613568373, 6],
  ['BNB Chain', 'BNB', 61157725721, 5],
  ['Ethereum', 'ETH', 192135078710, 2],
  ['Bitcoin', 'BTC', 993418795086, 1],
]
export const MARKETS = Object.freeze(
  data
    .slice()
    .sort((a, b) => a[2] - b[2])
    .map(([name, symbol, cap, globalRank], i) =>
      Object.freeze({
        name,
        symbol,
        cap,
        globalRank,
        rank: data.length - i,
        price: 80 + i * 10,
        rent: 32 + i * 4,
      }),
    ),
)
export function capLabel(value) {
  if (value < 1e6) return '$' + (value / 1e3).toFixed(1) + 'K'
  return value >= 1e9 ? '$' + (value / 1e9).toFixed(2) + 'B' : '$' + (value / 1e6).toFixed(1) + 'M'
}
