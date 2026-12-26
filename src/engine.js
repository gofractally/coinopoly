import { recordPrices } from './share-prices.js'
// Coinopoly Founders consensus rules. No wall clock, ambient random generator or I/O.
// An authenticated caller supplies the actor and the dice via the match protocol.
import { chance, historicalChance, community, cardRule, adjustEventIndex } from './events.js'
import { startBotHistory, rememberBotMove } from './bot-history.js'
import { MARKETS } from './market.js'

// Indices are part of signed match records. Never reorder or reuse retired IDs.
export const PIECES = Object.freeze(['Lambo', 'Anon', 'Doge', 'Rocket', 'Whale', 'Bull', 'Bear'])
export const RETIRED_PIECE = 7

export const GROUPS = Object.freeze([
  { name: 'Light blue', color: '#63dbff' },
  { name: 'Violet', color: '#a17bff' },
  { name: 'Mint', color: '#27dfb2' },
  { name: 'Orange', color: '#ff973c' },
  { name: 'Cobalt', color: '#5786ff' },
  { name: 'Rose', color: '#f36abd' },
  { name: 'Lime', color: '#a6e749' },
  { name: 'Coral', color: '#ff6268' },
  { name: 'Gold', color: '#ffda46' }
].map(Object.freeze))

// On the archived board each color spans three spaces. Index 39 is the largest
// network in the fixed market snapshot, one step before Block Reward.
const triplet = group => MARKETS.slice(group * 3, group * 3 + 3).map(market => ({
  ...market, group, kind: 'property',
  description: GROUPS[group].name + ' group. Own other networks of this color to boost rent.'
}))
const special = (name, kind, description) => ({ name, kind, symbol: '', description })
const event = (name, cards) => ({
  ...special(name, 'event', 'Draw a ' + name + ' card from nine moments in crypto history.'), cards
})

const exchangeFees = Object.freeze([20, 45, 80, 125])
const poolFees = Object.freeze([3, 8])
const exchange = (name, symbol) => ({
  name, symbol, kind: 'exchange', price: 180, fees: exchangeFees,
  description: 'Earn 20, 45, 80 or 125 credits per visit as you collect active exchanges.'
})
const pool = (name, symbol) => ({
  name, symbol, kind: 'pool', price: 140, fees: poolFees,
  description: 'Earn 3 times the visitor’s roll, or 8 times the roll when both pools are active.'
})
export function isAsset(t) {
  return t?.kind === 'property' || t?.kind === 'exchange' || t?.kind === 'pool'
}

export const HISTORICAL_BOARD = Object.freeze([
  special('Block Reward', 'start', 'Mine a block and collect up to 45 credits each time you cross or land here.'),
  ...triplet(0),
  event('Chance', historicalChance),
  exchange('Mt. Gox', 'MTGOX'),
  pool('Foundry USA', 'FOUNDRY'),
  ...triplet(1),
  special('Validator Jail', 'jail', 'Safe to visit. A locked validator can pay 25 before rolling or roll an even total to move. An odd total costs one turn.'),
  ...triplet(2),
  event('Community', community),
  exchange('Kraken', 'KRAKEN'),
  ...triplet(3),
  exchange('Bullish', 'BULLISH'),
  special('The Moon', 'bonus', 'Rest here safely. No fees or rewards.'),
  ...triplet(4),
  ...triplet(5),
  ...triplet(6),
  special('SEC', 'lock', 'Your validator is locked. Move straight to Validator Jail.'),
  ...triplet(7),
  pool('AntPool', 'ANTPOOL'),
  exchange('Coinbase', 'CB'),
  event('Chance', historicalChance),
  ...triplet(8)
].map((tile, id) => Object.freeze({ id, ...tile })))

// The modern board adds a Chance card and renames the same lockup space.
// Keep the previous board byte-for-byte so existing state signatures replay.
export const BOARD = Object.freeze(HISTORICAL_BOARD.map(tile => {
  if (tile.kind === 'jail') return Object.freeze({...tile,name:'Cold Storage',
    description:'Safe to visit. Pay 25 before rolling to unlock, or roll an even total to move. An odd total costs one turn.'})
  if (tile.kind === 'lock') return Object.freeze({...tile,
    description:'Your validator is locked. Move straight to Cold Storage.'})
  if (tile.cards !== historicalChance) return tile
  return Object.freeze({...tile,cards:chance,description:'Draw a Chance card from ten moments in crypto history.'})
}))

// Stable tile IDs are used in offers, shares, history and saved proofs.
// The path around the board is separate, so each side can have one exchange
// at its midpoint without assigning a player's assets to different IDs.
export const CIRCUIT = Object.freeze([
   0,  7,  8,  9, 12,  5,  1,  4,  2,  3,
  10, 11,  6, 16, 17, 15, 24, 14, 25, 26,
  20, 27, 13, 28, 29, 19, 22, 31, 34, 32,
  30, 21, 33, 18, 37, 35, 36, 38, 23, 39,
])
const circuitSlots = Object.freeze(BOARD.map(({id}) => CIRCUIT.indexOf(id)))
export const boardSlot = (s,id) => s?.route ? circuitSlots[id] : id
export const tileAtSlot = (s,slot) => s?.route ? CIRCUIT[slot] : slot
// Color, stripe, first price, and the IDs of its networks in travel order.
const circuitSets = [
  ['Copper',     '#e59a70', 60, [7,9]],
  ['Light blue', '#73dafa', 80, [1,2,3]],
  ['Orchid',     '#e68ae7',130, [11,16,17]],
  ['Orange',     '#ff9a3d',170, [24,25,26]],
  ['Coral',      '#ff5e68',210, [27,28,29]],
  ['Gold',       '#ffda46',250, [22,31,32]],
  ['Green',      '#37d887',290, [21,33,37]],
  ['Cobalt',     '#598aff',330, [38,39]],
]
const CIRCUIT_GROUPS = Object.freeze(circuitSets.map(([name,color,,ids]) =>
  Object.freeze({name,color,size:ids.length})))
const ranked = circuitSets.flatMap(([,,,ids])=>ids).sort((a,b)=>BOARD[b].cap-BOARD[a].cap)
const CIRCUIT_BOARD = Object.freeze(BOARD.map(t => {
  const id = t.id
  if (t.kind==='jail') return Object.freeze({...t,description:'Safe to visit. When locked, roll even to move. An odd total costs this turn.'})
  if (id===12) return Object.freeze({id,kind:'tax',name:'Income Tax Due',symbol:'',percent:10,cap:100,
    description:'Pay 10% of your cash to the bank, rounded up to a maximum of 100 credits.'})
  if (id===23) return Object.freeze({id,kind:'tax',name:'Gas Fee',symbol:'',fee:75,
    description:'Network traffic is high. Pay 75 credits to the bank.'})
  if (id===8 || id===18) return Object.freeze({...BOARD[14],id})
  if (id===13) return Object.freeze({...BOARD[4],id})
  if (t.kind !== 'property') return t
  const group = circuitSets.findIndex(([,,,ids])=>ids.includes(id))
  const [name,,base,ids] = circuitSets[group]
  const price = base + 10 * ids.indexOf(id)
  return Object.freeze({...t,group,price,rent:price*2/5,rank:ranked.indexOf(id)+1,
    description:name + (ids.length===2?' pair.':' trio.') +
      ' Complete this set to double base rent and unlock staking.'})
}))
export const setsFor = s => s?.route ? CIRCUIT_GROUPS : GROUPS
export function groupSize(s,id) {
  const place = boardFor(s)[id]
  return place?.kind === 'property' ? (setsFor(s)[place.group].size ?? 3) : 0
}

const STARTING_CREDITS = 1000
const JAIL = BOARD.findIndex(t => t.kind === 'jail')
const BAIL = 25
const MANAGEMENT_LIMIT = 8
export const BID_LIMIT = 20
const empty = () => ({ owner: -1, level: 0, shares: null, basis: 0 })
function requireRule(condition, why) {
  if (!condition) throw new Error(why)
}
function validName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 32 &&
    name.trim() === name && !/[\x00-\x1f\x7f\ud800-\udfff]/u.test(name)
}
export function createGame(names = ['You', 'Nova', 'Atlas'], maxRounds = 12, {history=true, openingRoll=false, historical=false, ranked=false, liveMarket=false} = {}) {
  requireRule(Array.isArray(names) && names.length >= 2 && names.length <= 4 &&
    Array.from(names).every(validName), 'Use 2 to 4 player names of 1 to 32 characters.')
  requireRule(Number.isInteger(maxRounds) && maxRounds >= 0 && maxRounds <= 32,
    'Choose elimination or 1 to 32 rounds.')
  const state = {
    players: names.map(name => ({ name, balance: STARTING_CREDITS, position: 0, locked: false })),
    tiles: BOARD.map(empty),
    bank: 0, turn: 0, actor: 0, round: 1, maxRounds, hotGroup: 0, managed: 0, ipoUsed: false,
    phase: 'roll', dice: [0, 0],
    log: ['All validators start at Block Reward with 1,000 credits.'],
    card: null, auction: null, offer: null, winner: null
  }
  if (ranked) {
    // Ranked schedules have exactly one turn per enrolled seat per round.
    // Keep the current circuit, live auctions and market rules. The roster
    // fixes the order, so no setup rolls or doubles can add proof slots.
    requireRule(maxRounds > 0 && !openingRoll && !historical, 'Invalid ranked schedule.')
    state.ranked = true
    state.order = names.map((_,i) => i)
    state.fallingAsk = true
    state.route = CIRCUIT
    state.doubles = 0
  } else if (openingRoll) {
    state.phase = 'order'
    state.order = []
    // Signed at genesis. Replayed games without this field keep their original rule.
    state.fallingAsk = true
    // Commit clockwise order at genesis. Older signed states have no route.
    if (!historical) state.route = CIRCUIT
    state.openingRolls = names.map(() => [])
    state.doubles = 0
    note(state, 'Roll two dice for turn order. Highest goes first. Tied players roll again.')
  }
  if (liveMarket) {
    requireRule(state.route, 'Live markets require the current circuit.')
    state.marketClock = names.map(() => 0)
  }
  if (history) startBotHistory(state)
  return state
}

