// Browser port of solo-save.test.mjs. Keep the original suite available for Node.
import test from 'node:test'
import assert from 'node:assert/strict'
import { practice, restorePractice, verifyProof } from '../src/protocol.js'
import { newSeat, soloSeat } from '../src/receipts.js'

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
