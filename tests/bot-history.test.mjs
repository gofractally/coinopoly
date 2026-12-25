import test from 'node:test'
import assert from 'node:assert/strict'
import { applyAction, createGame, legalActions } from '../src/engine.js'
import { botHistory } from '../src/bot-history.js'
import { advance, initial } from '../src/receipts.js'
import { practice, verifyProof } from '../src/protocol.js'
import { selectBot } from '../src/strategy.js'

const names = ['Secret guest', 'Secret advisor', 'Third seat', 'Fourth seat']
const step = (s, ...moves) => moves.reduce((state, move) => applyAction(state,
  typeof move === 'string' ? { type: move } : Array.isArray(move) ? { type: 'roll', dice: move } : move
), s)

test('standalone history keeps all dice, management, trade terms, bids and acting seats in order', () => {
  const start = createGame(names.slice(0, 2))
  const bought = step(start, [1, 2], 'buy')
  const offer = { type: 'offer', id: 3, to: 1, price: 95 }
  const traded = step(bought, offer, 'accept', 'end')
  assert.equal(botHistory(traded), '1/0:roll12 buy3 offer3>1@95 1:accept end')
  const done = step(traded, [1, 1], 'auction', { type: 'bid', amount: 51 }, 'pass',
    ...['stake', 'unstake', 'mortgage', 'redeem', 'sell'].map(type => ({ type, id: 3 })), 'end')
  assert.equal(botHistory(done),
    '1/0:roll12 buy3 offer3>1@95 1:accept end;1/1:roll11 auction2 0:bid51 pass stake3 unstake3 mortgage3 redeem3 sell3 end')
  const other = step(bought, offer, 'decline')
  offer.price = 12
  assert.equal(botHistory(other), '1/0:roll12 buy3 offer3>1@95 1:decline')
  assert.equal(botHistory(bought), '1/0:roll12 buy3')
  assert.throws(() => step(bought, 'auction'))
  assert.equal(botHistory(start), '')
  assert.equal(botHistory(structuredClone(done)), '')
  assert.equal(JSON.stringify(done), JSON.stringify(structuredClone(done)))
  const jailed = createGame(names)
  jailed.players[0].locked = true
  assert.equal(botHistory(step(jailed, 'bail', [1, 3])), '1/0:bail roll13')
})

test('32 full rounds survive the display log limit and reach the cloned strategy request', async () => {
  let state = createGame(names, 32)
  const turns = []
  for (let round = 1; round <= 32; round++) {
    for (let seat = 0; seat < names.length; seat++) {
      state = step(state, [1, 1])
      let line = round + '/' + seat + ':roll11'
      if (state.phase === 'buy') {
        line += ' auction' + state.players[seat].position
        state = step(state, 'auction')
        while (state.phase === 'auction') {
          line += ' ' + (state.actor === seat ? '' : state.actor + ':') + 'pass'
          state = step(state, 'pass')
        }
      }
      turns.push(line)
      if (round === 32 && seat === 3) break
      turns[turns.length - 1] += ' end'
      state = step(state, 'end')
    }
  }
  assert.equal(state.log.length, 48)
  const original = JSON.stringify(state)
  let sent
  const choice = await selectBot(state, () => assert.fail('Unexpected fallback'), {
    choose(request) {
      sent = request
      request.state.players[0].balance = -1
      return 0
    }
  })
  assert.deepEqual(choice, legalActions(state)[0])
  assert.equal(sent.history, turns.join(';'))
  assert.equal(sent.history.split(';').length, 128)
  for (const name of names) assert(!JSON.stringify(sent).includes(name))
  assert.equal(JSON.stringify(state), original)
  assert.equal(botHistory(step(state, 'end')), sent.history + ' end')
})

test('practice views have a public history while signed transitions and replays are unchanged', async () => {
  const session = await practice({ names: names.slice(0, 2), maxRounds: 2 })
  try {
    assert.equal(botHistory(session.state), '')
    const snapshots = []
    const turns = []
    while (session.state.phase !== 'over') {
      const { round, turn } = session.state
      const { dice } = await session.play({ type: 'roll' })
      snapshots.push(session.state)
      let line = round + '/' + turn + ':roll' + dice.join('')
      if (session.state.phase === 'buy') {
        line += ' buy' + session.state.players[turn].position
        await session.play({ type: 'buy' })
      }
      await session.play({ type: 'end' })
      turns.push(line + ' end')
      assert.equal(botHistory(session.state), turns.join(';'))
    }
    assert.equal(botHistory(snapshots[0]), turns[0].split(' ')[0])
    const bundle = session.export()
    assert.equal(JSON.stringify(bundle).includes(turns[0]), false)
    let verified = await initial(bundle.meta)
    for (const entry of bundle.history.slice(1)) {
      verified = await advance(verified, entry.action, entry.reveals)
      assert.equal(botHistory(verified.data.state), '')
    }
    assert.deepEqual(verified.data.state, session.state)
    assert.equal(verified.proof.hash, session.stateHash)
    assert.deepEqual(await verifyProof(bundle, session.sessionId), session.evidence)
    await session.exit()
    assert.equal(botHistory(session.state), turns.join(';'))
  } finally {
    session.close()
  }
})