// The practice preset pays the ordinary list and stake prices from seat
// zero's starting credits. No free funds or altered runtime rules.
export function createIpoGame(names, maxRounds, options) {
  const s = createGame(names,maxRounds,options)
  const board = boardFor(s)
  const set = board.filter(place => place.group===board[1].group)
  for (const t of set) {
    deposit(s,0,t.price)
    s.tiles[t.id] = { ...empty(), owner:0, basis:t.price }
    issue(s,t.id,0,t.price)
  }
  for (const t of set) {
    const cost = stakeCost(s,t.id)
    requireRule(cost > 0, 'The practice set must be complete before staking.')
    deposit(s,0,cost)
    s.tiles[t.id].level = 1
    if (s.tiles[t.id].pool) s.tiles[t.id].pool += 4*(cost - stakeRefund(s,t.id))
  }
  note(s,s.players[0].name + ' paid ' + s.bank + ' for BitShares, Hive and EOS with one node each. ' +
    (s.route ? 'Trade the remaining shares on each market.' : s.order ? 'Open an IPO on your turn after choosing turn order.' : 'Choose a network to open an IPO.'))
  return s
}

function activeCount(s, seat, group, kind) {
  const BOARD = boardFor(s)
  return s.tiles.reduce((n, t, id) => n + Number(t.owner === seat && !t.mortgaged &&
    (group === undefined || BOARD[id].group === group) &&
    (kind === undefined || BOARD[id].kind === kind)), 0)
}

// Rent previews include current epoch and ownership bonuses.
export function rent(s, id, total = s.dice[0] + s.dice[1] || 7) {
  const place = boardFor(s)[id], tile = s.tiles[id]
  if (!isAsset(place) || tile.mortgaged) return 0
  const count = tile.owner < 0 ? 1 : activeCount(s, tile.owner, place.group, place.kind)
  return rentForCount(s, id, count, tile.level, total)
}

// Cards, bids and the actual transfer use the same integer fee calculation.
// Count includes this asset. Mortgaged spaces are excluded by the caller.
export function rentForCount(s, id, count, level = 0, total = 7) {
  const place = boardFor(s)[id]
  if (!isAsset(place) || count < 1) return 0
  if (place.kind === 'exchange') return place.fees[count - 1]
  if (place.kind === 'pool') return place.fees[count - 1] * total
  // Additive boosts, evaluated in quarters to stay in integer credits.
  const quarters = 4 + 3 * level + (level === 5 ? 4 : 0) + (s.hotGroup === place.group ? 2 : 0) +
    (count === groupSize(s, id) ? 4 : count === 2 ? 1 : 0)
  return place.rent * quarters / 4
}

// Project each legal build on a complete active set, including the round bonus.
export function rentSchedule(s, id) {
  const size = groupSize(s, id)
  if (!size) return []
  return Array.from({length:6}, (_, level) => rentForCount(s, id, size, level))
}

// Stakes use game credits. Keep all principal out of the free bank pool
// until released. Each individual stake refunds four fifths of its cost.
function stakeUnit(s,id) {
  const t = boardFor(s)[id]
  return t?.kind === 'property' ? t.price / 2 : 0
}
function stakeRefund(s,id) {
  return Math.floor(8 * stakeUnit(s,id) / 10)
}
// Only the colored networks on the eight-set board have a two-way market.
// Cash in a pool is an earmarked part of the bank. Quarter-credit units
// represent an odd winning bid divided by four exactly. No floating point
// price enters a signed action. Quotes round once, against the trader.
export const buildThreshold = s => s.route ? 80 : 100
export const poolCash = (s,id) => (s.tiles[id]?.pool ?? 0)/4
export function marketShares(s,id) {
  const tile=s.tiles[id]
  return tile?.pool ? 100-tile.shares.reduce((a,b)=>a+b,0) : 0
}
export function marketUnit(s,id) {
  const shares=marketShares(s,id)
  return shares ? poolCash(s,id)/shares : 0
}
export function marketCost(s,id,quantity) {
  const n=marketShares(s,id)
  if (!Number.isInteger(quantity) || quantity<1 || quantity>=n) return 0
  return Math.ceil(s.tiles[id].pool*quantity/(4*(n-quantity)))
}
export function marketProceeds(s,id,quantity) {
  const n=marketShares(s,id)
  if (!n || !Number.isInteger(quantity) || quantity<1 || quantity+n>=100) return 0
  return Math.floor(s.tiles[id].pool*quantity/(4*(n+quantity)))
}
// Signed fill timestamps belong to individual seats. Quotes are independent
// of the local clock so the UI may preview an order while waiting. During
// replay the caller passes the committed timestamp, never wall-clock time.
export const MARKET_INTERVAL=5000
export function marketRemaining(s,seat,now=Date.now()) {
  const last=s.marketClock?.[seat]
  return last ? Math.max(0,last+MARKET_INTERVAL-now) : 0
}

// Direct packages have their own signatures and timing checks in the live
// protocol. Accepting an offer for cash consumes both parties' trade slot.
export function marketSeats(s,action) {
  if (action.type==='buyMarket' || action.type==='sellMarket') return [action.seat ?? s.actor]
  const offer=action.type==='accept' ? s.offer : action.type==='settleTrade' ? action : null
  if (!offer) return []
  const listed=offer.giveShares?.length || offer.takeShares?.length
  return (listed && offer.giveCash!==offer.takeCash) || ['sellShares','buyShares'].includes(offer.type)
    ? [offer.from,offer.to] : []
}

// Preserve both legs of a signed offer and the current auction leader's
// funding. An asset bid eventually enters the bank, so subtract the whole
// bid from circulating cash even when another seat buys from a pool.
function marketFunds(s,seat) {
  const a=s.auction, o=s.offer
  let reserved=a?.bidder===seat ? a.bid : 0
  if (o?.give) reserved+=o.from===seat ? o.giveCash : o.to===seat ? o.takeCash : 0
  else if (o && (o.type==='buyShares' ? o.from : o.to)===seat) reserved+=o.price ?? 0
  const free=STARTING_CREDITS*s.players.length-s.bank-1-(a?.kind==='asset'?a.bid:0)
  return Math.min(s.players[seat].balance-reserved,free)
}

function marketHoldings(s,seat,id) {
  const a=s.auction, o=s.offer
  let reserved=a?.kind==='ipo' && a.id===id && a.seller===seat ? a.shares : 0
  if (o?.give) {
    const lots=o.from===seat ? o.giveShares : o.to===seat ? o.takeShares : null
    reserved+=lots?.find(t=>t.id===id)?.shares ?? 0
  } else if (o?.id===id && (o.type==='buyShares'?o.to:o.from)===seat) reserved+=o.shares ?? 100
  return sharesOf(s,id,seat)-reserved
}

function liveSeat(s,seat) {
  return s.route && s.phase!=='over' && Number.isInteger(seat) && s.players[seat] && !s.players[seat].out
}

// No management quota, no turn change. The minimum lot can exceed one
// share when rounding down a smaller sale would return zero credits.
export function marketQuote(s,seat,type,id,shares) {
  const tile=Number.isInteger(id) && s.tiles[id]
  if (!liveSeat(s,seat) || !tile?.pool || tile.owner<0 || tile.mortgaged ||
      !Number.isInteger(shares) || shares<1 || shares>=100) return null
  let amount
  if (type==='buyMarket') {
    amount=marketCost(s,id,shares)
    if (amount>marketFunds(s,seat)) return null
  } else if (type==='sellMarket') {
    if (shares>marketHoldings(s,seat,id)) return null
    amount=marketProceeds(s,id,shares)
  }
  return amount>0 ? {type,id,shares,amount} : null
}
export function marketActions(s,seat) {
  const quotes=[]
  if (!liveSeat(s,seat)) return quotes
  for (const [id,tile] of s.tiles.entries()) {
    if (!tile.pool || tile.mortgaged) continue
    const buy=marketQuote(s,seat,'buyMarket',id,1)
    if (buy) quotes.push(buy)
    const n=marketShares(s,id)
    // floor(pool*q / (4*(n+q))) >= 1 iff (pool-4)*q >= 4*n.
    if (tile.pool>4) {
      const sell=marketQuote(s,seat,'sellMarket',id,Math.ceil(4*n/(tile.pool-4)))
      if (sell) quotes.push(sell)
    }
  }
  return quotes
}

function issue(s,id,owner,price) {
  const tile=s.tiles[id]
  if (!s.route || boardFor(s)[id].kind!=='property') return
  tile.shares=s.players.map((_,i)=>i===owner ? 80 : 0)
  tile.ipoPrice=price
  tile.pool=price
}
function selectOperator(t) {
  if (!t.shares) return
  const largest=t.shares.indexOf(Math.max(...t.shares))
  if (!t.shares[t.owner] || (t.pool && t.shares[largest]>=80)) t.owner=largest
}
function soleHolder(s,id,seat) {
  const held=sharesOf(s,id,seat)
  return held>=buildThreshold(s) && held+marketShares(s,id)===100
}
function exchangeMarket(s,id,quantity,buy,seat=s.actor,at) {
  const tile=s.tiles[id]
  const amount=buy ? marketCost(s,id,quantity) : -marketProceeds(s,id,quantity)
  deposit(s,seat,amount)
  tile.pool+=amount*4
  tile.shares[seat]+=buy ? quantity : -quantity
  selectOperator(tile)
  if (at===undefined) s.managed++ // historical turn-based swap
  else {
    s.marketClock ??= s.players.map(()=>0)
    s.marketClock[seat]=at
  }
  note(s,s.players[seat].name+(buy?' bought ':' sold ')+quantity+' '+logName(s,id)+
    (quantity===1?' share':' shares')+' on the market for '+Math.abs(amount)+'.')
}

