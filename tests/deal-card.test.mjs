import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createIpoGame, validateDeal } from '../src/engine.js'
import { dealCards } from '../src/deal-card.js'
import { makeQuote, signDeal, quoteState } from '../src/negotiation.js'
import { soloConversation } from '../src/solo-chat.js'
import { practice, verifyProof } from '../src/protocol.js'

const sell = { side: 'sell', id: 2, price: 8, shares: 5 }
const reply = (deal) => JSON.stringify({ reply: 'I could use rental income.', deal })
// Minimal DOM surface for testing retained button references and late clicks.
function node(tag) {
  return {
    tag,
    dataset: {},
    children: [],
    className: '',
    classList: {
      add(name) {
        this.owner.className += ' ' + name
      },
    },
    setAttribute(key, value) {
      this[key] = value
    },
    append(...children) {
      this.children.push(...children)
    },
    replaceChildren(...children) {
      this.children = children
    },
    click() {
      if (!this.disabled) this.onclick()
    },
    focus() {
      this.focused = true
    },
    setSelectionRange(start, end) {
      this.selected = this.value.slice(start, end)
    },
  }
}
function harness(t, ask = assert.fail, deliver, session) {
  const old = globalThis.document
  globalThis.document = {
    createElement(tag) {
      const el = node(tag)
      el.classList.owner = el
      return el
    },
  }
  const names = ['You', 'Nova', 'Atlas', 'Echo']
  const s = session || {
    names,
    local: true,
    me: 0,
    soloDeals: true,
    state: createIpoGame(names, 12, { marketMode: true }),
    evidence: { sequence: 0 },
    async settleDeal(from, action) {
      this.state = validateDeal(this.state, from, action)
      this.evidence.sequence++
    },
  }
  if (!session) s.state.actor = s.state.turn = 3
  const lines = node('div'),
    compose = node('input'),
    notices = [],
    records = [],
    posted = []
  const status = () => {}
  const execute = (q) => signDeal(s, q)
  const cards = dealCards(s, {
    lines,
    compose,
    status,
    execute,
    notice: (m) => notices.push(m),
    record: (m) => records.push(m),
  })
  const chat = soloConversation(
    s,
    { decisions: true, ask },
    {
      show(i, body, q) {
        posted.push({ i, body, q })
        if (q) cards.mount(q)
      },
      pending: (seat) => cards.get(seat),
      supersede: (seat) => cards.dismiss('Replaced', seat),
      waiting: cards.waiting,
      status,
      execute,
      deliver,
      random: () => 0,
    },
  )
  const actions = (i) => lines.children[i].children.at(-1)
  t.after(() => {
    chat.stop()
    cards.stop()
    if (old) globalThis.document = old
    else delete globalThis.document
  })
  return { cards, chat, s, notices, records, posted, lines, compose, actions }
}

