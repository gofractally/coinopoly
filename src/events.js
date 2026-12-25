// Public, immutable card definitions are part of the signed board. No live feeds.
// The history describes a real event. Only the separate credit effects are game rules.
const deck = (rows) =>
  Object.freeze(
    rows.map(([title, year, fact, icon, effect, amount = 0, rate = 0]) =>
      Object.freeze({ title, year, fact, icon, effect, amount, rate }),
    ),
  )

export const historicalChance = deck([
  [
    'Double Spend',
    2019,
    'Coinbase spotted double spends when the Ethereum Classic chain reorganized.',
    'layers',
    'loss',
    55,
  ],
  [
    'Gas Fee',
    2022,
    'Demand for Otherdeed NFTs drove Ethereum transaction fees sky-high during the sale.',
    'zap',
    'loss',
    35,
  ],
  [
    'Deregulation',
    2025,
    'The SEC withdrew its SAB 121 accounting guidance on safeguarding crypto assets.',
    'landmark',
    'gain',
    70,
  ],
  [
    'Legal Tender',
    2021,
    'El Salvador became the first country to make bitcoin legal tender.',
    'globe',
    'collect',
    12,
  ],
  [
    'Exchange Freeze',
    2014,
    'Mt. Gox filed for bankruptcy in Japan. Customers faced a long wait for their bitcoin.',
    'lock-keyhole',
    'lock',
  ],
  [
    'Capital Gains',
    2014,
    'The IRS classified virtual currency as property and explained when sales could generate capital gains.',
    'banknote',
    'loss',
    40,
  ],
  [
    'Rocket to the Moon',
    2024,
    'Bitcoin crossed $100,000 for the first time in December.',
    'rocket',
    'moon',
  ],
  [
    'Spot Bitcoin ETFs',
    2024,
    'The SEC cleared the first US spot bitcoin exchange-traded products for listing.',
    'chart-no-axes-column-increasing',
    'gain',
    60,
  ],
  [
    'Market Crash',
    2020,
    'On Black Thursday in March, bitcoin fell below $4,000 as traders rushed to sell.',
    'crash',
    'crash',
    20,
    10,
  ],
])
export const chance = Object.freeze([...historicalChance,...deck([
  [
    'Lose Keys',
    2013,
    'James Howells says he accidentally discarded a hard drive holding his Bitcoin private key.',
    'lock-keyhole',
    'lock',
  ],
])])

export const community = deck([
  [
    'Block Found',
    2009,
    'Bitcoin’s genesis block recorded a 50 BTC reward. Those first coins can never be spent.',
    'package',
    'block',
    50,
  ],
  [
    'Account Phished',
    2020,
    'Scammers impersonated Ledger in messages to customers after a data breach.',
    'shield-alert',
    'loss',
    75,
  ],
  [
    'Staking Rewards',
    2020,
    'Ethereum’s Beacon Chain went live on December 1, letting validators earn rewards for staking ETH.',
    'coins',
    'staking',
    20,
    15,
  ],
  [
    'Gitcoin Grants',
    2019,
    'Gitcoin paired donations from 200 people with a $25,000 matching pool for open-source projects.',
    'users-round',
    'collect',
    12,
  ],
  [
    'Lost Hard Drive',
    2013,
    'James Howells says a drive holding his Bitcoin private key ended up in a Welsh landfill.',
    'lock-keyhole',
    'loss',
    50,
  ],
  [
    'Bitcoin Pizza Day',
    2010,
    'On May 22, Laszlo Hanyecz confirmed he had traded 10,000 BTC for two pizzas.',
    'pizza',
    'give',
    10,
  ],
  [
    'Bitcoin Faucet',
    2010,
    'Gavin Andresen’s faucet offered visitors five free bitcoins apiece.',
    'gift',
    'give',
    5,
  ],
  [
    'UNI Airdrop',
    2020,
    'Even users whose only Uniswap trades failed could claim 400 UNI at launch.',
    'gift',
    'gain',
    60,
  ],
  [
    'DAO Recovery',
    2016,
    'An Ethereum fork moved about 12 million ETH to a contract where DAO token holders could reclaim funds.',
    'shield-check',
    'gain',
    45,
  ],
])

export function cardRule({ effect, amount, rate }, {coldStorage=true}={}) {
  switch (effect) {
    case 'moon':
      return 'Fly straight to The Moon. No Block Reward for the flight.'
    case 'lock':
      return 'Move to ' + (coldStorage ? 'Cold Storage' : 'Validator Jail') + '. Pay 25 next turn or roll an even total to move.'
    case 'block':
      return 'Collect 50 credits from the bank. Other players share any shortfall from their cash.'
    case 'staking':
      return `Collect ${amount} plus ${rate} per stake you operate. A hub counts as five.`
    case 'crash':
      return `Lose ${amount} plus ${rate} per network you operate.`
    case 'collect':
      return `Collect ${amount} credits from each other player.`
    case 'give':
      return `Give ${amount} credits to each other player.`
    case 'gain':
      return `Collect ${amount} credits from the bank.`
    case 'loss':
      return `Lose ${amount} credits.`
  }
}

// Pair favorable and adverse cards within each historical deck. The Rocket
// card is neutral, so its flight is equally available at every position.
const chancePairs = [7, 2, 1, 5, 3, 3, 6, 0, 2, 7]
const communityPairs = [1, 0, 4, 5, 2, 3, 8, 4, 6]
const favorable = new Set(['gain','staking','collect','block'])

export function adjustEventIndex(cards,index,rank,count,rollData) {
  if (count < 2 || rank < 0 || (rank !== 0 && rank !== count-1) || cards[index].effect === 'moon') return index
  if ((rank === 0) !== favorable.has(cards[index].effect)) return index
  let mix = rollData[0]
  for (const value of rollData.slice(1)) mix = Math.imul(mix,16777619) ^ value
  mix = Math.imul(mix ^ (mix >>> 16),0x45d9f3b)
  mix = Math.imul(mix ^ (mix >>> 16),0x45d9f3b)
  if (((mix ^ (mix >>> 16)) >>> 0) % 10 !== 0) return index
  return (cards === chance || cards === historicalChance ? chancePairs : communityPairs)[index]
}