// Keep operating rights distinct from eligibility to add the next node.
export function ownedInSet(s, id, seat = s.actor) {
  const BOARD = boardFor(s)
  const place = BOARD[id]
  if (place?.kind !== 'property') return []
  return BOARD.filter(t => t.group === place.group && s.tiles[t.id].owner === seat && !s.tiles[t.id].mortgaged &&
    sharesOf(s,t.id,seat) >= buildThreshold(s))
}
export function stakeCost(s, id, seat = s.actor) {
  const t = s.tiles[id]
  const size = groupSize(s,id)
  return t && size && t.level < 5 && ownedInSet(s,id,seat).length === size ? stakeUnit(s,id) : 0
}
export function unstakeValue(s, id) {
  const t = s.tiles[id]
  return t && !t.mortgaged && t.level > 0 && sharesOf(s, id, t.owner) >= buildThreshold(s) ? stakeRefund(s,id) : 0
}
export function totalStaked(s, id) {
  return (s.tiles[id]?.level || 0) * stakeUnit(s,id)
}
function unencumberedValue(s, id) {
  const t = s.tiles[id]
  if (!t || t.owner < 0) return 0
  return Math.floor(8 * t.basis / 10) + t.level * stakeRefund(s,id)
}

export function mortgageValue(s, id) {
  const tile = s.tiles[id]
  return s.order && tile && (!tile.shares || (tile.pool && soleHolder(s,id,tile.owner))) ? Math.floor(2 * unencumberedValue(s,id) / 3) : 0
}
export function redeemCost(s, id) {
  return Math.ceil(11 * mortgageValue(s,id) / 10)
}
export function sellValue(s, id) {
  return unencumberedValue(s,id) - (s.tiles[id]?.mortgaged ? redeemCost(s,id) : 0)
}

// A listed network always represents exactly 100 units of equity. While a
// listed network is with the bank, its zeroed seat vector keeps it listed.
export function sharesOf(s, id, seat) {
  const tile = s.tiles[id]
  if (!tile || tile.owner < 0 || !s.players[seat]) return 0
  return tile.shares ? tile.shares[seat] : tile.owner === seat ? 100 : 0
}

function proportional(weights, amount) {
  const total = weights.reduce((sum, value) => sum + value, 0)
  if (!total) return weights.map(() => 0)
  const cash = weights.map(n => Math.floor(amount * n / total))
  const order = weights.map((n,i) => ({ i, remainder: amount * n % total }))
    .sort((a,b) => b.remainder - a.remainder || a.i - b.i)
  const remainder = amount - cash.reduce((sum,n) => sum+n,0)
  for (let i=0; i<remainder; i++) cash[order[i].i]++
  return cash
}

export function splitShares(s, id, amount) {
  requireRule(Number.isSafeInteger(amount) && amount >= 0 && Number.isSafeInteger(amount * 100),
    'Dividends require whole game credits.')
  const weights=s.players.map((_,seat)=>sharesOf(s,id,seat))
  return proportional([...weights,marketShares(s,id)],amount).slice(0,weights.length)
}

export function canIPO(s, id, seat = s.actor) {
  const BOARD = boardFor(s)
  const place = BOARD[id]
  // The initial sale funds the market. Subsequent ICOs auction existing
  // shares from the operator, without changing the cash or inventory in it.
  if (s.route) return Boolean(place?.kind==='property' && s.tiles[id].pool &&
    !s.tiles[id].mortgaged && s.tiles[id].owner===seat && seat===s.actor &&
    sharesOf(s,id,seat)>0 && !s.ipoUsed && s.managed<MANAGEMENT_LIMIT &&
    ['buy','end'].includes(s.phase))
  return place?.kind === 'property' && s.tiles[id].owner === seat && seat === s.actor &&
    !s.tiles[id].shares && !s.ipoUsed && s.managed < MANAGEMENT_LIMIT &&
    ['roll','buy','end'].includes(s.phase) && BOARD.every(t => t.group !== place.group ||
      (s.tiles[t.id].owner === seat && !s.tiles[t.id].mortgaged && s.tiles[t.id].level >= 1))
}

export function availableBank(s) {
  return s.bank - s.tiles.reduce((sum, t, id) => {
    if (t.pool) {
      // Ring-fence the live pool and the refundable stake principal. Only
      // the bank's original surplus can fund events. A mortgage is already
      // paid out and freezes the pool until redemption.
      const base = Math.max(0,Math.floor(8*t.basis/10)-Math.ceil(t.ipoPrice/4))
      return sum + base + Math.ceil(poolCash(s,id)) + t.level*stakeRefund(s,id) -
        (t.mortgaged ? mortgageValue(s,id) : 0)
    }
    const pendingFee = totalStaked(s,id) - t.level * stakeRefund(s,id)
    return sum + sellValue(s, id) + pendingFee
  }, 0)
}
export function minBid(s) {
  if (!s.auction) return 0
  const a = s.auction
  return a.bidder < 0 ? a.price : a.bid + Math.max(5, Math.ceil(a.bid / 10))
}
// The ask is public state. The authenticated protocol separately controls the
// seven-second close window and proves each bidder's intent to the table.
export function auctionAsk(s) {
  return s.phase === 'auction' ? minBid(s) : 0
}

export function auctionCanBid(s,seat) {
  const a = s.auction
  return Boolean(s.phase === 'auction' && a?.live && Number.isInteger(seat) && s.players[seat] &&
    !s.players[seat].out && seat !== a.bidder && seat !== a.seller && bidBudget(s,seat) >= auctionAsk(s))
}

export function rankings(s) {
  return s.players.map((_, i) => i).sort((a, b) => s.players[b].balance - s.players[a].balance || a - b)
}

// Keep at least one credit in circulation, so even a mid-turn settlement
// always has a positive denominator when all players check out.
function canSpend(s, seat) {
  return Math.min(s.players[seat].balance, STARTING_CREDITS * s.players.length - s.bank - 1)
}

function bidBudget(s, seat) {
  return s.auction.kind === 'ipo' ? s.players[seat].balance : canSpend(s, seat)
}

function lotQuote(s, id, shares) {
  return Math.max(1, Math.ceil(sellValue(s, id) * shares / 100))
}

const packageDeals = s => Boolean(s.order) || s.maxRounds === 0
export const awaitingRoll = s => Boolean(s.route) && (s.phase==='roll' || s.phase==='order')
export const canOpenTrade = s => packageDeals(s) && !awaitingRoll(s) && s.actor === s.turn &&
  ['roll','buy','end'].includes(s.phase) && s.managed < MANAGEMENT_LIMIT

function suggestedCounter(s) {
  const to = s.turn
  for (const owner of [s.actor,to]) {
    const selling = owner === s.actor
    const buyer = selling ? to : s.actor
    for (let id=0; id<s.tiles.length; id++) {
      const held = sharesOf(s,id,owner)
      if (!held || s.tiles[id].mortgaged) continue
      const whole = held === 100
      const shares = whole ? 100 : Math.min(held,25)
      const price = Math.ceil((sellValue(s,id) + rent(s,id,7) * (selling ? .5 : .2)) * shares / 100)
      if (price > s.players[buyer].balance) continue
      const proposal = { type:'counter', to, give:[], take:[],
        giveCash: selling ? 0 : price, takeCash: selling ? price : 0 }
      if (whole) proposal[selling ? 'give' : 'take'] = [id]
      else proposal[selling ? 'giveShares' : 'takeShares'] = [{id,shares}]
      return proposal
    }
  }
}

// The rolled order references existing seat identities. Legacy games retain
// their original clockwise seat order and omit the new state fields.
function seatAtOffset(s, from, offset) {
  const order = s.order
  if (!order) return (from + offset) % s.players.length
  return order[(order.indexOf(from) + offset) % order.length]
}

function openingRoll(s, dice) {
  const total = dice[0] + dice[1]
  s.dice = [...dice]
  s.openingRolls[s.actor].push(total)
  note(s, s.players[s.actor].name + ' rolled ' + total + ' for turn order.')

  // Resolve each score group independently. A reroll can only change the
  // order within that group, even if its new total beats the original winner.
  const pending = [{ seats:s.players.map((_,seat) => seat), depth:0 }]
  const order = []
  while (pending.length) {
    const {seats,depth} = pending.pop()
    if (seats.length === 1) {
      order.push(seats[0])
      continue
    }
    const next = seats.find(seat => s.openingRolls[seat].length === depth)
    if (next !== undefined) {
      s.turn = s.actor = next
      return
    }
    const groups = new Map()
    for (const seat of seats) {
      const score = s.openingRolls[seat][depth]
      if (!groups.has(score)) groups.set(score, [])
      groups.get(score).push(seat)
    }
    for (const score of [...groups.keys()].sort((a,b) => a-b))
      pending.push({ seats:groups.get(score), depth:depth+1 })
  }
  s.order = order
  s.turn = s.actor = order[0]
  s.phase = 'roll'
  note(s, 'Turn order: ' + order.map(seat => s.players[seat].name).join(', ') + '.')
}

function nextInvitation(s,returnPhase) {
  while (s.tradeQueue.length) {
    const to = s.tradeQueue.shift()
    if (s.players[to].out) continue
    s.offer = {type:'request',from:s.turn,to,returnPhase}
    s.actor = to
    s.phase = 'offer'
    note(s, s.players[to].name + ' can propose a trade to ' + s.players[s.turn].name + '.')
    return
  }
  delete s.tradeQueue
  s.offer = null
  s.phase = returnPhase
  s.actor = s.turn
}

