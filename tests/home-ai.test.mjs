import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyAction, createGame, BOARD, boardFor, legalActions, marketCost, marketProceeds } from '../src/engine.js'
import { homeModels, homeOpponent } from '../src/home-ai.js'
import { selectBot } from '../src/strategy.js'

const start = createGame(['private test name', 'Bot'])
const buy = applyAction(start, { type: 'roll', dice: [1, 2] })
const fallback = () => ({ type: 'buy' })
const identity = { user: 'alice', session: 7 }
const status = { ready: true, provider: 'local', model: 'test', connection: 'a'.repeat(32), formats: ['chat'] }
const remote = { ...status, provider: 'claude', model: 'test', connection: 'b'.repeat(32) }
const local2 = { ...status, model: 'another', connection: 'c'.repeat(32) }
const encode = (...models) => JSON.stringify({ ready: models.length > 0, ...models[0], models })
function setup(content, updates = {}, selected = status) {
  let errors = 0
  const calls = []
  const plugin = {
    state: () => identity,
    async call(method, args) {
      calls.push({ method, args })
      if (updates[method]) return updates[method](args)
      switch (method) {
        case 'ai_status': return encode(status)
        case 'ai_move': return 'id'
        case 'ai_poll':
          return JSON.stringify({ state: 'done', reply: JSON.stringify({ choices: [{ message: { content } }] }) })
        case 'ai_cancel': return
        default: assert.fail('Unexpected call ' + method)
      }
    },
  }
  const choice = { ...selected, identity: JSON.stringify([identity.user, identity.session]) }
  return { opponent: homeOpponent(choice, () => errors++, plugin), calls, errors: () => errors }
}

test('forced moves stay offline and legal indices never become arbitrary actions', async () => {
  const { opponent, calls, errors } = setup('{"index":1}')
  assert.deepEqual(await selectBot(start, fallback, opponent), { type: 'roll' })
  assert.equal(calls.length, 0)
  assert.deepEqual(await selectBot(buy, fallback, opponent), { type: 'auction' })
  assert.deepEqual(calls.map((c) => c.method), ['ai_status', 'ai_move', 'ai_poll'])
  const { board } = calls[1].args
  assert(!board.includes('private test name'))
  assert.equal(JSON.parse(board).assets[0][1], 80)
  assert(!Object.hasOwn(JSON.parse(board), 'log'))
  assert.equal(errors(), 0)
})
test('bad choices disable further requests for that game', async () => {
  for (const content of ['null', '1', 'not JSON', '{"index":1.5}', '{"index":1,"action":"sign"}', '{"index":9}']) {
    const { opponent, calls, errors } = setup(content)
    for (let i = 0; i < 2; i++)
      assert.deepEqual(await selectBot(buy, fallback, opponent), fallback())
    assert.equal(calls.length, 3)
    assert.equal(errors(), 1)
  }
})
test('denied grants, provider changes and cancellation select the local fallback', async () => {
  const denied = setup('', { ai_move: () => { throw Error('declined') } })
  assert.deepEqual(await selectBot(buy, fallback, denied.opponent), fallback())
  assert.equal(denied.errors(), 1)
  let count = 0
  const changed = setup('{"index":1}', {
    ai_status: () => encode(count++ ? remote : status),
  })
  assert.deepEqual(await selectBot(buy, fallback, changed.opponent), { type: 'auction' })
  assert.deepEqual(await selectBot(buy, fallback, changed.opponent), fallback())
  assert.equal(changed.calls.filter((x) => x.method === 'ai_move').length, 1)
  const queued = setup('', { ai_poll: () => '{"state":"queued"}' })
  assert.deepEqual(await selectBot(buy, fallback, queued.opponent, 20), fallback())
  assert.equal(queued.calls.filter((x) => x.method === 'ai_cancel').length, 1)
  assert.equal(queued.errors(), 1)
})

test('discovery never prompts, and an explicit sharing action lists just supported shared chat models', async () => {
  const calls = []
  const plugin = {
    state: () => identity,
    async call(method) {
      calls.push(method)
      return method === 'ai_status' ? encode() : encode(status, local2, remote,
        { ...status, ready: false }, { ...status, formats: ['responses'] },
        { ...remote, provider: 'unknown' }, { ...remote, connection: '' })
    },
  }
  assert.deepEqual(await homeModels(false, plugin), [])
  assert.deepEqual(calls, ['ai_status'])
  const list = await homeModels(true, plugin)
  assert.deepEqual(calls, ['ai_status', 'ai_models'])
  assert.deepEqual(list.map(m => m.label), ['Local · test', 'Local · another', 'Claude · test'])
})

