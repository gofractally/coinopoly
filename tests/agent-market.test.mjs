import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyAction,
  createGame,
  createIpoGame,
  legalActions,
  marketBotOrder,
  quoteOrder,
} from '../src/engine.js'
import { chooseAgentOrder } from '../src/agent-market.js'
import { practice, verifyProof } from '../src/protocol.js'

function table() {
  let state = createGame({ marketMode: true, names: ['secret-name', 'other-secret'] })
  state.actor = state.turn = 1
  state = applyAction(state, { type: 'roll', dice: [3, 4], marketDie: 1, marketCard: 0 })
  state = applyAction(state, { type: 'buy' })
  return { local: true, me: 0, state, askAgent: async () => 0, tradeRemaining: () => 0 }
}
const askFor = (regex) => async (_, purpose, context, options) => {
  assert.ok(context.length <= 3200)
  assert.ok(options.join('\n').length + purpose.length <= 4400)
  return options.findIndex((o) => regex.test(o))
}

test('model sees public anonymous network quotes, projected closing changes, HOLD and several legal lot sizes', async () => {
  const s = table(),
    { state } = s,
    controller = new AbortController()
  state.log.push('secret log')
  state.tiles[7].session = 'secret phrase'
  const snapshot = structuredClone(state)
  s.askAgent = async (seat, purpose, context, options, signal) => {
    assert.equal(signal, controller.signal)
    assert.equal(seat, 1)
    assert.ok(context.length <= 3200)
    assert.ok(options.join('\n').length + purpose.length <= 4400)
    assert.doesNotMatch([context, purpose, ...options].join('\n'), /secret/)
    assert.match(context, /Peercoin/)
    assert.match(context, /3% fee/)
    assert.match(options[0], /^HOLD/)
    assert.ok(options.some((row) => /^BUY 1 BTC /.test(row)))
    assert.ok(options.some((row) => /^BUY 3 PPC /.test(row)))
    assert.ok(options.some((row) => /^SELL 1 PPC /.test(row)))
    const i = options.findIndex((row) => /^SELL 4 PPC /.test(row))
    const sale = quoteOrder(state, 7, 1, -4)
    assert.ok(options[i].includes('receive ' + sale.total.toFixed(2)))
    assert.ok(options[i].includes('fee ' + sale.fee.toFixed(2)))
    assert.ok(options[i].includes('own 76%, close '))
    return i
  }
  assert.equal(await chooseAgentOrder(s, controller.signal), true)
  assert.equal(s.agentOrder.state, state)
  assert.deepEqual(s.state, snapshot)
  assert.deepEqual(s.agentOrder.order, {
    seat: 1,
    id: 7,
    quantity: -4,
    limit: quoteOrder(state, 7, 1, -4).limit,
  })
  const after = applyAction(state, { type: 'market', orders: [null, s.agentOrder.order] })
  assert.equal(after.lastBatch[1].filled, true)
  assert.equal(after.tiles[7].shares[1], 76)
})

test('order candidates omit the human negotiation network, and a newer HOLD has priority', async () => {
  const s = table()
  s.social = { pendingDeal: { action: { id: 7 } } }
  s.askAgent = async (_, purpose, context, options) => {
    assert.doesNotMatch(context, /Peercoin/)
    assert.equal(
      options.some((row) => row.includes('PPC')),
      false,
    )
    return options.findIndex((row) => /^BUY 1 BTC /.test(row))
  }
  assert.equal(await chooseAgentOrder(s), true)
  assert.equal(s.agentOrder.order.id, 39)
  const next = table()
  next.askAgent = async () => {
    next.agentOrder = { state: next.state, order: null }
    return 1
  }
  assert.equal(await chooseAgentOrder(next), false)
  assert.equal(next.agentOrder.order, null)
})

test('wrong table or phase, cooldown, final liquidation and batch limit never call a model', async () => {
  for (const modify of [
    (s) => (s.local = false),
    (s) => (s.state.marketMode = false),
    (s) => (s.me = 1),
    (s) => (s.tradeRemaining = (seat) => (seat === 1 ? 4500 : 0)),
    (s) => (s.state.marketBatches[1] = 8),
    (s) => (s.state.phase = 'over'),
    (s) => (s.seat = 0),
    (s) => (s.seat = 5),
    (s) => (s.seat = '1'),
    (s) => (s.finished = true),
    (s) => (s.orderPending = true),
    (s) => (s.state.round = s.state.maxRounds),
  ]) {
    const s = table()
    s.askAgent = async () => assert.fail('Unexpected request')
    modify(s)
    assert.equal(await chooseAgentOrder(s), false)
    if (s.state.round === s.state.maxRounds)
      assert.deepEqual(s.agentOrder, { state: s.state, order: null })
  }
})

