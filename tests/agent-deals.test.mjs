import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createIpoGame,
  createGame,
  applyAction,
  sharesOf,
  purchaseRequest,
  validateDeal,
} from '../src/engine.js'
import { proposeDeal, respondToDeal, confirmCounter, reviewOffer } from '../src/agent-deals.js'

const names = ['secret human', 'secret player 1', 'secret player 2', 'secret player 3']
function end(p, actor = 1) {
  return { ...p, turn: actor, actor, phase: 'end' }
}
function tutorial(marketMode = true) {
  return createIpoGame(names, 12, { marketMode })
}
function session(state, select) {
  return {
    local: true,
    me: 0,
    state,
    async askAgent(seat, purpose, context, options, signal) {
      assert(seat > 0 && seat < state.players.length)
      assert(context.length <= 3200)
      assert(purpose.length + options.join('\n').length <= 4400)
      assert.doesNotMatch([purpose, context, ...options].join(' '), /secret/i)
      assert(options.every((o) => typeof o === 'string'))
      return select(options, seat, purpose, signal)
    },
  }
}
function take(p, a) {
  const before = structuredClone(p)
  const pending = applyAction(p, a)
  const after = applyAction(pending, { type: 'accept' })
  assert.deepEqual(p, before)
  assert.equal(pending.actor, a.to)
  assert.equal(after.phase, 'end')
  assert.equal(after.actor, p.turn)
  const buyer = purchaseRequest(a.type) ? p.turn : a.to
  const seller = purchaseRequest(a.type) ? a.to : p.turn
  const qty = a.shares ?? 100
  assert.equal(sharesOf(after, a.id, buyer), sharesOf(p, a.id, buyer) + qty)
  assert.equal(sharesOf(after, a.id, seller), sharesOf(p, a.id, seller) - qty)
  return after
}

for (const marketMode of [false, true]) {
  const mode = marketMode ? 'Market' : 'Standard'
  test(mode + ' opening purchase from human, pass and no targets', async () => {
    const p = end(tutorial(marketMode))
    p.log.push('secret token')
    p.tiles[1].sensitive = 'secret key'
    const controller = new AbortController()
    const s = session(p, (options, seat, purpose, signal) => {
      assert.equal(signal, controller.signal)
      assert.equal(seat, 1)
      assert(options.at(-1).startsWith('PASS'))
      return options.findIndex(
        (o) =>
          o.includes('Hive') &&
          o.includes('from Human') &&
          (!marketMode || o.includes('buys 5 shares')),
      )
    })
    const a = await proposeDeal(s, controller.signal)
    assert.equal(a.type, marketMode ? 'buyShares' : 'buyAsset')
    assert.equal(a.to, 0)
    assert.equal(a.id, 2)
    assert.equal(a.shares, marketMode ? 5 : undefined)
    assert(a.price > 0)
    take(p, a)
    assert.equal(await proposeDeal(session(p, (o) => o.length - 1)), null)
    assert.equal(await proposeDeal(session(p, assert.fail), undefined, [0]), null)
    assert.equal(
      await proposeDeal(session(end(createGame(names, 12, { marketMode })), assert.fail)),
      null,
    )
    assert.equal(await proposeDeal(session(end(p, 0), assert.fail)), null)
    const done = { ...p, managed: 8 }
    const extra = await proposeDeal(session(done, () => 0))
    assert.equal(validateDeal(done, 1, extra).managed, 8)
  })

  test(mode + ' negotiate both ways between bots without reversing a counter', async () => {
    const sale = marketMode
      ? { type: 'sellShares', id: 2, to: 2, shares: 20, price: 40 }
      : { type: 'offer', id: 2, to: 2, price: 120 }
    const p = end(take(end(tutorial(marketMode), 0), sale))
    const offer = await proposeDeal(
      session(p, (o, i) => {
        assert.equal(i, 1)
        return o.findIndex((t) => t.includes('from Atlas'))
      }),
      undefined,
      [0, 3],
    )
    assert.equal(offer.to, 2)
    assert.equal(offer.id, 2)
    assert(purchaseRequest(offer.type))
    take(p, offer)
    const recipient = session(p, (o, i, purpose) => {
      assert.equal(i, 2)
      assert.match(purpose, /seller/)
      return o.findIndex((t) => t.startsWith('COUNTER'))
    })
    const counter = await respondToDeal(recipient, 1, offer)
    assert(counter.price > offer.price)
    assert.deepEqual(counter, { ...offer, price: counter.price })
    take(p, counter)
    const decision = await confirmCounter(
      session(p, (o, i, purpose) => {
        assert.equal(i, 1)
        assert.match(purpose, /buyer/)
        assert.equal(o.length, 2)
        return 0
      }),
      1,
      counter,
    )
    assert.equal(decision, 'accept')
    assert.equal(
      await respondToDeal(
        session(p, (o) => o.length - 1),
        1,
        offer,
        undefined,
        false,
      ),
      'decline',
    )
    const reverse = end(p, 2)
    const sell = await proposeDeal(
      session(reverse, (o) =>
        o.findIndex((t) => t.startsWith('PROPOSE: Nova buys') && t.includes('from Atlas')),
      ),
      undefined,
      [0, 3],
    )
    assert.equal(sell.type, sale.type)
    const cheaper = await respondToDeal(
      session(reverse, (o, i, purpose) => {
        assert.equal(i, 1)
        assert.match(purpose, /buyer/)
        return o.findIndex((t) => t.startsWith('COUNTER'))
      }),
      2,
      sell,
    )
    assert(cheaper.price < sell.price)
    assert.deepEqual(cheaper, { ...sell, price: cheaper.price })
    take(reverse, cheaper)
    assert.equal(
      await confirmCounter(
        session(reverse, (o) => o.length - 1),
        2,
        cheaper,
      ),
      'decline',
    )
  })
}

