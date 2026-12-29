import test from 'node:test'
import assert from 'node:assert/strict'
import { bindNetwork, CHAIN_ID } from '../src/network.js'
import { termsId, newSeat, random } from '../src/receipts.js'
import { backups } from '../src/protocol.js'

test('Home selects the chain once per view, rejecting a network switch and practice IDs', () => {
  for (const bad of ['', undefined, '0'.repeat(64), 'aa', 'q'.repeat(64), 'a'.repeat(65)])
    assert.throws(() => bindNetwork(bad), /active chain/)
  const home = 'ab'.repeat(32)
  assert.equal(bindNetwork(home.toUpperCase()), home)
  assert.equal(bindNetwork(home), home)
  assert.throws(() => bindNetwork('cd'.repeat(32)), /network changed/)
  assert.equal(CHAIN_ID, home)
})

test('the same terms on two networks give distinct sessions and isolated backup lists', async t => {
  bindNetwork('ab'.repeat(32))
  const seats = await Promise.all([newSeat(),newSeat()])
  const terms = { accounts:['1','2'], token:1, ante:'1000',
    keys:seats.map(s=>s.key), commitments:seats.map(s=>s.commitment), nonce:random() }
  const rows = new Map()
  for (const network of [CHAIN_ID, 'cd'.repeat(32)]) {
    const meta = {terms:{...terms,network}}
    const session = await termsId(meta.terms)
    rows.set('cryptopoly/v1/' + session, JSON.stringify({session,savedAt:1,bundle:{meta}}))
  }
  assert.equal(rows.size, 2)
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{
    length:rows.size, key:i=>[...rows.keys()][i], getItem:k=>rows.get(k)
  }})
  t.after(() => old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage)
  assert.deepEqual(backups().map(x => x.bundle.meta.terms.network), [CHAIN_ID])
})