test('abort, stale snapshots, cancellation, malformed and out-of-menu choices cannot create orders', async () => {
  for (const index of [
    null,
    undefined,
    '1',
    0.5,
    -1,
    1000,
    { seat: 0, id: 1, quantity: 2, limit: 99 },
  ]) {
    const s = table()
    s.askAgent = async () => index
    await assert.rejects(chooseAgentOrder(s), /Invalid/)
    assert.equal(s.agentOrder, undefined)
  }
  const stale = table()
  stale.askAgent = async () => {
    stale.state = structuredClone(stale.state)
    return 1
  }
  assert.equal(await chooseAgentOrder(stale), false)
  assert.equal(stale.agentOrder, undefined)
  const s = table(),
    ac = new AbortController()
  s.askAgent = async () => {
    ac.abort()
    return 1
  }
  await assert.rejects(chooseAgentOrder(s, ac.signal), { name: 'AbortError' })
  assert.equal(s.agentOrder, undefined)
})

async function atBotEnd(t, maxRounds = 8) {
  const s = await practice({ names: ['A', 'B'], marketMode: true, maxRounds })
  t.after(() => s.close())
  for (let n = 0; n < 12; n++) {
    if (s.state.phase === 'end' && s.state.turn === 1) return s
    const actions = legalActions(s.state)
    const move = ['roll', 'buy', 'auction', 'pass', 'end']
      .map((type) => actions.find((a) => a.type === type))
      .find(Boolean)
    assert.ok(move)
    await s.play(move)
  }
  assert.fail('Did not reach computer management')
}

test('agent-selected order is consumed once, re-priced, signed by both seats, and replayed', async (t) => {
  const s = await atBotEnd(t)
  s.askAgent = askFor(/^BUY 1 BTC /)
  const before = s.export()
  await chooseAgentOrder(s)
  const expected = s.agentOrder.order
  assert.equal(expected.id, 39)
  assert.deepEqual(s.export(), before)
  await s.play({ type: 'end' })
  assert.equal(s.agentOrder, undefined)
  const file = s.export()
  const batch = file.history.at(-2)
  assert.deepEqual(batch.action, { type: 'market', orders: [null, expected] })
  assert.equal(file.history.at(-1).action.type, 'end')
  assert.equal(file.proof.signatures.length, 2)
  assert.ok(s.tradeRemaining(1) > 0)
  assert.equal((await verifyProof(file)).hash, s.stateHash)
  batch.action.orders[1].quantity = 2
  await assert.rejects(verifyProof(file))
})

test('explicit HOLD suppresses automatic orders, including before final liquidation', async (t) => {
  for (const rounds of [8, 1]) {
    const s = await atBotEnd(t, rounds)
    s.askAgent = async () => 0
    assert.equal(await chooseAgentOrder(s), rounds === 8)
    const n = s.export().history.length
    await s.play({ type: 'end' })
    assert.equal(s.agentOrder, undefined)
    const file = s.export()
    assert.deepEqual(
      file.history.slice(n).map((e) => e.action.type),
      ['end'],
    )
    assert.equal((await verifyProof(file)).hash, s.stateHash)
  }
})

test('stale, mispriced and wrong-seat orders fall back without contaminating signed state', async (t) => {
  for (const mutate of [
    (d) => (d.state = structuredClone(d.state)),
    (d) => (d.order.limit += 1),
    (d) => (d.order.seat = 0),
  ]) {
    const s = await atBotEnd(t)
    s.askAgent = askFor(/^BUY 1 BTC /)
    await chooseAgentOrder(s)
    mutate(s.agentOrder)
    const n = s.export().history.length
    const expected = marketBotOrder(s.state, 1)
    await s.play({ type: 'end' })
    const file = s.export()
    assert.deepEqual(
      file.history.slice(n).map((e) => e.action),
      [...(expected ? [{ type: 'market', orders: [null, expected] }] : []), { type: 'end' }],
    )
    await verifyProof(file)
  }
})

test('a newly opened human deal blocks a staged order on that network before signing', async (t) => {
  const s = await atBotEnd(t)
  s.askAgent = askFor(/^BUY 1 BTC /)
  await chooseAgentOrder(s)
  s.social = { pendingDeal: { action: { id: s.agentOrder.order.id } }, stop() {} }
  const n = s.export().history.length
  await s.play({ type: 'end' })
  const file = s.export()
  assert.deepEqual(
    file.history.slice(n).map((e) => e.action.type),
    ['end'],
  )
  await verifyProof(file)
})

test('a human fill in flight supersedes model advice, state and cooldown are still signed', async (t) => {
  const s = await atBotEnd(t)
  s.askAgent = async () => {
    const fill = await s.submitOrder({ seat: 0, id: 39, quantity: 1, limit: 10 })
    assert.equal(fill.filled, true)
    return 1
  }
  assert.equal(await chooseAgentOrder(s), false)
  assert.equal(s.agentOrder, undefined)
  assert.equal(s.lastAction.orders[0].id, 39)
  assert.ok(s.tradeRemaining(0) > 0)
  await s.play({ type: 'end' })
  await verifyProof(s.export())
})

