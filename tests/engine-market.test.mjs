import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BOARD,
  createGame,
  createIpoGame,
  applyAction,
  legalActions,
  botAction,
  marketScores,
  settlementBalances,
  marketSpot,
  marketClaim,
  marketBotOrder,
  MARKET_BATCH_LIMIT,
  marketCash,
  marketShares,
  tradedSeats,
  offerSeats,
  assertShareSupply,
  listPrice,
  quoteOrder,
  validateOrder,
  auditMarket,
  rent,
  splitShares,
  stakeCost,
  totalStaked,
  unstakeValue,
  canIPO,
  sharesOf,
  availableBank,
  bidLimit,
} from '../src/engine.js'
import { chance, marketChance } from '../src/events.js'

const game = (n = 3, rounds = 12) =>
  createGame(['A', 'B', 'C', 'D'].slice(0, n), rounds, { marketMode: true })
const cents = (n) => Math.round(n * 100)
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const act = (s, type, data = {}) => applyAction(s, { type, ...data })
const order = (seat, id, quantity, limit = quantity > 0 ? 9999 : 0.01) => ({ seat, id, quantity, limit })
// Fixtures fix only the turn/landing; purchases, cash and settlement all
// flow through the real engine. A two-pip roll cannot bypass the market die.
const stage = (s, seat, phase) => ({ ...s, turn: seat, actor: seat, phase, managed: 0, ipoUsed: false })
const trade = (s, ...orders) =>
  act(s, 'market', {
    orders: s.players.map((_, i) => orders.find((o) => o.seat === i) ?? null),
  })
function end(s, ...orders) {
  const ready = stage(s, s.turn, 'end')
  return act(orders.length ? trade(ready, ...orders) : ready, 'end')
}
function land(s, seat, id, marketCard = 0, marketDie = 1) {
  s = structuredClone(stage(s, seat, 'roll'))
  s.players[seat].position = (id + 38) % 40
  s.players[seat].locked = false
  return act(s, 'roll', { dice: [1, 1], marketDie, marketCard })
}
const buy = (s, i, id) => act(land(s, i, id), 'buy')
function check(s) {
  assert.equal(sum(settlementBalances(s)), 1000 * s.players.length)
  assert.equal(auditMarket(s), s)
  const wallets = sum(s.players.map((p) => cents(p.balance)))
  const reserves = sum(s.tiles.map((t) => cents(t.cash || 0)))
  assert.equal(wallets + reserves + cents(s.bank), 100000 * s.players.length + cents(s.revaluation))
  for (const t of s.tiles)
    if (t.shares) assert.equal(sum(t.shares) + t.inventory + (t.issued ? 0 : 80), 100)
}

function transition(s, action, participants) {
  const next = applyAction(s, action)
  assert.deepEqual(tradedSeats(s, action, next), participants)
  if (action.type === 'accept') {
    assert.deepEqual(offerSeats(s), participants)
    assert.deepEqual(offerSeats(s, s.offer), participants)
  }
  assertShareSupply(next)
  return next
}

test('standard games and archived Chance draws keep their original schema', () => {
  const normal = createGame(['A', 'B'], 12)
  assert.deepEqual(normal, createGame(['A', 'B'], 12, { marketMode: false }))
  assert(!('marketMode' in normal))
  assert.equal(chance.length, 9)
  assert.equal(BOARD[4].cards, chance)
  assert.deepEqual(marketChance.map((t) => t.effect).slice(-2), ['bull', 'bear'])
  assert.deepEqual(game(2), createGame({ marketMode: true, names: ['A', 'B'], maxRounds: 12 }))
  assert.throws(() => act(normal, 'roll', { dice: [1, 1], marketCard: 10, marketDie: 1 }))
  for (const data of [
    { dice: [1, 1] },
    { dice: [1, 1], marketCard: 11, marketDie: 2 },
    { dice: [1, 1], marketCard: 0, marketDie: 0 },
    { dice: [1, 1], marketCard: 10, marketDie: 7 },
  ])
    assert.throws(() => act(game(), 'roll', data))
  assert.throws(() => act(game(), 'buyCard'))
})

