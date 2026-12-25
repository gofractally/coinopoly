import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createQueryService } from '../tools/ai-service.mjs'
import { queryClient, strategyFromClient } from '../src/ai-client.js'
import { BOARD, createGame, createIpoGame, applyAction, legalActions } from '../src/engine.js'

function decodeMoves(request) {
  return request.moves.map(([code,...values])=>{
    const [type,...fields]=request.moveTypes[code]
    assert.equal(values.length,fields.length)
    return {type,...Object.fromEntries(fields.map((field,i)=>[field,values[i]]))}
  })
}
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
    // Position three completes the first market-cap group. Chance is at four.
    const state = applyAction(createGame(['Private player', 'Bot']), { type: 'roll', dice: [1, 2] })
    const moves = legalActions(state)
    const i = await strategyFromClient(client).choose({ state, moves })
    assert.equal(moves[i].type, 'auction')
    assert.equal(data.tiles.length, BOARD.length)
    assert.equal(data.tiles.length, 40)
    assert.equal(data.seats[0].position, 3)
    assert.equal(BOARD[3].group, BOARD[1].group)
    assert.equal(BOARD[4].kind, 'event')
    assert.deepEqual(decodeMoves(data),moves)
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
test('private and public assets fit the same 8,192-character host grant', async () => {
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
  let request
  const host=createQueryService(({text})=>{
    request=text
    return '{"index":0}'
  })
  const grant=host.grant({app:'cryptopoly',purpose:'choose a move',limit:2})
  const client=queryClient(grant.client)
  try {
    for (const listed of [false,true]) {
      if (listed) for (const t of BOARD.filter(t=>t.kind==='property')) {
        state.tiles[t.id].shares=[25,25,25,25]
      }
      const moves=legalActions(state)
      assert.equal(moves.filter(m=>m.type==='unstake').length,listed?0:8)
      assert.equal(moves.filter(m=>m.type==='stake').length,listed?0:27)
      assert.equal(moves.filter(m=>m.type==='buyShares').length,listed?81:0)
      assert.equal(moves.filter(m=>m.type==='sellShares').length,listed?81:0)
      if (listed) assert(moves.length>=180)
      else assert(moves.some(m=>m.type==='ipo'))
      assert.equal(await strategyFromClient(client).choose({state,moves}),0)
      assert(request.length<=8192)
      const data=JSON.parse(request)
      const shares=listed?[25,25,25,25]:null
      assert.deepEqual(data.tiles[39], [0, 0, shares, 170])
      assert.deepEqual(data.tiles[1], [0, 1, shares, 40])
      assert.deepEqual(data.tileFields, ['owner', 'level', 'shares', 'basis'])
      assert.deepEqual(decodeMoves(data),moves)
    }
    assert.equal(grant.remaining(),0)
  } finally {
    client.close()
    grant.revoke()
  }
})

test('advisor can inspect anonymous auctions and trades but cannot invent a move', async () => {
  const hidden='Sensitive name or key'
  let request
  const advisor=strategyFromClient({
    async query(text) {
      assert(!text.includes(hidden))
      request=JSON.parse(text)
      return '{"index":0}'
    }
  })
  let state=createIpoGame([hidden,'Bob'])
  state=applyAction(state,{type:'ipo',id:1,shares:30,price:33})
  state.auction.privateKey=hidden
  const bids=legalActions(state)
  await advisor.choose({state,moves:bids})
  assert.equal(request.auction.kind,'ipo')
  assert.equal(request.auction.shares,30)
  assert.deepEqual(decodeMoves(request),bids)
  state=applyAction(state,{type:'bid',amount:34})
  const divided=legalActions(state)
  await advisor.choose({state,moves:divided})
  const offered=decodeMoves(request)
  assert.deepEqual(offered,divided)
  assert(!offered.some(m=>m.type==='stake'))
  assert.deepEqual(offered.filter(m=>m.type==='unstake').map(m=>m.id),[2,3])
  state=applyAction(state,{type:'buyShares',id:1,to:1,shares:10,price:12})
  state.offer.account=hidden
  const choices=legalActions(state)
  await advisor.choose({state,moves:choices})
  assert.deepEqual(request.offer,{type:'buyShares',id:1,from:0,to:1,shares:10,price:12})
  assert.deepEqual(request.tiles[1][2],[70,30])
  assert.deepEqual(decodeMoves(request),choices)
  const bad=strategyFromClient({query:async()=>'{"index":300}'})
  await assert.rejects(bad.choose({state,moves:choices}),/choice/)
})
