import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGame, createIpoGame, boardFor, tileAtSlot, CIRCUIT } from '../src/engine.js'
import { paidOptions } from '../src/paid-table.js'
import { tableOptions } from '../src/protocol.js'
import { messageClock } from '../src/message-clock.js'

test('all new game formats use the same corners, exchange stops and holdings', () => {
  const formats = [
    [createGame, tableOptions({maxRounds:0})],
    [createIpoGame, tableOptions({maxRounds:12, openingRoll:true})],
    [createGame, paidOptions({ante:'1234',token:1})],
    [createGame, tableOptions({earn:true, maxRounds:2})],
  ]
  for (const [create, cfg] of formats) {
    const state = create(['A','B','C','D'],cfg.maxRounds,{openingRoll:cfg.openingRoll, ranked:cfg.earn})
    const board = boardFor(state)
    assert.deepEqual(state.route, CIRCUIT)
    assert.equal(board.filter(t => t.kind === 'property').length,22)
    const stops = Array.from({length:8}, (_,i) => board[tileAtSlot(state,5*i)].name)
    assert.deepEqual(stops, ['Block Reward','Mt. Gox','Cold Storage','Kraken','The Moon','Bullish','SEC','Coinbase'])
  }
})
test('each chat participant has an independent three-second timer', () => {
  let t=0
  const clock=messageClock(()=>t)
  assert.ok(clock.take(0))
  t=2999
  assert.equal(clock.take(0),false)
  assert.ok(clock.take(1))
  t=3000
  assert.ok(clock.take(0))
  assert.equal(clock.take(1),false)
})