export function legalActions(s) {
  const BOARD = boardFor(s)
  const { actor, phase } = s
  const player = s.players[actor]
  const out = []
  if (phase === 'over') return out
  if (phase === 'order' || awaitingRoll(s)) return [{type:'roll'}]
  if (phase === 'offer') {
    if (s.offer.type === 'request') {
      const counter = suggestedCounter(s)
      return counter ? [counter,{type:'decline'}] : [{type:'decline'}]
    }
    if (s.offer.give) return [{type:'accept'},{type:'decline'}]
    const buyer = s.offer.type === 'buyShares' ? s.offer.from : actor
    if (s.offer.price <= s.players[buyer].balance) out.push({ type: 'accept' })
    out.push({ type: 'decline' })
    return out
  }
  if (phase === 'auction') {
    if (s.auction.live) {
      const price = auctionAsk(s)
      for (let bidder=0;bidder<s.players.length;bidder++) {
        if (auctionCanBid(s,bidder)) out.push({type:'raise',bidder,price})
      }
      out.push({type:'closeAuction'})
      return out
    }
    if (bidBudget(s, actor) >= minBid(s)) out.push({ type: 'bid', amount: minBid(s) })
    out.push({ type: 'pass' })
    return out
  }
  const cash = canSpend(s, actor)
  if (phase === 'roll') {
    out.push({ type: 'roll' })
    if (player.locked && cash >= BAIL) out.push({ type: 'bail' })
  } else if (phase === 'buy') {
    if (cash >= BOARD[player.position].price) out.push({ type: 'buy' })
    out.push({ type: 'auction' })
  } else if (phase === 'end') out.push({ type: 'end' })
  if (s.managed >= MANAGEMENT_LIMIT) return out
  s.tiles.forEach((tile, id) => {
    if (tile.owner < 0) return
    const held = sharesOf(s,id,actor)
    if (tile.owner === actor) {
      if (soleHolder(s,id,actor)) out.push({ type: 'sell', id })
      if (tile.mortgaged) {
        if (redeemCost(s,id) <= cash) out.push({type:'redeem',id})
        return
      }
      if (mortgageValue(s,id)) out.push({type:'mortgage',id})
      const cost = stakeCost(s, id)
      if (cost && cost <= cash) out.push({ type: 'stake', id })
      if (unstakeValue(s, id)) out.push({ type: 'unstake', id })
      if (canIPO(s,id,actor)) {
        const shares=Math.min(25,held)
        const price=s.route ? marketProceeds(s,id,shares)+1 : lotQuote(s,id,shares)
        out.push({type:'ipo',id,shares,price})
      }
    }
    if (tile.mortgaged) return
    if (tile.pool && !s.marketClock) {
      const cost=marketCost(s,id,1)
      if (cost && cost<=cash) out.push({type:'buyMarket',id,shares:1})
      const max=Math.min(held,99-marketShares(s,id))
      if (marketProceeds(s,id,max)) {
        let shares=1
        while (shares<max && !marketProceeds(s,id,shares)) shares++
        out.push({type:'sellMarket',id,shares})
      }
    }
    if (!held && !tile.shares) return
    s.players.forEach((other, to) => {
      if (to === actor || other.out) return
      if (held === 100 && other.balance > 0) {
        const fair = BOARD[id].price + totalStaked(s, id)
        out.push({ type: 'offer', id, to, price: Math.min(fair,other.balance) })
      }
      if (!tile.shares) return
      if (held && other.balance > 0) {
        const shares = Math.min(held,25)
        out.push({type:'sellShares',id,to,shares,price:Math.min(other.balance,lotQuote(s,id,shares))})
      }
      if (tile.shares[to] && player.balance > 0) {
        const shares = Math.min(tile.shares[to],25)
        out.push({type:'buyShares',id,to,shares,price:Math.min(player.balance,lotQuote(s,id,shares))})
      }
    })
  })
  return out
}

function validateAction(s, action, previewDeal = false) {
  const BOARD = boardFor(s)
  requireRule(action && typeof action === 'object' && !Array.isArray(action), 'Expected a game action.')
  if ((action.type==='buyMarket' || action.type==='sellMarket') &&
      (s.marketClock || ['seat','at','amount'].some(k=>Object.hasOwn(action,k)))) {
    const fields=['type','id','shares','amount','seat','at']
    requireRule(Object.keys(action).length===fields.length && fields.every(k=>Object.hasOwn(action,k)),
      'A market order requires a seat, timestamp and exact quote.')
    const {type,seat,id,shares,amount,at}=action
    const quote=marketQuote(s,seat,type,id,shares)
    requireRule(quote && quote.amount===amount,'Market price changed or order unavailable.')
    requireRule(Number.isSafeInteger(at) && at>0 && at<=Number.MAX_SAFE_INTEGER-MARKET_INTERVAL &&
      marketRemaining(s,seat,at)===0,'Wait five seconds between market trades.')
    return
  }
  if (action.type === 'raise') {
    requireRule(Object.keys(action).length === 3 && Object.hasOwn(action,'bidder') && Object.hasOwn(action,'price') &&
      auctionCanBid(s,action.bidder) && action.price === auctionAsk(s), 'Raise must match the current asking bid.')
    return
  }
  if (action.type === 'openTrade') {
    requireRule(canOpenTrade(s) && Object.keys(action).length === 1, 'Trade is unavailable.')
    return
  }
  if (['trade','counter','settleTrade'].includes(action.type)) {
    const direct = action.type === 'settleTrade'
    // Nonbinding quotes can arrive from waiting seats. Never allow a trade
    // to settle (including from a previously issued quote) ahead of the roll.
    requireRule(!awaitingRoll(s) || (direct && previewDeal), 'Roll the dice before trading.')
    const keys = ['type','to','give','take','giveCash','takeCash']
    if (direct) {
      keys.push('from','id','parent','issuedAt')
      requireRule([action.id,action.parent].every(v=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v)) &&
        Number.isSafeInteger(action.issuedAt) && action.issuedAt > 0, 'Invalid private quote.')
    }
    for (const key of ['giveShares','takeShares']) if (Object.hasOwn(action,key)) {
      requireRule(Array.isArray(action[key]), 'Expected share lots.')
      keys.push(key)
    }
    requireRule(Object.keys(action).length === keys.length && keys.every(k => Object.hasOwn(action,k)),
      'Unexpected trade fields.')
    const {to, give, take, giveCash, takeCash} = action
    const from = direct ? action.from : s.actor
    requireRule(Number.isInteger(from) && s.players[from] && !s.players[from].out, 'Choose an active player.')
    requireRule(packageDeals(s) && (direct || s.managed < MANAGEMENT_LIMIT || s.offer?.type === 'request') && (action.type === 'counter' ?
      s.phase === 'offer' && to === s.offer.from : ['roll','buy','end'].includes(s.phase) ||
        (direct && previewDeal && ['order','auction','offer'].includes(s.phase))),
      'Trade is unavailable.')
    requireRule(Number.isInteger(to) && to !== from && s.players[to] && !s.players[to].out,
      'Choose another active player.')
    const seen = new Set()
    for (const [owner, ids, cash, lots] of [[from,give,giveCash,action.giveShares ?? []],
      [to,take,takeCash,action.takeShares ?? []]]) {
      requireRule(Array.isArray(ids) && ids.length <= BOARD.length && Number.isSafeInteger(cash) &&
        cash >= 0 && cash <= s.players[owner].balance && lots.length <= BOARD.length && (cash > 0 || ids.length > 0 || lots.length > 0),
        'Each side must supply assets or available credits.')
      for (const id of ids) {
        requireRule(Number.isInteger(id) && isAsset(BOARD[id]) && !seen.has(id) &&
          sharesOf(s,id,owner) === 100 && !s.tiles[id].mortgaged, 'Choose distinct active assets owned by each side.')
        seen.add(id)
      }
      for (const lot of lots) {
        requireRule(lot && typeof lot === 'object' && !Array.isArray(lot) && Object.keys(lot).length === 2 &&
          Object.hasOwn(lot,'id') && Object.hasOwn(lot,'shares') && Number.isInteger(lot.id) &&
          !seen.has(lot.id) && s.tiles[lot.id]?.shares && !s.tiles[lot.id].mortgaged &&
          Number.isInteger(lot.shares) && lot.shares > 0 && lot.shares <= sharesOf(s,lot.id,owner),
          'Select distinct listed shares held by each side.')
        seen.add(lot.id)
      }
    }
    requireRule(seen.size > 0 || giveCash !== takeCash, 'Trade has no effect.')
    return
  }
  if (action.type === 'resign') {
    requireRule(s.maxRounds === 0 && !['over','order'].includes(s.phase) && !s.players[s.actor].out &&
      Object.keys(action).length === 1, 'Resignation is unavailable.')
    return
  }
  const choices = legalActions(s)
  const standard = choices.find(a => a.type === action.type && a.id === action.id && a.to === action.to)
  requireRule(standard, 'Action is unavailable.')
  const keys = Object.keys(standard)
  if (action.type === 'roll') keys.push('dice')
  requireRule(keys.length === Object.keys(action).length &&
    keys.every(k => Object.prototype.hasOwnProperty.call(action, k)), 'Unexpected action fields.')
  if (action.type === 'roll') {
    const d = action.dice
    requireRule(Array.isArray(d) && d.length === 2 &&
      [d[0], d[1]].every(v => Number.isInteger(v) && v >= 1 && v <= 6), 'Expected two six-sided dice.')
  } else if (action.type === 'buyMarket') {
    const cost=marketCost(s,action.id,action.shares)
    requireRule(cost>0 && cost<=canSpend(s,s.actor),'Invalid market purchase or insufficient credits.')
  } else if (action.type === 'sellMarket') {
    requireRule(action.shares<=sharesOf(s,action.id,s.actor) && marketProceeds(s,action.id,action.shares)>0,
      'Invalid market sale or insufficient shares.')
  } else if (action.type === 'ipo') {
    const max=s.route ? sharesOf(s,action.id,s.actor) : 99
    requireRule(Number.isSafeInteger(action.shares) && action.shares >= 1 && action.shares <= max,
      s.route ? 'Offer only shares you hold at ICO.' : 'Offer 1 to 99 shares at IPO.')
    requireRule(Number.isSafeInteger(action.price) && action.price > 0 &&
      action.price <= s.players.length * STARTING_CREDITS, 'Choose a positive opening price within the game supply.')
  } else if (['offer','buyShares','sellShares'].includes(action.type)) {
    const buying = action.type === 'buyShares'
    const buyer = buying ? s.actor : action.to
    const seller = buying ? action.to : s.actor
    if (action.type !== 'offer') {
      requireRule(Number.isSafeInteger(action.shares) && action.shares >= 1 &&
        action.shares <= sharesOf(s,action.id,seller), 'The seller must hold those shares.')
    }
    requireRule(Number.isSafeInteger(action.price) && action.price > 0 &&
      action.price <= s.players[buyer].balance, 'Choose a price the buyer can afford.')
  } else if (action.type === 'bid') {
    requireRule(Number.isSafeInteger(action.amount) && action.amount >= standard.amount &&
      action.amount <= bidBudget(s, s.actor), 'Bid must meet the minimum and fit your balance.')
  }
}

