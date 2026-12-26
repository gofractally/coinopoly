// Set PLAYWRIGHT_MODULE to playwright-core or its index.mjs path to run the
// real IndexedDB reload test with Chrome. No wallet or network is needed.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { practice, restorePractice, verifyProof } from '../src/protocol.js'
import { newSeat, soloSeat, replay } from '../src/receipts.js'

test('only local solo records retain a nonextractable key and seed', async () => {
  const peer = await newSeat()
  assert.deepEqual(Object.keys(peer).sort(), ['commitment', 'key', 'raw', 'reveal', 'sign'])
  const { seat, secret } = await soloSeat()
  await assert.rejects(crypto.subtle.exportKey('pkcs8', secret.sign))
  const saved = structuredClone(secret)
  const { seat: continued } = await soloSeat(saved)
  assert.equal(continued.commitment, seat.commitment)
  assert.equal(continued.key, seat.key)
  for (const i of [0, 1, 127, 255]) assert.equal(continued.reveal(i), seat.reveal(i))
  await assert.rejects(soloSeat({ ...saved, seed: 'invalid' }))
})

test('unavailable storage never blocks practice or changes proof format', async () => {
  const ordinary = await practice()
  assert.equal(ordinary.autoSave, false)
  assert.equal(ordinary.backupError, '')
  const warnings = []
  const s = await practice({ autoSave: true }, { onSaveError: (m) => warnings.push(m) })
  assert.equal(s.autoSave, true)
  assert.match(s.backupError, /unavailable/)
  assert.deepEqual(warnings, [s.backupError])
  await s.play({ type: 'roll' })
  await s.exit()
  const bundle = s.export()
  assert.deepEqual(Object.keys(bundle).sort(), ['format', 'history', 'meta', 'proof'])
  assert.deepEqual(await verifyProof(bundle), s.evidence)
  await assert.rejects(restorePractice())
  await assert.rejects(practice({ autoSave: true, earn: true }))
  await assert.rejects(practice({ autoSave: true, escrow: {} }))
})

