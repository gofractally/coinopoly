import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuction } from '../src/auction.js'
import { bidMenu } from '../src/agent-bid.js'
import {
  applyAction,
  auctionCost,
  auctionLimit,
  auctionWinner,
  botAuctionBid,
  createGame,
  createIpoGame,
  legalActions,
} from '../src/engine.js'
import { practice, verifyProof } from '../src/protocol.js'

const names = ['HiddenCustomer', 'PrivateOpponent', 'SecretThird', 'OtherAlias']
const hash = '1'.repeat(64)
const next = '2'.repeat(64)
function lot(marketMode = false, dice = [1, 1]) {
  const start = createGame(names, 5, { marketMode })
  const landing = applyAction(start, {
    type: 'roll',
    dice,
    ...(marketMode ? { marketDie: 5, marketCard: 1 } : {}),
  })
  return applyAction(landing, { type: 'auction' })
}
function offering(marketMode = false) {
  const initial = createIpoGame(names, 4, { marketMode })
  return applyAction(
    initial,
    legalActions(initial).find((a) => a.type === 'ipo'),
  )
}
function table(t, state, askAgent, extra = {}) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  const s = { local: true, me: 0, askAgent, ...extra }
  let current
  const awards = []
  const controller = createAuction({
    s,
    head: () => current,
    send: () => {},
    change: () => {},
    submit: (action) => awards.push(action),
    now: () => Date.now(),
  })
  t.after(controller.close)
  const commit = (p, opening = hash, parent = opening) => {
    current = { data: { state: p }, proof: { hash: parent }, auctionOpening: { hash: opening } }
    controller.commit(current)
  }
  commit(state)
  return { s, awards, commit, close: controller.close, advance: (ms) => t.mock.timers.tick(ms) }
}
function calls() {
  const requests = []
  return {
    requests,
    askAgent(seat, purpose, context, options, signal) {
      const job = Promise.withResolvers()
      requests.push({ seat, purpose, context, options, signal, ...job })
      return job.promise
    },
  }
}
const automatic = (state) => [0, ...[1, 2, 3].map((i) => botAuctionBid(state, i))]

test('solo seats are asked in parallel and can pass or independently select different bids', async (t) => {
  const { requests, askAgent } = calls()
  const state = lot()
  const r = table(t, state, askAgent)
  assert.deepEqual(
    requests.map((j) => j.seat),
    [1, 2, 3],
  )
  assert.equal(new Set(requests.map((j) => j.signal)).size, 3)
  for (const j of requests) {
    assert.equal(j.options[0], 'Pass')
    assert.ok(j.options.length >= 5)
    assert.ok(j.options.every((v) => typeof v === 'string'))
    assert.ok(j.context.length <= 3200)
    assert.ok(j.purpose.length + j.options.join('\n').length <= 4400)
    for (const secret of names) assert.ok(!j.context.includes(secret))
    assert.match(j.context, /Hive/)
  }
  r.s.bid(0)
  requests[2].resolve(3)
  requests[1].resolve(1)
  requests[0].resolve(0)
  await Promise.resolve()
  r.advance(1250)
  const levels = bidMenu(state, 3, botAuctionBid(state, 3)).amounts
  assert.deepEqual(r.awards, [{ type: 'award', bids: [0, 0, state.auction.price, levels[3]] }])
  assert.equal(auctionWinner(state, r.awards[0].bids), 3)
})

test('all title, exchange, pool and IPO options fit the seat budget with the applicable fee', () => {
  for (const market of [false, true]) {
    for (const state of [lot(market), lot(market, [2, 3]), lot(market, [3, 3]), offering(market)]) {
      const i = 1
      const a = state.auction
      const menu = bidMenu(state, i, botAuctionBid(state, i))
      assert.equal(menu.amounts[0], 0)
      assert.equal(menu.amounts[1], a.price)
      assert.equal(menu.amounts.length, new Set(menu.amounts).size)
      if (a.kind === 'ipo') {
        assert.equal(bidMenu(state, a.seller, 0), null)
        assert.match(menu.context, /IPO/)
        if (market) assert.match(menu.options[1], /with fee/)
      }
      for (const amount of menu.amounts.slice(1)) {
        assert.ok(amount <= auctionLimit(state, i))
        assert.ok(auctionCost(state, amount) <= state.players[i].balance)
        assert.equal(auctionWinner(state, [0, amount, 0, 0]), i)
      }
    }
  }
})

test('no consultation for a peer table, the human, the IPO seller or an ineligible seat', (t) => {
  const { requests, askAgent } = calls()
  const state = offering()
  state.players[3].balance = 1
  const r = table(t, state, askAgent, { me: 1 })
  assert.deepEqual(
    requests.map((j) => j.seat),
    [2],
  )
  r.close()
  assert.ok(requests[0].signal.aborted)
  const s = { local: false, connected: true, me: 1, askAgent }
  const head = () => ({ data: { state }, proof: { hash } })
  const service = createAuction({
    s,
    head,
    now: () => Date.now(),
    change() {},
    send() {},
    submit() {},
  })
  service.commit(head())
  r.advance(11000)
  service.close()
  assert.equal(requests.length, 1)
})