test('Standard IPO stakes stay divisible and cooling players can keep negotiating', async () => {
  let p = applyAction(tutorial(false), { type: 'ipo', id: 2, shares: 20, price: 1 })
  p = end(applyAction(p, { type: 'award', bids: [0, 0, 35, 0] }), 2)
  const s = session(p, (o) => o.findIndex((t) => t.includes('Human buys 5 shares of Hive')))
  const action = await proposeDeal(s)
  assert.equal(action.type, 'sellShares')
  assert.equal(action.to, 0)
  take(p, action)
  s.tradeRemaining = (i) => (i === 2 ? 5000 : 0)
  assert.deepEqual(await proposeDeal(s), action)
  const title = await proposeDeal(
    session(p, (options) => options.findIndex((o) => o.includes('whole title'))),
  )
  assert.equal(title.type, 'buyAsset')
  const other = await proposeDeal({ ...s, askAgent: async () => 0 }, undefined, [0])
  assert.equal(other.type, 'sellShares')
  assert.notEqual(other.to, 0)
})

test('Market fees limit prices while the five-second trade clock does not silence a proposal', async () => {
  const p = end(tutorial(true))
  const s = session(p, () => 0)
  s.tradeRemaining = (i) => (i === 0 ? 2300 : 0)
  const first = await proposeDeal(s)
  assert.equal(first.type, 'buyShares')
  s.tradeRemaining = () => 0
  s.askAgent = async () => {
    s.tradeRemaining = () => 1000
    return 0
  }
  assert.deepEqual(await proposeDeal(s), first)
  const offer = { type: 'buyShares', id: 1, shares: 5, to: 0, price: p.players[1].balance }
  await assert.rejects(confirmCounter(session(p, assert.fail), 1, offer), /no longer available/)
  const humanCounter = { ...offer, price: 10 }
  assert.equal(
    await confirmCounter(
      session(p, () => 0),
      1,
      humanCounter,
    ),
    'accept',
  )
  await assert.rejects(respondToDeal(session(p, assert.fail), 1, humanCounter), /Computer opponent/)
})

