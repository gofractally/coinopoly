import test from 'node:test'
import assert from 'node:assert/strict'
import { applyAction, createIpoGame, sharesOf, validateDeal } from '../src/engine.js'
import { practice, verifyProof } from '../src/protocol.js'
import { moveMarket } from '../src/relay.js'
import {
  dealConstraints,
  decisionFor,
  matchTerms,
  tradingQuestion,
  makeQuote,
  dealMessage,
  quoteState,
  revokeQuote,
  signDeal,
} from '../src/negotiation.js'
const names = ['You', 'Nova', 'Atlas', 'Echo']
const sell = { id: 2, side: 'sell', shares: 5, price: 8 }
const table = (marketMode = true) => ({
  state: createIpoGame(names, 12, { marketMode }),
  names,
  local: true,
  me: 0,
})

test('a named bot can negotiate, then sign a human sale exactly once', async () => {
  const s = await practice({ names, preset: 'ipo', marketMode: true }, { liveAuction: true })
  try {
    const before = structuredClone(s.state),
      quote = makeQuote(s, 2, sell)
    assert.equal(quote.fee, 0.24)
    assert.equal(quote.receive, 7.76)
    assert.equal(quote.pay, 8.24)
    assert(quote.lostControl)
    assert.equal(s.evidence.sequence, 0)
    assert.equal(quoteState(s, quote).ready, true)
    assert.deepEqual(before, s.state)
    await signDeal(s, quote)
    assert.equal(s.evidence.sequence, 1)
    assert.deepEqual(s.state.tiles[2].shares, [76, 0, 5, 0])
    assert.equal(s.state.players[2].balance, 991.76)
    assert.equal(s.state.phase, 'roll')
    assert.equal(s.state.turn, 0)
    assert(s.tradeRemaining(0) > 0 && s.tradeRemaining(2) > 0)
    assert.deepEqual(await verifyProof(s.export()), s.evidence)
    const second = makeQuote(s, 2, { ...sell, side: 'buy', shares: 1 })
    assert(quoteState(s, second).ms > 0)
    await assert.rejects(signDeal(s, second), /Accept in/)
    await assert.rejects(signDeal(s, quote), /expired/)
    assert.equal(s.evidence.sequence, 1)
  } finally {
    s.close()
  }
})
test('both directions work for a private title and a full reversal restores ownership', async () => {
  const s = await practice({ names, preset: 'ipo' }, { liveAuction: true })
  try {
    const t = { ...sell, shares: 100, price: 90 }
    assert.throws(() => makeQuote(s, 1, sell), /private title/)
    await signDeal(s, makeQuote(s, 1, t))
    const reverse = makeQuote(s, 1, { ...t, side: 'buy' })
    assert.equal(reverse.action.type, 'buyAsset')
    await signDeal(s, reverse)
    assert.equal(sharesOf(s.state, 2, 0), 100)
    assert.equal(s.evidence.sequence, 2)
    assert.deepEqual(await verifyProof(s.export()), s.evidence)
  } finally {
    s.close()
  }
})
test('only a current, affordable, correctly bound offer can reach the game', async () => {
  const s = table(),
    q = makeQuote(s, 2, sell)
  assert(Object.isFrozen(q.action))
  assert(quoteState({ ...s }, q).expired)
  assert(quoteState(s, { ...q }).expired)
  assert(quoteState(s, { ...q, action: { type: 'end' } }).expired)
  for (const updates of [
    { local: false },
    { funded: true },
    { earn: true },
    { me: 1 },
    { finished: true },
    { recovery: true },
  ]) {
    assert.throws(() => makeQuote({ ...s, ...updates }, 2, sell))
  }
  for (const updates of [
    { price: -1 },
    { price: 0 },
    { price: 1.001 },
    { price: 999 },
    { price: NaN },
    { price: '2' },
    { shares: 82 },
    { shares: 0 },
    { shares: 1.5 },
    { id: 0 },
    { side: 'buy' },
    { id: 78 },
    { trade: true },
    { type: 'accept' },
  ])
    assert.throws(() => makeQuote(s, 2, { ...sell, ...updates }))
  assert.throws(() => makeQuote(s, 0, sell))
  assert.throws(() => makeQuote(s, 4, sell))
  s.state = applyAction(s.state, { type: 'stake', id: 2 })
  assert(quoteState(s, q).expired)
  await assert.rejects(signDeal(s, q), /expired/)
})
test('a legacy card waits through other turns and expires at the end of the human turn', () => {
  const s = table()
  s.state.turn = s.state.actor = 1
  const q = makeQuote(s, 2, sell)
  assert.equal(quoteState(s, q).label, 'On your turn')
  s.state.round++
  s.state.turn = s.state.actor = 0
  assert(quoteState(s, q).ready)
  s.state.players[2].balance = 8
  assert(quoteState(s, q).expired)
  s.state.players[2].balance = 20
  s.state.turn = s.state.actor = 1
  assert(quoteState(s, q).expired)
})
test('firm offers survive unrelated market changes and can be signed off-turn', async () => {
  const s = { ...table(), soloDeals: true }
  const q = makeQuote(s, 2, sell)
  s.state.turn = s.state.actor = 3
  s.state.round += 2
  moveMarket(s.state, 1, 4)
  assert(quoteState(s, q).ready)
  s.busy = true
  assert(!quoteState(s, q).ready)
  s.busy = false
  s.orderPending = true
  assert(!quoteState(s, q).ready)
  s.orderPending = false
  s.tradeRemaining = (i) => (i === 2 ? 4010 : 0)
  assert.equal(quoteState(s, q).label, 'Accept in 5s')
  delete s.tradeRemaining
  s.settleDeal = async (from, action) => {
    assert.equal(from, 0)
    assert.equal(action, q.action)
    s.state = validateDeal(s.state, from, action)
  }
  const signing = signDeal(s, q)
  assert(!revokeQuote(s, q))
  await signing
  assert.equal(s.state.actor, 3)
  assert.deepEqual(s.state.tiles[2].shares, [76, 0, 5, 0])
  await assert.rejects(signDeal(s, q), /expired/)
})
test('withdrawal revokes the exact card and a live auction protects its own cash and title', async () => {
  const s = { ...table(false), soloDeals: true }
  const q = makeQuote(s, 2, { ...sell, shares: 100, price: 90 })
  const other = makeQuote(s, 2, q.terms)
  assert(!revokeQuote({ ...s }, q))
  assert(revokeQuote(s, q))
  assert(!revokeQuote(s, q))
  await assert.rejects(signDeal(s, q), /expired/)
  assert(quoteState(s, other).ready)
  s.state = applyAction(s.state, { type: 'ipo', id: 1, shares: 10, price: 1 })
  const same = makeQuote(s, 2, { ...other.terms, id: 1 })
  assert(!quoteState(s, same).ready)
  assert(quoteState(s, other).ready)
  s.auction = { eligible: [0, 0, 995, 0] }
  assert.match(quoteState(s, other).label, /reserved/)
  s.auction.eligible[2] = 20
  assert(quoteState(s, other).ready)
  s.state.players[2].balance = 5
  assert(quoteState(s, other).expired)
})
test('the recipient and property cannot be reversed or substituted by the model', () => {
  const p = table().state
  assert(!tradingQuestion('If I sell just one, could I still build on EOS?'))
  assert(tradingQuestion('Will you buy my Hive?'))
  const a = dealConstraints(p, 2, null, '@Atlas, I’ll sell 5 of my Hive shares for 8.')
  const b = dealConstraints(p, 2, null, '@Atlas, sell me 3 Hive shares for 10.')
  assert.deepEqual(a, { id: 2, side: 'sell' })
  assert.deepEqual(b, { id: 2, side: 'buy' })
  assert.equal(dealConstraints(p, 2, null, 'Buy my Bitcoin Cash').id, 38)
  assert.deepEqual(dealConstraints(p, 2, b, 'Would you take 12 instead?'), b)
  assert.throws(() => matchTerms(a, { ...sell, side: 'buy' }))
  assert.throws(() => matchTerms(b, sell))
  assert.throws(() => matchTerms(a, { ...sell, id: 3 }))
  assert.throws(() => matchTerms(dealConstraints(p, 2, null, 'Swap Hive for EOS'), sell))
  const task = decisionFor(p, 2, sell, 'Make it 10 instead.')
  assert.match(task, /FIXED SIDE sell\nFIXED ID 2$/)
  assert(task.length <= 4800)
  const text = dealMessage(
    makeQuote(table(), 2, sell),
    'I will sell you these shares for 99 credits.',
  )
  assert.match(text, /buy 5 shares of Hive for ◈ 8/)
  assert(!text.includes('99'))
})
test('a different signed offer never receives a blank acceptance', async () => {
  const s = table(),
    q = makeQuote(s, 2, sell),
    calls = []
  s.play = async (a) => {
    calls.push(a)
    s.state = applyAction(s.state, { ...a, price: 25 })
  }
  await assert.rejects(signDeal(s, q), /changed/)
  assert.equal(calls.length, 1)
})
