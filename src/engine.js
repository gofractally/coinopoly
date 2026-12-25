// Cryptopoly consensus rules. No wall clock, ambient random generator or I/O.
// An authenticated caller supplies the actor and the dice via the match protocol.
import { MARKETS } from './market.js'
import { startBotHistory, rememberBotMove } from './bot-history.js'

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
// network in the fixed market snapshot, one step before Genesis.
const triplet = group => MARKETS.slice(group * 3, group * 3 + 3).map(market => ({
  ...market, group, kind: 'property',
  description: GROUPS[group].name + ' group. Own other networks of this color to boost rent.'
}))
const special = (name, kind, description) => ({ name, kind, symbol: '', description })
const signal = () => special('Signal', 'event', 'Reveal a network event from this roll and the previous roll.')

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
  special('Genesis', 'start', 'Collect up to 45 credits each time you cross or land here.'),
  ...triplet(0),
  signal(),
  exchange('Coinbase', 'CB'),
  pool('Foundry USA', 'FOUNDRY'),
  ...triplet(1),
  special('Validator Jail', 'jail', 'Safe to visit. A locked validator can pay 25 before rolling or roll an even total to move. An odd total costs one turn.'),
  ...triplet(2),
  signal(),
  exchange('Kraken', 'KRAKEN'),
  ...triplet(3),
  special('Epoch bonus', 'bonus', 'Earn up to 40 credits plus 12 per active asset.'),
  exchange('OKX', 'OKX'),
  ...triplet(4),
  ...triplet(5),
  ...triplet(6),
  special('Slashed', 'lock', 'Your validator is locked. Move straight to Validator Jail.'),
  ...triplet(7),
  pool('AntPool', 'ANTPOOL'),
  exchange('Binance', 'BINANCE'),
  signal(),
  ...triplet(8)
].map((tile, id) => Object.freeze({ id, ...tile })))

const STARTING_CREDITS = 1000
const JAIL = BOARD.findIndex(t => t.kind === 'jail')
const BAIL = 25
const MANAGEMENT_LIMIT = 8
const empty = () => ({ owner: -1, level: 0, mortgaged: false, basis: 0 })
function requireRule(condition, why) {
  if (!condition) throw new Error(why)
}
function validName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 32 &&
    name.trim() === name && !/[\x00-\x1f\x7f\ud800-\udfff]/u.test(name)
}
export function createGame(names = ['You', 'Nova', 'Atlas'], maxRounds = 12, { history = true, openingRoll = false } = {}) {
  requireRule(Array.isArray(names) && names.length >= 2 && names.length <= 4 &&
    Array.from(names).every(validName), 'Use 2 to 4 player names of 1 to 32 characters.')
  requireRule(Number.isInteger(maxRounds) && maxRounds >= 0 && maxRounds <= 32,
    'Choose elimination or 1 to 32 rounds.')
  const state = {
    players: names.map(name => ({ name, balance: STARTING_CREDITS, position: 0, locked: false })),
    tiles: BOARD.map(empty),
    bank: 0, turn: 0, actor: 0, round: 1, maxRounds, hotGroup: 0, managed: 0,
    phase: 'roll', dice: [0, 0],
    log: ['All validators start at Genesis with 1,000 credits.'],
    card: null, auction: null, offer: null, winner: null
  }
  if (maxRounds === 0) state.ipoUsed = false
  if (openingRoll) {
    state.phase = 'order'
    state.order = []
    state.openingRolls = names.map(() => [])
    state.doubles = 0
    note(state, 'Roll two dice for turn order. Highest goes first. Tied players roll again.')
  }
  if (history) startBotHistory(state)
  return state
}

function activeCount(s, seat, group, kind) {
  return s.tiles.reduce((n, t, id) => n + Number(t.owner === seat && !t.mortgaged &&
    (group === undefined || BOARD[id].group === group) &&
    (kind === undefined || BOARD[id].kind === kind)), 0)
}