test('all 27 opening quotes satisfy the exact fourth power invariant; only real cash is claimable', () => {
  const s = game()
  const networks = BOARD.filter((t) => t.kind === 'property')
  assert.equal(networks.length, 27)
  for (const { id, price } of networks) {
    assert.equal(marketSpot(s, id), price / 80)
    assert.equal(marketClaim(s, id, 0), 0)
    for (const q of [1, 5, 18]) {
      const quote = quoteOrder(s, id, 0, q)
      const y = BigInt(cents(price)),
        next = y + BigInt(cents(quote.gross))
      const target = 20n * y ** 4n
      assert(next ** 4n * BigInt(20 - q) >= target)
      assert((next - 1n) ** 4n * BigInt(20 - q) < target)
      const a = end(s, order(0, id, q, quote.limit))
      assert.equal(a.tiles[id].issued, false)
      assert.equal(a.tiles[id].inventory, 20 - q)
      assert.equal(sharesOf(a, id, 0), q)
      assert.equal(marketClaim(a, id, 0), quote.gross)
      assert.equal(a.bank, quote.fee)
      const b = end(a, order(0, id, -q))
      assert.equal(b.tiles[id].cash, 0)
      assert.equal(b.tiles[id].inventory, 20)
      assert(b.players[0].balance < 1000)
      check(b)
    }
    assert.throws(() => quoteOrder(s, id, 1, 19))
    assert.throws(() => quoteOrder(s, id, 1, -1))
  }
})

test('title deposits activate the pre-market without creating extra shares or price jumps', () => {
  const s = end(game(), order(0, 2, 6))
  const spot = marketSpot(s, 2)
  const a = buy(s, 1, 2)
  assert.equal(marketSpot(a, 2), spot)
  assert.deepEqual(a.tiles[2].shares, [6, 80, 0])
  assert.equal(a.tiles[2].inventory, 14)
  assert.equal(a.players[1].balance, 910)
  assert.equal(cents(a.tiles[2].cash), cents(s.tiles[2].cash) + 9000)
  assert.throws(() => act(a, 'sell', { id: 2 }))
  const b = end(a, order(1, 2, 13))
  assert.equal(b.tiles[2].inventory, 1)
  assert.throws(() => quoteOrder(b, 2, 1, 1))
  check(b)
})

test('batches net opposing lots and split one price with deterministic cent remainders', () => {
  const s = buy(game(4), 0, 2)
  const quote = quoteOrder(s, 2, 1, 3)
  const a = end(s, order(0, 2, -5), order(1, 2, 4), order(2, 2, 4), order(3, 2, -1))
  assert(a.lastBatch.slice(0, 3).every((r) => r.filled))
  assert.match(a.lastBatch[3].error, /shares/i)
  assert.deepEqual(a.tiles[2].shares, [75, 4, 4, 0])
  assert.equal(cents(a.tiles[2].cash), 9000 + cents(quote.gross))
  const [sell, one, two] = a.lastBatch
  assert(Math.abs(cents(one.gross) - cents(two.gross)) <= 1)
  assert(Math.abs(cents(one.gross) * 5 - cents(sell.gross) * 4) <= 5)
  const b = end(a, order(1, 2, -4), order(3, 2, 4))
  assert.equal(b.lastBatch[1].gross, b.lastBatch[3].gross)
  assert.equal(a.tiles[2].cash, b.tiles[2].cash)
  assert.equal(a.tiles[2].inventory, b.tiles[2].inventory)
  check(b)
})

test('no malformed order can borrow a seat, force a price, or bypass the inventory cap', () => {
  const s = stage(game(), 0, 'end')
  const good = order(0, 2, 3)
  for (const change of [
    { seat: 1 },
    { quantity: 0 },
    { id: 5 },
    { quantity: 0.1 },
    { limit: -1 },
    { limit: NaN },
    { limit: 0.001 },
    { fee: 0 },
  ])
    assert.throws(() => validateOrder(s, { ...good, ...change }, 0))
  assert.throws(() => act(s, 'end', { orders: [null, good, null] }))
  assert.throws(() => act(s, 'end', { orders: [good] }))
  assert.throws(() => act(s, 'end', { orders: [good, null, null] }))
  assert.throws(() => act(s, 'market', { orders: [null, good, null] }))
  assert.throws(() => act(s, 'market', { orders: [good] }))
  assert.throws(() => act(s, 'market', { orders: [null, null, null] }))
  assert.throws(() => act(s, 'market', { orders: [good, null, null], advance: true }))
  assert.throws(() => act(createGame(), 'market', { orders: [good, null, null] }))
  const a = end(s, order(0, 2, 2, 0.01), order(1, 2, 3), order(2, 39, 18, 0.01))
  assert.equal(a.lastBatch[1].filled, true)
  assert.match(a.lastBatch[0].error, /limit/i)
  assert.match(a.lastBatch[2].error, /limit/i)
  assert.deepEqual(a.tiles[2].shares, [0, 3, 0])
  for (const turn of [0, 1]) {
    const b = end(stage(s, turn, 'end'), order(0, 2, 11), order(1, 2, 11))
    assert.equal(b.lastBatch[turn].filled, true)
    assert.equal(b.lastBatch[1 - turn].filled, false)
    assert.equal(b.tiles[2].inventory, 9)
  }
})

