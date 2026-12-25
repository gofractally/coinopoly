import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD, createGame, applyAction } from '../src/engine.js'
import { botRules } from '../src/bot-rules.js'

test('bot rulebook fits the compact prompt and explains the public move history', () => {
  assert(Buffer.byteLength(JSON.stringify(botRules)) <= 3000)
  assert.doesNotMatch(botRules, /[^\x20-\x7e\n]/)
  assert.match(botRules, /1\/0:roll12 buy3 offer3>1@95 1:accept end/)
  assert.match(botRules, /Only off-turn moves carry a seat prefix/)
  assert(botRules.includes('with ' + createGame().players[0].balance + ' each'))
})

test('bot rulebook describes the live board and fee schedules', () => {
  const byKind = kind => BOARD.filter(t => t.kind === kind)
  const ids = kind => byKind(kind).map(t => t.id).join('/')
  for (const [kind, name] of [['pool', 'Pools'], ['exchange', 'Exchanges']]) {
    const items = byKind(kind)
    assert(botRules.includes(name + ' ' + ids(kind) + ' cost ' + items[0].price))
    assert(items.every(t => t.price === items[0].price))
    for (const item of items) assert.deepEqual(item.fees, items[0].fees)
  }
  assert(botRules.includes('charge ' + byKind('exchange')[0].fees.join('/')))
  const [one, both] = byKind('pool')[0].fees
  assert(botRules.includes('times ' + one + ' for one or ' + both + ' for both'))
  assert(botRules.includes('Signal ' + ids('event')))
  assert(botRules.includes('Jail ' + ids('jail')))
  assert(botRules.includes('mod ' + BOARD.length))
  const starts = botRules.match(/triplets start at ([\d,]+)/)[1].split(',').map(Number)
  const networks = byKind('property')
  assert.equal(networks.length, starts.length * 3)
  for (const [i, t] of networks.entries()) {
    assert.equal(t.id, starts[t.group] + (i % 3))
    assert.equal(t.price, 80 + 10 * i)
    assert.equal(t.rent, t.price * 0.4)
  }
})

test('the event formula matches all seats and both dice including the preceding roll', () => {
  const titles = ['Bug bounty','Gas fee','Uptime streak','Public goods','Double signing','Referral pool','Storage renewal','Airdrop']
  assert(botRules.includes('previous D+5D+3*round+5*turn seat+space'))
  for (let turn=0; turn<4; turn++) for (let a=1;a<=6;a++) for (let b=1;b<=6;b++) {
    const state = createGame(['A','B','C','D'])
    state.actor = state.turn = turn
    state.players[turn].position = 14-a-b
    state.dice = [4,3]
    const next = applyAction(state,{type:'roll',dice:[a,b]})
    assert.equal(next.card.title,titles[(27+5*(6*a+b)+3*state.round+5*turn+14)%8])
  }
})
