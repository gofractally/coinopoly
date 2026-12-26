import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyAction,
  createIpoGame,
  validateDeal,
  legalActions,
  quoteOrder,
  marketCash,
  tradedSeats,
} from '../src/engine.js'
import { practice, peer, recover } from '../src/protocol.js'
import { verifyProof, initial, advance } from '../src/receipts.js'

const names = ['Human', 'Nova', 'Atlas', 'Echo']
const request = (id = 1, price = 100, to = 0) => ({ type: 'buyAsset', id, to, price })
const shares = (id = 1, price = 10, to = 0) => ({ type: 'buyShares', id, to, price, shares: 5 })
const quoted = (s, seat, id, quantity = 1) => ({
  seat,
  id,
  quantity,
  limit: quoteOrder(s, id, seat, quantity).limit,
})
function assertTurn(s, prev) {
  for (const field of [
    'actor',
    'turn',
    'phase',
    'managed',
    'round',
    'auction',
    'offer',
    'dice',
    'marketBatches',
  ])
    assert.deepEqual(s[field], prev[field], field)
}
function clock(t) {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  return () => {
    now += 5000
  }
}
async function table(t, extra = {}) {
  const s = await practice({ names, preset: 'ipo', ...extra }, { liveAuction: true })
  t.after(s.close)
  return s
}

test('whole-title agreement works outside the turn and management budget, with no hidden changes', () => {
  const base = createIpoGame(names)
  for (const phase of ['roll', 'buy', 'end']) {
    const state = { ...base, phase, managed: 8 }
    const before = structuredClone(state)
    const next = validateDeal(state, 2, request())
    assertTurn(next, state)
    assert.deepEqual(state, before)
    assert.deepEqual(
      next.players.map((p) => p.balance),
      [695, 1000, 900, 1000],
    )
    assert.deepEqual(next.tiles[1], { ...state.tiles[1], owner: 2 })
    assert.deepEqual(applyAction(state, { type: 'deal', from: 2, action: request() }), next)
    assert.equal(
      validateDeal(next, 2, { type: 'offer', id: 1, to: 3, price: 20 }).tiles[1].owner,
      3,
    )
  }
  for (const patch of [
    { price: 0 },
    { price: 1.5 },
    { price: 1001 },
    { id: '1' },
    { id: 0 },
    { id: 5 },
    { to: 2 },
    { to: -1 },
    { type: 'end' },
    { type: 'deal' },
    { from: 1 },
    { shares: 100 },
  ]) {
    assert.throws(() => validateDeal(base, 2, { ...request(), ...patch }))
  }
  assert.throws(() => validateDeal({ ...base, phase: 'over' }, 2, request()))
  assert.throws(() => applyAction(base, { type: 'deal', from: 1, action: request(), actor: 1 }))
  assert.throws(() => validateDeal(base, 1, shares()))
})

test('an atomic trade preserves outstanding regular offers, auctions, and their cash and assets', () => {
  const base = createIpoGame(names)
  const offered = applyAction(base, { type: 'offer', id: 1, to: 1, price: 900 })
  assert.throws(() => validateDeal(offered, 1, request(1, 1)), /reserved/)
  assert.throws(() => validateDeal(offered, 1, request(2, 101)), /cash/)
  const other = validateDeal(offered, 1, request(2, 100))
  assertTurn(other, offered)
  assert.equal(applyAction(other, { type: 'accept' }).players[1].balance, 0)
  const opened = applyAction(base, { type: 'ipo', id: 1, price: 25, shares: 25 })
  const bid = applyAction(opened, { type: 'bid', amount: 800 })
  assert.throws(() => validateDeal(bid, 3, request(1, 10)), /reserved/)
  assert.throws(() => validateDeal(bid, 1, request(3, 201)), /cash/)
  const settled = validateDeal(bid, 1, request(3, 200))
  assertTurn(settled, bid)
  assert.equal(settled.tiles[3].owner, 1)
})