test('exchange holders receive fees by titles owned; fee funds cannot finance same-batch purchases', () => {
  let s = buy(game(), 0, 5)
  s = buy(s, 0, 15)
  s = buy(s, 1, 19)
  const a = end(s, order(2, 39, 15))
  const f = cents(a.lastBatch[2].fee)
  assert.equal(sum(a.fees.map(cents)), f)
  assert.equal(cents(a.fees[0]), Math.round((f * 2) / 3))
  assert.equal(a.fees[2], 0)
  assert.equal(s.bank, a.bank)
  const b = end(a, order(2, 39, -15))
  assert(b.fees[1] > a.fees[1])
  check(b)
  const rich = structuredClone(s)
  rich.players[2].balance += rich.players[0].balance
  rich.players[0].balance = 0
  const d = end(rich, order(0, 2, 1), order(2, 39, 18))
  assert.match(d.lastBatch[0].error, /cash/i)
  assert(d.players[0].balance > 0)
  check(d)
})

test('operator self-rent pays the reserve; net shareholder payments split without overdrafts', () => {
  const s = buy(game(), 0, 21)
  assert.equal(rent(s, 21), 80)
  assert.deepEqual(splitShares(s, 21, 80), [64, 0, 0])
  const a = land(s, 0, 21)
  assert.equal(a.players[0].balance, 784)
  assert.equal(a.tiles[21].cash, 216)
  const b = land(a, 1, 21)
  assert.equal(b.players[0].balance, 848)
  assert.equal(b.players[1].balance, 920)
  assert.equal(b.tiles[21].cash, 232)
  let d = end(b, order(2, 21, 5))
  const before = d.tiles[21].cash
  d.players[1].balance += d.players[2].balance - 1
  d.players[1].balance = +d.players[1].balance.toFixed(2)
  d.players[2].balance = 1
  const sale = quoteOrder(d, 21, 2, -5)
  const e = land(d, 2, 21)
  assert.equal(e.players[2].balance, 0)
  assert.equal(sharesOf(e, 21, 2), 0)
  assert.equal(cents(e.bank) - cents(d.bank), cents(sale.fee))
  // The 5% self-credit and the 15% reserve are frozen at landing. After an
  // emergency sale, only 15/95 of funds recovered go back into that reserve.
  const retained = Math.round(((100 + cents(sale.total)) * 15) / 95)
  assert.equal(cents(e.tiles[21].cash) - cents(before), retained - cents(sale.gross))
  check(e)
})

test('poor visitors cover net rent from venues then minimal relay lots, never forced by loss cards', () => {
  const poor = (s, n) => {
    s = structuredClone(s)
    s.players[1].balance = (cents(s.players[1].balance) + cents(s.players[0].balance) - cents(n)) / 100
    s.players[0].balance = n
    return s
  }
  const a = poor(buy(buy(game(), 0, 21), 1, 5), 14)
  const quote = quoteOrder(a, 21, 0, -1)
  assert(quote.total > 2)
  const b = land(a, 0, 21)
  assert.equal(sharesOf(b, 21, 0), 79)
  assert.equal(cents(b.players[0].balance), cents(quote.total) - 200)
  assert.equal(cents(b.fees[1]), cents(quote.fee))
  assert.equal(cents(b.tiles[21].cash), 21600 - cents(quote.gross))
  check(b)
  const venue = land(poor(a, 18), 0, 5)
  assert.equal(sharesOf(venue, 21, 0), 79)
  assert.equal(cents(venue.players[0].balance), cents(quote.total) - 200)
  assert.equal(
    cents(venue.players[1].balance) - cents(poor(a, 18).players[1].balance),
    2000 + cents(quote.fee),
  )
  const withVenue = poor(buy(buy(game(), 0, 21), 0, 15), 0)
  const sold = land(withVenue, 0, 21)
  assert.equal(sold.tiles[15].owner, -1)
  assert.equal(sharesOf(sold, 21, 0), 80)
  assert.equal(sold.players[0].balance, 128)
  const card = land(a, 0, 4, 0)
  assert.equal(sharesOf(card, 21, 0), 80)
  assert.equal(card.players[0].balance, 0)
  for (const s of [venue, sold, card]) check(s)
})