test('Concurrent opponents have independent accept, counter, decline and withdraw buttons', async (t) => {
  const { s, cards, chat, notices, compose, actions, records } = harness(t)
  const nova = makeQuote(s, 1, sell),
    atlas = makeQuote(s, 2, { ...sell, id: 1 })
  assert(chat.initiate(nova, 'Buy Hive'))
  assert(chat.initiate(atlas, 'Buy BitShares'))
  assert(!chat.initiate(atlas, 'Already open'))
  assert.deepEqual(cards.all, [nova, atlas])
  assert(cards.handle('deal'))
  assert.match(notices[0], /Name one/)
  assert.equal(s.evidence.sequence, 0)
  const stale = actions(0).children[0]
  actions(1).children[1].click()
  assert.match(compose.value, /^@Atlas, I’ll sell 5 shares of BitShares for 8/)
  assert.equal(compose.selected, '8')
  const updated = makeQuote(s, 1, { ...sell, price: 10 })
  cards.mount(updated)
  assert.equal(actions(0).textContent, 'Replaced')
  assert(!cards.withdraw(nova))
  stale.click()
  assert.equal(s.evidence.sequence, 0)
  assert.equal(cards.get(1), updated)
  assert(cards.withdraw(updated))
  assert(quoteState(s, updated).expired)
  assert.equal(cards.pending, atlas)
  assert(cards.handle('@Atlas accept'))
  assert(!cards.withdraw(atlas))
  await wait(0)
  assert.equal(s.evidence.sequence, 1)
  assert.match(actions(1).textContent, /signed #001/)
  assert.equal(s.state.actor, 3)
  assert.equal(cards.all.length, 0)
  assert.equal(records.length, 1)
  const echo = makeQuote(s, 3, sell)
  cards.mount(echo)
  actions(3).children[2].click()
  assert(quoteState(s, echo).expired)
  assert.equal(s.evidence.sequence, 1)
})

test('A structured acceptance remains retractable through the real five-second cooldown and signs afterward', async (t) => {
  const names = ['You', 'Nova', 'Atlas', 'Echo']
  const session = await practice({ names, preset: 'ipo', marketMode: true }, { liveAuction: true })
  t.after(() => session.close())
  const first = performance.now()
  await signDeal(session, makeQuote(session, 1, sell))
  const next = { ...sell, id: 1, price: 7 }
  const canceled = { ...sell, id: 3, price: 9 }
  const delivered = []
  const { s, chat, cards, lines, posted } = harness(
    t,
    ({ seat }) => reply(seat === 'Atlas' ? next : canceled),
    (seat) => delivered.push({ seat, at: performance.now() }),
    session,
  )
  assert(chat.send('@Atlas, buy 5 BitShares for 7', makeQuote(s, 2, next)))
  assert(chat.send('@Echo, buy 5 EOS for 9', makeQuote(s, 3, canceled)))
  assert.deepEqual(
    cards.outboundQuotes.map((q) => q.seat),
    [2, 3],
  )
  await wait(2350)
  assert.equal(session.evidence.sequence, 1)
  assert.deepEqual(delivered, [])
  assert.match(lines.children[0].children.at(-2).textContent, /Can sign in/)
  assert(cards.handle('@Echo retract'))
  assert.deepEqual(cards.outgoing, [2])
  assert.deepEqual(
    cards.outboundQuotes.map((q) => q.seat),
    [2],
  )
  for (let retry = 0; retry < 100 && !posted.length; retry++) await wait(50)
  assert.equal(delivered.length, 1)
  assert.equal(delivered[0].seat, 2)
  assert(delivered[0].at - first >= 5000)
  assert.equal(session.evidence.sequence, 2)
  assert.deepEqual(cards.outboundQuotes, [])
  assert.equal(s.state.tiles[1].shares[2], 5)
  assert.equal(s.state.tiles[3].shares[3], 0)
  assert.deepEqual(await verifyProof(s.export()), s.evidence)
})

test('Retract button cancels pending inference and ignores a late exact agreement', async (t) => {
  const started = Promise.withResolvers(),
    later = Promise.withResolvers()
  const { s, chat, cards, actions, posted } = harness(t, ({ decision }, signal) => {
    assert.match(decision, /Human firm offer/)
    started.resolve(signal)
    return later.promise
  })
  const q = makeQuote(s, 2, sell)
  assert(chat.send('@Atlas buy 5 Hive for 8?', q))
  assert.deepEqual(cards.outgoing, [2])
  assert(chat.busy(2))
  const signal = await started.promise
  const button = actions(0).children[0]
  assert.equal(button.textContent, 'Retract')
  button.click()
  assert(signal.aborted)
  assert.equal(actions(0).textContent, 'Retracted')
  assert.equal(chat.busy(2), false)
  assert(quoteState(s, q).expired)
  later.resolve(reply(sell))
  await wait(10)
  assert.deepEqual(posted, [])
  assert.equal(s.evidence.sequence, 0)
})

test('A second conversation does not replace a pending offer. Retract is valid during gated delivery', async (t) => {
  const gate = Promise.withResolvers(),
    entered = Promise.withResolvers()
  const { s, chat, cards, posted, actions } = harness(
    t,
    ({ seat }) => reply(seat === 'Nova' ? sell : { ...sell, id: 1 }),
    (seat, signal) => {
      if (seat === 1) {
        entered.resolve(signal)
        return gate.promise
      }
    },
  )
  const nova = makeQuote(s, 1, sell)
  assert(chat.send('@Nova, I’ll sell 5 Hive for 8.', nova))
  assert(chat.send('@Atlas, buy 5 of my BitShares for 8?'))
  assert.deepEqual(cards.outgoing, [1, 2])
  assert(cards.handle('retract'))
  assert.deepEqual(cards.outgoing, [1, 2])
  const signal = await entered.promise
  assert(!signal.aborted)
  assert(cards.handle('@Nova retract'))
  assert(signal.aborted)
  gate.resolve()
  await wait(80)
  assert.equal(actions(0).textContent, 'Retracted')
  assert.equal(cards.get(2)?.terms.id, 1)
  assert.equal(posted.length, 1)
  assert.equal(cards.all.length, 1)
  assert.equal(s.evidence.sequence, 0)
})

test('Only the matching structured offer binds. A changed price and plain chat require human confirmation', async (t) => {
  const { s, chat, cards, posted, actions } = harness(t, ({ seat }) =>
    reply(
      seat === 'Nova' ? sell : seat === 'Atlas' ? { ...sell, id: 1, price: 9 } : { ...sell, id: 3 },
    ),
  )
  // Break the original set first, so trading one tile does not change
  // the other two proposals' control warnings.
  s.state = validateDeal(s.state, 0, { type: 'sellShares', id: 3, to: 1, shares: 1, price: 1 })
  const a = makeQuote(s, 1, sell)
  const b = makeQuote(s, 2, { ...sell, id: 1 })
  assert(chat.send('@Nova, I’ll sell 5 Hive for 8.', a))
  assert(chat.send('@Atlas, I’ll sell 5 BitShares for 8.', b))
  assert(chat.send('@Echo, buy 5 EOS for 8?'))
  await wait(550)
  assert.equal(s.evidence.sequence, 0)
  assert.deepEqual(chat.outgoing, [1, 2, 3])
  await wait(1620)
  assert.equal(s.evidence.sequence, 1)
  assert.equal(s.state.tiles[2].shares[1], 5)
  assert.match(actions(0).textContent, /Accepted · signed #001/)
  assert.equal(actions(1).textContent, 'Countered')
  assert.equal(cards.get(2)?.terms.price, 9)
  assert.equal(cards.get(3)?.terms.price, 8)
  assert.equal(posted.length, 3)
  assert(!chat.thinking)
  assert(!chat.retract(1))
  assert(quoteState(s, b).expired)
})

test('a competing fill while waiting to speak requires a fresh slot before confirmation', async (t) => {
  let reservations = 0
  const { s, chat, posted } = harness(
    t,
    () => reply(sell),
    async () => {
      if (++reservations !== 1) return
      s.busy = true
      setTimeout(() => {
        s.busy = false
      }, 50)
    },
  )
  assert(chat.send('@Nova, buy 5 Hive for 8.', makeQuote(s, 1, sell)))
  for (let i = 0; i < 80 && !posted.length; i++) await wait(50)
  assert.equal(reservations, 2)
  assert.equal(s.evidence.sequence, 1)
  assert.equal(posted.length, 1)
})
