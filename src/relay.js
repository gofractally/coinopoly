// Optional Market Mode. State and orders expose decimal credits. All transfers,
// allocation, fees and reserve curve calculations use integer cents. No Math.pow,
// browser-dependent float root, or order of message arrival enters consensus.
import { BOARD, BID_LIMIT, rent, assertShareSupply, canBuyAsset, purchaseRequest } from './engine.js'

// Even if all 4 players submit separately and use every action in both
// auctions each turn, 32 rounds use at most 12,802 market proof entries.
export const MARKET_BATCH_LIMIT = 8

const check = (value, reason) => {
  if (!value) throw Error(reason)
}
const sum = (values) => values.reduce((a, b) => a + b, 0)
const c = (value) => Math.round(value * 100)
const money = (value) => value / 100
const validMoney = (x) =>
  typeof x === 'number' && Number.isSafeInteger(c(x)) && x === money(c(x)) && x > 0 && x <= 1e11
const network = (id) => BOARD[id]?.kind === 'property'
const all = (s) => s.players.map((_, i) => i)
const zeros = (s) => s.players.map(() => 0)
const floor4 = (value) => Math.floor((value * 4) / 5)
const emit = (s, text) => {
  s.log.push(text)
  if (s.log.length > 48) s.log.shift()
}
const fmt = (x) => x.toFixed(2)
const exact = (a, fields) =>
  a &&
  typeof a === 'object' &&
  !Array.isArray(a) &&
  Object.keys(a).length === fields.length &&
  fields.every((k) => Object.hasOwn(a, k))
const cash = (s, i) => c(s.players[i].balance)
const add = (s, i, n) => {
  s.players[i].balance = money(cash(s, i) + n)
}
const fee = (amount) => Math.ceil((amount * 3) / 100)
const SCALE = 1_000_000_000
const factor = (s) => Math.round(s.marketIndex * SCALE)
const scaled = (s, amount) =>
  Math.max(1, Number((BigInt(amount) * BigInt(factor(s)) + 500000000n) / 1000000000n))
const label = (s, id) => BOARD[id].symbol || BOARD[id].name