test('IPO auctions existing shares and direct offers charge 3% per side; no reissuance', () => {
  const s = buy(game(2), 0, 21)
  assert(canIPO(s, 21))
  assert.throws(() => act(s, 'ipo', { id: 21, shares: 81, price: 100 }))
  const a = act(s, 'ipo', { id: 21, shares: 40, price: 100 })
  assert.equal(bidLimit(a), 970.87)
  assert.throws(() => act(a, 'bid', { amount: 970.88 }))
  const b = act(a, 'bid', { amount: 100 })
  assert.deepEqual(b.tiles[21].shares, [40, 40])
  assert.equal(b.bank, 6)
  assert.deepEqual(
    b.players.map((p) => p.balance),
    [897, 897],
  )
  assert.equal(b.tiles[21].cash, 200)
  assert(!canIPO(b, 21))
  const offer = act(b, 'sellShares', { id: 21, to: 1, shares: 40, price: 100 })
  const d = act(offer, 'accept')
  assert.equal(d.tiles[21].owner, 1)
  assert.deepEqual(d.tiles[21].shares, [0, 80])
  assert.equal(d.bank, 12)
  const e = act(act(d, 'buyShares', { id: 21, to: 1, shares: 40, price: 100 }), 'accept')
  assert.equal(e.tiles[21].owner, 1)
  assert.deepEqual(e.tiles[21].shares, [40, 40])
  check(e)
})

test('all three titles need 81+ to build and release. Historical stake costs survive revaluation', () => {
  let s = createIpoGame(['A', 'B'], 12, { marketMode: true })
  assert.equal(s.phase, 'roll')
  assert.equal(s.players[0].balance, 591.37)
  assert.equal(stakeCost(s, 2), 45)
  assert.equal(unstakeValue(s, 2), 36)
  s = act(s, 'stake', { id: 2 })
  assert.equal(totalStaked(s, 2), 90)
  let a = end(s, order(0, 3, -1))
  assert.equal(stakeCost(a, 2, 0), 0)
  assert.equal(unstakeValue(a, 2), 0)
  assert.throws(() => act(stage(a, 0, 'roll'), 'unstake', { id: 2 }))
  a = end(a, order(0, 3, 1))
  a = land(a, 0, 4, 9, 6)
  assert.equal(stakeCost(a, 2), 49.5)
  assert.equal(unstakeValue(a, 2), 36)
  a = act(a, 'stake', { id: 2 })
  assert.equal(totalStaked(a, 2), 139.5)
  assert.equal(unstakeValue(a, 2), 39.6)
  a = act(a, 'unstake', { id: 2 })
  assert.equal(totalStaked(a, 2), 90)
  check(a)
})

test('independent Chance die moves all 27 prices, rents and funded reserves exactly once; no Community trigger', () => {
  const s = buy(end(game(), order(1, 3, 9)), 0, 21)
  for (const card of [9, 10])
    for (let die = 1; die <= 6; die++) {
      const a = land(s, 2, 36, card, die)
      const pct = (card === 9 ? 1 : -1) * (4 + die)
      assert.equal(a.card.percent, pct)
      assert.equal(a.card.face, die)
      assert.deepEqual(
        a.players.map((p) => p.balance),
        s.players.map((p) => p.balance),
      )
      for (const t of BOARD.filter((t) => t.kind === 'property')) {
        assert.equal(cents(listPrice(a, t.id)), t.price * (100 + pct))
        assert.equal(cents(rent(a, t.id)), (cents(rent(s, t.id)) * (100 + pct)) / 100)
        assert.equal(
          cents(a.tiles[t.id].cash),
          Math.round((cents(s.tiles[t.id].cash) * (100 + pct)) / 100),
        )
      }
      check(a)
    }
  const doubled = land(land(s, 1, 4, 9, 6), 1, 4, 10, 6)
  assert.equal(doubled.marketIndex, 0.99)
  assert.equal(doubled.tiles[21].cash, 198)
  assert.equal(land(s, 1, 14, 10, 6).marketIndex, 1)
})