test('a non-default choice is pinned to its model, provider and connection across reordering', async () => {
  let count = 0
  const { opponent, calls, errors } = setup('{"index":1}', {
    ai_status: () => count++ ? encode(remote, local2, status) : encode(status, remote, local2),
  }, local2)
  for (let n = 0; n < 2; n++) assert.deepEqual(await selectBot(buy, fallback, opponent), { type: 'auction' })
  const moves = calls.filter(c => c.method === 'ai_move')
  assert.equal(moves.length, 2)
  for (const { args } of moves) {
    assert.equal(args.provider, local2.provider)
    assert.equal(args.model, local2.model)
    assert.equal(args.connection, local2.connection)
  }
  assert.equal(errors(), 0)
})

test('removal or replacement stops the game from selecting a different connection', async () => {
  for (const other of [remote, local2, { ...status, connection: 'd'.repeat(32) }]) {
    const { opponent, calls, errors } = setup('{"index":1}', { ai_status: () => encode(other) })
    assert.deepEqual(await selectBot(buy, fallback, opponent), fallback())
    assert.deepEqual(calls.map(c => c.method), ['ai_status'])
    assert.equal(errors(), 1)
  }
})

test('a Home account switch invalidates the model discovery response', async () => {
  let user = 'alice'
  await assert.rejects(homeModels(false, {
    state: () => ({ ...identity, user }),
    async call() {
      user = 'bob'
      return encode(remote)
    },
  }), /account changed/)
})

test('explicitly non-chat models are hidden while missing rates stay unknown', async () => {
  const { modelTerms } = await import('../src/home-ai.js')
  const models = await homeModels(false, {
    state: () => identity,
    call: async () => encode(
      { ...status, capabilities: { chat: false } },
      { ...local2, pricing: { input: null, output: 1 } },
      { ...remote, capabilities: { chat: true }, contextWindow: 100000, pricing: { input: 0, output: 1 } },
    ),
  })
  assert.deepEqual(models.map(m => m.connection), [local2.connection, remote.connection])
  assert.match(modelTerms(models[0]), /Chat unconfirmed · Rate unavailable/)
  assert.match(modelTerms(models[1]), /100,000 context · \$0 in \/ \$1 out/)
})
test('separate seat adapters fail independently and route the auction actor to its own model', async () => {
  const auction = applyAction(buy, { type: 'auction' })
  assert.notEqual(auction.actor, buy.actor)
  const calls = []
  const plugin = {
    state: () => identity,
    async call(method, args) {
      if (method === 'ai_status') return encode(status, remote)
      if (method === 'ai_move') {
        calls.push(args)
        if (args.actor === buy.actor) throw Error('Declined')
        return 'auction'
      }
      assert.equal(method, 'ai_poll')
      const reply = JSON.stringify({ choices: [{ message: { content: '{"index":1}' } }] })
      return JSON.stringify({ state: 'done', reply })
    },
  }
  const errors = []
  const seats = (await homeModels(false, plugin)).map((model, seat) =>
    homeOpponent(model, () => errors.push(seat), plugin, seat))
  assert.deepEqual(await selectBot(buy, fallback, seats[buy.actor]), fallback())
  assert.deepEqual(await selectBot(auction, fallback, seats[auction.actor]), { type: 'pass' })
  assert.deepEqual(await selectBot(buy, fallback, seats[buy.actor]), fallback())
  assert.deepEqual(errors, [buy.actor])
  assert.equal(seats[auction.actor].active, true)
  assert.deepEqual(calls.map(a => [a.actor, a.connection, a.model]), [
    [buy.actor, status.connection, status.model],
    [auction.actor, remote.connection, remote.model],
  ])
})

