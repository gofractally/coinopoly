import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAuction } from '../src/auction.js'
import { createGame, createIpoGame, applyAction, legalActions, quoteOrder } from '../src/engine.js'
import { practice } from '../src/protocol.js'
import { verifyProof } from '../src/receipts.js'

const names = ['One', 'Two', 'Three', 'Four']
const openingHash = 'a'.repeat(64)
const clock = (t) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
const packet = (amount, final = false) => ({
  type: 'auctionBid',
  auction: openingHash,
  amount,
  final,
})
function lot(count = 2) {
  const landing = applyAction(createGame(names.slice(0, count)), { type: 'roll', dice: [1, 1] })
  return applyAction(landing, { type: 'auction' })
}
function desk(t, state, me = state.actor) {
  const sent = [],
    awards = []
  const s = { me, connected: true }
  let current
  const service = createAuction({
    s,
    head: () => current,
    now: () => Date.now(),
    send: (m) => sent.push(m),
    submit: (action) => awards.push(action),
    change: () => {},
  })
  function commit(p, hash = openingHash) {
    current = { data: { state: p }, proof: { hash }, auctionOpening: { hash: openingHash } }
    service.commit(current)
  }
  commit(state)
  t.after(() => service.close())
  return { s, sent, awards, ...service, commit }
}

test('simultaneous raises, reordered packets and a tie produce the same award on four peers', (t) => {
  clock(t)
  const state = lot(4)
  const peers = names.map((_, i) => desk(t, state, i))
  const bids = [95, 125, 115, 125],
    award = { type: 'award', bids }
  peers.forEach((p, i) => {
    p.s.bid(bids[i])
    p.s.bid(0)
    assert.equal(p.validate(award), false)
  })
  // Some seats see the final amount before the earlier raise.
  peers.forEach((p, i) => {
    const packets = peers.flatMap((q, j) => (i === j ? [] : q.sent.map((m) => [j, m])))
    for (const [j, m] of i % 2 ? packets.reverse() : packets) p.receive(j, m)
    assert.equal(p.s.auction.high, 1)
    assert.deepEqual(p.s.auction.bids, bids)
    assert.equal(p.validate(award), true)
    assert.throws(() => p.validate({ type: 'award', bids: [0, 125, 115, 125] }), /disagree/)
    assert.throws(() => p.receive((i + 1) % 4, packet(130, true)), /Conflicting/)
  })
  t.mock.timers.tick(0)
  assert.deepEqual(
    peers.flatMap((p) => p.awards),
    [award],
  )
  assert.deepEqual(peers[state.actor].awards, [award])
  assert.equal(applyAction(state, award).tiles[2].owner, 1)
})

test('a late raise extends the local clock, a silent peer cannot be forced to pass', (t) => {
  clock(t)
  const p = desk(t, lot())
  p.s.bid(95)
  assert.equal(p.s.auction.deadline, 11000)
  t.mock.timers.tick(9000)
  p.receive(0, packet(120))
  assert.equal(p.s.auction.deadline, 15000)
  t.mock.timers.tick(4999)
  assert.equal(p.s.auction.final[1], false)
  t.mock.timers.tick(1)
  assert.deepEqual(p.sent.at(-1), packet(95, true))
  assert.throws(() => p.s.bid(125), /closed/)
  assert.deepEqual(p.awards, [])
  p.receive(0, packet(120, true))
  t.mock.timers.tick(0)
  assert.deepEqual(p.awards, [{ type: 'award', bids: [120, 95] }])
})

test('only a valid authenticated seat can close and the final leader auto-locks', (t) => {
  clock(t)
  const p = desk(t, lot())
  assert.equal(p.receive(0, { ...packet(100), auction: 'b'.repeat(64) }), false)
  assert.throws(() => p.receive(1, packet(100)), /seat/)
  assert.throws(() => p.receive(0, packet(90.5)), /Invalid/)
  assert.throws(() => p.s.bid(5000), /available cash/)
  p.receive(0, packet(80, true))
  assert.throws(() => p.s.bid(80), /higher bid/)
  p.s.bid(90)
  t.mock.timers.tick(0)
  assert.deepEqual(p.sent, [packet(90), packet(90, true)])
  assert.deepEqual(p.awards, [{ type: 'award', bids: [80, 90] }])
  p.close()
  t.mock.timers.tick(60000)
  assert.equal(p.s.auction, null)
  assert.equal(p.awards.length, 1)
})