test('issuer and pre-title reserve claims settle directly with no exchange or trade fee', () => {
  let s = buy(game(3), 0, 21)
  s = end(s, order(0, 21, -40), order(2, 2, 5))
  s = end(s, order(1, 21, 10))
  assert.equal(marketClaim(s, 21, 1), 31.81)
  assert.equal(marketClaim(s, 2, 2), s.tiles[2].cash)
  const scores = marketScores(s)
  const weights = settlementBalances(s)
  s.round = s.maxRounds
  const a = end(stage(s, 2, 'end'))
  assert.equal(a.phase, 'over')
  assert.deepEqual(
    a.players.map((p) => p.balance),
    scores,
  )
  assert.deepEqual(settlementBalances(a), weights)
  assert.deepEqual(a.fees, s.fees)
  assert(a.tiles.every((t) => !t.cash && t.owner === -1))
  assert.throws(() => quoteOrder(a, 2, 0, 1))
  check(a)
})

test('auction deposits are backed at actual bid, and venue sales refund only funded cents', () => {
  const s = end(game(2), order(0, 2, 4))
  const p = act(land(s, 0, 2), 'auction')
  const a = act(act(p, 'bid', { amount: 45.91 }), 'pass')
  assert.deepEqual(a.tiles[2].shares, [4, 80])
  assert.equal(cents(a.tiles[2].cash), cents(s.tiles[2].cash) + 4591)
  let b = act(act(act(land(a, 0, 5), 'auction'), 'bid', { amount: 92.33 }), 'pass')
  const free = availableBank(b)
  const previous = cents(b.players[1].balance)
  b = act(stage(b, 1, 'end'), 'sell', { id: 5 })
  assert.equal(b.tiles[5].owner, -1)
  assert.equal(cents(b.players[1].balance), previous + 7386)
  assert.equal(availableBank(b), free)
  check(b)
})

test('a full schedule of repeated bull or bear draws keeps all funded credits accounted for', () => {
  for (const card of [9, 10]) {
    let s = buy(game(4, 32), 0, 39)
    s = end(s, order(1, 39, 5), order(2, 38, 12))
    for (let i = 0; i < 128; i++) s = land(s, i % 4, 4, card, 6)
    assert(s.marketIndex > 0 && (card === 9 ? s.marketIndex > 1 : s.marketIndex < 1))
    check(s)
    s.round = 32
    const final = end(stage(s, 3, 'end'))
    check(final)
    assert.equal(final.phase, 'over')
  }
})

test('two to four local bots complete replayable 12-round tables and clear real limit orders', () => {
  for (const n of [2, 3, 4]) {
    let s = game(n),
      moves = 0,
      filled = 0,
      rolls = 0
    while (s.phase !== 'over') {
      assert(++moves < 10000)
      let a = botAction(s)
      assert(legalActions(s).some((x) => x.type === a.type))
      if (a.type === 'roll') {
        rolls++
        a = {
          ...a,
          dice: [(rolls % 6) + 1, ((rolls * 3) % 6) + 1],
          marketDie: (rolls % 6) + 1,
          marketCard: rolls % 11,
        }
      }
      if (a.type === 'end') {
        const orders = s.players.map((_, i) => marketBotOrder(s, i))
        if (orders.some(Boolean)) {
          const pre = s
          s = act(pre, 'market', { orders })
          assert.deepEqual(s, act(pre, 'market', { orders: structuredClone(orders) }))
          filled += s.lastBatch.filter((x) => x?.filled).length
          check(s)
        }
      }
      const next = applyAction(s, a)
      assert.deepEqual(next, applyAction(s, JSON.parse(JSON.stringify(a))))
      check(next)
      s = next
    }
    assert.equal(rolls, n * 12)
    assert(filled > 0)
  }
})