test('Only valid current model indices are honored in local games', async () => {
  const p = end(tutorial(true))
  for (const value of [null, undefined, '0', -1, 9999, NaN, 0.5, { index: 0 }, true])
    await assert.rejects(proposeDeal(session(p, () => value)), /Unknown deal choice/)
  const controller = new AbortController()
  await assert.rejects(
    proposeDeal(
      session(p, () => {
        controller.abort()
        return 0
      }),
      controller.signal,
    ),
    { name: 'AbortError' },
  )
  await assert.rejects(proposeDeal(session(p, assert.fail), controller.signal), {
    name: 'AbortError',
  })
  const stale = session(p, () => {
    stale.state = structuredClone(p)
    return 0
  })
  await assert.rejects(proposeDeal(stale), /Board changed/)
  await assert.rejects(proposeDeal({ ...session(p, assert.fail), local: false }), /Solo practice/)
  await assert.rejects(
    respondToDeal(session(p, assert.fail), 1, { type: 'end' }),
    /no longer available/,
  )
  await assert.rejects(
    respondToDeal(session(p, assert.fail), 1, {
      type: 'buyShares',
      to: 2,
      id: 2,
      shares: 4,
      price: 5,
    }),
    /no longer available/,
  )
})

test('Opening proposals can recover the exact control deficit, including sale of the final spare shares', async () => {
  const initial = tutorial(true)
  for (const t of initial.tiles) {
    if (t.owner === 0) t.owner = 1
    if (t.shares) [t.shares[0], t.shares[1]] = [t.shares[1], t.shares[0]]
  }
  ;[initial.players[0], initial.players[1]] = [initial.players[1], initial.players[0]]
  const p = take(end(initial), { type: 'sellShares', to: 2, id: 2, shares: 5, price: 9 })
  const a = await proposeDeal(
    session(p, (options) =>
      options.findIndex(
        (t) => t.includes('buyer controls 3/3 after') && t.includes('completes buyer set'),
      ),
    ),
  )
  assert.equal(a.type, 'buyShares')
  assert.equal(a.shares, 5)
  assert.equal(a.to, 2)
  const next = take(p, a)
  assert.equal(sharesOf(next, 2, 1), 81)
})

test('A cooling player can still negotiate a private Market venue', async () => {
  let p = createGame(names, 12, { marketMode: true })
  p = applyAction(p, { type: 'roll', dice: [2, 3], marketDie: 1, marketCard: 0 })
  p = end(applyAction(p, { type: 'buy' }))
  const s = session(p, (options) => options.findIndex((t) => t.includes('whole title of Mt. Gox')))
  s.tradeRemaining = () => 5000
  const a = await proposeDeal(s)
  assert.equal(a.type, 'buyAsset')
  assert.equal(a.id, 5)
  assert.equal(a.to, 0)
  take(p, a)
})

for (const marketMode of [false, true]) {
  test(
    (marketMode ? 'Market' : 'Standard') +
      ' unsolicited offers in every live phase leave actor, turn and pending lot intact',
    async () => {
      const p = tutorial(marketMode)
      const first = marketMode
        ? { type: 'sellShares', to: 1, id: 1, shares: 5, price: 10 }
        : { type: 'offer', to: 1, id: 1, price: 90 }
      const buy = applyAction(p, {
        type: 'roll',
        dice: [3, 4],
        ...(marketMode ? { marketDie: 2, marketCard: 3 } : {}),
      })
      const phases = [
        p,
        buy,
        applyAction(p, first),
        applyAction(buy, { type: 'auction' }),
        applyAction(buy, { type: 'buy' }),
      ]
      assert.deepEqual(
        phases.map((x) => x.phase),
        ['roll', 'buy', 'offer', 'auction', 'end'],
      )
      for (const state of phases) {
        const before = structuredClone(state)
        const s = session(state, (options, who) => {
          assert.equal(who, 3)
          if (state.offer) assert.ok(!options.some((row) => row.includes('BitShares')))
          return options.findIndex((row) => row.includes('Hive') && row.includes('Echo buys'))
        })
        s.seat = 3
        s.tradeRemaining = () => 4400
        const action = await proposeDeal(s)
        const after = validateDeal(state, 3, action)
        assert.equal(action.to, 0)
        assert.equal(action.id, 2)
        assert.equal(sharesOf(after, 2, 3), action.shares ?? 100)
        assert.equal(after.phase, state.phase)
        assert.equal(after.actor, state.actor)
        assert.equal(after.turn, state.turn)
        assert.deepEqual(after.offer, state.offer)
        assert.deepEqual(after.auction, state.auction)
        assert.deepEqual(state, before)
      }
    },
  )
}

