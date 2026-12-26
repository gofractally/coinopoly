// Coinopoly consensus rules. No wall clock, ambient random generator or I/O.
// An authenticated caller supplies the actor and the dice via the match protocol.
import * as relay from './relay.js'
export {listPrice,marketSpot,marketClaim,marketScores,settlementBalances,quoteOrder,validateOrder,marketBotOrder,bidLimit, audit as auditMarket,marketCash,marketShares,MARKET_BATCH_LIMIT} from './relay.js'
import { chance, community, cardRule, marketChance } from './events.js'
import { MARKETS } from './market.js'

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

// Every color group occupies three contiguous spaces. Index 39 is the largest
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

export const BOARD = Object.freeze([
  special('Block Reward', 'start', 'Mine a block and collect up to 45 credits each time you cross or land here.'),
  ...triplet(0),
  event('Chance', chance),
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
  event('Chance', chance),
  ...triplet(8)
].map((tile, id) => Object.freeze({ id, ...tile })))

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
export function createGame(names = ['You', 'Nova', 'Atlas'], maxRounds = 12, options = {}) {
  if (names && !Array.isArray(names) && typeof names==='object' && names.marketMode===true) {
    options=names
    names=options.names ?? ['You','Nova','Atlas']
    maxRounds=options.maxRounds ?? 12
  }
  if (options.marketMode===true) return relay.initialize(createGame(names,maxRounds))
  requireRule(Array.isArray(names) && names.length >= 2 && names.length <= 4 &&
    Array.from(names).every(validName), 'Use 2 to 4 player names of 1 to 32 characters.')
  requireRule(Number.isInteger(maxRounds) && maxRounds >= 1 && maxRounds <= 32,
    'Play between 1 and 32 rounds.')
  return {
    players: names.map(name => ({ name, balance: STARTING_CREDITS, position: 0, locked: false })),
    tiles: BOARD.map(empty),
    bank: 0, turn: 0, actor: 0, round: 1, maxRounds, hotGroup: 0, managed: 0, ipoUsed: false,
    phase: 'roll', dice: [0, 0],
    log: ['All validators start at Block Reward with 1,000 credits.'],
    card: null, auction: null, offer: null, winner: null
  }
}

// The practice preset pays the ordinary list and stake prices from seat
// zero's starting credits. No free funds or altered runtime rules.
export function createIpoGame(names, maxRounds, options = {}) {
  const s = createGame(names,maxRounds,options)
  if (s.marketMode) return relay.initialize(s,true)
  const set = BOARD.filter(place => place.group===0)
  for (const t of set) {
    deposit(s,0,t.price)
    s.tiles[t.id] = { ...empty(), owner:0, basis:t.price }
  }
  for (const t of set) {
    const cost = stakeCost(s,t.id)
    requireRule(cost > 0, 'The practice set must be complete before staking.')
    deposit(s,0,cost)
    s.tiles[t.id].level = 1
  }
  note(s,s.players[0].name + ' paid ' + s.bank + ' for BitShares, Hive and EOS with one node each. Choose a network to open an IPO.')
  return s
}

function activeCount(s, seat, group, kind) {
  return s.tiles.reduce((n, t, id) => n + Number(t.owner === seat &&
    (group === undefined || BOARD[id].group === group) &&
    (kind === undefined || BOARD[id].kind === kind)), 0)
}

// Rent previews include current epoch and ownership bonuses.
export function rent(s, id, total = s.dice[0] + s.dice[1] || 7) {
  const place = BOARD[id], tile = s.tiles[id]
  if (!isAsset(place)) return 0
  const count = tile.owner < 0 ? 1 : activeCount(s, tile.owner, place.group, place.kind)
  if (place.kind === 'exchange') return place.fees[count - 1]
  if (place.kind === 'pool') return place.fees[count - 1] * total
  // Additive boosts, evaluated in quarters to stay in integer credits.
  const quarters = 4 + 3 * tile.level + (tile.level === 5 ? 4 : 0) + (s.hotGroup === place.group ? 2 : 0) +
    (count === 3 ? 4 : count === 2 ? 1 : 0)
  return s.marketMode ? relay.marketRent(s,id,quarters) : place.rent * quarters / 4
}