test('explicit off-turn agent chooses market trades in every live phase without changing turns or lots', async () => {
  const roll = createIpoGame(['secret-human', 'secret-1', 'secret-2', 'secret-3'], 12, {
    marketMode: true,
  })
  const buy = applyAction(roll, { type: 'roll', dice: [3, 4], marketDie: 1, marketCard: 4 })
  for (const state of [
    roll,
    buy,
    applyAction(buy, { type: 'auction' }),
    applyAction(roll, { type: 'sellShares', id: 1, to: 1, shares: 5, price: 10 }),
    applyAction(buy, { type: 'buy' }),
  ]) {
    const s = {
      local: true,
      me: 0,
      state,
      seat: 3,
      askAgent: async (seat, purpose, context, options) => {
        assert.equal(seat, 3)
        assert.doesNotMatch(context, /secret/)
        return options.findIndex((row) => /^BUY 1 BTC /.test(row))
      },
    }
    const before = structuredClone(state)
    assert.equal(await chooseAgentOrder(s), true)
    const { order } = s.agentOrder
    assert.equal(s.agentOrder.state, state)
    assert.equal(order.seat, 3)
    assert.equal(order.id, 39)
    const next = applyAction(state, { type: 'market', orders: [null, null, null, order] })
    assert.equal(next.lastBatch[3].filled, true)
    assert.equal(next.turn, state.turn)
    assert.equal(next.actor, state.actor)
    assert.equal(next.phase, state.phase)
    assert.deepEqual(next.offer, state.offer)
    assert.deepEqual(next.auction, state.auction)
    assert.deepEqual(before, state)
  }
})

test('exclude all private offer IDs and preserve own live bid while off-turn', async () => {
  const start = createIpoGame(['secret', 'secret1', 'secret2'], 12, { marketMode: true })
  const state = applyAction(start, { type: 'ipo', id: 3, shares: 15, price: 1 })
  const s = {
    local: true,
    me: 0,
    seat: 2,
    state,
    askAgent: async (_, purpose, context, options) => {
      assert.doesNotMatch(context, /Hive|BitShares|secret/)
      assert.match(context, /Available cash 897\.00/)
      assert.ok(options.every((o) => !o.includes('HIVE') && !o.includes('BTS')))
      return 0
    },
    social: { pendingDeals: [{ action: { id: 1 } }, { action: { id: 2 } }] },
    auction: { eligible: [0, 160, 100] },
  }
  assert.equal(await chooseAgentOrder(s), true)
  assert.equal(s.agentOrder.order, null)
  const held = { ...s, agentOrder: null, auction: { eligible: [0, 0, 950] }, askAgent: assert.fail }
  assert.equal(await chooseAgentOrder(held), false)
  assert.equal(held.agentOrder.order, null)
})

test('new pending offers, changed agent or active cooling clock discard an in-flight answer', async () => {
  for (const change of [
    (s) => (s.seat = 0),
    (s) => (s.tradeRemaining = (i) => (i === 1 ? 5 : 0)),
    (s) => (s.social = { pendingDeals: [{ action: { id: 39 } }] }),
  ]) {
    const s = { ...table(), seat: 1 }
    s.askAgent = async (...args) => {
      change(s)
      return askFor(/^BUY 1 BTC /)(...args)
    }
    assert.equal(await chooseAgentOrder(s), false)
    assert.equal(s.agentOrder, undefined)
  }
})

test('another seat can negotiate while cooling but signing waits for both clocks, with no turn change', async (t) => {
  const { respondToDeal } = await import('../src/agent-deals.js')
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const s = await practice({ names: ['A', 'B', 'C', 'D'], marketMode: true, preset: 'ipo' })
  t.after(() => s.close())
  const wrapper = Object.assign(Object.create(s), { seat: 3, askAgent: askFor(/^BUY 1 BTC /) })
  assert.equal(await chooseAgentOrder(wrapper), true)
  const { state, order } = wrapper.agentOrder
  assert.equal(state, s.state)
  assert.equal((await s.submitBotOrder(order, state)).filled, true)
  assert.equal(s.state.phase, 'roll')
  assert.equal(s.tradeRemaining(3), 5000)
  const offer = { type: 'sellShares', id: 2, to: 3, shares: 2, price: 6 }
  wrapper.askAgent = askFor(/^ACCEPT/)
  assert.equal(await respondToDeal(wrapper, 0, offer), 'accept')
  await assert.rejects(s.settleDeal(0, offer, s.state), /five seconds/)
  now += 3000
  await s.submitOrder({ seat: 0, id: 38, quantity: 1, limit: 20 })
  now += 2001
  assert.equal(s.tradeRemaining(3), 0)
  assert.equal(s.tradeRemaining(0), 2999)
  await assert.rejects(s.settleDeal(0, offer, s.state), /five seconds/)
  now += 2999
  await s.settleDeal(0, offer, s.state)
  assert.equal(s.state.actor, 0)
  assert.equal(s.state.turn, 0)
  assert.equal(s.state.phase, 'roll')
  assert.equal(s.state.tiles[2].shares[3], 2)
  assert.equal(s.tradeRemaining(3), 5000)
  assert.equal(s.tradeRemaining(0), 5000)
  assert.equal((await verifyProof(s.export())).hash, s.stateHash)
})