// Rent previews include current epoch and ownership bonuses.
export function rent(s, id, total = s.dice[0] + s.dice[1] || 7) {
  const place = BOARD[id], tile = s.tiles[id]
  if (!isAsset(place) || tile.mortgaged) return 0
  const count = tile.owner < 0 ? 1 : activeCount(s, tile.owner, place.group, place.kind)
  if (place.kind === 'exchange') return place.fees[count - 1]
  if (place.kind === 'pool') return place.fees[count - 1] * total
  // Additive boosts, evaluated in quarters to stay in integer credits.
  const quarters = 4 + 3 * tile.level + (s.hotGroup === place.group ? 2 : 0) +
    (count === 3 ? 4 : count === 2 ? 1 : 0)
  return place.rent * quarters / 4
}

// Stakes use game credits. Keep all principal out of the free bank pool
// until released. Each individual stake refunds four fifths of its cost.
function stakeUnit(id) {
  return BOARD[id]?.kind === 'property' ? BOARD[id].price / 2 : 0
}
function stakeRefund(id) {
  return Math.floor(8 * stakeUnit(id) / 10)
}
export function stakeCost(s, id) {
  const t = s.tiles[id]
  return t && !t.mortgaged && (!t.shares || t.shares[t.owner] === 100) && t.level < 2 ? stakeUnit(id) : 0
}
export function unstakeValue(s, id) {
  const t = s.tiles[id]
  return t && !t.mortgaged && (!t.shares || t.shares[t.owner] === 100) && t.level > 0 ? stakeRefund(id) : 0
}
export function totalStaked(s, id) {
  return (s.tiles[id]?.level || 0) * stakeUnit(id)
}
function reserve(s, id) {
  const t = s.tiles[id]
  if (!t || t.owner < 0) return 0
  return Math.floor(8 * t.basis / 10) + t.level * stakeRefund(id)
}

export function mortgageValue(s, id) {
  const tile = s.tiles[id]
  if (tile?.shares && tile.shares[tile.owner] !== 100) return 0
  return Math.floor(2 * reserve(s, id) / 3)
}
export function redeemCost(s, id) {
  return Math.ceil(11 * mortgageValue(s, id) / 10)
}
export function sellValue(s, id) {
  return reserve(s, id) - (s.tiles[id]?.mortgaged ? redeemCost(s, id) : 0)
}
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
  return proportional(s.players.map((_,seat) => sharesOf(s, id, seat)), amount)
}

export function canIPO(s, id, seat = s.actor) {
  const place = BOARD[id]
  return s.maxRounds === 0 && place?.kind === 'property' && s.tiles[id].owner === seat && seat === s.actor &&
    !s.tiles[id].shares && !s.ipoUsed && s.managed < MANAGEMENT_LIMIT &&
    ['roll','buy','end'].includes(s.phase) && BOARD.every(t => t.group !== place.group ||
      (sharesOf(s,t.id,seat) === 100 && !s.tiles[t.id].mortgaged && s.tiles[t.id].level >= 1))
}

function transfer(s,id,from,to,count=100) {
  const tile = s.tiles[id]
  if (!tile.shares) tile.owner = to
  else {
    tile.shares[from] -= count
    tile.shares[to] += count
    if (!tile.shares[tile.owner]) tile.owner = tile.shares.indexOf(Math.max(...tile.shares))
  }
}

function returnToBank(s,id) {
  const listed = s.tiles[id].shares
  s.tiles[id] = empty()
  if (listed) s.tiles[id].shares = s.players.map(() => 0)
}

export function availableBank(s) {
  return s.bank - s.tiles.reduce((sum, t, id) => {
    const pendingFee = totalStaked(s,id) - t.level * stakeRefund(id)
    return sum + sellValue(s, id) + pendingFee
  }, 0)
}
export function minBid(s) {
  if (!s.auction) return 0
  // Geometric raises bound even the longest legal game below the verifier's
  // 10,000-state replay limit. Bids start at 40 or more and can never exceed 4,000.
  return s.auction.bidder < 0 ? (s.auction.price ?? BOARD[s.auction.id].price / 2) :
    s.auction.bid + Math.max(5, Math.ceil(s.auction.bid / 10))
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
  const { actor, phase } = s
  const player = s.players[actor]
  const out = []
  if (phase === 'over') return out
  if (phase === 'order') return [{type:'roll'}]
  if (phase === 'offer') {
    if (s.offer.type === 'request') {
      const proposal = suggestedCounter(s)
      if (proposal) out.push(proposal)
      out.push({type:'decline'})
      return out
    }
    if (s.offer.give || s.offer.price <= player.balance) out.push({ type: 'accept' })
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
    if (tile.owner !== actor || sharesOf(s,id,actor) !== 100) return
    out.push({ type: 'sell', id })
    if (tile.mortgaged) {
      if (redeemCost(s, id) <= cash) out.push({ type: 'redeem', id })
      return
    }
    out.push({ type: 'mortgage', id })
    const cost = stakeCost(s, id)
    if (cost && cost <= cash) out.push({ type: 'stake', id })
    if (unstakeValue(s, id)) out.push({ type: 'unstake', id })
    if (canIPO(s,id)) out.push({type:'ipo',id,shares:25,price:Math.max(1,Math.ceil(sellValue(s,id)/4))})
    s.players.forEach((buyer, to) => {
      if (to !== actor && buyer.balance > 0) {
        const fair = Math.max(sellValue(s, id), BOARD[id].price + totalStaked(s, id))
        out.push({ type: 'offer', id, to, price: Math.min(fair, buyer.balance) })
      }
    })
  })
  return out
}