// Archived games signed the exchange names in each log entry. Use the
// tile index when composing a message so player names remain untouched.
const oldExchanges = {5:['Coinbase','CB'],19:['OKX','OKX'],35:['Binance','BINANCE']}
export const LEGACY_BOARD = Object.freeze(HISTORICAL_BOARD.map(t => oldExchanges[t.id] ?
  Object.freeze({...t,name:oldExchanges[t.id][0],symbol:oldExchanges[t.id][1]}) : t))
const oldLogs = new WeakSet()
export const boardFor = s => s?.route ? CIRCUIT_BOARD : oldLogs.has(s) ? LEGACY_BOARD : s?.order ? BOARD : HISTORICAL_BOARD
const logName = (s,id) => boardFor(s)[id].name

function note(s, text) {
  s.log.push(text)
  if (s.log.length > 48) s.log.shift()
}

function deposit(s, seat, amount) {
  s.players[seat].balance -= amount
  s.bank += amount
}
function bonus(s, seat, requested) {
  const amount = Math.min(requested, availableBank(s))
  deposit(s, seat, -amount)
  return amount
}

function sell(s, id, silent = false) {
  const {owner} = s.tiles[id]
  const value = sellValue(s, id)
  const payouts=splitShares(s,id,value)
  payouts.forEach((amount,i) => deposit(s,i,-amount))
  returnToBank(s,id)
  if (!silent) note(s, s.players[owner].name + ' sold ' + logName(s,id) + ' for ' + payouts[owner] + '.')
}

function returnToBank(s,id) {
  const listed = s.tiles[id].shares
  s.tiles[id] = empty()
  if (listed && !s.route) s.tiles[id].shares = s.players.map(() => 0)
}

function mortgage(s,id) {
  const tile = s.tiles[id]
  const advance = mortgageValue(s,id)
  deposit(s,tile.owner,-advance)
  tile.mortgaged = true
  note(s,s.players[tile.owner].name + ' mortgaged ' + logName(s,id) + ' for ' + advance + '.')
}

// Sell the smallest wholly owned holding that covers the shortfall, or
// the largest available if none is sufficient. Other holders are protected.
function raiseCash(s, seat, due) {
  if (s.order) {
    while (s.players[seat].balance < due) {
      const id = findFunding(s,seat,due,(state,id)=>state.tiles[id].mortgaged ? 0 : mortgageValue(state,id))
      if (id < 0) break
      mortgage(s,id)
    }
  }
  while (s.players[seat].balance < due) {
    const id = findFunding(s,seat,due,sellValue)
    if (id < 0) break
    sell(s,id)
  }
}

function findFunding(s,seat,due,value) {
  const debt = due - s.players[seat].balance
  let best = -1, previous=0
  for (let id = 0; id < s.tiles.length; id++) {
    if (!soleHolder(s,id,seat)) continue
    const gross = value(s,id)
    const amount = value===sellValue && s.tiles[id].pool ? splitShares(s,id,gross)[seat] : gross
    if (previous < debt ? amount > previous : amount >= debt && amount < previous) {
      best=id
      previous=amount
    }
  }
  return best
}

// Net the visitor's own dividend before raising cash. This avoids forced
// sales to fund a payment that would immediately return to the same seat.
function collectRent(s,id) {
  const visitor = s.turn
  const gross = rent(s,id)
  const dividends = splitShares(s,id,gross)
  const net = gross - dividends[visitor]
  // A forced sale may close this very pool. Fix all dividend weights first.
  const weights=[...s.players.map((_,i)=>i===visitor ? 0 : sharesOf(s,id,i)),marketShares(s,id)]
  raiseCash(s,visitor,net)
  const bank = gross-dividends.reduce((a,b)=>a+b,0)
  dividends[visitor] = 0
  let paid = Math.min(net,s.players[visitor].balance)
  const amounts = paid === net ? [...dividends,bank] : proportional(weights,paid)
  let bankPaid=amounts.pop()
  if (bankPaid>canSpend(s,visitor)) {
    paid-=bankPaid-canSpend(s,visitor)
    bankPaid=canSpend(s,visitor)
  }
  s.bank+=bankPaid
  s.players[visitor].balance -= paid
  amounts.forEach((amount,i) => { s.players[i].balance += amount })
  if (s.maxRounds === 0 && paid < net) retire(s,visitor,'bankrupt')
  const recipients = amounts.map((v,i) => v ? s.players[i].name + ' +' + v : '').filter(Boolean)
  if (bankPaid) recipients.push('Bank +'+bankPaid)
  note(s, s.players[visitor].name + ' paid ' + paid + ' rent on ' + logName(s,id) +
    (recipients.length ? ' · ' + recipients.join(', ') : '') + '.')
}

function charge(s, seat, requested, recipient = -1) {
  raiseCash(s, seat, requested)
  if (s.maxRounds === 0 && s.players[seat].balance < requested) {
    const amount = s.players[seat].balance
    if (recipient !== -1) {
      s.players[seat].balance = 0
      s.players[recipient].balance += amount
    }
    retire(s,seat,'bankrupt')
    return amount
  }
  if (recipient === -1) {
    const amount = Math.min(requested, canSpend(s, seat))
    deposit(s, seat, amount)
    return amount
  }
  const amount = Math.min(requested, s.players[seat].balance)
  s.players[seat].balance -= amount
  s.players[recipient].balance += amount
  return amount
}

function acquire(s, id, owner, amount) {
  deposit(s, owner, amount)
  const shares = s.tiles[id].shares && s.players.map((_,i) => i===owner ? 100 : 0)
  s.tiles[id] = { ...empty(), owner, shares, basis: Math.min(amount, boardFor(s)[id].price) }
  issue(s,id,owner,amount)
  note(s, s.players[owner].name + (s.tiles[id].pool?' bought 80 shares of ':' bought ') + logName(s,id) + ' for ' + amount + '.')
  s.actor = s.turn
  s.phase = 'end'
}

function transfer(s,id,seller,buyer,shares=100) {
  const t=s.tiles[id]
  if (t.shares) {
    t.shares[seller] -= shares
    t.shares[buyer] += shares
    selectOperator(t)
  } else t.owner=buyer
}

// The RTC exchange and the ordinary turn-based offer use the same accounting.
// Quote validation is pure. Time and the local consent ledger belong only to
// live play, so historical signed games replay independently of the clock.
export function validateDeal(s, action, preview = false) {
  requireRule(action?.type === 'settleTrade','Expected an agreed trade.')
  validateAction(s,action,preview)
}

function exchangePackage(s,o) {
  const {from,to,give,take,giveCash,takeCash,giveShares=[],takeShares=[]} = o
  s.players[to].balance += giveCash - takeCash
  s.players[from].balance -= giveCash - takeCash
  for (const id of give) transfer(s,id,from,to)
  for (const id of take) transfer(s,id,to,from)
  for (const lot of giveShares) transfer(s,lot.id,from,to,lot.shares)
  for (const lot of takeShares) transfer(s,lot.id,to,from,lot.shares)
  note(s,s.players[to].name + ' accepted the trade with ' + s.players[from].name + '.')
}

function trade(s,id,seller,buyer,shares,price) {
  s.players[buyer].balance -= price
  s.players[seller].balance += price
  transfer(s,id,seller,buyer,shares)
  note(s,s.players[buyer].name + ' bought ' + (s.tiles[id].shares ? shares + '% of ' : '') +
    logName(s,id) + ' from ' + s.players[seller].name + ' for ' + price + '.')
}

function nextBidder(s) {
  const a = s.auction
  for (let offset = 1; a.bids < BID_LIMIT && offset <= s.players.length; offset++) {
    const seat = seatAtOffset(s,s.actor,offset)
    if (s.players[seat].out || seat === a.seller || seat === a.bidder || a.passed.includes(seat)) continue
    if (bidBudget(s, seat) < minBid(s)) {
      a.passed.push(seat)
      continue
    }
    s.actor = seat
    return
  }
  settleAuction(s)
}

function beginAuction(s) {
  if (!s.order) {
    nextBidder(s)
    return
  }
  s.auction.live = true
  s.actor = s.turn
  finishIfUncontested(s)
}