function allocate(weights, amount) {
  const total = sum(weights)
  if (!total) return weights.map(() => 0)
  const nums = weights.map((w) => BigInt(w) * BigInt(amount))
  const d = BigInt(total)
  const out = nums.map((v) => Number(v / d))
  const order = nums
    .map((v, i) => ({ i, remainder: Number(v % d) }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i)
  for (let n = amount - sum(out), k = 0; k < n; k++) out[order[k].i]++
  return out
}

export function initialize(s, tutorial = false) {
  s.marketMode = true
  s.marketIndex = 1
  s.revaluation = 0
  s.fees = zeros(s)
  s.marketBatches = zeros(s)
  s.lastBatch = s.players.map(() => null)
  for (const t of BOARD)
    if (network(t.id)) {
      Object.assign(s.tiles[t.id], {
        shares: zeros(s),
        cash: 0,
        inventory: 20,
        issued: false,
        stakes: [],
      })
    }
  if (tutorial) {
    for (const t of BOARD.filter((t) => t.group === 0)) {
      acquire(s, t.id, 0, c(t.price))
      const quote = quoteOrder(s, t.id, 0, 1)
      tradeBatch(s, [{ id: t.id, seat: 0, quantity: 1, limit: quote.total }])
    }
    for (const t of BOARD.filter((t) => t.group === 0)) build(s, t.id, 0)
    s.phase = 'roll'
    s.lastBatch = s.players.map(() => null)
    emit(s, 'Practice portfolio · 81 shares and one node in each light-blue network.')
  }
  return audit(s)
}

export function listPrice(s, id) {
  const p = BOARD[id]?.price || 0
  return s.marketMode && network(id) ? money(scaled(s, c(p))) : p
}
export function marketRent(s, id, quarters = 4) {
  return money(Math.round((scaled(s, c(BOARD[id].rent)) * quarters) / 4))
}
function pricing(s, id) {
  const t = s.tiles[id]
  return c(t.cash) + (t.issued ? 0 : c(listPrice(s, id)))
}
export function marketSpot(s, id) {
  if (!s.marketMode || !network(id) || s.phase === 'over') return 0
  // The marginal display quote can include fractions of a cent. Round
  // actual trades at the lot boundary only, never per share.
  return pricing(s, id) / (400 * s.tiles[id].inventory)
}
export function marketClaim(s, id, seat) {
  if (!s.marketMode || !network(id) || s.phase === 'over') return 0
  const t = s.tiles[id]
  return money(allocate(t.shares, c(t.cash))[seat] || 0)
}
export function controlled(s, id, seat = s.actor) {
  return network(id) && BOARD.every((t) => t.group !== BOARD[id].group || s.tiles[t.id].shares[seat] > 80)
}
export function stakePrice(s, id, seat) {
  return s.tiles[id]?.level < 5 && controlled(s, id, seat) ? money(Math.ceil(c(listPrice(s, id)) / 2)) : 0
}
export function stakeRefund(s, id, seat = s.actor) {
  return controlled(s, id, seat) ? money(floor4(c(s.tiles[id].stakes.at(-1) || 0))) : 0
}
export const staked = (s, id) => money(sum((s.tiles[id].stakes || []).map(c)))
function refunds(t) {
  return sum(t.stakes.map((v) => floor4(c(v))))
}
export function liquidation(s, id) {
  const t = s.tiles[id]
  return network(id) ? money(c(t.cash) + refunds(t)) : money(floor4(c(t.basis)))
}
export function freeBank(s) {
  return money(
    c(s.bank) - sum(s.tiles.map((t, id) => (network(id) ? c(staked(s, id)) : floor4(c(t.basis))))),
  )
}
export function marketScores(s) {
  if (!s.marketMode || s.phase === 'over') return s.players.map((p) => p.balance)
  const out = s.players.map((p) => c(p.balance))
  s.tiles.forEach((t, id) => {
    if (network(id)) {
      const values = allocate(t.shares, c(t.cash) + refunds(t))
      values.forEach((amount, i) => {
        out[i] += amount
      })
    } else if (t.owner >= 0) out[t.owner] += floor4(c(t.basis))
  })
  return out.map(money)
}
export function settlementBalances(s) {
  if (!s.marketMode) return s.players.map((p) => p.balance)
  const scores = marketScores(s).map(c)
  return allocate(sum(scores) ? scores : scores.map(() => 1), s.players.length * 1000)
}
export function closeMarket(s) {
  const final = marketScores(s)
  s.players.forEach((p, i) => {
    p.balance = final[i]
  })
  s.bank = money(100000 * s.players.length + c(s.revaluation) - sum(final.map(c)))
  s.tiles.forEach((t, id) => {
    Object.assign(t, { owner: -1, level: 0, basis: 0 })
    if (network(id))
      Object.assign(t, { issued: false, shares: zeros(s), inventory: 20, cash: 0, stakes: [] })
  })
}
export function audit(s) {
  assertShareSupply(s)
  const nonnegative = (x) => x === 0 || validMoney(x)
  let total = c(s.bank)
  for (const p of s.players) {
    check(nonnegative(p.balance), 'Invalid wallet balance.')
    total += c(p.balance)
  }
  check(nonnegative(s.bank) && freeBank(s) >= 0, 'Bank reserves are not backed.')
  s.tiles.forEach((t, id) => {
    if (!network(id)) return
    check(nonnegative(t.cash) && t.level === t.stakes.length && t.level <= 5, 'Invalid network reserve.')
    total += c(t.cash)
  })
  check(total === 100000 * s.players.length + c(s.revaluation), 'Game credits failed to balance.')
  return s
}

function distribute(s, amount) {
  const weights = zeros(s)
  for (const t of BOARD)
    if (t.kind === 'exchange' && s.tiles[t.id].owner >= 0) weights[s.tiles[t.id].owner]++
  if (!sum(weights)) s.bank = money(c(s.bank) + amount)
  else
    allocate(weights, amount).forEach((v, i) => {
      add(s, i, v)
      s.fees[i] = money(c(s.fees[i]) + v)
    })
}
function operator(t) {
  if (!t.issued) return
  const majority = t.shares.findIndex((q) => q > 80)
  if (majority >= 0) t.owner = majority
  else if (!t.shares[t.owner]) t.owner = t.shares.indexOf(Math.max(...t.shares))
}

export function moveMarket(s, direction, face) {
  const percent = direction * (4 + face)
  const k = 100 + percent
  s.marketIndex = Math.max(1, Number((BigInt(factor(s)) * BigInt(k) + 50n) / 100n)) / SCALE
  let change = 0
  s.tiles.forEach((t, id) => {
    if (!network(id)) return
    const before = c(t.cash)
    const after = Math.round((before * k) / 100)
    change += after - before
    t.cash = money(after)
  })
  s.revaluation = money(c(s.revaluation) + change)
  return percent
}

export function payRent(s, id, fundBill) {
  const i = s.turn,
    t = s.tiles[id],
    bill = c(rent(s, id))
  // Credit the visitor's own dividend first. In a shortfall allocate what
  // was actually paid only among other holders and the relay.
  const weights = [...t.shares, t.inventory]
  const full = allocate(weights, bill)
  const net = bill - full[i]
  // Lock the split on arrival. Any emergency sale changes future visits only.
  fundBill(money(net))
  const paid = Math.min(net, cash(s, i))
  full[i] = weights[i] = 0
  const split = net === paid ? full : allocate(weights, paid)
  const reserve = split.pop()
  add(s, i, -paid)
  split.forEach((v, seat) => add(s, seat, v))
  t.cash = money(c(t.cash) + reserve)
  emit(
    s,
    s.players[i].name +
      ' paid ' +
      fmt(money(paid)) +
      ' on ' +
      label(s, id) +
      ' · ' +
      fmt(money(reserve)) +
      ' to reserve.',
  )
}
export function rentSplit(s, id, amount) {
  const t = s.tiles[id]
  return allocate([...t.shares, t.inventory], c(amount))
    .slice(0, -1)
    .map(money)
}

// Find the smallest integer reserve Y' satisfying (Y')^4(X−q) ≥ Y^4 X.
// Rounding toward the pool gives a buy rounded up and a sale rounded down.
function delta(y, x, q) {
  if (!q) return 0
  const goal = BigInt(y) ** 4n * BigInt(x)
  const d = BigInt(x - q)
  let lo = 0n,
    hi = BigInt(y) * 4n
  while (lo < hi) {
    const mid = (lo + hi) / 2n
    if (mid ** 4n * d < goal) lo = mid + 1n
    else hi = mid
  }
  return Number(lo) - y
}
export function validateOrder(s, order, seat = order?.seat) {
  check(
    s.marketMode && s.phase !== 'over' && exact(order, ['seat', 'id', 'quantity', 'limit']),
    'Malformed market order.',
  )
  check(order.seat === seat && Number.isInteger(seat) && !!s.players[seat], 'Wrong order seat.')
  check(s.marketBatches[seat] < MARKET_BATCH_LIMIT, 'Trade limit reached. Trade again next turn.')
  check(Number.isInteger(order.id) && network(order.id), 'Choose a network.')
  check(
    Number.isInteger(order.quantity) && order.quantity !== 0 && Math.abs(order.quantity) <= 99,
    'Use 1–99 whole shares.',
  )
  check(validMoney(order.limit), 'Use a positive limit with at most two decimals.')
  return true
}

// Each network clears at one average price for the net quantity. Crossed
// volume uses that same price, or spot on a balanced book. Each side splits
// its total cents by largest remainder. Opening balances fund orders, never
// fee receipts from another network in this batch.
function match(s, id, orders, limits = true) {
  const t = s.tiles[id],
    y = pricing(s, id)
  const buys = zeros(s),
    sells = zeros(s)
  for (const o of orders) {
    const q = o.quantity
    check(t.shares[o.seat] + q >= 0, 'Not enough shares.')
    check(marketShares(s, id, o.seat) + q >= 0, 'Those shares are reserved for an offer or auction.')
    ;(q > 0 ? buys : sells)[o.seat] = Math.abs(q)
  }
  const b = sum(buys),
    a = sum(sells),
    q = b - a
  check(t.inventory - q >= (t.issued ? 1 : 2), 'Insufficient relay inventory.')
  check(t.inventory - q <= (t.issued ? 99 : 20), 'Keep one outside share on an issued network.')
  let d = delta(y, t.inventory, q)
  // An unissued reserve can return at most its funded cash. When its final
  // pre-title share comes home, sweep cent dust back to that seller.
  if (!t.issued && t.inventory - q === 20 && q < 0) d = -c(t.cash)
  check(c(t.cash) + d >= 0, 'Only funded reserve credits can be paid out.')
  const crossed = Math.min(b, a)
  const matched = Math.round(
    q ? (crossed * Math.abs(d)) / Math.abs(q) : (crossed * y) / (4 * t.inventory),
  )
  const paid = allocate(buys, matched + Math.max(0, d))
  const returned = allocate(sells, matched + Math.max(0, -d))
  const fills = orders.map((o) => {
    const buying = o.quantity > 0
    const gross = buying ? paid[o.seat] : returned[o.seat]
    const cost = fee(gross),
      total = buying ? gross + cost : gross - cost
    check(total > 0 && gross > 0, 'This lot is too small to settle.')
    check(!buying || cash(s, o.seat) >= total, 'Insufficient cash at clearing.')
    check(!buying || c(marketCash(s, o.seat)) >= total, 'That cash is reserved for an offer or bid.')
    check(!limits || (buying ? total <= c(o.limit) : total >= c(o.limit)), 'Price outside your limit.')
    return { ...o, filled: true, gross: money(gross), fee: money(cost), total: money(total) }
  })
  return { fills, d, q }
}

export function quoteOrder(s, id, seat, quantity) {
  const order = { seat, id, quantity, limit: 1 }
  validateOrder(s, order)
  const { gross, fee, total } = match(s, id, [order], false).fills[0]
  return { gross, fee, total, limit: total }
}

// Offers lock both sides until the prompt is accepted or declined. The
// leading bidder keeps the full cost (including any IPO fee) available.
// Payment still happens exactly once, at acceptance or auction close.
export function marketCash(s, seat) {
  const { auction: a, offer: o } = s
  let amount = cash(s, seat)
  if (a?.bidder === seat) amount -= c(a.bid) + (a.kind === 'ipo' ? fee(c(a.bid)) : 0)
  if (o && (purchaseRequest(o.type) ? o.from : o.to) === seat)
    amount -= c(o.price) + (network(o.id) ? fee(c(o.price)) : 0)
  return money(amount)
}

export function marketShares(s, id, seat) {
  if (!s.marketMode || !network(id)) return 0
  const { auction: a, offer: o } = s
  let shares = s.tiles[id].shares[seat]
  if (a?.id === id && a.kind === 'ipo' && a.seller === seat) shares -= a.shares
  if (o?.id === id && (o.type === 'buyShares' ? o.to : o.from) === seat) shares -= o.shares
  return shares
}

function fill(s, id, { fills, d, q }) {
  const t = s.tiles[id]
  t.cash = money(c(t.cash) + d)
  t.inventory -= q
  for (const f of fills) {
    t.shares[f.seat] += f.quantity
    add(s, f.seat, c(f.total) * (f.quantity > 0 ? -1 : 1))
    distribute(s, c(f.fee))
  }
  operator(t)
}

// Rent alone can trigger a forced relay sale, after venue refunds. Pick the
// fewest shares from a single network that close the gap. If no single lot
// suffices take the largest obtainable proceeds and repeat. Never borrow
// against a virtual quote or remove the last outside issued share.
export function coverRent(s, seat, due) {
  while (cash(s, seat) < c(due)) {
    const need = c(due) - cash(s, seat)
    let best
    for (const { id } of BOARD) {
      const t = s.tiles[id]
      if (!t.shares?.[seat]) continue
      const max = Math.min(t.shares[seat], (t.issued ? 99 : 20) - t.inventory)
      for (let n = 1; n <= max; n++) {
        let lot
        try {
          lot = match(s, id, [{ id, seat, quantity: -n, limit: 0.01 }])
        } catch {
          continue
        }
        const amount = c(lot.fills[0].total)
        if (
          !best ||
          (best.amount < need
            ? amount > best.amount
            : amount >= need && (n < best.n || (n === best.n && amount < best.amount)))
        ) {
          best = { id, n, amount, lot }
        }
        if (amount >= need) break
      }
    }
    if (!best) break
    fill(s, best.id, best.lot)
    emit(
      s,
      s.players[seat].name +
        ' sold ' +
        best.n +
        ' ' +
        label(s, best.id) +
        ' to cover rent · ' +
        fmt(money(best.amount)) +
        ' after ' +
        fmt(best.lot.fills[0].fee) +
        ' fee.',
    )
  }
}

function tradeBatch(s, orders) {
  const result = s.players.map(() => null)
  const groups = new Map()
  for (const o of orders)
    if (o) {
      if (!groups.has(o.id)) groups.set(o.id, [])
      groups.get(o.id).push(o)
    }
  const winners = []
  for (const [id, group] of groups) {
    // At most four seats: enumerate all 15 nonempty candidate groups. First
    // maximize completed orders, then volume. Ties rotate with the turn.
    const n = s.players.length
    group.sort((a, b) => ((a.seat - s.turn + n) % n) - ((b.seat - s.turn + n) % n))
    let best,
      count = 0,
      volume = 0
    // In a tie prefer a mask including the earliest clockwise seat first.
    for (let mask = 2 ** group.length - 1; mask > 0; mask--) {
      const set = group.filter((_, i) => mask & (2 ** (group.length - 1 - i)))
      const lots = sum(set.map((o) => Math.abs(o.quantity)))
      if (set.length < count || (set.length === count && lots <= volume)) continue
      try {
        best = match(s, id, set)
        count = set.length
        volume = lots
      } catch {
        /* A price limit or the reserve may rule out this subset. */
      }
    }
    if (best) winners.push({ id, ...best })
    for (const o of group) {
      let error = 'Other orders filled the available liquidity.'
      try {
        match(s, id, [o])
      } catch (e) {
        error = e.message
      }
      result[o.seat] = { ...o, filled: false, error }
    }
  }
  for (const winner of winners) {
    fill(s, winner.id, winner)
    for (const f of winner.fills) result[f.seat] = f
  }
  s.lastBatch = result
  for (const r of result)
    if (r) {
      const title = s.players[r.seat].name + ' · ' + label(s, r.id) + ' '
      emit(
        s,
        title +
          (r.filled
            ? (r.quantity > 0 ? 'bought ' : 'sold ') +
              Math.abs(r.quantity) +
              ' for ' +
              fmt(r.total) +
              ' incl. ' +
              fmt(r.fee) +
              ' fee.'
            : r.error),
      )
    }
}

function acquire(s, id, seat, amount) {
  const t = s.tiles[id]
  add(s, seat, -amount)
  t.owner = seat
  if (network(id)) {
    check(!t.issued && t.shares[seat] + 80 <= 100, 'The bank no longer holds the 80-share title.')
    t.issued = true
    t.shares[seat] += 80
    t.cash = money(c(t.cash) + amount)
  } else {
    t.basis = money(Math.min(amount, c(BOARD[id].price)))
    s.bank = money(c(s.bank) + amount)
  }
  emit(
    s,
    s.players[seat].name +
      ' bought ' +
      label(s, id) +
      (network(id) ? ' · 80 shares' : '') +
      ' for ' +
      fmt(money(amount)) +
      '.',
  )
  s.phase = 'end'
}
function build(s, id, i) {
  const t = s.tiles[id],
    amount = stakePrice(s, id, i)
  t.stakes.push(amount)
  t.level++
  add(s, i, -c(amount))
  s.bank = money(c(s.bank) + c(amount))
}
function transfer(s, id, seller, buyer, quantity, price) {
  const t = s.tiles[id],
    amount = c(price)
  const charge = network(id) ? fee(amount) : 0
  if (network(id)) {
    check(
      Number.isSafeInteger(quantity) &&
        quantity > 0 &&
        t.shares[seller] >= quantity &&
        t.shares[buyer] + quantity <= 100,
      'The seller must hold those whole shares.',
    )
  }
  add(s, buyer, -amount - charge)
  add(s, seller, amount - charge)
  if (network(id)) {
    t.shares[seller] -= quantity
    t.shares[buyer] += quantity
    operator(t)
    distribute(s, 2 * charge)
  } else t.owner = buyer
  emit(
    s,
    s.players[buyer].name +
      ' bought ' +
      (quantity ? quantity + ' shares of ' : '') +
      label(s, id) +
      ' for ' +
      fmt(price) +
      (charge ? ' · ' + fmt(money(charge)) + ' fee each.' : '.'),
  )
}
// The caller has checked the parties, title and share count. Use the
// existing order reservations and the same fees as an accepted offer.
export function deal(s, id, seller, buyer, quantity, price) {
  const amount = c(price)
  check(validMoney(price) && (!network(id) || amount >= 2), 'Invalid price.')
  check(
    amount + (network(id) ? fee(amount) : 0) <= c(marketCash(s, buyer)),
    'The buyer needs available cash for the price and any fee.',
  )
  transfer(s, id, seller, buyer, quantity, price)
  return audit(s)
}
export function nextMinimum(s) {
  const a = s.auction
  return !a ? 0 : a.bidder < 0 ? a.price : money(c(a.bid) + Math.max(500, Math.ceil(c(a.bid) / 10)))
}
export function canOffer(s, id, seat = s.actor) {
  const t = s.tiles[id]
  return !!(
    network(id) &&
    t.issued &&
    t.owner === seat &&
    seat === s.actor &&
    !s.ipoUsed &&
    s.managed < 8 &&
    ['roll', 'buy', 'end'].includes(s.phase)
  )
}
export function bidLimit(s, i = s.actor) {
  return s.auction?.kind === 'ipo' ? money(Math.floor((cash(s, i) * 100) / 103)) : s.players[i].balance
}
export function ipoCost(amount) {
  const cents = c(amount)
  return money(cents + fee(cents))
}
function advance(s) {
  const a = s.auction
  for (let step = 1; a.bids < BID_LIMIT && step <= s.players.length; step++) {
    const i = (s.actor + step) % s.players.length
    if (a.seller === i || a.bidder === i || a.passed.includes(i)) continue
    if (bidLimit(s, i) < nextMinimum(s)) {
      a.passed.push(i)
      continue
    }
    s.actor = i
    return
  }
  closeAuction(s)
}
export function closeAuction(s) {
  const a = s.auction
  s.auction = null
  s.actor = s.turn
  s.phase = a.returnPhase
  if (a.bidder < 0) emit(s, label(s, a.id) + ' received no bids.')
  else if (a.kind === 'ipo') transfer(s, a.id, a.seller, a.bidder, a.shares, a.bid)
  else acquire(s, a.id, a.bidder, c(a.bid))
}

function lot(s, id, shares) {
  return money(Math.max(2, Math.round((pricing(s, id) * shares) / (4 * s.tiles[id].inventory))))
}
export function marketActions(s) {
  const { actor: i, phase } = s,
    p = s.players[i],
    out = []
  if (phase === 'over') return []
  if (phase === 'offer') return [{ type: 'accept' }, { type: 'decline' }]
  if (phase === 'auction') {
    const amount = nextMinimum(s)
    if (bidLimit(s, i) >= amount) out.push({ type: 'bid', amount })
    out.push({ type: 'pass' })
    return out
  }
  if (phase === 'roll') {
    out.push({ type: 'roll' })
    if (p.locked && p.balance >= 25) out.push({ type: 'bail' })
  } else if (phase === 'buy') {
    if (p.balance >= listPrice(s, p.position)) out.push({ type: 'buy' })
    out.push({ type: 'auction' })
  } else out.push({ type: 'end' })
  if (s.managed >= 8) return out
  s.tiles.forEach((t, id) => {
    if (network(id)) {
      const held = t.shares[i]
      const amount = stakePrice(s, id, i)
      if (amount && amount <= p.balance) out.push({ type: 'stake', id })
      if (stakeRefund(s, id, i)) out.push({ type: 'unstake', id })
      if (canOffer(s, id, i)) {
        const shares = Math.min(held, 20)
        out.push({ type: 'ipo', id, shares, price: lot(s, id, shares) })
      }
      for (const to of all(s))
        if (to !== i) {
          for (const buying of [false, true]) {
            const available = buying ? t.shares[to] : held
            const budget = Math.floor((cash(s, buying ? i : to) * 100) / 103)
            if (!available || budget < 2) continue
            const shares = Math.min(available, 20)
            const price = money(Math.min(budget, c(lot(s, id, shares))))
            out.push({ type: buying ? 'buyShares' : 'sellShares', id, to, shares, price })
          }
        }
    } else if (t.owner === i) {
      out.push({ type: 'sell', id })
      for (const to of all(s))
        if (to !== i && cash(s, to) > 0)
          out.push({ type: 'offer', id, to, price: Math.min(BOARD[id].price, s.players[to].balance) })
    }
  })
  return out
}
function validate(s, a) {
  check(a && typeof a === 'object', 'Missing action.')
  if (a.type === 'buyAsset') {
    check(exact(a, ['type', 'id', 'to', 'price']), 'Unexpected action fields.')
    check(canBuyAsset(s, a.id, a.to), 'Whole asset purchase is unavailable.')
    check(validMoney(a.price) && c(a.price) <= cash(s, s.actor), 'Buyer cannot afford this price.')
    return
  }
  // A signed batch is independent of the actions of the seat whose turn
  // it is. It neither advances the turn nor interrupts an offer or auction.
  if (a.type === 'market') {
    check(exact(a, ['type', 'orders']), 'Unexpected market fields.')
    check(
      Array.isArray(a.orders) && a.orders.length === s.players.length,
      'Expected one order or pass per seat.',
    )
    check(
      a.orders.some((o) => o !== null),
      'A market trade needs at least one order.',
    )
    for (const i of all(s)) if (a.orders[i] !== null) validateOrder(s, a.orders[i], i)
    return
  }
  const legal = marketActions(s).find((x) => x.type === a.type && x.id === a.id && x.to === a.to)
  check(legal, 'Action is unavailable.')
  const keys = Object.keys(legal)
  if (a.type === 'roll') keys.push('dice', 'marketDie', 'marketCard')
  check(exact(a, keys), 'Unexpected action fields.')
  if (a.type === 'roll') {
    const die = (x) => Number.isInteger(x) && x >= 1 && x <= 6
    check(
      Array.isArray(a.dice) &&
        a.dice.length === 2 &&
        die(a.dice[0]) &&
        die(a.dice[1]) &&
        die(a.marketDie) &&
        Number.isInteger(a.marketCard) &&
        a.marketCard >= 0 &&
        a.marketCard <= 10,
      'Expected signed dice and market draw.',
    )
  } else if (a.type === 'bid') {
    check(
      validMoney(a.amount) && a.amount >= legal.amount && a.amount <= bidLimit(s),
      'Bid exceeds available cash or misses the minimum.',
    )
  } else if (Object.hasOwn(legal, 'price')) {
    const buyer = a.type === 'buyShares' ? s.actor : a.to
    check(validMoney(a.price) && (a.type === 'offer' || c(a.price) >= 2), 'Invalid price.')
    if (a.type !== 'ipo')
      check(
        c(a.price) + (a.type === 'offer' ? 0 : fee(c(a.price))) <= cash(s, buyer),
        'Buyer cannot afford price and fees.',
      )
    if (a.type !== 'offer') {
      const seller = a.type === 'buyShares' ? a.to : s.actor
      const max = Math.min(a.type === 'ipo' ? 80 : 99, s.tiles[a.id].shares[seller])
      check(Number.isInteger(a.shares) && a.shares > 0 && a.shares <= max, 'Invalid share quantity.')
    }
  }
}
export function marketApply(state, a, steps) {
  validate(state, a)
  const s = JSON.parse(JSON.stringify(state))
  const { actor: i } = s,
    p = s.players[i],
    id = a.id
  switch (a.type) {
    case 'roll':
      steps.roll(s, [...a.dice], a)
      break
    case 'bail':
      s.bank = money(c(s.bank) + 2500)
      add(s, i, -2500)
      p.locked = false
      emit(s, p.name + ' paid 25 to unlock the validator.')
      break
    case 'buy':
      acquire(s, p.position, i, c(listPrice(s, p.position)))
      break
    case 'ipo':
    case 'auction': {
      const ipo = a.type === 'ipo'
      if (ipo) {
        s.managed++
        s.ipoUsed = true
      }
      s.auction = {
        kind: ipo ? 'ipo' : 'asset',
        id: ipo ? id : p.position,
        seller: ipo ? i : -1,
        ...(ipo ? { shares: a.shares } : {}),
        price: ipo ? a.price : money(Math.ceil(c(listPrice(s, p.position)) / 2)),
        bid: 0,
        bidder: -1,
        bids: 0,
        passed: [],
        returnPhase: ipo ? s.phase : 'end',
      }
      s.phase = 'auction'
      emit(s, p.name + ' opened an auction for ' + label(s, s.auction.id) + '.')
      advance(s)
      break
    }
    case 'bid':
      s.auction.bids++
      s.auction.bid = a.amount
      s.auction.bidder = i
      emit(s, p.name + ' bid ' + fmt(a.amount) + '.')
      advance(s)
      break
    case 'pass':
      s.auction.passed.push(i)
      advance(s)
      break
    case 'sell':
      steps.sell(s, id)
      s.managed++
      break
    case 'stake':
      build(s, id, i)
      s.managed++
      emit(
        s,
        p.name +
          ' built ' +
          (s.tiles[id].level === 5 ? 'a Validator hub' : 'a node') +
          ' on ' +
          label(s, id) +
          '.',
      )
      break
    case 'unstake': {
      const amount = c(stakeRefund(s, id, i))
      s.tiles[id].stakes.pop()
      s.tiles[id].level--
      add(s, i, amount)
      s.bank = money(c(s.bank) - amount)
      s.managed++
      emit(s, p.name + ' unstaked on ' + label(s, id) + ' for ' + fmt(money(amount)) + '.')
      break
    }
    case 'buyAsset':
    case 'offer':
    case 'buyShares':
    case 'sellShares':
      s.managed++
      s.offer = { ...a, from: i, returnPhase: s.phase }
      s.phase = 'offer'
      s.actor = a.to
      break
    case 'accept':
    case 'decline': {
      const o = s.offer,
        buying = purchaseRequest(o.type)
      if (a.type === 'accept')
        transfer(s, o.id, buying ? i : o.from, buying ? o.from : i, o.shares, o.price)
      else emit(s, p.name + ' declined the offer.')
      s.phase = o.returnPhase
      s.actor = s.turn
      s.offer = null
      break
    }
    case 'market':
      tradeBatch(s, a.orders)
      // Declined lots also consume a receipt. Passes never use up a trade.
      for (const o of a.orders) if (o) s.marketBatches[o.seat]++
      break
    case 'end':
      s.marketBatches = zeros(s)
      steps.endTurn(s)
      break
  }
  return audit(s)
}

// Estimate the immediate exposure of a title to other seats' next rolls,
// then average later visits across the track. No future dice or orders are read.
function visits(s, id, seat) {
  let v = 0
  for (const i of all(s))
    if (i !== seat) {
      const turns = s.maxRounds - s.round + Number(i > s.turn)
      if (turns <= 0) continue
      const p = s.players[i]
      const d = (id + BOARD.length - p.position) % BOARD.length
      const odds = p.locked && d % 2 ? 0 : Math.max(0, 6 - Math.abs(7 - d)) / 36
      v += odds + (turns - 1) / BOARD.length
    }
  return v
}
function fair(s, id, i, shares) {
  const t = s.tiles[id]
  const backed = (t.cash + money(refunds(t))) / Math.max(1, 100 - t.inventory)
  return (backed + (visits(s, id, i) * rent(s, id, 7)) / 100) * shares
}
export function marketBotOrder(s, i) {
  if (!s.marketMode || s.phase === 'over' || !s.players[i] || s.marketBatches[i] >= MARKET_BATCH_LIMIT)
    return null
  let best = 0.1,
    choice = null
  const wallet = s.players[i].balance
  for (const t of BOARD) {
    const id = t.id
    if (!network(id)) continue
    const tile = s.tiles[id],
      held = tile.shares[i]
    // Buy a controlling share or a discounted lot. Release holdings if
    // working cash is scarce or the sale beats the projected closing claim.
    const quantities = tile.issued ? [1, 3, 7, -1, -4, -10, -20] : [1, -1]
    for (const quantity of quantities) {
      if (held + quantity < 0 || tile.inventory - quantity < (tile.issued ? 1 : 2)) continue
      let quote
      try {
        quote = quoteOrder(s, id, i, quantity)
      } catch {
        continue
      }
      const buying = quantity > 0
      if (buying && quote.total > Math.max(0, wallet - 90)) continue
      const outside = sum(tile.shares),
        old = marketClaim(s, id, i)
      const after = tile.cash + (buying ? quote.gross : -quote.gross)
      const claim = (after * (held + quantity)) / (outside + quantity || 1)
      let gain = claim - old + (buying ? -quote.total : quote.total)
      if (tile.issued) {
        gain += (visits(s, id, i) * rent(s, id, 7) * quantity) / 100
        if (held === 80 && quantity === 1 && s.round < s.maxRounds) gain += 1
        if (held > 80 && held + quantity <= 80) gain -= 2
      } else if (buying && !held && s.round < s.maxRounds) {
        // A pre-title position only helps if someone is likely to land here.
        gain += (Math.min(1, visits(s, id, i)) * listPrice(s, id)) / 160
      }
      if (!buying && wallet < 70 && s.round < s.maxRounds) gain += quote.total * 1.3
      if (gain > best) {
        best = gain
        choice = { seat: i, id, quantity, limit: quote.limit }
      }
    }
  }
  return choice
}
export function marketBotBid(s, i) {
  const a = s.auction
  const value =
    a.kind === 'ipo'
      ? fair(s, a.id, i, a.shares) / 1.03
      : listPrice(s, a.id) * (network(a.id) ? 0.95 : 0.85)
  const limit = Math.min(value, s.players[i].balance - 55, bidLimit(s, i))
  return money(Math.max(0, Math.floor(limit * 100 + 1e-8)))
}
export function marketBotAction(s) {
  const choices = marketActions(s),
    action = (type) => choices.find((x) => x.type === type)
  const i = s.actor,
    wallet = s.players[i].balance
  if (s.phase === 'over') return null
  if (s.phase === 'offer') {
    const o = s.offer,
      buying = !purchaseRequest(o.type)
    const value = network(o.id)
      ? fair(s, o.id, i, o.shares)
      : liquidation(s, o.id) + rent(s, o.id, 7) * visits(s, o.id, i)
    const cost = network(o.id) ? money(fee(c(o.price))) : 0
    return action(
      (buying ? o.price + cost <= value && o.price + cost <= wallet - 40 : o.price - cost >= value)
        ? 'accept'
        : 'decline',
    )
  }
  if (s.phase === 'auction') {
    const bid = action('bid')
    if (!bid) return action('pass')
    return bid.amount <= marketBotBid(s, i) ? bid : action('pass')
  }
  if (s.phase === 'buy') {
    const id = s.players[i].position
    const cost = listPrice(s, id)
    const expected = visits(s, id, i) * rent(s, id, 7)
    return action('buy') &&
      cost <= wallet - 75 &&
      (network(id) ? expected > 0 : expected > cost * 0.18 || BOARD[id].kind === 'exchange')
      ? action('buy')
      : action('auction')
  }
  if (s.phase === 'roll')
    return action('bail') && wallet > 200 && s.round < s.maxRounds ? action('bail') : action('roll')
  for (const a of choices)
    if (a.type === 'stake') {
      const cost = stakePrice(s, a.id, i)
      if (wallet >= cost + 90 && visits(s, a.id, i) * marketRent(s, a.id) * 0.75 > cost * 0.2) return a
    }
  if (wallet < 50 && s.round < s.maxRounds && action('ipo')) return action('ipo')
  return action('end')
}
