// Compiled Home client with the disposable test chain. No live wallet access.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createSandbox } from '../tools/lab.mjs'
import { tokenId, walletToken, checkedIdentity } from '../src/accounts.js'
import { newSeat, signProof, termsId, random } from '../src/receipts.js'

const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass the PsiDE SDK path and compiled release directory')
// The preview includes the native Contacts schema without an installed
// Contacts app. Check the two typed proxy calls against this pinned catalog.
const catalog = JSON.parse(
  await readFile(join(sdk, 'sdk/client-api.json'), 'utf8'),
)
for (const [name, args, result] of [
  ['pick', [], 'String'],
  ['suggest', ['account', 'nickname', 'back'], 'bool'],
]) {
  const method = catalog.accounts.contacts.methods.find(
    (m) => m.interface === 'contacts' && m.name === name,
  )
  assert.equal(method.result, result)
  assert.deepEqual(
    method.args,
    args.map((name) => ({ name, type: 'String' })),
  )
}
for (const id of [0, -1, 1.2, 2 ** 32, '1']) assert.throws(() => tokenId(id))
for (const id of ['0', '-1', '01', '18446744073709551616', 19])
  assert.throws(() => checkedIdentity('bob', id))
const lab = await createSandbox(sdk, release)
const { call } = lab
const tokens = async (actor) =>
  (await call(actor, 'tokens')).map((row) => walletToken(row))
const token = async (actor, id) =>
  walletToken(await call(actor, 'token', { id }), id)
try {
  const users = ['alice', 'bob']
  const accounts = []
  for (const user of users) {
    const [name, id] = await call('alice', 'resolve', { user })
    const [actualName, actualId] = await call(user, 'inspect', { session: '' })
    assert.deepEqual(checkedIdentity(name, id), {
      user: actualName,
      account: actualId,
    })
    accounts.push(id)
  }
  await assert.rejects(
    call('alice', 'resolve', { user: 'missing-user' }),
    /registered/,
  )
  await assert.rejects(
    call('alice', 'add_contact', { user: 'bob', account: accounts[0] }),
    /peer account/,
  )
  await assert.rejects(
    call('alice', 'add_contact', { user: 'alice', account: accounts[0] }),
    /peer account/,
  )
  const before = await tokens('alice')
  const sandbox = JSON.parse((await call('alice', 'inspect', {session:''}))[2]).sandbox
  assert.deepEqual(before.map((t) => t.label), sandbox ? ['psi', 'alice.chips'] : ['psi'])
  assert(before.every((t) => t.eligible && t.balance === null))
  const chips = await token('alice', 2)
  assert.equal(chips.issuer, 'alice')
  assert.equal(chips.precision, 2)
  assert.equal(chips.symbol, 'CHIPS')
  await assert.rejects(token('bob', 777), /unknown token/i)
  assert.throws(() => walletToken(['1', 'psi', 'psi', 'psi', '4', '', ''], 2))
  const read = (actor, decision) =>
    call(actor, 'read_wallet', {}, (row) => {
      assert.equal(row.what, 'balances')
      assert.equal(row.asker, 'oply')
      assert.equal(row.user, actor)
      return decision
    })
  assert.equal(await read('alice', true), true)
  assert.deepEqual(
    (await tokens('alice')).map((t) => t.balance),
    ['100.0000', '1000.00'],
  )
  assert.equal((await token('bob', 2)).balance, null)
  assert.equal(await read('bob', false), false)
  assert.equal((await token('bob', 2)).balance, null)
  assert.equal((await token('alice', 2)).balance, '1000.00')
  console.log(
    'Exact registered names, contact safeguards, token metadata and independent read grants passed.',
  )
  const seats = await Promise.all([newSeat(), newSeat()])
  const terms = {
    network: lab.snapshot().chain,
    accounts,
    token: 2,
    ante: '250',
    keys: seats.map((s) => s.key),
    commitments: seats.map((s) => s.commitment),
    nonce: random(),
  }
  const session = await termsId(terms)
  for (const user of users)
    await call(user, 'join', terms, (row) => {
      assert.equal(row.what, 'payment')
      assert.equal(row.user, user)
      assert.equal(row.token, 2)
      assert.equal(row.amount, '2.50')
      assert.equal(row.units, '250')
      assert.equal(row.memo, 'Coinopoly ' + session)
      return true
    })
  assert.equal((await token('alice', 2)).balance, '997.50')
  const p = {
    session,
    sequence: 3,
    hash: random(),
    balances: [1200, 800],
    final: true,
  }
  const signatures = await Promise.all(seats.map((s) => signProof(s.sign, p)))
  const { final, ...checkpoint } = p
  await call('alice', 'submit', { ...checkpoint, closing: final, signatures })
  const data = JSON.parse((await call('alice', 'inspect', { session }))[2])
  assert.deepEqual(data.room.payouts, ['300', '200'])
  for (const user of users) await call(user, 'claim', { session })
  assert.equal((await token('alice', 2)).balance, '1000.50')
  assert.equal((await token('alice', 1)).balance, '100.0000')
  console.log(
    'Custom Wallet payment, settlement and withdrawal passed. Native test PSI unchanged.',
  )
} finally {
  lab.close()
}