// Bank inventory can be discounted. An IPO reserve belongs to the issuer.
export function nextNoBidPrice(s) {
  const a=s.auction
  return s.fallingAsk && a?.live && a.kind==='asset' && a.bidder<0 && a.price>1
    ? Math.floor(a.price/2) : 0
}

function lowerAsk(s) {
  const price=nextNoBidPrice(s)
  if (!price) return false
  s.auction.price=price
  note(s,'No bids. '+logName(s,s.auction.id)+' now opens at '+price+'.')
  return true
}

function finishIfUncontested(s) {
  // Skip an asking price no active player can pay. Every *reachable*
  // price gets a full window. The loop strictly decreases until one.
  while (!s.players.some((_,seat)=>auctionCanBid(s,seat))) {
    if (!lowerAsk(s)) return settleAuction(s)
  }
}

function settleAuction(s) {
  const a = s.auction
  s.auction = null
  s.actor = s.turn
  s.phase = a.returnPhase
  if (a.kind === 'ipo' && s.players[a.seller].out) {
    note(s, logName(s,a.id) + (s.route?' ICO':' IPO') + ' closed after the issuer left.')
  } else if (a.bidder < 0) {
    note(s, logName(s,a.id) + ' received no bids.')
  } else if (a.kind === 'ipo') {
    if (!s.route) s.tiles[a.id].shares = s.players.map((_,i) => i===a.seller ? 100 : 0)
    trade(s,a.id,a.seller,a.bidder,a.shares,a.bid)
  } else acquire(s, a.id, a.bidder, a.bid)
}

function lock(player) {
  player.position = JAIL
  player.locked = true
}

function draw(s, previous) {
  const { players, turn, dice } = s
  const p = players[turn]
  const tile = boardFor(s)[p.position]
  // The historical nine-card decks keep their original deterministic draw.
  const index = (6 * previous[0] + previous[1] + 5 * (6 * dice[0] + dice[1]) +
    3 * s.round + 2 * turn + p.position - 1) % tile.cards.length
  const active = s.order?.filter(seat=>!players[seat].out)
  const adjusted = active ? adjustEventIndex(tile.cards,index,active.indexOf(turn),active.length,
    [s.round,...previous,...dice,p.position,turn,s.doubles]) : index
  const card = tile.cards[adjusted]
  const {title, effect, amount, rate} = card
  let text, requested = amount
  switch (effect) {
    case 'gain':
    case 'staking': {
      if (effect === 'staking') {
        const levels = s.tiles.reduce((sum,t) => sum + (t.owner === turn ? t.level : 0),0)
        requested += rate * levels
      }
      const paid = bonus(s,turn,requested)
      text = 'Collect ' + paid + ' credits.' + (paid < requested ? ' The bank could only cover ' + paid + ' of ' + requested + '.' : '')
      break
    }
    case 'crash':
    case 'loss': {
      if (effect === 'crash') requested += rate * activeCount(s,turn,undefined,'property')
      text = 'Lose ' + charge(s,turn,requested) + ' credits.'
      break
    }
    case 'block': {
      const bank = bonus(s,turn,amount)
      // The community shares any uncovered part evenly in turn order, one credit
      // per seat per pass. Never force a property sale to fund a mining bonus.
      let rest = amount - bank, last
      const paid = players.map(() => 0)
      do {
        last = rest
        for (let j = 1; j < players.length && rest; j++) {
          const i = seatAtOffset(s,turn,j)
          if (!players[i].balance || players[i].out) continue
          players[i].balance--
          p.balance++
          paid[i]++
          rest--
        }
      } while (rest && rest < last)
      const from = paid.map((v,i) => v ? players[i].name + ' −' + v : '').filter(Boolean)
      text = 'Collect ' + (amount-rest) + ' credits.' + (from.length ? ' Pool contributions · ' + from.join(', ') + '.' : '')
      break
    }
    case 'collect': {
      let total = 0
      players.forEach((_, i) => {
        if (i !== turn && !players[i].out) total += charge(s, i, amount, turn)
      })
      text = 'Collect ' + total + ' credits from the other players.'
      break
    }
    case 'give': {
      const each = Math.min(amount, Math.floor(p.balance / (players.filter(q=>!q.out).length - 1)))
      players.forEach((_, i) => {
        if (i !== turn && !players[i].out) charge(s, turn, each, i)
      })
      text = 'Give ' + each + ' credits to each other player.'
      break
    }
    case 'lock':
      lock(p)
      text = cardRule(card,{coldStorage:Boolean(s.order)})
      break
    case 'moon':
      p.position = BOARD.find(t => t.kind === 'bonus').id
      text = cardRule(card)
      break
    default: throw Error('Unknown event')
  }
  s.card = {space:tile.id,index:adjusted,title,text,rocket:effect==='moon'}
  note(s, p.name + ' drew ' + title + '. ' + text)
}

export function feeDue(s, id, seat = s.turn) {
  const t = boardFor(s)[id]
  if (t?.kind !== 'tax') return 0
  return t.fee ?? Math.min(t.cap, Math.ceil(s.players[seat].balance * t.percent / 100))
}

function roll(s, dice) {
  const player = s.players[s.turn], previous = s.dice
  const total = dice[0] + dice[1]
  s.dice = [...dice]
  s.card = null
  s.phase = 'end'
  if (player.locked) {
    player.locked = false
    if (total % 2) {
      if (s.order) s.doubles = 0
      note(s, player.name + ' rolled ' + total + '. Wait here this turn, then rejoin.')
      return
    }
    note(s, player.name + ' unlocked a validator.')
  }
  if (s.order && !s.ranked) {
    s.doubles = dice[0] === dice[1] ? s.doubles + 1 : 0
    if (s.doubles === 3) {
      lock(player)
      s.doubles = 0
      s.card = {space:JAIL,index:null,title:'Double Spend Attack',
        text:'Three doubles in a row. Move directly to Cold Storage.',rocket:false}
      note(s,player.name + ' rolled a third double and went directly to Cold Storage for a Double Spend Attack.')
      return
    }
  }
  const next = boardSlot(s, player.position) + total
  if (next >= BOARD.length) {
    note(s, player.name + ' mined a block and earned ' + bonus(s, s.turn, 45) + '.')
  }
  player.position = tileAtSlot(s, next % BOARD.length)
  const id = player.position, place = boardFor(s)[id], tile = s.tiles[id]
  note(s, player.name + ' rolled ' + total + ' and landed on ' + logName(s,id) + '.')
  switch (place.kind) {
    case 'property':
    case 'exchange':
    case 'pool':
      if (tile.owner < 0) s.phase = 'buy'
      else if (!tile.mortgaged && sharesOf(s,id,s.turn) < 100) collectRent(s,id)
      break
    case 'tax': {
      const paid = charge(s, s.turn, feeDue(s,id))
      note(s, player.name + ' paid ' + paid + ' credits to the bank for ' + place.name + '.')
      break
    }
    case 'event':
      draw(s, previous)
      break
    case 'lock':
      lock(player)
      note(s, player.name + ' moved to ' + logName(s,JAIL) + '.')
      break
    case 'bonus':
      note(s, player.name + ' rested on The Moon.')
      break
  }
  if (s.order && player.locked) s.doubles = 0
}

// Retired seats forfeit their assets and cash. Preserve the last circulating
// credit even if the remaining players have invested every credit or an
// outstanding high bid would otherwise consume the entire cash supply.
function retire(s, seat, reason) {
  const p = s.players[seat]
  p.out = reason
  if (s.route && s.auction?.bidder===seat) {
    // A retiring high bidder can no longer pay for the property.
    s.auction.bidder=-1
    s.auction.bid=0
  }
  for (let id = 0; id < s.tiles.length; id++) {
    const t = s.tiles[id]
    const circulating=100-marketShares(s,id)
    if (sharesOf(s,id,seat) === circulating) returnToBank(s,id)
    else if (t.shares?.[seat]) {
      t.shares[seat] = 0
      t.shares = proportional(t.shares,circulating)
      selectOperator(t)
    }
  }
  deposit(s, seat, p.balance)
  const live = s.players.findIndex(q => !q.out)
  const committed = s.auction?.kind === 'ipo' ? 0 : s.auction?.bid || 0
  if (s.players.length * STARTING_CREDITS - s.bank <= committed) deposit(s, live, -1)
  note(s, p.name + (reason === 'bankrupt' ? ' went bankrupt.' : ' resigned.'))
}

function resolveElimination(s) {
  const live = s.players.filter(p => !p.out)
  if (live.length === 1) {
    s.winner = s.actor = s.turn = s.players.indexOf(live[0])
    s.auction = s.offer = null
    delete s.tradeQueue
    for (let id = 0; id < s.tiles.length; id++) {
      if (s.tiles[id].owner !== -1) sell(s, id, true)
    }
    s.phase = 'over'
    note(s, live[0].name + ' is the last player standing and wins.')
    return
  }
  if (!s.players[s.actor].out) return
  if (s.phase === 'offer') {
    if (s.tradeQueue && !s.players[s.turn].out) return nextInvitation(s,s.offer.returnPhase)
    delete s.tradeQueue
    s.phase = s.offer.returnPhase
    s.offer = null
    s.actor = s.turn
    if (s.players[s.turn].out) endTurn(s)
  } else if (s.phase === 'auction') {
    if (s.auction.live) settleAuction(s)
    else nextBidder(s)
    if (s.phase !== 'auction' && s.players[s.turn].out) endTurn(s)
  } else endTurn(s)
}

