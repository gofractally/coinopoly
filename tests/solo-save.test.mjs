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
      if (!/^\/(protocol|receipts|engine|auction|agent-bid|relay|market|events|network|solo-save)\.js$/.test(req.url))
        return res.end('<!doctype html><title>Offline practice</title>')
      res.setHeader('Content-Type', 'application/javascript')
      res.end(await readFile(new URL('../src' + req.url, import.meta.url)))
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
          const restored = await api.restorePractice({ liveAuction: true, onChange: () => window.changes++ })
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

    // A legacy save above retains serial bidding even with an opted-in UI.
    // New saves reconstruct the signed auction opening and a fresh timer.
    const opening = await page.evaluate(async () => {
      window.s = await api.practice(
        { names: ['You', 'Nova', 'Atlas'], preset: 'ipo', autoSave: true },
        { liveAuction: true },
      )
      await s.play({ type: 'ipo', id: 1, shares: 25, price: 24 })
      return s.auction.hash
    })
    const auction = await reload()
    assert.equal(auction.bundle.meta.liveAuction, true)
    assert.equal(auction.bundle.proof.hash, opening)
    assert.equal(await page.evaluate(() => s.auction.hash), opening)
    await page.waitForFunction(() => s.lastAction?.type === 'award')
    const completed = await page.evaluate(async () => {
      await s.exit()
      return s.export()
    })
    assert.equal((await verifyProof(completed)).final, true)
    assert.equal(await reload(), null)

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