test('immediate orders work before the first roll, on landing and before end without changing actors', () => {
  let s = game(3, 1)
  const quote = quoteOrder(s, 2, 2, 2)
  const a = trade(s, order(2, 2, 2, quote.limit))
  assert.equal(a.phase, 'roll')
  assert.equal(a.actor, 0)
  assert.equal(a.turn, 0)
  assert.equal(a.round, 1)
  assert.equal(a.managed, 0)
  assert.equal(sharesOf(a, 2, 2), 2)
  assert.equal(a.lastBatch[2].total, quote.total)
  assert.equal(sharesOf(s, 2, 2), 0)
  s = land(a, 0, 2)
  const b = trade(s, order(1, 2, 2, quote.limit))
  assert.equal(b.phase, 'buy')
  assert.equal(b.actor, 0)
  assert.match(b.lastBatch[1].error, /limit/)
  assert.deepEqual(b.players, s.players)
  assert.deepEqual(b.tiles, s.tiles)
  s = trade(act(b, 'buy'), order(2, 2, -1), order(0, 2, 1))
  assert.equal(s.phase, 'end')
  assert.deepEqual(s.tiles[2].shares, [81, 0, 1])
  const next = act(s, 'end')
  assert.equal(next.turn, 1)
  assert.deepEqual(next.lastBatch, s.lastBatch)
  const over = end(stage(next, 2, 'end'))
  assert.equal(over.phase, 'over')
  assert.throws(() => trade(over, order(1, 2, 1)))
  for (const t of [s, a, b, next, over]) check(t)
})

test('an independent per-seat receipt budget resets on turn change. Passes never consume it', () => {
  let s = game(4)
  assert.equal(MARKET_BATCH_LIMIT, 8)
  assert(4 * 32 * (68 + 4 * MARKET_BATCH_LIMIT) + 2 < 16000)
  for (let j = 0; j < MARKET_BATCH_LIMIT; j++) {
    s = trade(s, order(1, 2, 1, 0.01))
    assert(!s.lastBatch[1].filled)
  }
  assert.deepEqual(s.marketBatches, [0, 8, 0, 0])
  assert.throws(() => trade(s, order(1, 2, 1)), /limit/)
  assert.throws(() => validateOrder(s, order(1, 2, 1), 1), /limit/)
  assert.throws(() => quoteOrder(s, 2, 1, 1), /limit/)
  assert.equal(marketBotOrder(s, 1), null)
  s = trade(s, order(0, 2, 1), order(2, 2, 1), order(3, 2, 1))
  assert.deepEqual(s.marketBatches, [1, 8, 1, 1])
  assert.deepEqual(s.tiles[2].shares, [1, 0, 1, 1])
  s = act(land(s, 0, 20), 'end')
  assert.deepEqual(s.marketBatches, [0, 0, 0, 0])
  assert(trade(s, order(1, 2, 1)).lastBatch[1].filled)
})

test('a pending title auction protects bid funds while other seats trade the same network', () => {
  let s = act(land(game(), 0, 21), 'auction')
  s = act(s, 'bid', { amount: 850 })
  assert.equal(s.actor, 2)
  assert.equal(marketCash(s, 1), 150)
  assert.throws(() => quoteOrder(s, 39, 1, 18), /reserved/)
  const b = trade(s, order(1, 39, 18), order(2, 21, 5))
  assert.match(b.lastBatch[1].error, /reserved/)
  assert.equal(b.lastBatch[2].filled, true)
  assert.equal(b.phase, 'auction')
  assert.equal(b.actor, 2)
  assert.deepEqual(b.auction, s.auction)
  const c = act(b, 'bid', { amount: 935 })
  assert.equal(marketCash(c, 1), 1000)
  assert.equal(c.phase, 'end')
  assert.equal(cents(marketCash(c, 2)), cents(b.players[2].balance) - 93500)
  assert.equal(c.tiles[21].owner, 2)
  assert.deepEqual(c.tiles[21].shares, [0, 0, 85])
  check(c)
})

test('IPO reserves the offered shares and high bid including fees while unlocked lots remain tradable', () => {
  let s = buy(game(), 0, 21)
  s = act(s, 'ipo', { id: 21, shares: 60, price: 100 })
  s = act(s, 'bid', { amount: 850 })
  assert.equal(s.phase, 'auction')
  assert.equal(marketCash(s, 1), 124.5)
  assert.equal(marketShares(s, 21, 0), 20)
  assert.throws(() => quoteOrder(s, 21, 0, -21), /reserved/)
  const denied = trade(s, order(1, 39, 18), order(0, 21, -21))
  assert.match(denied.lastBatch[0].error, /reserved/)
  assert.match(denied.lastBatch[1].error, /reserved/)
  const traded = trade(denied, order(0, 21, -20), order(1, 21, 1))
  assert.deepEqual(traded.tiles[21].shares, [60, 1, 0])
  assert.equal(marketShares(traded, 21, 0), 0)
  assert.equal(traded.actor, 2)
  const final = act(traded, 'pass')
  assert.deepEqual(final.tiles[21].shares, [0, 61, 0])
  assert.equal(final.tiles[21].owner, 1)
  assert.equal(final.players[1].balance, marketCash(traded, 1))
  check(final)
})