test('human can open a trade from a different turn, negotiate in cooldown and retain control of withdrawal', async () => {
  const p = end(tutorial(), 3)
  const action = { type: 'sellShares', to: 2, id: 2, shares: 5, price: 10 }
  const s = session(p, (options, seat, purpose) => {
    assert.equal(seat, 2)
    assert.match(purpose, /buyer/)
    return options.findIndex((x) => x.startsWith('COUNTER'))
  })
  s.tradeRemaining = () => 4999
  const counter = await respondToDeal(s, 0, action)
  assert.equal(counter.type, 'sellShares')
  assert.equal(counter.to, 2)
  assert.ok(counter.price < action.price)
  assert.doesNotThrow(() => validateDeal(p, 0, counter))
  assert.equal(await reviewOffer(session(p, assert.fail), 0, action), 'keep')
  await assert.rejects(confirmCounter(session(p, assert.fail), 0, counter), /Computer opponent/)
  assert.equal(
    await respondToDeal({ ...s, askAgent: async () => 0 }, 0, action, undefined, false),
    'accept',
  )
})

test('only the bot author reviews an existing proposal, invalid or stale responses never choose a new trade', async () => {
  const p = tutorial()
  const action = { type: 'buyShares', to: 0, id: 2, shares: 5, price: 8 }
  for (const [i, expected] of ['keep', 'retract'].entries()) {
    const s = session(p, (rows, actor, purpose) => {
      assert.equal(actor, 2)
      assert.match(purpose, /buyer/)
      assert.match(rows[0], /^KEEP: Atlas buys/)
      assert.match(rows[1], /^RETRACT:/)
      return i
    })
    s.seat = 2
    assert.equal(await reviewOffer(s, 2, action), expected)
  }
  assert.equal(await reviewOffer(session(p, assert.fail), 2, { ...action, shares: 99 }), 'retract')
  const stale = session(p, () => {
    stale.state = structuredClone(p)
    return 1
  })
  await assert.rejects(reviewOffer(stale, 2, action), /Board changed/)
  await assert.rejects(
    reviewOffer(
      session(p, () => 3),
      2,
      action,
    ),
    /Unknown deal/,
  )
})

test('multiple reserved lots stay out of proposals, including live bid budget and late reservations', async () => {
  const p = tutorial()
  const s = session(p, (rows) => {
    assert.doesNotMatch(rows.join(' '), /Hive|BitShares/)
    return 0
  })
  s.seat = 3
  s.social = { pendingDeals: [{ action: { id: 1 } }, { action: { id: 2 } }] }
  assert.equal((await proposeDeal(s)).id, 3)
  const state = applyAction(p, { type: 'ipo', id: 3, shares: 10, price: 1 })
  const held = { ...s, state, auction: { eligible: [0, 0, 0, 970] } }
  assert.equal(await proposeDeal(held), null)
  const fresh = { ...held, social: null }
  assert.equal(await proposeDeal(fresh), null)
  const late = {
    ...s,
    askAgent: async () => {
      s.social.pendingDeals.push({ action: { id: 3 } })
      return 0
    },
  }
  await assert.rejects(proposeDeal(late), /no longer available/)
})