// Stakes use game credits. Keep all principal out of the free bank pool
// until released. Each individual stake refunds four fifths of its cost.
function stakeUnit(id) {
  return BOARD[id]?.kind === 'property' ? BOARD[id].price / 2 : 0
}
function stakeRefund(id) {
  return Math.floor(8 * stakeUnit(id) / 10)
}
// Construction depends on outright ownership, even when the operator still
// collects a set bonus. Re-evaluate on every upgrade, including the hub.
export function ownedInSet(s, id, seat = s.actor) {
  const place = BOARD[id]
  if (place?.kind !== 'property') return []
  return BOARD.filter(t => t.group === place.group && s.tiles[t.id].owner === seat &&
    (s.marketMode ? sharesOf(s,t.id,seat)>80 : sharesOf(s,t.id,seat)===100))
}
export function stakeCost(s, id, seat = s.actor) {
  if (s.marketMode) return relay.stakePrice(s,id,seat)
  const t = s.tiles[id]
  return t && t.level < 5 && ownedInSet(s,id,seat).length === 3 ? stakeUnit(id) : 0
}
export function unstakeValue(s, id) {
  if (s.marketMode) return relay.stakeRefund(s,id,s.tiles[id]?.owner)
  const t = s.tiles[id]
  return t && t.level > 0 && sharesOf(s, id, t.owner) === 100 ? stakeRefund(id) : 0
}
export function totalStaked(s, id) {
  if (s.marketMode) return relay.staked(s,id)
  return (s.tiles[id]?.level || 0) * stakeUnit(id)
}
export function sellValue(s, id) {
  if (s.marketMode) return relay.liquidation(s,id)
  const t = s.tiles[id]
  if (!t || t.owner < 0) return 0
  return Math.floor(8 * t.basis / 10) + t.level * stakeRefund(id)
}

// A listed network always represents exactly 100 units of equity. While a
// listed network is with the bank, its zeroed seat vector keeps it listed.
export function sharesOf(s, id, seat) {
  if (s.marketMode && BOARD[id]?.kind==='property') return s.tiles[id].shares[seat] || 0
  const tile = s.tiles[id]
  if (!tile || tile.owner < 0 || !s.players[seat]) return 0
  return tile.shares ? tile.shares[seat] : tile.owner === seat ? 100 : 0
}

// The bank's unpurchased title, player holdings and relay inventory describe
// the same fixed supply. Pending offers reserve existing shares, never issue
// new ones. Standard games use an implicit 100 until a successful IPO.
export function assertShareSupply(s) {
  for (const {id,kind} of BOARD) {
    if (kind!=='property') continue
    const t=s.tiles[id]
    if (!s.marketMode && t.shares==null) continue
    requireRule(Array.isArray(t.shares) && t.shares.length===s.players.length,
      'Expected a share count for each player.')
    let total=0
    for (const count of t.shares) {
      requireRule(Number.isSafeInteger(count) && count>=0 && count<=100,
        'Holdings must be whole shares from 0 to 100.')
      total+=count
    }
    if (s.marketMode) {
      requireRule(typeof t.issued==='boolean' && Number.isSafeInteger(t.inventory) &&
        t.inventory>=(t.issued ? 1 : 2) && t.inventory<=(t.issued ? 99 : 20),
        'Invalid relay share inventory.')
      total+=t.inventory+(t.issued ? 0 : 80)
    } else if (t.owner===-1) total+=100
    requireRule(total===100,'Each network must have exactly 100 shares.')
    const issued=s.marketMode ? t.issued : t.owner!==-1
    requireRule(issued ? Number.isInteger(t.owner) && t.shares[t.owner]>0 : t.owner===-1,
      'Invalid network operator.')
  }
}

// A standard listed network can also transfer all 100 shares via a
// whole-title offer. Private titles and venues are outside the share market.
export function offerSeats(s, offer=s.offer) {
  if (!offer || BOARD[offer.id]?.kind!=='property' || !s.tiles[offer.id].shares) return []
  return [offer.from,offer.to].sort((a,b)=>a-b)
}

// Return the seats that actually traded equity in a validated transition.
// Cooldown clocks live in the session, never in the deterministic board.
export function tradedSeats(prev, action, next) {
  if (action.type==='deal') return offerSeats(prev,{...action.action,from:action.from})
  if (action.type==='accept') return offerSeats(prev)
  if (action.type==='sell' && prev.tiles[action.id].shares) return [prev.actor]
  const seats = prev.players.map((_,seat)=>seat)
  if (prev.marketMode && action.type==='market')
    return seats.filter(seat=>next.lastBatch[seat]?.filled)
  // A pass can award an IPO to a different seat, or leave it unsold.
  if (prev.auction?.kind!=='ipo' || next.auction ||
    !['bid','pass','award'].includes(action.type)) return []
  const id=prev.auction.id
  return seats.filter(seat=>sharesOf(prev,id,seat)!==sharesOf(next,id,seat))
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
  if (s.marketMode) {
    requireRule(Number.isSafeInteger(Math.round(amount*100)) && Math.round(amount*100)/100===amount && amount>=0,
      'Dividends require whole credit cents.')
    if (BOARD[id]?.kind==='property') return relay.rentSplit(s,id,amount)
    return s.players.map((_,seat)=>s.tiles[id].owner===seat ? amount : 0)
  }
  requireRule(Number.isSafeInteger(amount) && amount >= 0 && Number.isSafeInteger(amount * 100),
    'Dividends require whole game credits.')
  return proportional(s.players.map((_,seat) => sharesOf(s, id, seat)), amount)
}

