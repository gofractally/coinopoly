// Browser port of oply-terms.test.mjs. Keep the original suite available for Node.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import issuerTerms from '../services/terms/oply.txt?raw'
import listingTerms from '../appstore/terms.md?raw'
import contract from '../services/oply.rs?raw'
const byteLength = text => new TextEncoder().encode(text).length
import { oplyRules } from '../src/oply-terms.js'

test('Game, listing and issuer serve the same OPLY play rules', () => {
  assert.equal(oplyRules, issuerTerms.trim())
  assert.ok(listingTerms.includes(oplyRules))
  assert.ok(byteLength(oplyRules) < 16384)
  assert.ok(oplyRules.includes('184,467,440,737,095,516.15'))
  assert.ok(oplyRules.includes('@ex'))
  assert.ok(oplyRules.includes('No wagering or prizes.'))
  assert.ok(oplyRules.includes('Gifts only.'))
})
test('OPLY wallet copy fits all three native metadata fields', () => {
  for (const [copy, limit] of [['OPLY · Coinopoly',32],['Free Psibase demo token. No cash value, purchases or prizes.',60],['PLAY ONLY',16]]) {
    assert.ok(contract.includes(copy))
    assert.ok(byteLength(copy) <= limit)
  }
})
