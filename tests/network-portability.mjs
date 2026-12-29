// The unmodified bundle must work on Home's active chain while refusing
// terms from every other chain before opening a Wallet request.
import assert from 'node:assert/strict'
import { createSandbox } from '../tools/lab.mjs'
import { newSeat, random } from '../src/receipts.js'

const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass the PsiDE SDK and compiled release directory')
const lab = await createSandbox(sdk, release)
try {
  const [alice, bob] = await Promise.all(
    ['alice', 'bob'].map((user) => lab.call(user, 'inspect', { session: '' })),
  )
  const network = await lab.call('alice', 'network')
  assert.equal(network, lab.snapshot().chain)
  assert.equal(network, alice.info.network)
  assert.equal(network, bob.info.network)
  assert.equal(network, await lab.call('bob', 'network'))
  // Exercise the actual compiled PSSZ replies, including absent optionals.
  assert.equal(alice.user, 'alice')
  assert.equal(bob.user, 'bob')
  assert.equal(alice.info.room, null)
  const lobby = await lab.call('alice', 'lobby')
  assert.deepEqual(lobby.games, [])
  assert.deepEqual(lobby.stakes, [])
  assert.deepEqual(lobby.myStakes, [])
  const page = await lab.call('alice', 'leaderboard', { after: '', first: 25 })
  assert.deepEqual(page.rows, [])
  assert.equal(page.me.account, alice.account)
  assert.equal(page.me.games, 0)
  assert.equal(await lab.call('alice', 'stake', { id: '1'.repeat(64) }), null)
  assert.equal(await lab.call('alice', 'work_round', { window: 0 }), null)
  const target = (network[0] === '0' ? '1' : '0') + network.slice(1)
  assert.notEqual(target, network)
  const accounts = [alice.account, bob.account]
  const people = await Promise.all(accounts.map(() => newSeat()))
  const terms = {
    network: target,
    accounts,
    token: 1,
    ante: '10000',
    keys: people.map((s) => s.key),
    commitments: people.map((s) => s.commitment),
    nonce: random(),
  }
  const before = lab.snapshot().balances
  await assert.rejects(
    lab.call('alice','enroll',{...terms,token:0,ante:'100000',rounds:129}),
    /Invalid free game registration/,
  )
  await assert.rejects(
    lab.call('alice','activate',{...terms,id:random()}),
    /Wrong network/,
  )
  let asked = false
  await assert.rejects(
    lab.call('alice', 'join', terms, () => {
      asked = true
      return false
    }),
    /Wrong network/,
  )
  assert.equal(asked, false)
  assert.deepEqual(lab.snapshot().balances, before)
  assert.equal(lab.receipts.length, 0)
  console.log(
    'Both users resolved their Home chain and the plugin rejected foreign terms before payment.',
  )
} finally {
  lab.close()
}