function endTurn(s) {
  s.card = null
  s.managed = 0
  s.ipoUsed = false
  if (s.order && s.doubles > 0 && !s.players[s.turn].out && !s.players[s.turn].locked) {
    s.actor = s.turn
    s.phase = 'roll'
    note(s, s.players[s.turn].name + ' rolls again after doubles.')
    return
  }
  if (s.order) s.doubles = 0
  const previous = s.turn
  let offset = 1
  let next = seatAtOffset(s,previous,offset)
  while (s.players[next].out) next = seatAtOffset(s,previous,++offset)
  const wraps = s.order ? s.order.indexOf(next) <= s.order.indexOf(previous) : next <= previous
  const lastTurn = s.order ? wraps : previous === s.players.length - 1
  if (lastTurn && s.round === s.maxRounds) {
    for (let id = 0; id < s.tiles.length; id++) {
      if (s.tiles[id].owner !== -1) sell(s, id, true)
    }
    s.phase = 'over'
    const order = rankings(s)
    const leaders = order.filter(i => s.players[i].balance === s.players[order[0]].balance)
    s.winner = leaders.length === 1 ? leaders[0] : null
    note(s, 'All assets settled. ' + leaders.map(i => s.players[i].name).join(' and ') +
      (leaders.length === 1 ? ' won.' : ' tied for first.'))
    return
  }
  s.actor = s.turn = next
  s.phase = 'roll'
  if (wraps) {
    s.round++
    const GROUPS = setsFor(s)
    s.hotGroup = (s.round - 1) % GROUPS.length
    note(s, 'Round ' + s.round + '. ' + GROUPS[s.hotGroup].name + ' earns a rent boost.')
  }
}

/** Transition a JSON game state. Throws on an illegal or malformed action. */
export function applyAction(state, action, logBoard = BOARD) {
  validateAction(state, action)
  if (state.route !== undefined && state.route !== CIRCUIT)
    requireRule(Array.isArray(state.route) && state.route.length === CIRCUIT.length &&
      CIRCUIT.every((id,i) => state.route[i] === id), 'Unknown movement order.')
  const s = JSON.parse(JSON.stringify(state))
  if (s.route) s.route = CIRCUIT
  if (logBoard === LEGACY_BOARD) oldLogs.add(s)
  const tiles = boardFor(s)
  const { actor, players } = s
  const player = players[actor], id = action.id
  switch (action.type) {
    case 'resign':
      retire(s,actor,'resigned')
      break
    case 'roll':
      if (s.phase === 'order') openingRoll(s,action.dice)
      else roll(s, action.dice)
      break
    case 'bail':
      deposit(s, actor, BAIL)
      player.locked = false
      note(s, player.name + ' paid ' + BAIL + ' to unlock a validator.')
      break
    case 'buy':
      acquire(s, player.position, actor, tiles[player.position].price)
      break
    case 'ipo':
      s.managed++
      s.ipoUsed = true
      s.auction = { kind:'ipo', id, seller: actor, shares: action.shares, price: action.price,
        bids:0, bid:0, bidder:-1, passed:[], returnPhase:s.phase }
      s.phase = 'auction'
      note(s, player.name + (s.route?' opened an ICO for ':' opened an IPO for ') + action.shares + '% of ' + tiles[id].name + '.')
      beginAuction(s)
      break
    case 'auction':
      s.phase = 'auction'
      s.auction = { kind:'asset', id:player.position, seller:-1, price:tiles[player.position].price/2,
        bids:0, bid:0, bidder:-1, passed:[], returnPhase:'end' }
      note(s, player.name + ' opened an auction for ' + logName(s,player.position) + '.')
      beginAuction(s)
      break
    case 'raise':
      s.auction.bids++
      s.auction.bid = action.price
      s.auction.bidder = action.bidder
      note(s, players[action.bidder].name + ' bid ' + action.price + ' for ' + logName(s,s.auction.id) + '.')
      finishIfUncontested(s)
      break
    case 'closeAuction':
      if (lowerAsk(s)) finishIfUncontested(s)
      else settleAuction(s)
      break
    case 'bid':
      s.auction.bids++
      s.auction.bid = action.amount
      s.auction.bidder = actor
      note(s, player.name + ' bid ' + action.amount + ' for ' + logName(s,s.auction.id) + '.')
      nextBidder(s)
      break
    case 'pass':
      s.auction.passed.push(actor)
      note(s, player.name + ' passed.')
      nextBidder(s)
      break
    case 'sell':
      s.managed++
      sell(s, id)
      break
    case 'mortgage':
      s.managed++
      mortgage(s,id)
      break
    case 'redeem':
      s.managed++
      deposit(s,actor,redeemCost(s,id))
      s.tiles[id].mortgaged = false
      note(s,player.name + ' redeemed ' + logName(s,id) + ' for ' + redeemCost(s,id) + '.')
      break
    case 'buyMarket':
    case 'sellMarket':
      exchangeMarket(s,id,action.shares,action.type==='buyMarket',action.seat,action.at)
      break
    case 'stake': {
      const amount = stakeCost(s, id)
      s.managed++
      deposit(s, actor, amount)
      if (s.tiles[id].pool) s.tiles[id].pool+=4*(amount-stakeRefund(s,id))
      s.tiles[id].level++
      note(s, player.name + ' staked ' + amount + ' on ' + tiles[id].name +
        (s.tiles[id].level === 5 ? ' to form a Validator hub.' : ' for node ' + s.tiles[id].level + '.'))
      break
    }
    case 'unstake': {
      const amount = unstakeValue(s, id)
      s.managed++
      deposit(s, actor, -amount)
      s.tiles[id].level--
      note(s, player.name + ' unstaked from ' + tiles[id].name + ' and received ' + amount + '.')
      break
    }
    case 'openTrade':
      s.managed++
      s.tradeQueue = []
      for (let j=1; j<players.length; j++) {
        const seat = seatAtOffset(s,actor,j)
        if (!players[seat].out) s.tradeQueue.push(seat)
      }
      nextInvitation(s,s.phase)
      break
    case 'trade':
    case 'counter': {
      if (s.offer?.type !== 'request') s.managed++
      const {to, give, take, giveCash, takeCash} = action
      const returnPhase = s.offer?.returnPhase ?? s.phase
      s.offer = {from:actor, to, give:[...give], take:[...take], giveCash, takeCash, returnPhase}
      for (const key of ['giveShares','takeShares']) {
        s.offer[key] = (action[key] ?? []).map(({id,shares}) => ({id,shares}))
      }
      s.actor = to
      s.phase = 'offer'
      note(s, player.name + (action.type === 'counter' ? ' countered ' : ' proposed a trade to ') + players[to].name + '.')
      break
    }
    case 'offer':
    case 'sellShares':
    case 'buyShares':
      s.managed++
      s.offer = { ...action, from: actor, returnPhase: s.phase }
      s.actor = action.to
      s.phase = 'offer'
      note(s, player.name + (action.type === 'buyShares' ? ' requested ' : ' offered ') +
        (action.shares ? action.shares + '% of ' : '') + logName(s,id) + ' for ' + action.price + '.')
      break
    case 'settleTrade':
      // The consenting pair may both be off-turn. Do not spend another
      // player's management allowance, interrupt the phase, or switch seats.
      exchangePackage(s,action)
      break
    case 'accept':
    case 'decline': {
      const o = s.offer
      if (action.type === 'accept' && o.give) {
        exchangePackage(s,o)
      } else if (action.type === 'accept') {
        const buying = o.type === 'buyShares'
        trade(s,o.id,buying ? actor : o.from,buying ? o.from : actor,o.shares || 100,o.price)
      } else note(s, player.name + ' declined the offer.')
      if (s.tradeQueue && action.type === 'decline') {
        nextInvitation(s,o.returnPhase)
        break
      }
      delete s.tradeQueue
      s.offer = null
      s.phase = o.returnPhase
      s.actor = s.turn
      break
    }
    case 'end':
      endTurn(s)
      break
  }
  if (s.maxRounds === 0 && (action.type === 'resign' || action.type === 'roll' || s.players[s.actor].out))
    resolveElimination(s)
  recordPrices(state,action,s)
  rememberBotMove(state,action,s)
  return s
}

// Estimate near-term visits from the two-dice distribution, then use the
// long-run frequency of each space. The estimate concerns public positions
// only. Bot decisions do not consult keys, commitments or future outcomes.
function expectedVisits(s, id, seat=s.actor) {
  const n = s.players.length
  let visits = 0
  for (let i = 0; i < n; i++) {
    if (i === seat || s.players[i].out) continue
    const afterTurn = s.order ? s.order.indexOf(i) > s.order.indexOf(s.turn) : i > s.turn
    const turns = s.maxRounds === 0 ? 12 : s.maxRounds - s.round + Number(afterTurn)
    if (!turns) continue
    const target = (boardSlot(s,id) - boardSlot(s,s.players[i].position) + BOARD.length) % BOARD.length
    const p = Math.max(0, 6 - Math.abs(7 - target)) / 36
    visits += p + (turns - 1) / BOARD.length
  }
  return visits
}

// Expected income includes rent gains on related assets already in the portfolio.
function ownershipIncome(s, id) {
  const BOARD = boardFor(s)
  const after = { ...s, tiles: s.tiles.slice() }
  after.tiles[id] = { ...s.tiles[id], owner: s.actor }
  let income = 0
  for (const t of BOARD) {
    if (t.kind !== BOARD[id].kind || t.group !== BOARD[id].group || after.tiles[t.id].owner !== s.actor) continue
    // Value a future visitor's roll at its mean, independent of the previous roll.
    const gain = rent(after, t.id, 7) - (t.id === id ? 0 : rent(s, t.id, 7))
    const stake = t.id === id ? (t.kind==='property'?buildThreshold(s):100) : sharesOf(s,t.id,s.actor)
    income += expectedVisits(s, t.id) * gain * stake / 100
  }
  return income
}