test('complete records survive small-model compaction and an oversized transcript is never clipped', async () => {
  const apple = {...status,provider:'apple',model:'apple-on-device'}
  const { opponent,calls,errors } = setup('{"index":0}',{ai_status:()=>encode(apple)},apple)
  const signal = new AbortController().signal
  const history = '1/0:roll12 buy3 end;'.repeat(170) + '1/1:roll11 auction2 0:bid50 pass'
  const request = {state:buy,moves:[{type:'buy'},{type:'auction'}],history}
  assert.equal(await opponent.choose(request,signal),0)
  const compact = JSON.parse(calls.find(c=>c.method==='ai_move').args.board)
  assert.equal(compact.history,history)
  assert.deepEqual(compact.defaultTile,[-1,0,false,0])
  assert.match(compact.rules,/Minimum P\/2/)
  assert.equal(await opponent.choose({...request,history:history.repeat(4)},signal),-1)
  assert.equal(errors(),1)
  assert.equal(calls.filter(c=>c.method==='ai_move').length,1)
})

test('wallet-only previews keep the optional AI bridge disabled', async () => {
  const bridge = await import('../src/home-ai.js?wallet-only')
  bridge.registerHomeAI({call:()=>assert.fail('no network on registration')})
  assert.equal(bridge.hasHomeAI(),false)
})

test('Apple keeps a large public share menu complete and ordered on the enhanced board',async()=>{
  const apple={...status,provider:'apple',model:'apple-on-device'}
  const {opponent,calls}=setup('{"index":0}',{ai_status:()=>encode(apple)},apple)
  const s=createGame(['Private one','Private two','Private three','Private four'])
  for (const tile of BOARD.filter(t=>t.kind==='property')) {
    Object.assign(s.tiles[tile.id], {owner:0,basis:tile.price/2,shares:[25,25,25,25]})
    s.bank+=tile.price/2
  }
  const cash=4000-s.bank
  for (let i=0;i<4;i++) s.players[i].balance=Math.floor(cash/4)+Number(i<cash%4)
  const moves=legalActions(s)
  assert(moves.length>=160)
  const history='1/0:roll12 buy3 end;'.repeat(55)
  assert.equal(await opponent.choose({state:s,moves,history},new AbortController().signal),0)
  const req=JSON.parse(calls.find(c=>c.method==='ai_move').args.board)
  assert.equal(req.history,history)
  assert(!JSON.stringify(req).includes('Private'))
  const decode=row=>{
    const [type,...keys]=req.moveTypes[row[0]]
    return {type,...Object.fromEntries(keys.map((key,i)=>[key,row[i+1]]))}
  }
  assert.deepEqual(req.moves.map(decode),moves)
})

test('on-device compaction keeps both sides of all 22 live pools and complete legal quote indexes',async()=>{
  const apple={...status,provider:'apple',model:'apple-on-device'}
  const {opponent,calls}=setup('{"index":0}',{ai_status:()=>encode(apple)},apple)
  let state=createGame(['A','B','C','D'],0,{openingRoll:true})
  for(const dice of [[6,5],[6,4],[6,3],[6,2],[4,6]]) state=applyAction(state,{type:'roll',dice})
  for(const tile of boardFor(state).filter(t=>t.kind==='property')) {
    Object.assign(state.tiles[tile.id],{owner:0,basis:tile.price/2,pool:tile.price/2,shares:[20,20,20,20]})
    state.bank+=tile.price/2
  }
  const cash=4000-state.bank
  state.players.forEach((p,i)=>{p.balance=Math.floor(cash/4)+Number(i<cash%4)})
  const moves=legalActions(state)
  const history='1/0:roll12 buy9 end;'.repeat(50)
  assert.equal(await opponent.choose({state,moves,history},new AbortController().signal),0)
  const board=calls.find(c=>c.method==='ai_move').args.board
  assert(board.length<=10800)
  const req=JSON.parse(board)
  assert.equal(req.history,history)
  assert.equal(req.moves.length,moves.length)
  assert.equal(Object.keys(req.pools).length,22)
  assert.equal(req.quotes.length,44)
  for(const [index,quote] of req.quotes) {
    const {type,id,shares}=moves[index]
    const [code,...values]=req.moves[index]
    assert.deepEqual(req.moveTypes[code],[type,'id','shares'])
    assert.deepEqual(values,[id,shares])
    assert.equal(quote,(type==='buyMarket'?marketCost:marketProceeds)(state,id,shares))
  }
})
