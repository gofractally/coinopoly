import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BOARD,
  applyAction,
  auctionCost,
  auctionLimit,
  auctionWinner,
  auditMarket,
  availableBank,
  botAction,
  botAuctionBid,
  createGame,
  createIpoGame,
  minBid,
  sellValue,
  sharesOf,
  totalStaked,
  tradedSeats,
} from '../src/engine.js'

const names = ['A', 'B', 'C', 'D']
const move = (s, type, options = {}) => applyAction(s, { type, ...options })
const resolve = (s, bids) => move(s, 'award', { bids })
const start = (marketMode, seats = 4, tutorial = false) =>
  (tutorial ? createIpoGame : createGame)(names.slice(0, seats), 12, { marketMode })
function landing(s, id = 2) {
  const staged = structuredClone(s)
  staged.players[s.actor].position = (id + 38) % 40
  return move(staged, 'roll', { dice: [1, 1], ...(s.marketMode ? { marketCard: 1, marketDie: 4 } : {}) })
}
const trade = (s, i, id, quantity) =>
  move(s, 'market', {
    orders: s.players.map((_, j) =>
      j === i ? { seat: i, id, quantity, limit: quantity > 0 ? 1000 : 0.01 } : null,
    ),
  })
const c = (x) => Math.round(100 * x)
const both = [false, true]

test('highest offer wins in one step regardless of the sequential actor, including a bid by the visitor', () => {
  for (const market of both)
    for (const n of [2, 3, 4]) {
      const s = move(landing(start(market, n)), 'auction')
      const snapshot = structuredClone(s)
      for (let i = 0; i < n; i++) {
        const bids = s.players.map((_, j) => (j === i ? 115 : 85))
        assert.equal(auctionWinner(s, bids), i)
        const a = resolve(s, bids)
        assert.equal(a.tiles[2].owner, i)
        assert.equal(a.actor, s.turn)
        assert.equal(a.phase, 'end')
        assert.equal(a.auction, null)
        assert.deepEqual(
          a.players.map((p) => p.balance),
          bids.map((_, j) => (i === j ? 885 : 1000)),
        )
        assert.equal(sharesOf(a, 2, i), market ? 80 : 100)
        assert.equal(market ? a.tiles[2].cash : a.bank, 115)
        assert.deepEqual(tradedSeats(s, { type: 'award', bids }, a), [])
        assert.throws(() => resolve(a, bids))
      }
      assert.deepEqual(snapshot, s)
    }
})

test('clockwise tie priority rotates by round and turn and skips seats that passed', () => {
  for (const market of both)
    for (const n of [2, 3, 4])
      for (let turn = 0; turn < n; turn++)
        for (let round = 1; round <= n; round++) {
          const s = move(landing({ ...start(market, n), actor: turn, turn, round }), 'auction')
          const bids = Array(n).fill(65),
            seat = (round - 1 + turn) % n
          assert.equal(auctionWinner(s, bids), seat)
          bids[seat] = 0
          assert.equal(auctionWinner(s, bids), (seat + 1) % n)
          assert.equal(resolve(s, bids).tiles[2].owner, (seat + 1) % n)
        }
})

test('all-pass close leaves the property unclaimed or the IPO unsold and unlocks the normal turn', () => {
  for (const market of both) {
    for (const s of [
      move(landing(start(market)), 'auction'),
      move(start(market, 4, true), 'ipo', { id: 2, shares: 25, price: 100 }),
    ]) {
      const bids = [0, 0, 0, 0]
      assert.equal(auctionWinner(s, bids), -1)
      const a = resolve(s, bids)
      assert.deepEqual(a.players, s.players)
      assert.deepEqual(a.tiles, s.tiles)
      assert.equal(a.phase, s.auction.returnPhase)
      assert.equal(a.actor, s.turn)
      assert.equal(a.ipoUsed, s.auction.kind === 'ipo')
      assert.deepEqual(tradedSeats(s, { type: 'award', bids }, a), [])
      assert.throws(() => resolve(a, bids))
    }
  }
})

test('every bid, including losing bids, must fit its seat, precision and opening amount', () => {
  for (const market of both) {
    const original = landing(start(market))
    const s = move(original, 'auction')
    const good = [45, 50, 60, 0]
    assert.equal(minBid(s), 45)
    assert.throws(() => resolve(original, good))
    for (const bids of [[45, 50, 60], [45, 50, 60, 0, 0], [45, , 60, 0], 'bad', null])
      assert.throws(() => resolve(s, bids))
    for (const bad of [
      true,
      null,
      undefined,
      {},
      '45',
      NaN,
      Infinity,
      -1,
      44.99,
      1001,
      market ? 45.005 : 45.1,
    ]) {
      assert.throws(() => resolve(s, [bad, 50, 60, 0]))
    }
    assert.throws(() => move(s, 'award', { bids: good, winner: 0 }))
    assert.equal(auctionLimit(s, 4), 0)
    assert.equal(auctionLimit(s, -1), 0)
    assert.equal(auctionLimit(original, 0), 0)
    assert.equal(auctionWinner(s, [0, 0, 0, 1000]), 3)
    assert.throws(() => resolve(move(s, 'bid', { amount: 45 }), good))
    if (market) assert.equal(resolve(s, [50.02, 50.01, 0, 0]).tiles[2].cash, 50.02)
  }
})

