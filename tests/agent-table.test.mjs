import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createIpoGame } from '../src/engine.js'
import { setAgents } from '../src/agent-table.js'
import { rivalDesk } from '../src/agent-talk.js'
import { messageClock } from '../src/message-clock.js'
import { practice, verifyProof } from '../src/protocol.js'
import { quoteState, signDeal } from '../src/negotiation.js'
import { soloConversation } from '../src/solo-chat.js'

const names = ['You', 'Nova', 'Atlas', 'Echo']
const signal = () => new AbortController().signal
function provider(choose) {
  return {
    decisions: true,
    async ask(req, abort) {
      assert.deepEqual(req.messages, [])
      assert.doesNotMatch(JSON.stringify(req), /SECRET/)
      const options = req.decision.split('\n').filter((x) => /^\d+\. /.test(x))
      const index = await choose(req, options, abort)
      return JSON.stringify({
        index,
        ...(req.decision.startsWith('MOVE TALK.') ? { reply: 'I could use some income.' } : {}),
      })
    },
  }
}
function social(now = () => performance.now()) {
  const clock = messageClock(now)
  const cards = []
  return {
    lines: [],
    pendingDeals: cards,
    get pendingDeal() {
      return cards.at(-1)
    },
    busyWith: (i) => cards.some((q) => q.seat === i),
    speakRemaining: clock.remaining,
    propose(q, text) {
      if (!clock.take(q.seat)) return false
      cards.push(q)
      this.lines.push([q.seat, text])
      return true
    },
    withdraw(q) {
      const i = cards.indexOf(q)
      if (i >= 0) cards.splice(i, 1)
    },
    announce(i, text) {
      if (!clock.take(i)) return false
      this.lines.push([i, text])
      return true
    },
    stop() {},
  }
}
function session() {
  const state = createIpoGame(names, 12, { marketMode: true })
  state.turn = state.actor = 1
  state.phase = 'end'
  state.secret = 'SECRET'
  return { state, local: true, me: 0, names, social: social(), tradeRemaining: () => 0 }
}
test('the three-second chat clock is per sender, covers competing replies, and is abortable', async () => {
  let now = 100
  const clock = messageClock(() => now)
  for (let i = 0; i < 4; i++) assert(clock.take(i))
  now = 3099
  for (let i = 0; i < 4; i++) assert.equal(clock.take(i), false)
  now = 3100
  assert(clock.take(2))
  const abort = new AbortController()
  const later = clock.deliver(2, abort.signal)
  abort.abort()
  await assert.rejects(later, { name: 'AbortError' })
  await clock.deliver(3, signal())
  assert.equal(clock.remaining(3), 3000)
  assert.equal(clock.remaining(1), 0)
})
test('three distinct proactive offers and an off-turn relay trade before the human first roll', async (t) => {
  const s = await practice({ names, preset: 'ipo', marketMode: true, maxRounds: 12 })
  t.after(() => s.close())
  s.social = social()
  const start = s.export()
  setAgents(
    s,
    provider(({ seat, decision }, rows) => {
      if (decision.includes('HOLD')) return rows.findIndex((r) => r.includes('BUY 1 BTC '))
      const network = { Nova: 'Hive', Atlas: 'EOS', Echo: 'BitShares' }[seat]
      return rows.findIndex(
        (r) => r.includes('buys 5 shares of ' + network) && r.includes('from Human'),
      )
    }),
  )
  for (let i = 0; i < 3; i++) assert(await s.agents.desk.step())
  assert.deepEqual(s.export(), start)
  assert.equal(s.social.pendingDeals.length, 3)
  assert.deepEqual(
    s.social.pendingDeals.map((q) => q.seat),
    [1, 2, 3],
  )
  const q = s.social.pendingDeals[1]
  assert.equal(q.action.type, 'sellShares')
  assert.equal(q.lostControl, true)
  assert.equal(q.terms.shares, 5)
  assert(await s.agents.desk.step())
  assert.equal(s.export().history.at(-1).action.orders[1].id, 39)
  assert(quoteState(s, q).ready)
  await signDeal(s, q)
  assert.equal(s.state.tiles[3].shares[2], 5)
  assert.equal(s.state.turn, 0)
  assert.equal(s.state.phase, 'roll')
  assert.equal(s.state.round, 1)
  assert.equal(s.state.managed, 0)
  assert.equal(s.modelChoices, 4)
  assert.equal((await verifyProof(s.export())).hash, s.stateHash)
  await assert.rejects(signDeal(s, q), /expired/)
})
async function ready(t) {
  const s = await practice({ names, preset: 'ipo', maxRounds: 12 })
  t.after(() => s.close())
  await s.settleDeal(0, { type: 'offer', id: 2, to: 2, price: 90 })
  return s
}
function negotiation(last = 'ACCEPT') {
  return provider(({ seat, decision }, rows) => {
    if (decision.includes('PROPOSE'))
      return rows.findIndex((r) => r.includes('of Hive') && r.includes('from Atlas'))
    if (decision.includes('RETRACT')) return last === 'RETRACT' ? 1 : 0
    return rows.findIndex((r) => r.includes((seat === 'Atlas' ? 'COUNTER' : last) + ':'))
  })
}
test('counter can be accepted while both rivals are off-turn, once only at the signed price', async (t) => {
  const s = await ready(t)
  let now = 0
  s.social = social(() => now)
  setAgents(s, negotiation())
  const desk = rivalDesk(s, { signal: signal(), now: () => now })
  const before = s.export()
  await desk.step()
  now = 1500
  await desk.step()
  assert.deepEqual(s.export(), before)
  assert.deepEqual(
    s.social.lines.map((l) => l[0]),
    [1, 2],
  )
  assert.match(s.social.lines[1][1], /how about/)
  now = 3100
  await desk.step()
  const transfer = s.export().history.at(-1).action
  assert.equal(transfer.type, 'deal')
  assert.equal(transfer.from, 2)
  assert.equal(transfer.action.to, 1)
  assert.ok(s.social.lines[1][1].includes('◈ ' + transfer.action.price + ' total'))
  assert.equal(s.state.tiles[2].owner, 1)
  assert.equal(s.state.turn, 0)
  assert.equal(s.state.phase, 'roll')
  assert.match(s.social.lines[2][1], /signed #/)
  assert.equal((await verifyProof(s.export())).hash, s.stateHash)
  assert.doesNotMatch(JSON.stringify(s.export()), /could use some income/)
})
test('withdrawal after a changed price or decline cannot transfer the asset', async (t) => {
  for (const final of ['RETRACT', 'DECLINE']) {
    const s = await ready(t)
    let now = 0
    s.social = social(() => now)
    setAgents(s, negotiation(final))
    const desk = rivalDesk(s, { signal: signal(), now: () => now })
    await desk.step()
    if (final === 'RETRACT') await s.settleDeal(0, { type: 'offer', id: 1, to: 1, price: 120 })
    const before = s.export()
    now = 1200
    await desk.step()
    if (final === 'DECLINE') {
      now = 3300
      await desk.step()
      assert.match(s.social.lines.at(-1)[1], /pass/)
    } else assert.equal(s.social.lines.length, 1)
    assert.deepEqual(s.export(), before)
    assert.equal(s.state.tiles[2].owner, 2)
  }
})
test('stopping model decisions cancels pending proposals without moving property', async (t) => {
  const s = await ready(t)
  s.social = social()
  setAgents(
    s,
    provider(() => {
      s.agents.stop()
      return 0
    }),
  )
  await assert.rejects(s.agents.desk.step(), { name: 'AbortError' })
  assert.equal(s.social.lines.length, 0)
  assert.equal(s.state.tiles[2].owner, 2)
  assert(!s.continuousAgents)
})
test('a choice can only select the listed index, and the shared provider never overlaps bids', async () => {
  const s = session(),
    ac = new AbortController()
  let jobs = 0,
    peak = 0
  setAgents(
    s,
    provider(async ({ seat }) => {
      jobs++
      peak = Math.max(jobs, peak)
      await new Promise((resolve) => setTimeout(resolve, 8))
      jobs--
      return names.indexOf(seat) - 1
    }),
  )
  const choose = (i) =>
    s.askAgent(i, 'Pick a bid', 'Public auction', ['Pass', 'Bid 10', 'Bid 20'], ac.signal)
  assert.deepEqual(await Promise.all([1, 2, 3].map(choose)), [0, 1, 2])
  assert.equal(peak, 1)
  assert.equal(s.modelChoices, 3)
  await assert.rejects(choose(0))
  setAgents(s, { decisions: true, ask: async () => '{"index":0,"price":500}' })
  await assert.rejects(choose(1))
  assert.equal(s.modelFallbacks, 1)
  const plan = await s.agents.plan(s.state, ac.signal)
  assert.equal(plan.action.type, 'end')
  assert.equal(s.social.lines.length, 0)
  assert(!s.agentOrder)
  setAgents(s, null)
  assert(!s.agents && !s.askAgent)
  for (const flags of [
    { funded: true },
    { earn: true },
    { recovery: true },
    { deadline: 1 },
    { local: false },
    { me: 1 },
    { finished: true },
  ]) {
    const disabled = { ...session(), ...flags }
    setAgents(disabled, provider(assert.fail))
    assert(!disabled.agents && !disabled.askAgent)
  }
})
test('bot dialogue stays in context but does not redirect a human counteroffer', async () => {
  const s = session()
  let quote
  const request = Promise.withResolvers()
  const c = soloConversation(
    s,
    {
      decisions: true,
      ask(req) {
        request.resolve(req)
        return '{"deal":null,"reply":"Let me think."}'
      },
    },
    {
      show(i, text, q) {
        quote = q
      },
      pending: () => quote,
      status() {},
      supersede() {
        quote = null
      },
    },
  )
  const offer = { seat: 2, terms: { id: 2, price: 15, side: 'sell', shares: 5 } }
  assert(c.initiate(offer, 'I’ll buy 5 shares of Hive.'))
  assert(!c.initiate({ ...offer, seat: 2 }, 'Unwanted replacement quote'))
  c.observe(3, '@Nova, how about a title?')
  c.send('How about 20?')
  const req = await request.promise
  c.stop()
  assert.equal(req.seat, 'Atlas')
  assert.match(req.decision, /FIXED ID 2/)
  assert.match(req.decision, /FIXED SIDE sell/)
  assert.deepEqual(
    req.messages.map((m) => m.speaker),
    ['Atlas', 'Echo', 'You'],
  )
})