export function canIPO(s, id, seat = s.actor) {
  if (s.marketMode) return relay.canOffer(s,id,seat)
  const place = BOARD[id]
  return place?.kind === 'property' && s.tiles[id].owner === seat && seat === s.actor &&
    !s.tiles[id].shares && !s.ipoUsed && s.managed < MANAGEMENT_LIMIT &&
    ['roll','buy','end'].includes(s.phase) && BOARD.every(t => t.group !== place.group ||
      (s.tiles[t.id].owner === seat && s.tiles[t.id].level >= 1))
}

// Negotiated purchases are explicit intents. Keep them out of the strategy's
// default move list so upgrading a client cannot change its choice indices.
export function canBuyAsset(s,id,to) {
  return Number.isInteger(id) && isAsset(BOARD[id]) &&
    Number.isInteger(to) && to>=0 && to<s.players.length && to!==s.actor &&
    s.actor===s.turn && ['roll','buy','end'].includes(s.phase) &&
    s.managed<MANAGEMENT_LIMIT && s.players[s.actor].balance>0 &&
    !(s.marketMode && BOARD[id].kind==='property') &&
    s.tiles[id].owner===to && sharesOf(s,id,to)===100
}

export function purchaseRequest(type) {
  return type==='buyShares' || type==='buyAsset'
}

export function availableBank(s) {
  if (s.marketMode) return relay.freeBank(s)
  return s.bank - s.tiles.reduce((sum, t, id) => {
    const pendingFee = totalStaked(s,id) - t.level * stakeRefund(id)
    return sum + sellValue(s, id) + pendingFee
  }, 0)
}
export function minBid(s) {
  if (s.marketMode) return relay.nextMinimum(s)
  if (!s.auction) return 0
  const a = s.auction
  return a.bidder < 0 ? a.price : a.bid + Math.max(5, Math.ceil(a.bid / 10))
}
export function rankings(s) {
  if (s.marketMode) { const scores=relay.marketScores(s); return s.players.map((_,i)=>i).sort((a,b)=>scores[b]-scores[a] || a-b) }
  return s.players.map((_, i) => i).sort((a, b) => s.players[b].balance - s.players[a].balance || a - b)
}

// Keep at least one credit in circulation, so even a mid-turn settlement
// always has a positive denominator when all players check out.
function canSpend(s, seat) {
  if (s.marketMode) return s.players[seat].balance
  return Math.min(s.players[seat].balance, STARTING_CREDITS * s.players.length - s.bank - 1)
}

function bidBudget(s, seat) {
  return s.auction.kind === 'ipo' ? s.players[seat].balance : canSpend(s, seat)
}

// Live auctions collect independent bids and settle one signed seat vector.
// The older sequential bid/pass path remains available for saved transcripts.
export function auctionLimit(s,seat) {
  if (s.phase!=='auction' || !s.auction || !Number.isInteger(seat) ||
    !s.players[seat] || seat===s.auction.seller) return 0
  return s.marketMode ? relay.bidLimit(s,seat) : bidBudget(s,seat)
}

export function auctionCost(s,amount) {
  return s.marketMode && s.auction?.kind==='ipo' ? relay.ipoCost(amount) : amount
}

export function auctionWinner(s,bids) {
  const n=s.players.length, a=s.auction
  requireRule(s.phase==='auction' && a && !a.bids && a.bidder===-1,
    'An open auction is required.')
  requireRule(Array.isArray(bids) && bids.length===n && Object.keys(bids).length===n,
    'Expected one bid or pass per seat.')
  // Start with the active turn, advancing one extra seat per round. A tied
  // amount never displaces the first clockwise seat at the winning price.
  let best=0, winner=-1
  for (let offset=0;offset<n;offset++) {
    const seat=(s.round-1+s.turn+offset)%n, amount=bids[seat]
    requireRule(Object.hasOwn(bids,seat) && typeof amount==='number' &&
      (s.marketMode ? Number.isSafeInteger(Math.round(amount*100)) &&
        Math.round(amount*100)/100===amount : Number.isSafeInteger(amount)),
      'Invalid auction bid precision.')
    if (amount===0) continue
    requireRule(seat!==a.seller,'The seller cannot bid.')
    requireRule(amount>=a.price && amount<=auctionLimit(s,seat),
      'Bid exceeds available cash or misses the minimum.')
    if (amount>best) { winner=seat; best=amount }
  }
  return winner
}

// Choose a single independent ceiling, never a reaction to a competing bid.
export function botAuctionBid(s,seat) {
  const limit=auctionLimit(s,seat)
  if (!limit || limit<s.auction.price) return 0
  const amount=s.marketMode ? relay.marketBotBid(s,seat) : standardBotBid({...s,actor:seat})
  return amount>=s.auction.price ? Math.min(amount,limit) : 0
}

function lotQuote(s, id, shares) {
  return Math.max(1, Math.ceil(sellValue(s, id) * shares / 100))
}