function validateAction(s, action) {
  requireRule(action && typeof action === 'object' && !Array.isArray(action), 'Expected a game action.')
  if (action.type === 'openTrade') {
    requireRule(Object.keys(action).length === 1 && s.actor === s.turn &&
      ['roll','buy','end'].includes(s.phase) && s.managed < MANAGEMENT_LIMIT, 'Trade is unavailable.')
    return
  }
  if (action.type === 'trade' || action.type === 'counter') {
    const keys = ['type','to','give','take','giveCash','takeCash']
    for (const key of ['giveShares','takeShares']) if (Object.hasOwn(action,key)) {
      requireRule(Array.isArray(action[key]), 'Expected share lots.')
      keys.push(key)
    }
    requireRule(Object.keys(action).length === keys.length && keys.every(k => Object.hasOwn(action,k)),
      'Unexpected trade fields.')
    const {to, give, take, giveCash, takeCash} = action
    requireRule((s.managed < MANAGEMENT_LIMIT || s.offer?.type === 'request') && (action.type === 'counter' ?
      s.phase === 'offer' && to === s.offer.from : ['roll','buy','end'].includes(s.phase)),
      'Trade is unavailable.')
    requireRule(Number.isInteger(to) && to !== s.actor && s.players[to] && !s.players[to].out,
      'Choose another active player.')
    const seen = new Set()
    for (const [owner, ids, cash, lots] of [[s.actor,give,giveCash,action.giveShares ?? []],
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
  } else if (action.type === 'ipo') {
    requireRule(Number.isSafeInteger(action.shares) && action.shares >= 1 && action.shares < 100,
      'Offer 1 to 99 shares at IPO.')
    requireRule(Number.isSafeInteger(action.price) && action.price > 0 &&
      action.price <= s.players.length * STARTING_CREDITS, 'Choose a positive opening price within the game supply.')
  } else if (action.type === 'offer') {
    requireRule(Number.isSafeInteger(action.price) && action.price > 0 &&
      action.price <= s.players[action.to].balance, 'Choose a price the buyer can afford.')
  } else if (action.type === 'bid') {
    requireRule(Number.isSafeInteger(action.amount) && action.amount >= standard.amount &&
      action.amount <= bidBudget(s, s.actor), 'Bid must meet the minimum and fit your balance.')
  }
}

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
  const owner = s.tiles[id].owner
  const value = sellValue(s, id)
  if (s.tiles[id].shares) splitShares(s,id,value).forEach((amount,i) => deposit(s,i,-amount))
  else deposit(s, owner, -value)
  returnToBank(s,id)
  if (!silent) note(s, s.players[owner].name + ' sold ' + BOARD[id].name + ' for ' + value + '.')
}
function mortgage(s, id) {
  const tile = s.tiles[id]
  const advance = mortgageValue(s, id)
  deposit(s, tile.owner, -advance)
  tile.mortgaged = true
  note(s, s.players[tile.owner].name + ' mortgaged ' + BOARD[id].name + ' for ' + advance + '.')
}

// Emergency financing uses the smallest advance that covers the shortfall,
// otherwise the largest available. Prefer retaining assets over selling.
function raiseCash(s, seat, due) {
  for (const mortgaged of [false, true]) {
    const value = mortgaged ? sellValue : mortgageValue
    while (s.players[seat].balance < due) {
      const debt = due - s.players[seat].balance
      let best = -1
      for (let id = 0; id < s.tiles.length; id++) {
        const t = s.tiles[id]
        if (t.owner !== seat || t.mortgaged !== mortgaged || sharesOf(s,id,seat) !== 100) continue
        const amount = value(s, id)
        const previous = best === -1 ? 0 : value(s, best)
        if (previous < debt ? amount > previous : amount >= debt && amount < previous) best = id
      }
      if (best < 0) break
      if (mortgaged) sell(s, best)
      else mortgage(s, best)
    }
  }
}

// Net the visitor's own dividend before raising cash. This avoids forced
// sales to fund a payment that would immediately return to the same seat.
function collectRent(s,id) {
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
  if (paid < net) retire(s,visitor,'bankrupt')
  const recipients = amounts.map((v,i) => v ? s.players[i].name + ' +' + v : '').filter(Boolean)
  note(s, s.players[visitor].name + ' paid ' + paid + ' rent on ' + BOARD[id].name +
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
    retire(s, seat, 'bankrupt')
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
  const listed = s.tiles[id].shares
  s.tiles[id] = { ...empty(), owner, basis: Math.min(amount, BOARD[id].price) }
  if (listed) s.tiles[id].shares = s.players.map((_,i) => i === owner ? 100 : 0)
  note(s, s.players[owner].name + ' bought ' + BOARD[id].name + ' for ' + amount + '.')
  s.actor = s.turn
  s.phase = 'end'
}

function nextBidder(s) {
  const a = s.auction
  for (let offset = 1; (a.bids ?? 0) < 20 && offset <= s.players.length; offset++) {
    const seat = seatAtOffset(s,s.actor,offset)
    if (s.players[seat].out || seat === a.seller || seat === a.bidder || a.passed.includes(seat)) continue
    if (bidBudget(s, seat) < minBid(s)) {
      a.passed.push(seat)
      continue
    }
    s.actor = seat
    return
  }
  s.auction = null
  if (a.kind === 'ipo') {
    s.actor = s.turn
    s.phase = a.returnPhase
    if (a.bidder < 0) note(s, BOARD[a.id].name + ' received no bids.')
    else {
      s.tiles[a.id].shares = s.players.map((_,i) => i === a.seller ? 100 : 0)
      transfer(s,a.id,a.seller,a.bidder,a.shares)
      s.players[a.bidder].balance -= a.bid
      s.players[a.seller].balance += a.bid
      note(s,s.players[a.bidder].name + ' bought ' + a.shares + '% of ' + BOARD[a.id].name + ' for ' + a.bid + '.')
    }
  } else if (a.bidder >= 0) {
    acquire(s, a.id, a.bidder, a.bid)
  } else {
    note(s, BOARD[a.id].name + ' received no bids.')
    s.phase = 'end'
    s.actor = s.turn
  }
}

function lock(player) {
  player.position = JAIL
  player.locked = true
}

const signalPairs = [1, 0, 6, 5, 7, 3, 2, 4]
const favorableSignal = new Set([0, 2, 3, 7])

function adjustSignal(s, previous, card) {
  if (!s.order) return card
  const active = s.order.filter(seat => !s.players[seat].out)
  const first = s.turn === active[0]
  const last = s.turn === active.at(-1)
  if (first === last || first !== favorableSignal.has(card)) return card

  // A separate deterministic bucket from the draw formula, built from the
  // same signed roll data. About one in ten eligible cards flips to its pair.
  const p = s.players[s.turn]
  let mix = s.round
  for (const value of [...previous, ...s.dice, p.position, s.turn, s.doubles])
    mix = Math.imul(mix, 16777619) ^ value
  mix = Math.imul(mix ^ (mix >>> 16), 0x45d9f3b)
  mix = Math.imul(mix ^ (mix >>> 16), 0x45d9f3b)
  return ((mix ^ (mix >>> 16)) >>> 0) % 10 === 0 ? signalPairs[card] : card
}

function draw(s, previous) {
  const { players, turn, dice } = s
  const p = players[turn]
  // The position and epoch bind the draw to this turn. No additional RNG.
  const original = (6 * previous[0] + previous[1] + 5 * (6 * dice[0] + dice[1]) +
    3 * s.round + 5 * turn + p.position) % 8
  const drawId = adjustSignal(s,previous,original)
  const count = activeCount(s, turn)
  let title, text
  switch (drawId) {
    case 0:
      title = 'Bug bounty'
      text = 'Collect ' + bonus(s, turn, 80) + ' for reporting a fault.'
      break
    case 1:
      title = 'Gas fee'
      text = 'Pay ' + charge(s, turn, 35) + ' in gas fees.'
      break
    case 2:
      title = 'Uptime streak'
      text = 'Receive ' + bonus(s, turn, 25 + 15 * count) + ' in validator rewards.'
      break
    case 3: {
      title = 'Public goods'
      let total = 0
      players.forEach((_, i) => {
        if (i !== turn && !players[i].out) total += charge(s, i, 12, turn)
      })
      text = 'Other validators contribute ' + total + ' to your open-source work.'
      break
    }
    case 4:
      title = 'Double signing'
      lock(p)
      text = 'Move to Validator Jail. Pay 25 next turn or try to roll an even total.'
      break
    case 5: {
      title = 'Referral pool'
      const each = Math.min(15, Math.floor(p.balance / (players.filter(q => !q.out).length - 1)))
      players.forEach((_, i) => {
        if (i !== turn && !players[i].out) charge(s, turn, each, i)
      })
      text = 'Send ' + each + ' to each other validator.'
      break
    }
    case 6:
      title = 'Storage renewal'
      text = 'Pay ' + charge(s, turn, 10 + 8 * count) + ' for your network data.'
      break
    case 7:
      title = 'Airdrop'
      text = 'Collect ' + bonus(s, turn, 60) + ' from the bank surplus.'
      break
  }
  s.card = { title, text }
  note(s, p.name + ' drew ' + title + '. ' + text)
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
  if (s.order) {
    s.doubles = dice[0] === dice[1] ? s.doubles + 1 : 0
    if (s.doubles === 3) {
      lock(player)
      s.doubles = 0
      s.card = {title:'Double Spend Attack',text:'Three doubles in a row. Move directly to Validator Jail.'}
      note(s, player.name + ' rolled a third double and went directly to Validator Jail for a Double Spend Attack.')
      return
    }
  }
  const next = player.position + total
  if (next >= BOARD.length) {
    note(s, player.name + ' crossed Genesis and earned ' + bonus(s, s.turn, 45) + '.')
  }
  player.position = next % BOARD.length
  const id = player.position, place = BOARD[id], tile = s.tiles[id]
  note(s, player.name + ' rolled ' + total + ' and landed on ' + place.name + '.')
  switch (place.kind) {
    case 'property':
    case 'exchange':
    case 'pool':
      if (tile.owner < 0) s.phase = 'buy'
      else if (!tile.mortgaged && tile.shares && tile.shares[s.turn] !== 100) collectRent(s,id)
      else if (!tile.mortgaged && tile.owner !== s.turn) {
        const paid = charge(s, s.turn, rent(s, id), tile.owner)
        note(s, player.name + ' paid ' + paid + ' rent to ' + s.players[tile.owner].name + '.')
      }
      break
    case 'event':
      draw(s, previous)
      break
    case 'lock':
      lock(player)
      note(s, player.name + ' moved to Validator Jail.')
      break
    case 'bonus': {
      const reward = 40 + 12 * activeCount(s, s.turn)
      const amount = bonus(s, s.turn, reward)
      note(s, player.name + ' collected ' + amount + ' in rewards from the bank surplus.')
      break
    }
  }
  if (s.order && player.locked) s.doubles = 0
}

// Retired seats forfeit their assets and cash. Preserve the last circulating
// credit even if the remaining players have invested every credit or an
// outstanding high bid would otherwise consume the entire cash supply.
function retire(s, seat, reason) {
  const p = s.players[seat]
  p.out = reason
  for (let id = 0; id < s.tiles.length; id++) {
    const t = s.tiles[id]
    if (sharesOf(s,id,seat) === 100) returnToBank(s,id)
    else if (t.shares?.[seat]) {
      t.shares[seat] = 0
      t.shares = proportional(t.shares,100)
      if (t.owner === seat) t.owner = t.shares.indexOf(Math.max(...t.shares))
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
    nextBidder(s)
    if (s.phase !== 'auction' && s.players[s.turn].out) endTurn(s)
  } else endTurn(s)
}

function endTurn(s) {
  s.card = null
  s.managed = 0
  if (s.maxRounds === 0) s.ipoUsed = false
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
    s.hotGroup = (s.round - 1) % GROUPS.length
    note(s, 'Round ' + s.round + '. ' + GROUPS[s.hotGroup].name + ' earns a rent boost.')
  }
}

/** Transition a JSON game state. Throws on an illegal or malformed action. */
export function applyAction(state, action) {
  validateAction(state, action)
  const s = JSON.parse(JSON.stringify(state))
  const { actor, players } = s
  const player = players[actor], id = action.id
  switch (action.type) {
    case 'resign':
      retire(s, actor, 'resigned')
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
      s.auction = { id: player.position, bid: 0, bidder: -1, passed: [] }
      note(s, player.name + ' opened an auction for ' + BOARD[player.position].name + '.')
      nextBidder(s)
      break
    case 'bid':
      if (s.auction.kind === 'ipo') s.auction.bids++
      s.auction.bid = action.amount
      s.auction.bidder = actor
      note(s, player.name + ' bid ' + action.amount + ' for ' + BOARD[s.auction.id].name + '.')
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
      mortgage(s, id)
      break
    case 'redeem':
      s.managed++
      deposit(s, actor, redeemCost(s, id))
      s.tiles[id].mortgaged = false
      note(s, player.name + ' redeemed ' + BOARD[id].name + ' for ' + redeemCost(s, id) + '.')
      break
    case 'stake': {
      const amount = stakeCost(s, id)
      s.managed++
      deposit(s, actor, amount)
      s.tiles[id].level++
      note(s, player.name + ' staked ' + amount + ' on ' + BOARD[id].name + '.')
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
      s.managed++
      s.offer = { id, from: actor, to: action.to, price: action.price, returnPhase: s.phase }
      s.actor = action.to
      s.phase = 'offer'
      note(s, player.name + ' offered ' + BOARD[id].name + ' to ' + players[action.to].name +
        ' for ' + action.price + '.')
      break
    case 'accept':
    case 'decline': {
      const offer = s.offer
      if (action.type === 'accept' && offer.give) {
        const delta = offer.giveCash - offer.takeCash
        player.balance += delta
        players[offer.from].balance -= delta
        for (const asset of offer.give) transfer(s,asset,offer.from,actor)
        for (const asset of offer.take) transfer(s,asset,actor,offer.from)
        for (const lot of offer.giveShares) transfer(s,lot.id,offer.from,actor,lot.shares)
        for (const lot of offer.takeShares) transfer(s,lot.id,actor,offer.from,lot.shares)
        note(s, player.name + ' accepted the trade with ' + players[offer.from].name + '.')
      } else if (action.type === 'accept') {
        players[offer.from].balance += offer.price
        player.balance -= offer.price
        transfer(s,offer.id,offer.from,actor)
        note(s, player.name + ' bought ' + BOARD[offer.id].name + ' for ' + offer.price + '.')
      } else note(s, player.name + ' declined the offer.')
      if (s.tradeQueue && action.type === 'decline') {
        nextInvitation(s,offer.returnPhase)
        break
      }
      delete s.tradeQueue
      s.offer = null
      s.phase = offer.returnPhase
      s.actor = s.turn
      break
    }
    case 'end':
      endTurn(s)
      break
  }
  if (s.maxRounds === 0 && (action.type === 'resign' || action.type === 'roll' || s.players[s.actor].out)) {
    resolveElimination(s)
  }
  rememberBotMove(state, action, s)
  return s
}

// Estimate near-term visits from the two-dice distribution, then use the
// long-run frequency of each space. The estimate concerns public positions
// only. Bot decisions do not consult keys, commitments or future outcomes.
function expectedVisits(s, id) {
  const n = s.players.length
  let visits = 0
  for (let i = 0; i < n; i++) {
    if (i === s.actor || s.players[i].out) continue
    const afterTurn = s.order ? s.order.indexOf(i) > s.order.indexOf(s.turn) : i > s.turn
    const turns = s.maxRounds === 0 ? 12 : s.maxRounds - s.round + Number(afterTurn)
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
  after.tiles[id] = { ...s.tiles[id], owner: s.actor, mortgaged: false }
  let income = 0
  for (const t of BOARD) {
    if (t.kind !== BOARD[id].kind || t.group !== BOARD[id].group || after.tiles[t.id].owner !== s.actor) continue
    // Value a future visitor's roll at its mean, independent of the previous roll.
    const gain = rent(after, t.id, 7) - (t.id === id ? 0 : rent(s, t.id, 7))
    income += expectedVisits(s, t.id) * gain
  }
  return income
}

/** Browser-local strategy. The returned roll intent still needs authenticated dice. */
export function botAction(s) {
  const actions = legalActions(s)
  const get = type => actions.find(a => a.type === type)
  const spare = s.maxRounds === 0 ? 120 : Math.min(120, (s.maxRounds - s.round) * 24)
  const cash = canSpend(s, s.actor)
  const budget = Math.max(0, cash - spare)
  // Different seats value future rent differently, without re-rolling or peeking.
  const optimism = [1.25, 1.5, 1.1, 1.35][s.actor]
  if (s.phase === 'over') return null
  if (s.phase === 'order') return get('roll')
  if (s.phase === 'offer') {
    if (s.offer.type === 'request') return get('counter') || get('decline')
    if (s.offer.give) {
      const after = applyAction(s, {type:'accept'})
      const worth = state => state.tiles.reduce((sum,t,id) => {
        const held = sharesOf(state,id,s.actor)
        return held ? sum + held/100 * (sellValue(state,id) + expectedVisits(state,id)*rent(state,id,7)) : sum
      }, state.players[s.actor].balance)
      return get(worth(after) > worth(s) && after.players[s.actor].balance >= Math.min(cash, spare)
        ? 'accept' : 'decline')
    }
    const { id, price } = s.offer
    const fair = sellValue(s, id) + optimism * ownershipIncome(s, id)
    return get('accept') && price <= fair && (price <= budget || price < sellValue(s, id))
      ? get('accept') : get('decline')
  }
  if (s.phase === 'auction') {
    const { id } = s.auction
    if (s.auction.kind === 'ipo') {
      const fair = (sellValue(s,id) + expectedVisits(s,id)*rent(s,id,7)) * s.auction.shares / 100
      return get('bid') && minBid(s) <= Math.min(fair,budget) ? get('bid') : get('pass')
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
    const net = future - (price - Math.floor(price * 0.8))
    if (get('buy') && price <= budget && net >= 0) return get('buy')
    // Only release an existing stake if it funds the purchase and the new
    // network is expected to earn more than the rent that would be lost.
    if (price > cash && net > 0) {
      let best = null, lost = net
      for (const a of actions) {
        if (a.type !== 'unstake' || cash + unstakeValue(s, a.id) < price + spare) continue
        const income = optimism * expectedVisits(s, a.id) * BOARD[a.id].rent * 0.75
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
  // Compare expected additional rent with the nonrefundable part of each stake.
  if (get('ipo') && cash < 300) return get('ipo')
  let best = get('end')
  let bestGain = 0
  for (const a of actions) {
    if (a.type === 'redeem' && redeemCost(s, a.id) <= budget) return a
    if (a.type !== 'stake' || stakeCost(s, a.id) > budget) continue
    const gain = optimism * expectedVisits(s, a.id) * BOARD[a.id].rent * 0.75 -
      (stakeCost(s, a.id) - stakeRefund(a.id))
    if (gain > bestGain) {
      best = a
      bestGain = gain
    }
  }
  return best
}

/**
 * Compact, derived ownership views for a host UI or a proof inspector.
 * Bit i corresponds to BOARD[i]. Special spaces never contribute a bit.
 * Each place contributes once. Addition avoids 32-bit truncation at spaces 31–39.
 * Keeping the masks derived prevents contradictory owner records.
 */
export function ownershipMasks(s) {
  const seats = s.players.map(() => 0)
  let bank = 0, mortgaged = 0
  for (const place of BOARD) {
    if (!isAsset(place)) continue
    const bit = 2 ** place.id
    const t = s.tiles[place.id]
    if (t.owner < 0) bank += bit
    else seats[t.owner] += bit
    if (t.mortgaged) mortgaged += bit
  }
  return { seats, bank, mortgaged }
}