test('IPO seller cannot bid, winning shares retain stake costs, only the trading pair gets a cooldown', () => {
  for (const market of both)
    for (const opening of ['roll', 'buy', 'end']) {
      const initial = start(market, 4, true)
      const before = opening === 'roll' ? initial : landing(initial, opening === 'buy' ? 7 : 20)
      const s = move(before, 'ipo', { id: 2, shares: 25, price: 100 })
      assert.equal(auctionLimit(s, 0), 0)
      assert.equal(botAuctionBid(s, 0), 0)
      assert.throws(() => resolve(s, [100, 0, 0, 0]))
      const bids = [0, 100, 120, 110]
      const a = resolve(s, bids)
      assert.equal(a.phase, opening)
      assert.equal(a.actor, 0)
      assert.equal(a.players[2].balance, market ? 876.4 : 880)
      assert.equal(c(a.players[0].balance) - c(s.players[0].balance), market ? 11640 : 12000)
      assert.equal(c(a.bank) - c(s.bank), market ? 720 : 0)
      assert.equal(sharesOf(a, 2, 2), 25)
      assert.equal(sharesOf(a, 2, 0), market ? 56 : 75)
      assert.equal(totalStaked(a, 2), totalStaked(initial, 2))
      assert.equal(a.tiles[2].owner, 0)
      assert.deepEqual(tradedSeats(s, { type: 'award', bids }, a), [0, 2])
      if (market) auditMarket(a)
    }
})

test('market IPO limit accounts for cent rounding and the budget at the signed head', () => {
  const s = move(start(true, 3, true), 'ipo', { id: 2, shares: 25, price: 100 })
  assert.equal(auctionLimit(s, 1), 970.87)
  assert.equal(auctionCost(s, 970.87), 1000)
  assert.equal(auctionCost(s, 970.88), 1000.01)
  assert.equal(auctionCost(s, 100.01), 103.02)
  assert.throws(() => resolve(s, [0, 970.88, 0]))
  assert.equal(resolve(s, [0, 970.87, 0]).players[1].balance, 0)
  const spent = trade(s, 1, 39, 5)
  assert(auctionLimit(spent, 1) < 970.87)
  assert.throws(() => resolve(spent, [0, 970.87, 900]))
  assert.equal(sharesOf(resolve(spent, [0, 0, 900]), 2, 2), 25)
  assert.match(trade(s, 0, 2, -57).lastBatch[0].error, /reserved/)
})

test('a pre-landing position and title bid share one funded reserve. Venues retain normal refund rules', () => {
  const staged = trade(start(true), 2, 2, 7)
  const s = move(landing(staged), 'auction')
  const a = resolve(s, [0, 45, 60.12, 0])
  assert.equal(sharesOf(a, 2, 2), 87)
  assert.equal(a.tiles[2].inventory, 13)
  assert.equal(c(a.tiles[2].cash) - c(s.tiles[2].cash), 6012)
  assert.equal(a.bank, s.bank)
  for (const market of both)
    for (const id of [5, 6]) {
      const s = move(landing(start(market), id), 'auction')
      const amount = market ? 108.16 : 108
      const a = resolve(s, [0, 0, amount, 0])
      assert.equal(auctionCost(s, amount), amount)
      assert.equal(a.tiles[id].basis, amount)
      assert.equal(sellValue(a, id), market ? 86.52 : 86)
      assert.equal(c(availableBank(a)), c(amount) - c(sellValue(a, id)))
    }
})

test('bots pick independent legal ceilings and pass below reserve or if excluded', () => {
  for (const market of both)
    for (const n of [2, 3, 4]) {
      for (const { id, kind, price } of BOARD.filter((t) => t.price)) {
        const s = move(landing(start(market, n), id), 'auction')
        const bids = s.players.map((_, i) => botAuctionBid(s, i))
        for (const [i, bid] of bids.entries()) {
          assert(!bid || (bid >= s.auction.price && bid <= auctionLimit(s, i)))
          if (market) assert.equal(c(bid), price * (kind === 'property' ? 95 : 85))
        }
        resolve(s, bids)
      }
      const s = move(start(market, n, true), 'ipo', { id: 2, shares: 1, price: 500 })
      assert.deepEqual(
        s.players.map((_, i) => botAuctionBid(s, i)),
        Array(n).fill(0),
      )
      const a = move(start(market, n, true), 'ipo', { id: 2, shares: 50, price: 1 })
      assert(botAuctionBid(a, 1) > 0)
      assert.equal(botAuctionBid(a, 0), 0)
      const actor = s.actor
      assert.deepEqual(botAction(s), { type: 'pass' })
      assert.equal(actor, s.actor)
    }
})