export function legalActions(s) {
  if (s.marketMode) return relay.marketActions(s)
  const { actor, phase } = s
  const player = s.players[actor]
  const out = []
  if (phase === 'over') return out
  if (phase === 'offer') {
    const buyer = purchaseRequest(s.offer.type) ? s.offer.from : actor
    if (s.offer.price <= s.players[buyer].balance) out.push({ type: 'accept' })
    out.push({ type: 'decline' })
    return out
  }
  if (phase === 'auction') {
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
      if (held === 100) out.push({ type: 'sell', id })
      const cost = stakeCost(s, id)
      if (cost && cost <= cash) out.push({ type: 'stake', id })
      if (unstakeValue(s, id)) out.push({ type: 'unstake', id })
      if (canIPO(s,id,actor)) out.push({type:'ipo',id,shares:25,price:lotQuote(s,id,25)})
    }
    if (!held && !tile.shares) return
    s.players.forEach((other, to) => {
      if (to === actor) return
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

function validateAction(s, action) {
  requireRule(action && typeof action === 'object' && !Array.isArray(action), 'Expected a game action.')
  if (action.type==='buyAsset') {
    requireRule(canBuyAsset(s,action.id,action.to),'Whole asset purchase is unavailable.')
    requireRule(Object.keys(action).length===4 &&
      ['type','id','to','price'].every(k=>Object.hasOwn(action,k)), 'Unexpected action fields.')
    requireRule(Number.isSafeInteger(action.price) && action.price>0 &&
      action.price<=s.players[s.actor].balance,'Choose a price the buyer can afford.')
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
  } else if (action.type === 'ipo') {
    requireRule(Number.isSafeInteger(action.shares) && action.shares >= 1 && action.shares < 100,
      'Offer 1 to 99 shares at IPO.')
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
export const LEGACY_BOARD = Object.freeze(BOARD.map(t => oldExchanges[t.id] ?
  Object.freeze({...t,name:oldExchanges[t.id][0],symbol:oldExchanges[t.id][1]}) : t))
const oldLogs = new WeakSet()
const logName = (s,id) => (oldLogs.has(s) ? LEGACY_BOARD : BOARD)[id].name

function note(s, text) {
  s.log.push(text)
  if (s.log.length > 48) s.log.shift()
}

function deposit(s, seat, amount) {
  if (s.marketMode) {
    s.players[seat].balance=Math.round((s.players[seat].balance-amount)*100)/100
    s.bank=Math.round((s.bank+amount)*100)/100
    return
  }
  s.players[seat].balance -= amount
  s.bank += amount
}
function bonus(s, seat, requested) {
  const amount = Math.min(requested, availableBank(s))
  deposit(s, seat, -amount)
  return amount
}

function sell(s, id, silent = false) {
  const {owner, shares} = s.tiles[id]
  const value = sellValue(s, id)
  splitShares(s,id,value).forEach((amount,i) => deposit(s,i,-amount))
  s.tiles[id] = empty()
  if (shares) s.tiles[id].shares = s.players.map(() => 0)
  if (!silent) note(s, s.players[owner].name + ' sold ' + logName(s,id) + ' for ' + value + '.')
}

// Sell the smallest wholly owned holding that covers the shortfall, or
// the largest available if none is sufficient. Other holders are protected.
function raiseCash(s, seat, due) {
  while (s.players[seat].balance < due) {
    const debt = due - s.players[seat].balance
    let best = -1
    for (let id = 0; id < s.tiles.length; id++) {
      if (sharesOf(s,id,seat) !== 100) continue
      const amount = sellValue(s,id)
      const previous = best === -1 ? 0 : sellValue(s,best)
      if (previous < debt ? amount > previous : amount >= debt && amount < previous) best = id
    }
    if (best < 0) break
    sell(s, best)
  }
}

// Net the visitor's own dividend before raising cash. This avoids forced
// sales to fund a payment that would immediately return to the same seat.
function collectRent(s,id) {
  if (s.marketMode) {
    const fundBill=due=>{
      raiseCash(s,s.turn,due)
      relay.coverRent(s,s.turn,due)
    }
    if (BOARD[id].kind==='property') return relay.payRent(s,id,fundBill)
    const due=rent(s,id)
    fundBill(due)
    const amount=charge(s,s.turn,due,s.tiles[id].owner)
    note(s,s.players[s.turn].name+' paid '+amount+' on '+BOARD[id].name+'.')
    return
  }
  const visitor = s.turn
  const gross = rent(s,id)
  const dividends = splitShares(s,id,gross)
  const net = gross - dividends[visitor]
  raiseCash(s,visitor,net)
  const paid = Math.min(net,s.players[visitor].balance)
  dividends[visitor] = 0
  const amounts = paid === net ? dividends : proportional(
    s.players.map((_,i) => i===visitor ? 0 : sharesOf(s,id,i)),paid)
  s.players[visitor].balance -= paid
  amounts.forEach((amount,i) => { s.players[i].balance += amount })
  const recipients = amounts.map((v,i) => v ? s.players[i].name + ' +' + v : '').filter(Boolean)
  note(s, s.players[visitor].name + ' paid ' + paid + ' rent on ' + logName(s,id) +
    (recipients.length ? ' · ' + recipients.join(', ') : '') + '.')
}

function charge(s, seat, requested, recipient = -1) {
  raiseCash(s, seat, requested)
  if (recipient === -1) {
    const amount = Math.min(requested, canSpend(s, seat))
    deposit(s, seat, amount)
    return amount
  }
  const amount = Math.min(requested, s.players[seat].balance)
  s.players[seat].balance -= amount
  s.players[recipient].balance += amount
  if (s.marketMode) for (const i of [seat,recipient]) s.players[i].balance=Math.round(s.players[i].balance*100)/100
  return amount
}

function acquire(s, id, owner, amount) {
  deposit(s, owner, amount)
  const shares = s.tiles[id].shares && s.players.map((_,i) => i===owner ? 100 : 0)
  s.tiles[id] = { ...empty(), owner, shares, basis: Math.min(amount, BOARD[id].price) }
  note(s, s.players[owner].name + ' bought ' + logName(s,id) + ' for ' + amount + '.')
  s.actor = s.turn
  s.phase = 'end'
}

function trade(s,id,seller,buyer,shares,price) {
  const t=s.tiles[id]
  requireRule(Number.isSafeInteger(shares) && shares>=1 && shares<=100 &&
    sharesOf(s,id,seller)>=shares && sharesOf(s,id,buyer)+shares<=100,
    'The seller must hold those whole shares.')
  s.players[buyer].balance -= price
  s.players[seller].balance += price
  if (t.shares) {
    t.shares[seller] -= shares
    t.shares[buyer] += shares
    if (!t.shares[t.owner]) t.owner=t.shares.indexOf(Math.max(...t.shares))
  } else t.owner=buyer
  note(s,s.players[buyer].name + ' bought ' + (t.shares ? shares + '% of ' : '') +
    logName(s,id) + ' from ' + s.players[seller].name + ' for ' + price + '.')
}

// An accepted chat proposal is a single transfer. No temporary turn, offer
// or auction state is created, so an unrelated pending decision stays open.
export function validateDeal(state,from,action,logBoard=BOARD) {
  assertShareSupply(state)
  requireRule(['roll','buy','end','auction','offer'].includes(state.phase),'The game has ended.')
  requireRule(action && typeof action==='object' && !Array.isArray(action),'Invalid agreement.')
  const {type,id,to,shares,price}=action
  const partial=type==='buyShares' || type==='sellShares'
  requireRule(partial || type==='offer' || type==='buyAsset','Expected a trade agreement.')
  const fields=['type','id','to','price']
  if (partial) fields.push('shares')
  requireRule(fields.length===Object.keys(action).length && fields.every(k=>Object.hasOwn(action,k)),
    'Unexpected agreement fields.')
  requireRule([from,to].every(i=>Number.isInteger(i) && i>=0 && i<state.players.length) && from!==to,
    'Choose two different players.')
  requireRule(Number.isInteger(id) && isAsset(BOARD[id]),'Choose a tradable asset.')
  requireRule(state.offer?.id!==id && state.auction?.id!==id,
    'That asset is reserved for an offer or auction.')
  const buyer=purchaseRequest(type) ? from : to, seller=purchaseRequest(type) ? to : from
  const tile=state.tiles[id]
  if (partial) {
    requireRule(tile.shares && BOARD[id].kind==='property' && Number.isInteger(shares) &&
      shares>0 && shares<=tile.shares[seller],'The seller must hold those shares.')
  } else {
    requireRule(!(state.marketMode && BOARD[id].kind==='property') &&
      tile.owner===seller && sharesOf(state,id,seller)===100,
      'The seller must own the whole title.')
  }
  const s=structuredClone(state)
  if (state.marketMode) return relay.deal(s,id,seller,buyer,shares,price)
  let available=state.players[buyer].balance
  const pending=state.offer
  if (pending && buyer===(purchaseRequest(pending.type) ? pending.from : pending.to))
    available-=pending.price
  if (state.auction?.bidder===buyer) available-=state.auction.bid
  requireRule(Number.isSafeInteger(price) && price>0 && price<=available,
    'Choose a price within the buyer’s available cash.')
  if (logBoard===LEGACY_BOARD) oldLogs.add(s)
  trade(s,id,seller,buyer,partial ? shares : 100,price)
  assertShareSupply(s)
  return s
}

function nextBidder(s) {
  const a = s.auction
  for (let offset = 1; a.bids < BID_LIMIT && offset <= s.players.length; offset++) {
    const seat = (s.actor + offset) % s.players.length
    if (seat === a.seller || seat === a.bidder || a.passed.includes(seat)) continue
    if (bidBudget(s, seat) < minBid(s)) {
      a.passed.push(seat)
      continue
    }
    s.actor = seat
    return
  }
  closeAuction(s)
}

function closeAuction(s) {
  const a=s.auction
  s.auction = null
  s.actor = s.turn
  s.phase = a.returnPhase
  if (a.bidder < 0) {
    note(s, logName(s,a.id) + ' received no bids.')
  } else if (a.kind === 'ipo') {
    s.tiles[a.id].shares = s.players.map((_,i) => i===a.seller ? 100 : 0)
    trade(s,a.id,a.seller,a.bidder,a.shares,a.bid)
  } else acquire(s, a.id, a.bidder, a.bid)
}

function lock(player) {
  player.position = JAIL
  player.locked = true
}

function draw(s, previous, action) {
  const { players, turn, dice } = s
  const p = players[turn]
  const tile = BOARD[p.position]
  // The 36 ordered previous rolls divide evenly across each nine-card deck.
  const marketDraw=s.marketMode && tile.cards===chance
  const index = marketDraw ? action.marketCard : (6 * previous[0] + previous[1] + 5 * (6 * dice[0] + dice[1]) +
    3 * s.round + 2 * turn + p.position - 1) % tile.cards.length
  const card = (marketDraw ? marketChance : tile.cards)[index]
  const {title, effect, amount, rate} = card
  let text, requested = amount
  switch (effect) {
    case 'bull':
    case 'bear': {
      const face=action.marketDie
      const percent=relay.moveMarket(s,effect==='bull'?1:-1,face)
      text='Market die '+face+' · '+(percent>0?'+':'')+percent+'% on all 27 networks.'
      s.card={space:tile.id,index,title,text,rocket:false,face,percent}
      note(s,p.name+' drew '+title+'. '+text)
      return
    }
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
      if (s.marketMode) {
        let rest=Math.round((amount-bank)*100)
        while(rest>0) {
          const before=rest
          for(let j=1;j<players.length && rest;j++) {
            const i=(turn+j)%players.length, n=Math.min(100,rest,Math.round(players[i].balance*100))
            players[i].balance=(Math.round(players[i].balance*100)-n)/100
            p.balance=(Math.round(p.balance*100)+n)/100
            rest-=n
          }
          if(rest===before) break
        }
        text='Collect '+((amount*100-rest)/100)+' credits.'
        break
      }
      let rest = amount - bank, last
      const paid = players.map(() => 0)
      do {
        last = rest
        for (let j = 1; j < players.length && rest; j++) {
          const i = (turn + j) % players.length
          if (!players[i].balance) continue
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
        if (i !== turn) total += charge(s, i, amount, turn)
      })
      text = 'Collect ' + total + ' credits from the other players.'
      break
    }
    case 'give': {
      const each = Math.min(amount, Math.floor(p.balance / (players.length - 1)))
      players.forEach((_, i) => {
        if (i !== turn) charge(s, turn, each, i)
      })
      text = 'Give ' + each + ' credits to each other player.'
      break
    }
    case 'lock':
      lock(p)
      text = cardRule(card)
      break
    case 'moon':
      p.position = BOARD.find(t => t.kind === 'bonus').id
      text = cardRule(card)
      break
    default: throw Error('Unknown event')
  }
  s.card = {space:tile.id,index,title,text,rocket:effect==='moon'}
  note(s, p.name + ' drew ' + title + '. ' + text)
}

function roll(s, dice, action) {
  const player = s.players[s.turn], previous = s.dice
  const total = dice[0] + dice[1]
  s.dice = [...dice]
  s.card = null
  s.phase = 'end'
  if (player.locked) {
    player.locked = false
    if (total % 2) {
      note(s, player.name + ' rolled ' + total + '. Wait here this turn, then rejoin.')
      return
    }
    note(s, player.name + ' unlocked a validator.')
  }
  const next = player.position + total
  if (next >= BOARD.length) {
    note(s, player.name + ' mined a block and earned ' + bonus(s, s.turn, 45) + '.')
  }
  player.position = next % BOARD.length
  const id = player.position, place = BOARD[id], tile = s.tiles[id]
  note(s, player.name + ' rolled ' + total + ' and landed on ' + logName(s,id) + '.')
  switch (place.kind) {
    case 'property':
    case 'exchange':
    case 'pool':
      if (tile.owner < 0) s.phase = 'buy'
      else if (sharesOf(s,id,s.turn) < 100) collectRent(s,id)
      break
    case 'event':
      draw(s, previous, action)
      break
    case 'lock':
      lock(player)
      note(s, player.name + ' moved to Validator Jail.')
      break
    case 'bonus':
      note(s, player.name + ' rested on The Moon.')
      break
  }
}

function endTurn(s) {
  s.card = null
  s.managed = 0
  s.ipoUsed = false
  if (s.turn === s.players.length - 1 && s.round === s.maxRounds) {
    if (s.marketMode) relay.closeMarket(s)
    else for (let id = 0; id < s.tiles.length; id++) {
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
  s.turn = (s.turn + 1) % s.players.length
  s.actor = s.turn
  s.phase = 'roll'
  if (s.turn === 0) {
    s.round++
    s.hotGroup = (s.round - 1) % GROUPS.length
    note(s, 'Round ' + s.round + '. ' + GROUPS[s.hotGroup].name + ' earns a rent boost.')
  }
}

/** Transition a JSON game state. Throws on an illegal or malformed action. */
export function applyAction(state, action, logBoard = BOARD) {
  if (action?.type==='deal') {
    requireRule(!Array.isArray(action) && Object.keys(action).length===3 &&
      ['type','from','action'].every(k=>Object.hasOwn(action,k)),'Unexpected agreement fields.')
    return validateDeal(state,action.from,action.action,logBoard)
  }
  assertShareSupply(state)
  if (action?.type==='award') {
    requireRule(!Array.isArray(action) && Object.hasOwn(action,'type') && Object.hasOwn(action,'bids') &&
      Object.keys(action).length===2,'Unexpected auction award fields.')
    const winner=auctionWinner(state,action.bids)
    const s=JSON.parse(JSON.stringify(state))
    s.auction.bidder=winner
    s.auction.bid=winner<0 ? 0 : action.bids[winner]
    if (state.marketMode) {
      relay.closeAuction(s)
      return relay.audit(s)
    }
    if (logBoard===LEGACY_BOARD) oldLogs.add(s)
    closeAuction(s)
    assertShareSupply(s)
    return s
  }
  if (state.marketMode) return relay.marketApply(state,action,{roll,endTurn,sell})
  validateAction(state, action)
  const s = JSON.parse(JSON.stringify(state))
  if (logBoard === LEGACY_BOARD) oldLogs.add(s)
  const { actor, players } = s
  const player = players[actor], id = action.id
  switch (action.type) {
    case 'roll':
      roll(s, action.dice)
      break
    case 'bail':
      deposit(s, actor, BAIL)
      player.locked = false
      note(s, player.name + ' paid ' + BAIL + ' to unlock a validator.')
      break
    case 'buy':
      acquire(s, player.position, actor, BOARD[player.position].price)
      break
    case 'ipo':
      s.managed++
      s.ipoUsed = true
      s.auction = { kind:'ipo', id, seller: actor, shares: action.shares, price: action.price,
        bids:0, bid:0, bidder:-1, passed:[], returnPhase:s.phase }
      s.phase = 'auction'
      note(s, player.name + ' opened an IPO for ' + action.shares + '% of ' + BOARD[id].name + '.')
      nextBidder(s)
      break
    case 'auction':
      s.phase = 'auction'
      s.auction = { kind:'asset', id:player.position, seller:-1, price:BOARD[player.position].price/2,
        bids:0, bid:0, bidder:-1, passed:[], returnPhase:'end' }
      note(s, player.name + ' opened an auction for ' + logName(s,player.position) + '.')
      nextBidder(s)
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
    case 'stake': {
      const amount = stakeCost(s, id)
      s.managed++
      deposit(s, actor, amount)
      s.tiles[id].level++
      note(s, player.name + ' staked ' + amount + ' on ' + BOARD[id].name +
        (s.tiles[id].level === 5 ? ' to form a Validator hub.' : ' for node ' + s.tiles[id].level + '.'))
      break
    }
    case 'unstake': {
      const amount = unstakeValue(s, id)
      s.managed++
      deposit(s, actor, -amount)
      s.tiles[id].level--
      note(s, player.name + ' unstaked from ' + BOARD[id].name + ' and received ' + amount + '.')
      break
    }
    case 'buyAsset':
    case 'offer':
    case 'sellShares':
    case 'buyShares':
      s.managed++
      s.offer = { ...action, from: actor, returnPhase: s.phase }
      s.actor = action.to
      s.phase = 'offer'
      note(s, player.name + (purchaseRequest(action.type) ? ' requested ' : ' offered ') +
        (action.shares ? action.shares + '% of ' : '') + logName(s,id) + ' for ' + action.price + '.')
      break
    case 'accept':
    case 'decline': {
      const o = s.offer
      if (action.type === 'accept') {
        const buying = purchaseRequest(o.type)
        trade(s,o.id,buying ? actor : o.from,buying ? o.from : actor,o.shares || 100,o.price)
      } else note(s, player.name + ' declined the offer.')
      s.offer = null
      s.phase = o.returnPhase
      s.actor = s.turn
      break
    }
    case 'end':
      endTurn(s)
      break
  }
  assertShareSupply(s)
  return s
}

// Estimate near-term visits from the two-dice distribution, then use the
// long-run frequency of each space. The estimate concerns public positions
// only. Bot decisions do not consult keys, commitments or future outcomes.
function expectedVisits(s, id) {
  const n = s.players.length
  let visits = 0
  for (let i = 0; i < n; i++) {
    if (i === s.actor) continue
    const turns = s.maxRounds - s.round + Number(i > s.turn)
    if (!turns) continue
    const target = (id - s.players[i].position + BOARD.length) % BOARD.length
    const p = Math.max(0, 6 - Math.abs(7 - target)) / 36
    visits += p + (turns - 1) / BOARD.length
  }
  return visits
}

// Expected income includes rent gains on related assets already in the portfolio.
function ownershipIncome(s, id) {
  const after = { ...s, tiles: s.tiles.slice() }
  after.tiles[id] = { ...s.tiles[id], owner: s.actor }
  let income = 0
  for (const t of BOARD) {
    if (t.kind !== BOARD[id].kind || t.group !== BOARD[id].group || after.tiles[t.id].owner !== s.actor) continue
    // Value a future visitor's roll at its mean, independent of the previous roll.
    const gain = rent(after, t.id, 7) - (t.id === id ? 0 : rent(s, t.id, 7))
    const stake = t.id === id ? 100 : sharesOf(s,t.id,s.actor)
    income += expectedVisits(s, t.id) * gain * stake / 100
  }
  return income
}

function standardBotBid(s) {
  const {id,kind,shares}=s.auction
  const optimism=[1.25,1.5,1.1,1.35][s.actor]
  const budget=Math.max(0,canSpend(s,s.actor)-Math.min(120,(s.maxRounds-s.round)*24))
  if (kind==='ipo') {
    const value=sellValue(s,id)+optimism*expectedVisits(s,id)*rent(s,id,7)
    return Math.min(budget,Math.floor(value*shares/100))
  }
  const price=BOARD[id].price
  const future=optimism*ownershipIncome(s,id)
  return Math.floor(Math.min(budget,future/0.2,price*0.8+future,price*1.3))
}

/** Browser-local strategy. The returned roll intent still needs authenticated dice. */
export function botAction(s) {
  if (s.marketMode) return relay.marketBotAction(s)
  const actions = legalActions(s)
  const get = type => actions.find(a => a.type === type)
  const spare = Math.min(120, (s.maxRounds - s.round) * 24)
  const cash = canSpend(s, s.actor)
  const budget = Math.max(0, cash - spare)
  // Different seats value future rent differently, without re-rolling or peeking.
  const optimism = [1.25, 1.5, 1.1, 1.35][s.actor]
  const valueOf = (id,units) => (sellValue(s,id) +
    optimism * expectedVisits(s,id) * rent(s,id,7)) * units / 100
  if (s.phase === 'over') return null
  if (s.phase === 'offer') {
    const { id, price, type, shares } = s.offer
    if (purchaseRequest(type)) {
      const ask = cash < spare ? lotQuote(s,id,shares || 100) : Math.ceil(valueOf(id,shares || 100))
      return price >= ask && get('accept') ? get('accept') : get('decline')
    }
    const fair = type === 'sellShares' ? valueOf(id,shares) :
      sellValue(s, id) + optimism * ownershipIncome(s, id)
    return get('accept') && price <= fair && (price <= budget || price < sellValue(s, id) * (shares || 100) / 100)
      ? get('accept') : get('decline')
  }
  if (s.phase === 'auction') {
    const { id, kind } = s.auction
    const ceiling=standardBotBid(s)
    if (kind === 'ipo') {
      const limit = ceiling
      if (!get('bid') || limit < minBid(s)) return get('pass')
      const step = Math.ceil(limit/8)
      return {type:'bid',amount:Math.min(limit,Math.max(minBid(s),s.auction.bid+step))}
    }
    const price = BOARD[id].price
    const limit = get('bid')
    if (!limit || limit.amount > ceiling) return get('pass')
    const step = Math.max(10, Math.round(price / 40) * 5)
    return { type: 'bid', amount: Math.min(ceiling, Math.max(limit.amount, s.auction.bid + step)) }
  }
  if (s.phase === 'buy') {
    const id = s.players[s.actor].position, price = BOARD[id].price
    const future = optimism * ownershipIncome(s, id)
    const net = future - (price - Math.floor(price * 0.8))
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
    if (get('bail') && budget >= 200 && s.round + 1 < s.maxRounds) return get('bail')
    return get('roll')
  }
  // One unsolicited proposal at most. Seek capital from a completed set,
  // then consider selling a minority lot or buying back control.
  const ipo = get('ipo')
  if (ipo && (cash < 300 || s.round + 2 < s.maxRounds)) return ipo
  if (s.managed === 0 && s.round < s.maxRounds) {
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
  // Only a seat that owns the entire set can invest in a new node or hub.
  let best = get('end')
  let bestGain = 0
  for (const a of actions) {
    if (a.type !== 'stake' || stakeCost(s, a.id) > budget) continue
    const extra = s.tiles[a.id].level === 4 ? 1.75 : .75
    const revenue = optimism * expectedVisits(s,a.id) * BOARD[a.id].rent * extra
    const gain = revenue + stakeRefund(a.id) - stakeCost(s,a.id)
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
 * Each place contributes once. Addition avoids 32-bit truncation at spaces 31–39.
 * Keeping the masks derived prevents contradictory owner records.
 */
export function ownershipMasks(s) {
  const seats = s.players.map(() => 0)
  let bank = 0
  for (const place of BOARD) {
    if (!isAsset(place)) continue
    const bit = 2 ** place.id
    const t = s.tiles[place.id]
    if (t.owner < 0) bank += bit
    else seats[t.owner] += bit
  }
  return { seats, bank }
}