/** Use the same valuation as regular bots, with an eligible bidder's public view. */
export function botAuctionBid(s,seat) {
  if (!auctionCanBid(s,seat)) return false
  const view = {...s,actor:seat,auction:{...s.auction,live:false}}
  const decision = botAction(view)
  return decision?.type === 'bid' && decision.amount >= auctionAsk(s)
}

// A separate off-turn policy for the live pool. Compare the actual rounded
// lot price with liquidation plus expected dividends. Preserve control of
// developed sets and hold enough cash for the next landing. Quotes carry no
// seat or time: the signing layer supplies those at the point of execution.
export function botMarketAction(s,seat,now=Date.now()) {
  if (!liveSeat(s,seat) || marketRemaining(s,seat,now)) return null
  const spare=s.maxRounds===0 ? 120 : Math.min(120,(s.maxRounds-s.round)*24)
  const funds=marketFunds(s,seat)
  const cashNeeded=funds<spare
  const optimism=[1.25,1.5,1.1,1.35][seat]
  let best=null, gain=0
  for (const first of marketActions(s,seat)) {
    const {type,id}=first, buy=type==='buyMarket'
    const keep=s.tiles[id].owner===seat ? buildThreshold(s) : 0
    const limit=buy ? 5 : Math.min(6,marketHoldings(s,seat,id)-keep)
    if (first.shares>limit || (buy && cashNeeded)) continue
    const future=expectedVisits(s,id,seat) * rent(s,id,7)
    const value=(sellValue(s,id)+optimism*future)/100
    for (let shares=first.shares;shares<=limit;shares++) {
      const quote=shares===first.shares ? first : marketQuote(s,seat,type,id,shares)
      if (!quote || (buy && quote.amount>funds-spare)) break
      let benefit=buy ? value*shares-quote.amount : quote.amount-value*shares
      // In a cash squeeze sell non-controlling lots, favoring a small lot
      // that closes the shortfall over one with more price impact.
      if (!buy && cashNeeded) benefit+=Math.min(spare-funds,quote.amount)
      if (benefit>gain) { best=quote; gain=benefit }
    }
  }
  return best
}

/** Browser-local strategy. The returned roll intent still needs authenticated dice. */
export function botAction(s) {
  const BOARD = boardFor(s)
  const actions = legalActions(s)
  const get = type => actions.find(a => a.type === type)
  const spare = s.maxRounds === 0 ? 120 : Math.min(120, (s.maxRounds - s.round) * 24)
  const cash = canSpend(s, s.actor)
  const budget = Math.max(0, cash - spare)
  // Different seats value future rent differently, without re-rolling or peeking.
  const optimism = [1.25, 1.5, 1.1, 1.35][s.actor]
  const valueOf = (id,units) => (sellValue(s,id) +
    optimism * expectedVisits(s,id) * rent(s,id,7)) * units / 100
  if (s.phase === 'over') return null
  if (s.phase === 'order') return get('roll')
  if (s.phase === 'offer') {
    if (s.offer.type === 'request') return get('counter') || get('decline')
    if (s.offer.give) {
      const seat = s.actor
      const after = applyAction(s,{type:'accept'})
      const worth = view => view.tiles.reduce((sum,t,id)=>{
        const held = sharesOf(view,id,seat)
        return held ? sum + held/100 * (sellValue(view,id) +
          optimism * expectedVisits(view,id,seat) * rent(view,id,7)) : sum
      },view.players[seat].balance)
      return get(worth(after)>worth(s) && after.players[seat].balance>=Math.min(cash,spare)
        ? 'accept' : 'decline')
    }
    const { id, price, type, shares } = s.offer
    if (type === 'buyShares') {
      const ask = cash < spare ? lotQuote(s,id,shares) : Math.ceil(valueOf(id,shares))
      return price >= ask && get('accept') ? get('accept') : get('decline')
    }
    const fair = type === 'sellShares' ? valueOf(id,shares) :
      sellValue(s, id) + optimism * ownershipIncome(s, id)
    return get('accept') && price <= fair && (price <= budget || price < sellValue(s, id) * (shares || 100) / 100)
      ? get('accept') : get('decline')
  }
  if (s.phase === 'auction') {
    if (s.auction.live) return actions.find(a=>a.type==='raise' && botAuctionBid(s,a.bidder)) || get('closeAuction')
    const { id, kind, shares } = s.auction
    if (kind === 'ipo') {
      const limit = Math.min(budget,Math.floor(valueOf(id,shares)))
      if (!get('bid') || limit < minBid(s)) return get('pass')
      const step = Math.ceil(limit/8)
      return {type:'bid',amount:Math.min(limit,Math.max(minBid(s),s.auction.bid+step))}
    }
    const price = BOARD[id].price
    const future = optimism * ownershipIncome(s, id)
    // Discounted auctions lower the resale reserve as well as the cost.
    const ceiling = Math.floor(Math.min(budget, future / 0.2, price * 0.8 + future, price * 1.3))
    const limit = get('bid')
    if (!limit || limit.amount > ceiling) return get('pass')
    const step = Math.max(10, Math.round(price / 40) * 5)
    return { type: 'bid', amount: Math.min(ceiling, Math.max(limit.amount, s.auction.bid + step)) }
  }
  if (s.phase === 'buy') {
    const id = s.players[s.actor].position, price = BOARD[id].price
    const future = optimism * ownershipIncome(s, id)
    const stake = BOARD[id].kind==='property' ? buildThreshold(s) : 100
    const net = future - (price - Math.floor(price * .8 * stake/100))
    if (get('buy') && price <= budget && net >= 0) return get('buy')
    // Only release an existing stake if it funds the purchase and the new
    // network is expected to earn more than the rent that would be lost.
    if (price > cash && net > 0) {
      let best = null, lost = net
      for (const a of actions) {
        if (a.type !== 'unstake' || cash + unstakeValue(s, a.id) < price + spare) continue
        const income = optimism * expectedVisits(s, a.id) * BOARD[a.id].rent *
          (s.tiles[a.id].level === 5 ? 1.75 : 0.75)
        if (income < lost) {
          best = a
          lost = income
        }
      }
      if (best) return best
    }
    return get('auction')
  }
  if (s.phase === 'roll') {
    if (get('bail') && budget >= 200 && (s.maxRounds === 0 || s.round + 1 < s.maxRounds)) return get('bail')
    return get('roll')
  }
  // One market decision per turn. Include the actual lot cost, not just
  // the spot price. Keep the 80 shares needed for a future upgrade.
  if (s.route && !s.marketClock && !s.managed) {
    let best, gain=0
    for (const a of actions) {
      const id=a.id
      if (a.type==='sellMarket' && cash<spare) {
        const keep=s.tiles[id].owner===s.actor ? 80 : 0
        const count=Math.min(6,sharesOf(s,id,s.actor)-keep)
        if (marketProceeds(s,id,count)>0) return {...a,shares:count}
      }
      if (a.type!=='buyMarket') continue
      for (let shares=1;shares<=Math.min(5,marketShares(s,id)-1);shares++) {
        const cost=marketCost(s,id,shares)
        if (cost>budget) break
        const profit=valueOf(id,shares)-cost
        if (profit>gain) { best={...a,shares}; gain=profit }
      }
    }
    if (best) return best
  }
  // One unsolicited proposal at most. Seek capital from a completed set,
  // then consider selling a minority lot or buying back control.
  const ipo = get('ipo')
  if (ipo && (s.route ? !s.managed && cash<spare && ipo.price>1 : cash < 300 || s.round + 2 < s.maxRounds)) return ipo
  if (s.managed === 0 && (s.maxRounds === 0 || s.round < s.maxRounds)) {
    if (cash < spare) {
      for (const a of actions) {
        if (a.type !== 'sellShares' || s.tiles[a.id].owner === s.actor) continue
        const price = Math.max(lotQuote(s,a.id,a.shares),Math.floor(valueOf(a.id,a.shares)*.88))
        if (price <= s.players[a.to].balance) return {...a,price}
      }
    } else if ((s.round+s.actor)%3 === 0) {
      for (const a of actions) {
        if (a.type !== 'buyShares' || s.tiles[a.id].owner !== s.actor) continue
        const price = Math.floor(valueOf(a.id,a.shares))
        if (price > 0 && price <= budget) return {...a,price}
      }
    }
  }
  // Upgrading benefits other investors as well as the operator.
  let best = get('end')
  let bestGain = 0
  for (const a of actions) {
    if (a.type === 'redeem' && redeemCost(s,a.id) <= budget) return a
    if (a.type !== 'stake' || stakeCost(s, a.id) > budget) continue
    const extra = s.tiles[a.id].level === 4 ? 1.75 : .75
    const revenue = optimism * expectedVisits(s,a.id) * BOARD[a.id].rent * extra
    const gain = revenue * sharesOf(s,a.id,s.actor)/100 + stakeRefund(s,a.id) - stakeCost(s,a.id)
    if (gain > bestGain) {
      best = a
      bestGain = gain
    }
  }
  return best
}

/**
 * Compact, derived operator views for a host UI or a proof inspector.
 * Bit i corresponds to BOARD[i]. Special spaces never contribute a bit.
 * Ordered tables also expose the encumbrance mask.
 * Each place contributes once. Addition avoids 32-bit truncation at spaces 31–39.
 * Keeping the masks derived prevents contradictory owner records.
 */
export function ownershipMasks(s) {
  const BOARD = boardFor(s)
  const seats = s.players.map(() => 0)
  let bank = 0
  let mortgaged = 0
  for (const place of BOARD) {
    if (!isAsset(place)) continue
    const bit = 2 ** place.id
    const t = s.tiles[place.id]
    if (t.owner < 0) bank += bit
    else seats[t.owner] += bit
    if (t.mortgaged) mortgaged += bit
  }
  return s.order ? {seats,bank,mortgaged} : {seats,bank}
}