test('both directions of share offers and direct venue offers preserve their terms amid offturn trades', () => {
  for (const type of ['sellShares', 'buyShares', 'offer']) {
    const venue = type === 'offer'
    const id = venue ? 5 : 21
    const seller = type === 'buyShares' ? 1 : 0
    const buyer = 1 - seller
    const start = stage(buy(game(), seller, id), 0, 'end')
    const proposed = act(start, type, { id, to: 1, price: 900, ...(venue ? {} : { shares: 40 }) })
    assert.equal(marketCash(proposed, buyer), venue ? 100 : 73)
    if (!venue) assert.equal(marketShares(proposed, id, seller), 40)
    const traded = trade(
      proposed,
      order(buyer, 39, 18),
      order(2, 1, 1),
      ...(venue ? [] : [order(seller, 21, -41)]),
    )
    assert.match(traded.lastBatch[buyer].error, /reserved/)
    if (!venue) assert.match(traded.lastBatch[seller].error, /reserved/)
    assert.deepEqual(traded.offer, proposed.offer)
    assert(traded.lastBatch[2].filled)
    assert.equal(traded.actor, 1)
    const accepted = act(traded, 'accept')
    const declined = act(traded, 'decline')
    assert.equal(marketCash(declined, buyer), 1000)
    assert.equal(accepted.players[buyer].balance, venue ? 100 : 73)
    assert.equal(sharesOf(accepted, id, buyer), venue ? 100 : 40)
    assert.equal(sharesOf(declined, id, buyer), 0)
    check(accepted)
    check(declined)
  }
})

test('trade cooldown attribution counts only voluntary fills in a mixed multi-seat batch', () => {
  let s = game(4)
  s = transition(
    s,
    { type: 'market', orders: [null, order(1, 2, 4), order(2, 2, 1, 0.01), order(3, 2, 1)] },
    [1, 3],
  )
  s = transition(s, { type: 'market', orders: [order(0, 2, 4), order(1, 2, -4), null, null] }, [0, 1])
  s = transition(s, { type: 'market', orders: [null, null, order(2, 2, -1), null] }, [])
  s = transition(s, { type: 'roll', dice: [1, 1], marketCard: 0, marketDie: 2 }, [])
  s = transition(s, { type: 'buy' }, [])
  assert.equal(sharesOf(s, 2, 0), 84)
  transition(s, { type: 'end' }, [])
  const poor = buy(game(2), 0, 21)
  poor.players[0].balance = 0
  poor.players[1].balance = 1800
  poor.players[0].position = 19
  const forced = transition(
    stage(poor, 0, 'roll'),
    { type: 'roll', dice: [1, 1], marketCard: 0, marketDie: 2 },
    [],
  )
  assert(sharesOf(forced, 21, 0) < 80)
})

test('both sides count once at an IPO award or agreed share trade, not on proposal, bid or rejection', () => {
  for (const marketMode of [false, true]) {
    const start = createIpoGame(['A', 'B', 'C'], 12, { marketMode })
    const a = transition(start, { type: 'ipo', id: 2, shares: 20, price: 100 }, [])
    const b = transition(a, { type: 'bid', amount: 100 }, [])
    assert.equal(b.actor, 2)
    const sold = transition(b, { type: 'pass' }, [0, 1])
    assert.equal(sharesOf(sold, 2, 1), 20)
    const offered = transition(sold, { type: 'sellShares', id: 2, shares: 10, to: 2, price: 5 }, [])
    transition(offered, { type: 'decline' }, [])
    const accepted = transition(offered, { type: 'accept' }, [0, 2])
    const request = transition(accepted, { type: 'buyShares', id: 2, shares: 10, to: 2, price: 5 }, [])
    transition(request, { type: 'accept' }, [0, 2])
    const noBid = transition(a, { type: 'pass' }, [])
    transition(noBid, { type: 'pass' }, [])
    const winner = transition(noBid, { type: 'bid', amount: 100 }, [0, 2])
    assert.equal(sharesOf(winner, 2, 2), 20)
    const initial = transition(
      createGame(['A', 'B'], 12, { marketMode }),
      {
        type: 'roll',
        dice: [1, 1],
        ...(marketMode ? { marketCard: 0, marketDie: 1 } : {}),
      },
      [],
    )
    const title = transition(initial, { type: 'auction' }, [])
    const bid = transition(title, { type: 'bid', amount: 100 }, [])
    transition(bid, { type: 'pass' }, [])
  }
})