test(
  'Chrome reload, continued signed play, isolation and corrupt saves',
  { skip: process.env.PLAYWRIGHT_MODULE ? false : 'Set PLAYWRIGHT_MODULE for Chrome' },
  async (t) => {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE)
    const server = http.createServer(async (req, res) => {
      if (!/^\/(protocol|chat-guard|chat-safety|chat-review|chat-blocks|chat-moderation|invitations|invitation-codec|receipts|engine|bot-history|share-prices|market|events|network|solo-save)\.js$/.test(req.url))
        return res.end('<!doctype html><title>Offline practice</title>')
      res.setHeader('Content-Type', 'application/javascript')
      res.end(await readFile(new URL((['/network.js', '/invitation-codec.js'].includes(req.url) ? '../src' : '../src') + req.url, import.meta.url)))
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    const browser = await chromium.launch({ channel: 'chrome' })
    t.after(() => browser.close())
    const context = await browser.newContext()
    const page = await context.newPage()
    const url = 'http://127.0.0.1:' + server.address().port + '/game/'
    const load = async (p) =>
      p.evaluate(async () => {
        window.api = await import('/protocol.js')
        window.engine = await import('/engine.js')
        window.resume = async () => {
          const restored = await api.restorePractice({ onChange: () => window.changes++ })
          if (!restored) return null
          window.s = restored
          return { bundle: s.export(), state: s.state, changes: window.changes }
        }
        window.changes = 0
      })
    const reload = async () => {
      await page.reload()
      await load(page)
      return page.evaluate(() => resume())
    }
    await page.goto(url)
    await load(page)
    assert.equal(await page.evaluate(() => resume()), null)
    const ipo = await page.evaluate(async () => {
      window.s = await api.practice({
        names: ['You', 'Nova'],
        piece: 6,
        token: 'OPLY',
        preset: 'ipo',
        maxRounds: 2,
        autoSave: true,
      })
      await s.play({ type: 'ipo', id: 1, shares: 25, price: 24 })
      return { bundle: s.export(), state: s.state, changes: 0 }
    })
    assert.equal(ipo.state.auction.kind, 'ipo')
    assert.deepEqual(await reload(), ipo)
    const postRoll = await page.evaluate(async () => {
      await s.play({ type: 'bid', amount: 35 })
      await s.play({ type: 'roll' })
      return { bundle: s.export(), state: s.state, changes: 0 }
    })
    assert.deepEqual(postRoll.state.tiles[1].shares, [75, 25])
    assert.deepEqual(await reload(), postRoll)
    // The other edition/path and a non-opting session must leave this slot alone.
    const other = await context.newPage()
    await other.goto(url + 'other/')
    await load(other)
    assert.equal(await other.evaluate(() => resume()), null)
    await other.goto(url)
    await load(other)
    await other.evaluate(async () => {
      const edition = await api.practice()
      await edition.exit()
    })
    assert.deepEqual(await other.evaluate(() => resume()), postRoll)
    const end = await page.evaluate(async () => {
      for (let i = 0; i < 200 && s.state.phase !== 'over'; i++)
        await s.play(engine.botAction(s.state))
      return { bundle: s.export(), state: s.state, changes: 0 }
    })
    assert.equal(end.state.phase, 'over')
    assert.equal((await replay(end.bundle)).data.rolls, 4)
    assert.match(
      await other.evaluate(async () => {
        await s.exit()
        return s.backupError
      }),
      /unavailable/,
    )
    assert.deepEqual(await reload(), end)
    const final = await page.evaluate(async () => {
      await s.exit()
      return s.export()
    })
    assert.equal((await verifyProof(final, ipo.bundle.proof.session)).final, true)
    assert.equal(await reload(), null)

    // Recreate an opening-roll IPO from before the new circuit. Keep the
    // old assets through a signed move and reload. New games use the circuit.
    const oldOpening = await page.evaluate(async () => {
      const { initial, signProof, canonical, sha } = await import('/receipts.js')
      const { openSolo } = await import('/solo-save.js')
      const game = await api.practice({ autoSave: true, names: ['You', 'A'], maxRounds: 0, preset: 'ipo' })
      if (!game.state.route) throw Error('New game has no signed circuit')
      game.close()
      const slot = await openSolo()
      const { bundle, seats } = await slot.read()
      // Recreate the signed opening exactly as it was distributed. The
      // optional live-market flag did not exist on this earlier board.
      delete bundle.meta.liveMarket
      const { data, proof } = await initial(bundle.meta)
      data.state = engine.createIpoGame(bundle.meta.names, bundle.meta.maxRounds, {
        openingRoll: true, historical: true, history: false,
      })
      data.boardHash = await sha('cryptopoly/board/v1|' + canonical({
        version: 'history-v2-2026-12-25', board: engine.BOARD, groups: engine.GROUPS,
      }))
      proof.hash = await sha('cryptopoly/state/v1|' + canonical({
        session: proof.session, sequence: 0, previous: null, action: null, data,
      }))
      proof.signatures = await Promise.all(seats.map(seat => signProof(seat.sign, proof)))
      bundle.history[0].signatures = proof.signatures
      bundle.proof = proof
      await slot.write(bundle, seats)
      slot.close()
      return bundle
    })
    const prior = await reload()
    assert.deepEqual(prior.bundle, oldOpening)
    const mismatched = structuredClone(oldOpening)
    mismatched.meta.liveMarket = true
    await assert.rejects(verifyProof(mismatched), /signature/)
    assert.equal(prior.state.route, undefined)
    assert.deepEqual(prior.state.tiles.flatMap((t, id) => t.owner === 0 ? [id] : []), [1, 2, 3])
    for (const tile of prior.state.tiles.slice(1, 4)) {
      assert.equal(tile.shares, null)
      assert.equal(Object.hasOwn(tile, 'pool'), false)
    }
    await page.evaluate(() => s.play({ type: 'roll' }))
    const priorMove = await reload()
    assert.equal(priorMove.state.route, undefined)
    assert.deepEqual(priorMove.state.tiles, prior.state.tiles)
    assert.equal(priorMove.bundle.proof.sequence, 1)
    assert.deepEqual(await verifyProof(priorMove.bundle), priorMove.bundle.proof)
    await page.evaluate(async () => {
      s.close()
      const game = await api.practice({ autoSave: true, names: ['You', 'A'], maxRounds: 0, preset: 'ipo' })
      game.close()
    })
    const fresh = await reload()
    assert.deepEqual(fresh.state.route, await page.evaluate(() => engine.CIRCUIT))
    for (const tile of fresh.state.tiles.slice(1, 4)) {
      assert.deepEqual(tile.shares, [80, 0])
      assert.ok(tile.pool > 0)
    }
    assert.deepEqual(await verifyProof(fresh.bundle), fresh.bundle.proof)
    assert.notEqual(fresh.bundle.proof.session, oldOpening.proof.session)
    assert.equal(fresh.bundle.meta.liveMarket, true)
    const stripped = structuredClone(fresh.bundle)
    delete stripped.meta.liveMarket
    await assert.rejects(verifyProof(stripped), /signature/)

    // An off-turn bot trade is bound to its seat. Its timer survives a
    // subsequent unrelated move and a page reload, without entering exports.
    const withTrade = await page.evaluate(async () => {
      const order = engine.marketQuote(s.state, 1, 'buyMarket', 1, 1)
      await s.tradeMarket(order, 1)
      await s.play({ type: 'roll' })
      return s.export()
    })
    const continuedMarket = await reload()
    assert.deepEqual(continuedMarket.bundle, withTrade)
    assert.deepEqual(await verifyProof(withTrade), withTrade.proof)
    assert.equal(continuedMarket.state.marketClock[1], withTrade.history[1].action.at)
    assert.ok(!JSON.stringify(withTrade).includes('marketUntil'))
    const delays = await page.evaluate(() => [s.marketRemaining(0), s.marketRemaining(1)])
    assert.equal(delays[0], 0)
    assert.ok(delays[1] > 0 && delays[1] <= 5000)
    await page.evaluate(() => s.close())

    // Recreate the signed opening of an old four-seat save. Display the
    // lowest unused model but preserve ID 7 through reload and new moves.
    await page.evaluate(async () => {
      const { initial, signProof } = await import('/receipts.js')
      const { openSolo } = await import('/solo-save.js')
      const game = await api.practice({ autoSave: true, names: ['You', 'A', 'B', 'C'], piece: 6 })
      game.close()
      const slot = await openSolo()
      const { bundle, seats } = await slot.read()
      bundle.meta.pieces[0] = 7
      const { proof } = await initial(bundle.meta)
      proof.signatures = await Promise.all(seats.map(seat => signProof(seat.sign, proof)))
      bundle.history[0].signatures = proof.signatures
      bundle.proof = proof
      await slot.write(bundle, seats)
      slot.close()
    })
    const restored = await reload()
    assert.deepEqual(restored.bundle.meta.pieces, [7, 0, 1, 2])
    assert.deepEqual(await page.evaluate(() => s.pieces), [3, 0, 1, 2])
    await page.evaluate(() => s.play({ type: 'roll' }))
    const continued = await reload()
    assert.deepEqual(continued.bundle.meta.pieces, [7, 0, 1, 2])
    assert.deepEqual(await verifyProof(continued.bundle), continued.bundle.proof)
    await page.evaluate(() => s.close())

    // Tamper directly with copies kept in this isolated browser profile.
    const rejected = await page.evaluate(async () => {
      const game = await api.practice({ autoSave: true, piece: 5 })
      await game.play({ type: 'roll' })
      game.close()
      const { openSolo } = await import('/solo-save.js')
      const slot = await openSolo()
      const original = await slot.read(),
        errors = []
      const publicProof = JSON.stringify(original.bundle)
      if (
        original.seats.some(({ seed }) => publicProof.includes(seed)) ||
        /"(sign|seats)":/.test(publicProof)
      )
        throw Error('Private data in evidence')
      const extra = structuredClone(original)
      extra.bundle.history[0].seats = extra.seats
      await slot.write(extra.bundle, extra.seats)
      const checked = await api.restorePractice()
      if (JSON.stringify(checked.export()) !== publicProof) throw Error('Unsigned data in evidence')
      checked.close()
      for (const alter of [
        (v) => (v.seats[0].seed = v.seats[1].seed),
        (v) => (v.seats[0].sign = v.seats[1].sign),
        (v) => v.bundle.history[1].signatures.reverse(),
        (v) => (v.bundle.meta.terms.network = '1'.repeat(64)),
        (v) => (v.bundle.meta.introduction = {}),
        (v) => (v.bundle.meta.earn = true),
        (v) => (v.bundle.meta.asset = {}),
        (v) => (v.bundle.proof.final = true),
      ]) {
        const v = structuredClone(original)
        alter(v)
        await slot.write(v.bundle, v.seats)
        try {
          errors.push((await api.restorePractice()) === null ? 'empty' : 'accepted')
        } catch {
          errors.push('rejected')
        }
      }
      slot.close()
      return errors
    })
    assert.deepEqual(rejected, [...Array(7).fill('rejected'), 'empty'])
  },
)
