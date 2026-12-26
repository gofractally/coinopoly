import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import { oplyRules } from '../src/oply-terms.js'

const text = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('Game, listing and issuer serve the same OPLY play rules', () => {
  assert.equal(oplyRules, text('services/terms/oply.txt').trim())
  assert.ok(text('appstore/terms.md').includes(oplyRules))
  assert.ok(Buffer.byteLength(oplyRules) < 16384)
  assert.ok(oplyRules.includes('184,467,440,737,095,516.15'))
  assert.ok(oplyRules.includes('@ex'))
  assert.ok(oplyRules.includes('No wagering or prizes.'))
  assert.ok(oplyRules.includes('Gifts only.'))
})
test('OPLY wallet copy fits all three native metadata fields', () => {
  const contract = text('services/oply.rs')
  for (const [copy, limit] of [['OPLY · Coinopoly',32],['Free Psibase demo token. No cash value, purchases or prizes.',60],['PLAY ONLY',16]]) {
    assert.ok(contract.includes(copy))
    assert.ok(Buffer.byteLength(copy) <= limit)
  }
})