test('a listed standard network can change hands as one existing 100-share lot', () => {
  const s = createIpoGame(['A', 'B'])
  assert.deepEqual(offerSeats(s), [])
  const privateSale = transition(s, { type: 'offer', id: 2, to: 1, price: 100 }, [])
  transition(privateSale, { type: 'accept' }, [])
  const venue = transition(buy(game(2), 0, 5), { type: 'offer', id: 5, to: 1, price: 100 }, [])
  transition(venue, { type: 'accept' }, [])
  const open = transition(s, { type: 'ipo', id: 2, shares: 99, price: 100 }, [])
  const sold = transition(open, { type: 'bid', amount: 100 }, [0, 1])
  const back = transition(sold, { type: 'buyShares', id: 2, to: 1, shares: 99, price: 100 }, [])
  const whole = transition(back, { type: 'accept' }, [0, 1])
  assert.deepEqual(whole.tiles[2].shares, [100, 0])
  transition(s, { type: 'sell', id: 2 }, [])
  transition(whole, { type: 'sell', id: 2 }, [0])
  for (const terms of [{ type: 'offer' }, { type: 'sellShares', shares: 100 }]) {
    const move = transition(whole, { ...terms, id: 2, to: 1, price: 100 }, [])
    const transferred = transition(move, { type: 'accept' }, [0, 1])
    assert.deepEqual(transferred.tiles[2].shares, [0, 100])
  }
  assert.throws(() => act(whole, 'sellShares', { id: 2, to: 1, shares: 101, price: 100 }))
})

test('whole shares span the pre-landing bank lot, relay and every subsequent transfer', () => {
  const a = trade(game(2), order(0, 2, 18))
  assert.deepEqual(a.tiles[2].shares, [18, 0])
  const b = trade(buy(a, 0, 2), order(0, 2, 1))
  assert.deepEqual(b.tiles[2].shares, [99, 0])
  const denied = trade(b, order(0, 2, 1))
  assert(!denied.lastBatch[0].filled)
  assert.equal(denied.tiles[2].inventory, 1)
  const c = act(act(b, 'sellShares', { id: 2, to: 1, shares: 99, price: 20 }), 'accept')
  assert.deepEqual(c.tiles[2].shares, [0, 99])
  const d = act(act(c, 'buyShares', { id: 2, to: 1, shares: 99, price: 20 }), 'accept')
  assert.deepEqual(d.tiles[2].shares, [99, 0])
  for (const shares of [0, 1.1, '2', null, 100, 101, -1]) {
    for (const state of [a, b])
      assert.throws(() => act(state, 'sellShares', { id: 2, to: 1, shares, price: 20 }))
    assert.throws(() => act(c, 'buyShares', { id: 2, to: 1, shares, price: 20 }))
    assert.throws(() => act(b, 'ipo', { id: 2, shares, price: 20 }))
  }
  for (const quantity of [0, 1.1, -1.1, '2', null, 100, -100, 101, -101])
    assert.throws(() => trade(a, order(1, 2, quantity)))
  for (const state of [a, b, c, d]) check(state)
})

test('the fixed supply rejects fabricated, fractional and missing positions before settlement', () => {
  const s = buy(game(2), 0, 2)
  for (const patch of [
    { shares: [80.5, 0.5], inventory: 19 },
    { shares: [81, 0] },
    { shares: [79, 0] },
    { shares: [101, -21] },
    { shares: [80, 0, 0] },
    { shares: [80, ,] },
    { shares: [80, 0], inventory: 20.1 },
    { shares: [0, 80] },
    { issued: 1 },
    { issued: false },
  ]) {
    const bad = structuredClone(s)
    Object.assign(bad.tiles[2], patch)
    assert.throws(() => auditMarket(bad))
    assert.throws(() => act(bad, 'end'))
  }
  const bad = createIpoGame(['A', 'B'])
  bad.tiles[2].shares = [10.5, 89.5]
  assert.throws(() => assertShareSupply(bad))
})