test('Market deals use the ordinary controller, pricing, fee and reservation rules', () => {
  const state = createIpoGame(names, 5, { marketMode: true })
  const proposal = { type: 'sellShares', id: 1, shares: 6, to: 1, price: 950 }
  const pending = applyAction(state, proposal)
  const cash = marketCash(pending, 1)
  assert.equal(cash, 21.5)
  assert.throws(() => validateDeal(pending, 1, shares(1)), /reserved/)
  assert.throws(() => validateDeal(pending, 1, shares(2, 21)), /cash/)
  const settled = validateDeal(pending, 1, shares(2, 12.34))
  assertTurn(settled, pending)
  assert.equal(settled.players[1].balance, 987.28)
  assert.equal(settled.tiles[2].shares[1], 5)
  assert.equal(Math.round((settled.bank - pending.bank) * 100), 76)
  assert.equal(applyAction(settled, { type: 'accept' }).players[1].balance, 8.78)
  const sold = validateDeal(state, 0, { type: 'sellShares', id: 3, to: 3, shares: 81, price: 100 })
  assert.equal(sold.tiles[3].owner, 3)
  for (const patch of [
    { shares: 82 },
    { shares: 0 },
    { shares: 0.1 },
    { price: 0.01 },
    { price: 1.234 },
    { price: 990 },
  ]) {
    assert.throws(() => validateDeal(state, 2, { ...shares(), ...patch }))
  }
  assert.throws(() => validateDeal(state, 1, request()))
  assert.deepEqual(tradedSeats(state, { type: 'deal', from: 2, action: shares() }, settled), [0, 2])
})

test('signed agreements reject spoofing, stale approvals, raw moves and non-local terms', async (t) => {
  const game = await table(t)
  assert.equal(game.soloDeals, true)
  const initialState = game.state
  const order = { type: 'deal', from: 2, action: request() }
  await assert.rejects(game.play(order), /settleDeal/)
  const accepted = game.settleDeal(2, request())
  await assert.rejects(game.settleDeal(3, request(2)), /pending/)
  assert.deepEqual(await accepted, order)
  await assert.rejects(game.settleDeal(3, request(2), initialState), /changed/)
  assertTurn(game.state, initialState)
  assert.equal(game.tradeRemaining(2), 0)
  const bundle = game.export()
  assert.ok(bundle.meta.soloDeals)
  assert.deepEqual(await verifyProof(bundle), game.evidence)
  const unmarked = structuredClone(bundle.meta)
  delete unmarked.soloDeals
  await assert.rejects(advance(await initial(unmarked), order), /local practice/)
  const nonLocal = structuredClone(bundle.meta)
  delete nonLocal.preset
  delete nonLocal.mode
  nonLocal.terms.network = '1'.repeat(64)
  await assert.rejects(initial(nonLocal), /local practice/)
  await assert.rejects(recover({ ...bundle, meta: nonLocal }, {}), /wallet/)
  for (const change of [
    (b) => delete b.meta.soloDeals,
    (b) => b.history[1].action.action.price++,
    (b) => (b.history[1].action.from = 1),
  ]) {
    const x = structuredClone(bundle)
    change(x)
    await assert.rejects(verifyProof(x))
  }
  const p = peer({ name: 'Other' })
  assert.equal(p.soloDeals, false)
  assert.equal(p.settleDeal, undefined)
  assert.equal(p.submitBotOrder, undefined)
  p.close()
  await game.exit()
  await assert.rejects(game.settleDeal(3, request(2)), /closed/)
})

test('off-turn bot fills and agreed equity trades share the same signed five-second guard', async (t) => {
  const tick = clock(t)
  const game = await table(t, { marketMode: true })
  const before = game.state
  const draft = quoted(before, 2, 39)
  await assert.rejects(game.submitBotOrder({ ...draft, seat: 0 }))
  await assert.rejects(game.submitBotOrder({ ...draft, limit: draft.limit + 0.01 }), /price/)
  game.social = { pendingDeals: [{ action: { id: 39 } }] }
  await assert.rejects(game.submitBotOrder(draft), /pending/)
  game.social.pendingDeals[0].seat = 2
  await assert.rejects(game.submitBotOrder(draft), /pending/)
  game.social.pendingDeals[0].seat = 3
  game.social.pendingDeal = { seat: 2, action: { id: 39 } }
  await assert.rejects(game.submitBotOrder(draft), /pending/)
  game.social.pendingDeal.seat = 1
  game.social.outboundQuotes = [{ seat: 2, action: { id: 39 } }]
  await assert.rejects(game.submitBotOrder(draft), /pending/)
  game.social.outboundQuotes.length = 0
  const result = await game.submitBotOrder(draft)
  game.social = null
  assert.ok(result.filled)
  assert.equal(result.seat, 2)
  assert.equal(game.state.actor, 0)
  await assert.rejects(game.settleDeal(2, shares()), /five seconds/)
  await assert.rejects(game.submitBotOrder(quoted(game.state, 2, 38)), /five seconds/)
  await assert.rejects(game.submitBotOrder(draft, before), /changed/)
  tick()
  await game.settleDeal(2, shares())
  assert.equal(game.tradeRemaining(0), 5000)
  assert.equal(game.tradeRemaining(2), 5000)
  assert.equal(game.tradeRemaining(1), 0)
  await assert.rejects(game.submitOrder(quoted(game.state, 0, 37)), /five seconds/)
  const file = game.export()
  assert.deepEqual(file.history[2].tradeWitness.previous, [{ seat: 2, sequence: 1 }])
  assert.deepEqual(await verifyProof(file), game.evidence)
  file.history[2].tradeWitness.previous[0].sequence++
  await assert.rejects(verifyProof(file))
})

