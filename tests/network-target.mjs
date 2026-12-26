// Run against a separately generated and compiled network project. The local
// test host must refuse every write from this mismatched build, before payment.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture, createSandbox } from '../tools/lab.mjs'
import { newSeat, random } from '../src/receipts.js'

const [sdk, release] = process.argv.slice(2)
assert(
  sdk && release,
  'Pass the prepared PsiDE kit and the alternate release folder',
)
const target = JSON.parse(
  await readFile(join(release, 'source/network-target.json'), 'utf8'),
).chainId
assert.match(target, /^[0-9a-f]{64}$/)
assert.notEqual(target, fixture)
const lab = await createSandbox(sdk, release)
try {
  const [alice, bob] = await Promise.all(
    ['alice', 'bob'].map((user) => lab.call(user, 'inspect', { session: '' })),
  )
  const info = JSON.parse(alice[2])
  assert.equal(info.target, target)
  assert.equal(info.network, fixture)
  const accounts = [alice[1], bob[1]]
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
  for (const [method, args] of [
    ['work_round', { window: 0 }],
    ['enroll', { ...terms, token: 0, ante: '100000', rounds: 1 }],
    ['accept_oply', {}],
  ])
    await assert.rejects(
      lab.call('alice', method, args),
      /selected Home network/i,
    )

  let asked = false
  await assert.rejects(
    lab.call('alice', 'join', terms, () => {
      asked = true
      return false
    }),
    /selected Home network/i,
  )
  assert.equal(asked, false)
  assert.deepEqual(lab.snapshot().balances, before)
  assert.equal(lab.receipts.length, 0)
  console.log(
    'Different chain rejected by the alternate plugin before any approval or payment.',
  )
} finally {
  lab.close()
}