test('offline fallback is unchanged when the model is disabled', (t) => {
  const state = lot(),
    r = table(t, state, null)
  r.s.bid(0)
  r.advance(649)
  assert.equal(r.s.auction.final[1], false)
  r.advance(1)
  assert.equal(r.s.auction.final[1], true)
  r.advance(600)
  assert.deepEqual(r.awards[0].bids, automatic(state))
})

test('an exception, a rejection and a malformed choice fall back independently', async (t) => {
  const state = lot()
  const r = table(t, state, (i) => {
    if (i === 1) throw Error('Unavailable')
    if (i === 2) return Promise.reject(Error('Failed'))
    return '0'
  })
  r.s.bid(0)
  await Promise.resolve()
  r.advance(1250)
  assert.deepEqual(r.awards[0].bids, automatic(state))
})

test('a queued provider has only half the opening window. Stale responses cannot rewrite the result', async (t) => {
  const state = lot(),
    { requests, askAgent } = calls()
  const r = table(t, state, askAgent)
  r.s.bid(0)
  requests[0].resolve(0)
  await Promise.resolve()
  r.advance(4999)
  assert.equal(r.s.auction.bids[1], 0)
  assert.equal(r.awards.length, 0)
  r.advance(1)
  const bids = automatic(state)
  bids[1] = 0
  assert.deepEqual(r.awards, [{ type: 'award', bids }])
  assert.ok(requests.slice(1).every((j) => j.signal.aborted))
  requests.slice(1).forEach((j) => j.resolve(0))
  await Promise.resolve()
  r.advance(60000)
  assert.deepEqual(r.awards, [{ type: 'award', bids }])
})

test('replacement, a crossing signed trade and shutdown cancel outstanding decisions', async (t) => {
  const state = lot(true),
    { requests, askAgent } = calls()
  const r = table(t, state, askAgent)
  r.commit(state, next)
  assert.equal(requests.length, 6)
  assert.ok(requests.slice(0, 3).every((j) => j.signal.aborted))
  requests.slice(0, 3).forEach((j) => j.resolve(0))
  await Promise.resolve()
  const market = applyAction(state, {
    type: 'market',
    orders: [null, { seat: 1, id: 1, quantity: 1, limit: 20 }, null, null],
  })
  r.commit(market, next, '3'.repeat(64))
  assert.ok(requests.every((j) => j.signal.aborted))
  requests.slice(3).forEach((j) => j.resolve(0))
  await Promise.resolve()
  r.s.bid(0)
  r.advance(1250)
  assert.deepEqual(r.awards[0].bids, automatic(market))
  r.commit(state, '4'.repeat(64))
  r.close()
  assert.equal(r.s.auction, null)
  assert.ok(requests.every((j) => j.signal.aborted))
})

test('a restored auction can attach the provider on the first tick. Disabling it cancels approval', async (t) => {
  const state = lot(),
    { requests, askAgent } = calls()
  const r = table(t, state, null)
  r.s.askAgent = askAgent
  r.advance(0)
  assert.equal(requests.length, 3)
  requests.forEach((j) => j.resolve(0))
  await Promise.resolve()
  r.s.askAgent = null
  r.s.bid(0)
  r.advance(1250)
  assert.deepEqual(r.awards[0].bids, automatic(state))
})

test(
  'actual signed Market IPO uses the selected prices, excludes the issuer and replays offline',
  { timeout: 12000 },
  async (t) => {
    const done = Promise.withResolvers(),
      records = []
    const s = await practice(
      { names, preset: 'ipo', marketMode: true },
      {
        liveAuction: true,
        onChange(game, event) {
          if (event === 'move' && game.lastAction?.type === 'award') done.resolve()
        },
      },
    )
    t.after(s.close)
    s.askAgent = async (i, purpose, context, options) => {
      records.push(i)
      return i === 2 ? 1 : 0
    }
    const ipo = legalActions(s.state).find((a) => a.type === 'ipo')
    await s.play(ipo)
    await done.promise
    assert.deepEqual(records, [1, 2, 3])
    assert.deepEqual(s.lastAction, { type: 'award', bids: [0, 0, ipo.price, 0] })
    assert.equal(s.state.tiles[ipo.id].shares[2], ipo.shares)
    await s.exit()
    const file = s.export()
    assert.deepEqual(await verifyProof(file), s.evidence)
    assert.ok(!JSON.stringify(file).includes('Highest eligible bid wins'))
  },
)