test('live bids stay backed during an IPO while unrelated agreements settle', async (t) => {
  const tick = clock(t)
  const game = await table(t, { marketMode: true })
  game.continuousAgents = true
  await game.settleDeal(1, { ...shares(1), shares: 81 })
  tick()
  await game.settleDeal(1, shares(2))
  tick()
  await game.play({ type: 'roll' })
  if (game.state.phase === 'buy') await game.play({ type: 'buy' })
  await game.play({ type: 'end' })
  const ipo = legalActions(game.state).find((a) => a.type === 'ipo' && a.id === 1)
  await game.play(ipo)
  const opening = game.auction.hash
  game.bid(game.auction.limit)
  await assert.rejects(game.settleDeal(0, shares(2, 10, 1)), /reserved/)
  await assert.rejects(game.settleDeal(0, shares(1, 10, 1)), /reserved/)
  const before = game.state
  await game.settleDeal(3, shares(3, 10, 0))
  assertTurn(game.state, before)
  assert.equal(game.auction.hash, opening)
  assert.ok(game.auction.eligible[0] > 0)
  await verifyProof(game.export())
})

test('continuous computer trading skips the automatic end-turn order', async (t) => {
  const game = await table(t, { marketMode: true })
  game.continuousAgents = true
  for (let i = 0; i < 2; i++) {
    await game.play({ type: 'roll' })
    if (game.state.phase === 'buy') await game.play({ type: 'buy' })
    await game.play({ type: 'end' })
  }
  assert.equal(
    game.export().history.some((e) => e.action?.type === 'market'),
    false,
  )
})

test(
  'new autosaves restore signed agreements and old key sets keep the old rules',
  { skip: !process.env.PLAYWRIGHT_MODULE },
  async (t) => {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE)
    const { readFile } = await import('node:fs/promises')
    const http = await import('node:http')
    const server = http.createServer(async (req, res) => {
      if (
        !/^\/(protocol|receipts|engine|auction|agent-bid|relay|events|market|network|solo-save)\.js$/.test(
          req.url,
        )
      )
        return res.end('<!doctype html><title>Practice</title>')
      res.setHeader('content-type', 'application/javascript')
      res.end(await readFile(new URL('../src' + req.url, import.meta.url)))
    })
    await new Promise((done) => server.listen(0, '127.0.0.1', done))
    t.after(() => server.close())
    const browser = await chromium.launch({ channel: 'chrome' })
    t.after(() => browser.close())
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:' + server.address().port)
    const hash = await page.evaluate(async () => {
      const { practice } = await import('/protocol.js')
      const s = await practice({
        names: ['Player', 'Bot'],
        preset: 'ipo',
        autoSave: true,
        marketMode: true,
      })
      await s.settleDeal(1, { type: 'buyShares', id: 1, to: 0, shares: 10, price: 15 })
      const hash = s.stateHash
      s.close()
      return hash
    })
    await page.reload()
    assert.deepEqual(
      await page.evaluate(async () => {
        const { restorePractice } = await import('/protocol.js')
        const { openSolo } = await import('/solo-save.js')
        const { initial, signProof } = await import('/receipts.js')
        const s = await restorePractice()
        const result = [s.soloDeals, s.stateHash, s.state.tiles[1].shares[1]]
        s.close()
        // A genuine old-format checkpoint using this private browser's own keys.
        const store = await openSolo()
        const { bundle, seats } = await store.read()
        delete bundle.meta.soloDeals
        const old = await initial(bundle.meta)
        old.proof.signatures = await Promise.all(seats.map((x) => signProof(x.sign, old.proof)))
        const history = [{ action: null, reveals: [], signatures: old.proof.signatures }]
        await store.write({ ...bundle, history, proof: old.proof }, seats, bundle.proof.hash)
        store.close()
        const previous = await restorePractice()
        result.push(previous.soloDeals)
        try {
          await previous.settleDeal(1, { type: 'buyShares', id: 1, to: 0, shares: 10, price: 15 })
        } catch {
          result.push('kept old rules')
        }
        await previous.play({ type: 'roll' })
        await previous.exit()
        previous.close()
        return result
      }),
      [true, hash, 10, false, 'kept old rules'],
    )
  },
)
