import { test } from 'node:test'
import { learnedBot } from '../src/learned.js'
import { selectBot } from '../src/strategy.js'
import assert from 'node:assert/strict'
import { createQueryService } from '../tools/ai-service.mjs'
import { queryClient, strategyFromClient } from '../src/ai-client.js'
import { BOARD, createGame, applyAction, legalActions } from '../src/engine.js'
test('two AI grants isolate purpose, budget and cancellation', async () => {
  const host = createQueryService(({ app, purpose, text }) =>
    JSON.stringify({ app, purpose, text }),
  )
  const a = host.grant({ app: 'studio', purpose: 'summarize', limit: 1 }),
    b = host.grant({ app: 'board', purpose: 'choose', limit: 2 })
  const x = queryClient(a.client),
    y = queryClient(b.client)
  try {
    assert.deepEqual(JSON.parse(await x.query('hello')), {
      app: 'studio',
      purpose: 'summarize',
      text: 'hello',
    })
    await assert.rejects(x.query('again'), /exhausted/)
    await assert.rejects(y.query('a'.repeat(8193)), /Invalid/)
    assert.equal(JSON.parse(await y.query('play')).purpose, 'choose')
    assert.equal(b.remaining(), 1)
    a.revoke()
    assert.equal(JSON.parse(await y.query('play')).app, 'board')
  } finally {
    x.close()
    y.close()
    a.revoke()
    b.revoke()
  }
})
test('advisory seat sends no names or logs', async () => {
  let data
  const host = createQueryService(({ text }) => {
    data = JSON.parse(text)
    return '{"index":1}'
  })
  const grant = host.grant({ app: 'cryptopoly', purpose: 'choose a move' })
  const client = queryClient(grant.client)
  try {
    // Position three completes the first market-cap group. The signal is at four.
    const state = applyAction(createGame(['Private player', 'Bot']), { type: 'roll', dice: [1, 2] })
    const moves = legalActions(state)
    const i = await strategyFromClient(client).choose({ state, moves })
    assert.equal(moves[i].type, 'auction')
    assert.match(data.rules, /Shortfalls/)
    assert.match(data.history, /roll12/)
    assert.equal(data.tiles.length, BOARD.length)
    assert.equal(data.tiles.length, 40)
    assert.equal(data.seats[0].position, 3)
    assert.equal(BOARD[3].group, BOARD[1].group)
    assert.equal(BOARD[4].kind, 'event')
    assert(!JSON.stringify(data).includes('Private player'))
    assert(!('log' in data))
  } finally {
    client.close()
    grant.revoke()
  }
})
test('a timed out host is interrupted and can be revoked', async () => {
  const host = createQueryService(
    ({ signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('Timeout')))),
  )
  const grant = host.grant({ app: 'board', purpose: 'test', timeoutMs: 50 })
  const c = queryClient(grant.client)
  try {
    await assert.rejects(c.query('ping'), /unavailable/)
  } finally {
    c.close()
    grant.revoke()
  }
})
test('a full board of legal offers fits the host grant', async () => {
  const state = createGame(['A', 'B', 'C', 'D'])
  for (const t of BOARD) {
    if (!t.price) continue
    state.tiles[t.id].owner = 0
    state.tiles[t.id].basis = t.price / 2
    state.bank += t.price / 2
  }
  // Eight initial stakes produce additional legal unstake choices. Leave
  // enough cash with the actor to buy a stake even on the highest price.
  for (const t of BOARD.filter(t=>t.kind==='property').slice(0,8)) {
    state.tiles[t.id].level=1
    state.bank+=t.price/2
  }
  const left=4000-state.bank-170
  assert(left>=3)
  state.players[0].balance=170
  for (let i=1;i<4;i++) state.players[i].balance=Math.floor(left/3)+Number(i<=left%3)
  const moves = legalActions(state)
  assert.equal(moves.filter(m=>m.type==='unstake').length,8)
  assert.equal(moves.filter(m=>m.type==='stake').length,27)
  assert(moves.length >= 200)
  let request
  const host=createQueryService(({text})=>{
    request=text
    return '{"index":0}'
  })
  const grant=host.grant({app:'cryptopoly',purpose:'choose a move',limit:1})
  const client=queryClient(grant.client)
  try {
    assert.equal(await strategyFromClient(client).choose({state,moves}),0)
    assert.equal(grant.remaining(),0)
    assert(request.length<=262144)
    const data=JSON.parse(request)
    assert.deepEqual(data.tiles[39], [0, 0, false, 170])
    assert.deepEqual(data.tiles[1], [0, 1, false, 40])
    assert.deepEqual(data.tileFields, ['owner', 'level', 'mortgaged', 'basis'])
    assert.deepEqual(data.moves,moves)
  } finally {
    client.close()
    grant.revoke()
  }
})


test('learned practice strategy completes legal games with no other adapter', async () => {
  for (const seats of [2, 3, 4]) {
    let state = createGame(['First', 'Second', 'Third', 'Fourth'].slice(0, seats), 8)
    let decisions = 0
    for (let i = 0; state.phase !== 'over'; i++) {
      assert(i < 10000)
      const moves = legalActions(state)
      if (moves.length > 1) decisions++
      const move = await selectBot(state, () => assert.fail('unexpected fallback'), learnedBot)
      assert.deepEqual(move, moves[learnedBot.choose({ state, moves })])
      state = applyAction(state, move.type === 'roll'
        ? { type: 'roll', dice: [1 + i % 6, 1 + (3 * i + 1) % 6] } : move)
    }
    assert(decisions > 0)
  }
})