test('late raises cannot extend bidding beyond one minute, and an empty lot goes unsold', (t) => {
  clock(t)
  const p = desk(t, lot())
  t.mock.timers.tick(9000)
  for (let i = 0; i < 13; i++) {
    p.receive(0, packet(100 + i))
    if (i < 12) t.mock.timers.tick(4000)
  }
  assert.equal(p.s.auction.deadline, 61000)
  t.mock.timers.tick(3000)
  assert.deepEqual(p.sent.at(-1), packet(0, true))
  const state = lot()
  const other = desk(t, state)
  other.receive(0, packet(0, true))
  other.s.bid(0)
  t.mock.timers.tick(0)
  assert.deepEqual(other.awards, [{ type: 'award', bids: [0, 0] }])
  assert.equal(applyAction(state, other.awards[0]).tiles[2].owner, -1)
})

test('market IPO reserves the fee in both directions and rechecks affordability at award', (t) => {
  clock(t)
  const game = createIpoGame(names.slice(0, 3), 3, { marketMode: true })
  const state = applyAction(
    game,
    legalActions(game).find((a) => a.type === 'ipo'),
  )
  const p = desk(t, state)
  assert.deepEqual(p.s.auction.final, [true, false, false])
  assert.throws(() => p.receive(0, packet(50)), /seat/)
  p.s.queuedOrder = { quantity: 2, limit: 485 }
  assert.throws(() => p.s.bid(500.01), /available cash/)
  p.s.bid(500)
  assert.equal(p.s.auction.reserved, 515)
  p.s.checkAuctionOrder({ quantity: 2, limit: 485 })
  assert.throws(() => p.s.checkAuctionOrder({ quantity: 2, limit: 485.01 }), /reserved/)
  p.s.queuedOrder = null
  p.s.bid(950)
  p.receive(2, packet(100, true))
  // Simulate a purchase signed concurrently, before this seat saw the bid.
  const order = { seat: 1, id: 39, quantity: 9, limit: quoteOrder(state, 39, 1, 9).total }
  const updated = applyAction(state, { type: 'market', orders: [null, order, null] })
  p.commit(updated, 'b'.repeat(64))
  assert.equal(p.s.auction.hash, openingHash)
  assert.equal(p.s.auction.high, 2)
  assert.deepEqual(p.s.auction.bids, [0, 950, 100])
  assert.deepEqual(p.s.auction.eligible, [0, 0, 100])
  p.s.bid(0)
  t.mock.timers.tick(0)
  assert.deepEqual(p.awards, [{ type: 'award', bids: [0, 0, 100] }])
  assert.doesNotThrow(() => applyAction(updated, p.awards[0]))
})

for (const marketMode of [false, true])
  test('solo bots settle and sign ' + (marketMode ? 'market' : 'standard') + ' IPO', async (t) => {
    const { promise, resolve } = Promise.withResolvers()
    const s = await practice(
      { names: names.slice(0, 3), preset: 'ipo', marketMode },
      {
        liveAuction: true,
        onChange: (session, event) => {
          if (event === 'move' && session.lastAction?.type === 'award') resolve()
        },
      },
    )
    t.after(() => s.close())
    await s.play(legalActions(s.state).find((a) => a.type === 'ipo'))
    assert.equal(s.auction.final[0], true)
    await assert.rejects(s.play({ type: 'award', bids: [0, 0, 0] }), /Wait for all auction bids/)
    await promise
    assert.equal(s.auction, null)
    const receipt = s.export()
    assert.equal(receipt.history.at(-1).signatures.length, 3)
    assert.equal(receipt.history.at(-1).action.type, 'award')
    await verifyProof(receipt)
    receipt.history.at(-1).action.bids[1] = 0
    await assert.rejects(verifyProof(receipt))
  })
