import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGame, createIpoGame, applyAction, legalActions } from '../src/engine.js'
import { canAskAgent, chooseAgentMove } from '../src/agent-move.js'

const pick = (index) => ({ ask: async () => JSON.stringify({ index }) })
function landed(marketMode = false, actor = 1) {
  const s = createGame(['real-name', 'account-1', 'account-2'], 12, { marketMode })
  s.actor = s.turn = actor
  return applyAction(s, {
    type: 'roll',
    dice: [3, 4],
    ...(marketMode ? { marketDie: 2, marketCard: 4 } : {}),
  })
}

for (const marketMode of [true, false]) {
  test(
    'buy or auction only from public inputs in ' + (marketMode ? 'Market' : 'Standard'),
    async () => {
      const s = landed(marketMode, 2)
      s.log.push('secret seed')
      s.account = 'secret number'
      s.tiles[7].extra = 'secret material'
      const snapshot = structuredClone(s)
      const controller = new AbortController()
      assert.equal(canAskAgent(s), true)
      const buy = await chooseAgentMove(
        s,
        {
          async ask(data, signal) {
            assert.equal(signal, controller.signal)
            assert.equal(data.seat, 'Atlas')
            assert.deepEqual(data.messages, [])
            assert.match(data.context, /Peercoin/)
            assert.match(data.decision, /^MOVE[\s\S]*0\. buy\n1\. auction/)
            assert.doesNotMatch(JSON.stringify(data), /secret|account-|real-name/)
            assert.ok(data.context.length <= 3200 && data.decision.length <= 4800)
            return '{"index":0}'
          },
        },
        controller.signal,
      )
      assert.deepEqual(buy, { type: 'buy' })
      assert.deepEqual(s, snapshot)
      assert.equal(applyAction(s, buy).tiles[7].owner, 2)
      const auction = await chooseAgentMove(s, pick(1))
      assert.equal(applyAction(s, auction).phase, 'auction')
    },
  )

  test(
    'one stake or IPO per turn, followed by a free end action in ' +
      (marketMode ? 'Market' : 'Standard'),
    async () => {
      const s = createIpoGame(['Human', 'Bot'], 12, { marketMode })
      // Exchange the seat numbers of an existing legal tutorial position.
      s.players.reverse()
      for (const d of s.tiles) {
        if (d.owner === 0) d.owner = 1
        d.shares?.reverse()
      }
      s.actor = s.turn = 1
      s.phase = 'end'
      assert.equal(canAskAgent(s), true)
      const stake = await chooseAgentMove(s, {
        async ask({ decision }) {
          const [, index] = decision.match(/(\d+)\. Stake one node/)
          return JSON.stringify({ index: Number(index) })
        },
      })
      assert.equal(stake.type, 'stake')
      const after = applyAction(s, stake)
      assert.equal(after.managed, 1)
      assert.equal(canAskAgent(after), false)
      assert.deepEqual(await chooseAgentMove(after, null), { type: 'end' })
      assert.equal(applyAction(after, { type: 'end' }).turn, 0)
    },
  )
}

test('human and over states cannot request advice; rolls and single choices cost no inference', async () => {
  const s = createGame()
  assert.equal(canAskAgent(s), false)
  await assert.rejects(chooseAgentMove(s, pick(0)))
  s.turn = s.actor = 1
  assert.equal(canAskAgent(s), false)
  assert.deepEqual(await chooseAgentMove(s, null), { type: 'roll' })
  const buy = landed()
  buy.players[1].balance = 10
  assert.equal(canAskAgent(buy), false)
  assert.deepEqual(await chooseAgentMove(buy, null), { type: 'auction' })
  s.phase = 'over'
  await assert.rejects(chooseAgentMove(s, pick(0)))
})

test('offers report the price, quantity and correct buyer, without copying ancillary fields', async () => {
  const s = createIpoGame()
  const incoming = applyAction(s, { type: 'offer', id: 1, to: 1, price: 80 })
  incoming.offer.extra = 'sensitive'
  const response = await chooseAgentMove(incoming, {
    async ask(req) {
      assert.match(req.context, /buy from You a 100% lot for 80 credits/)
      assert.doesNotMatch(JSON.stringify(req), /sensitive/)
      return '{"index":0}'
    },
  })
  assert.equal(response.type, 'accept')
  const accepted = applyAction(incoming, response)
  assert.equal(accepted.tiles[1].owner, 1)
  const counter = applyAction(accepted, { type: 'buyAsset', id: 1, to: 1, price: 85 })
  const decline = await chooseAgentMove(counter, {
    async ask(req) {
      assert.match(req.context, /sell to You/)
      return '{"index":1}'
    },
  })
  assert.ok(legalActions(counter).some((a) => a.type === decline.type))
  assert.equal(applyAction(counter, decline).tiles[1].owner, 1)
})

test('no arbitrary action, out-of-range choice, cancellation or provider failure can select a move', async () => {
  const s = landed()
  for (const raw of [
    '{"index":0,"dice":[6,6]}',
    '{"type":"roll"}',
    '{"index":2}',
    '{"index":"0"}',
    'null',
    {},
    'bad',
  ]) {
    await assert.rejects(chooseAgentMove(s, { ask: async () => raw }))
  }
  await assert.rejects(chooseAgentMove(s, null))
  const controller = new AbortController()
  await assert.rejects(
    chooseAgentMove(
      s,
      {
        async ask() {
          controller.abort()
          return '{"index":0}'
        },
      },
      controller.signal,
    ),
    { name: 'AbortError' },
  )
})

test('a sequential auction cannot bid an amount supplied by the model', async () => {
  const s = applyAction(landed(), { type: 'auction' })
  assert.ok(canAskAgent(s))
  const bid = await chooseAgentMove(s, pick(0))
  assert.deepEqual(
    bid,
    legalActions(s).find((a) => a.type === 'bid'),
  )
  assert.doesNotThrow(() => applyAction(s, bid))
  await assert.rejects(chooseAgentMove(s, { ask: async () => '{"index":0,"amount":900}' }))
})
