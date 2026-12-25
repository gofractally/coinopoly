// node tests/escrow.mjs PSIDE_SDK_PATH BUILT_RELEASE_PATH
import assert from 'node:assert/strict'
import { createSandbox, fixture } from '../tools/lab.mjs'
import {
  newSeat,
  termsId,
  signProof,
  random,
  calculatePayouts,
} from '../src/receipts.js'

const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass the PsiDE SDK path and compiled release directory')
const clock = Date.now
let plus = 0
const start = Math.floor(clock() / 1000) * 1000
Date.now = () => start + plus * 1000
const lab = await createSandbox(sdk, release)
const call = lab.call
const inspect = async (user, session = '') => {
  const [name, id, json] = await call(user, 'inspect', { session })
  assert.equal(name, user)
  const info = JSON.parse(json)
  assert.equal(info.sandbox, true)
  assert.equal(info.network, fixture)
  return { ...info, id }
}
const accounts = [],
  seats = []
for (const user of ['alice', 'bob']) {
  accounts.push((await inspect(user)).id)
  seats.push(await newSeat())
}
const terms = {
  network: fixture,
  accounts,
  token: 1,
  ante: '10000',
  keys: seats.map((s) => s.key),
  commitments: seats.map((s) => s.commitment),
  nonce: random(),
}
let session = await termsId(terms)
const room = async () => (await inspect('alice', session)).room
const balance = () => lab.snapshot().balances
const join = (actor, accept = true) =>
  call(actor, 'join', terms, (row) => {
    assert.equal(row.user, actor)
    assert.equal(row.amount, '1.0000')
    assert.equal(row.units, '10000')
    assert.equal(row.token, 1)
    assert.equal(row.to.beneficiary, 'cryptopoly')
    assert.equal(row.memo, 'Cryptopoly ' + session)
    return accept
  })
const cert = async (sequence, balances, final = false) => {
  const p = { session, sequence, hash: random(), balances, final }
  const signatures = await Promise.all(seats.map((s) => signProof(s.sign, p)))
  return {
    session,
    sequence,
    hash: p.hash,
    balances,
    closing: final,
    signatures,
  }
}
try {
  assert.equal(await room(), null)
  assert.equal(balance().alice, 1000000)
  await assert.rejects(join('alice', false), /declin|refus|cancel/i)
  assert.equal(balance().alice, 1000000)
  await join('alice')
  console.log('Ante accepted', lab.receipts.at(-1).methods)
  assert.equal(balance().alice, 990000)
  assert.equal((await room()).status, 'lobby')
  await assert.rejects(join('alice'), /already funded/i)
  assert.equal(balance().alice, 990000)
  await join('bob')
  assert.equal((await room()).status, 'active')
  assert.equal(balance().bob, 990000)
  const proof = await cert(2, [900, 700], true)
  await assert.rejects(
    call('alice', 'submit', { ...proof, balances: [901, 700] }),
    /signature/i,
  )
  await assert.rejects(
    call('bob', 'submit', { ...proof, closing: false }),
    /signature/i,
  )
  await assert.rejects(call('carol', 'submit', proof), /participant/i)
  assert.equal((await room()).status, 'active')
  await call('bob', 'submit', proof)
  const settled = await room()
  assert.equal(settled.status, 'settled')
  assert.deepEqual(settled.payouts, ['11250', '8750'])
  await call('alice', 'claim', { session })
  await assert.rejects(call('alice', 'claim', { session }), /nothing/i)
  await call('bob', 'claim', { session })
  assert.equal(balance().alice, 1001250)
  assert.equal(balance().bob, 998750)
  console.log(
    'Mutual close, edited signature rejection, atomic rollback and independent withdrawals passed.',
  )
  async function startRoom() {
    terms.nonce = random()
    session = await termsId(terms)
    await join('alice')
    await join('bob')
    assert.equal((await room()).status, 'active')
  }
  await startRoom()
  await assert.rejects(
    call('alice', 'submit', { ...proof, session }),
    /signature/i,
  )
  await assert.rejects(
    call('bob', 'submit', await cert(0, [750, 900])),
    /initial/i,
  )
  await assert.rejects(
    call('alice', 'submit', { ...proof, session, signatures: [] }),
    /incomplete/i,
  )
  await call('alice', 'submit', await cert(1, [1, 63], true))
  assert.deepEqual((await room()).payouts, ['313', '19687'])
  await call('alice', 'claim', { session })
  await call('bob', 'claim', { session })
  console.log(
    'Session binding, genesis validation, missing signatures and deterministic rounding ties passed.',
  )

  await startRoom()
  const original = await cert(3, [450, 1350])
  await call('alice', 'submit', original)
  const first = await room()
  assert.equal(first.status, 'disputed')
  assert.equal(first.deadline, Date.now() / 1000 + 300)
  assert.equal(first.responded, 1)
  await assert.rejects(call('alice', 'submit', original), /stale/i)
  await assert.rejects(
    call('bob', 'submit', await cert(2, [0, 1350])),
    /stale/i,
  )
  await assert.rejects(
    call('bob', 'submit', await cert(4, [2000, 1])),
    /exceed/i,
  )
  assert.equal((await room()).deadline, first.deadline)
  plus += 299
  const newer = await cert(5, [999, 666])
  await call('bob', 'submit', newer)
  const improved = await room()
  assert.equal(improved.sequence, 5)
  assert.equal(improved.responded, 3)
  assert.equal(improved.deadline, first.deadline + 299)
  plus += 299
  await assert.rejects(call('alice', 'finalize', { session }), /not due/i)
  plus += 1
  await assert.rejects(
    call('alice', 'submit', await cert(6, [0, 0], true)),
    /closed/i,
  )
  await call('other', 'finalize', { session })
  assert.deepEqual(
    (await room()).payouts,
    calculatePayouts(terms.ante, newer.balances),
  )
  await call('alice', 'claim', { session })
  await call('bob', 'claim', { session })
  assert.equal(balance().alice + balance().bob, 2000000)
  console.log(
    'Only strictly newer signed evidence extends the 300-second challenge. Late submissions fail.',
  )

  await startRoom()
  await call('bob', 'respond', { session })
  const initial = await room()
  assert.equal(initial.responded, 2)
  await assert.rejects(
    call('bob', 'respond', { session }),
    /already responded/i,
  )
  await assert.rejects(call('carol', 'respond', { session }), /participant/i)
  plus += 300
  await assert.rejects(call('alice', 'respond', { session }), /closed/i)
  await call('alice', 'finalize', { session })
  assert.deepEqual((await room()).payouts, ['0', '20000'])
  await assert.rejects(call('alice', 'claim', { session }), /nothing/i)
  await call('bob', 'claim', { session })
  assert.equal(balance().alice + balance().bob, 2000000)
  console.log(
    'Dispute before the first signed turn, non-response forfeiture and third-party rejection passed.',
  )

  const before = balance()
  terms.nonce = random()
  session = await termsId(terms)
  await join('alice')
  plus += 299
  await assert.rejects(call('alice', 'cancel', { session }), /not due/i)
  plus += 1
  await assert.rejects(join('bob'), /expired/i)
  await call('alice', 'cancel', { session })
  assert.deepEqual((await room()).payouts, ['10000', '0'])
  await call('alice', 'claim', { session })
  assert.deepEqual(balance(), before)
  console.log(
    'Unfilled lobby refunds after five minutes and expired join rollback passed.',
  )

  const third = await newSeat()
  seats.push(third)
  terms.accounts.push((await inspect('carol')).id)
  terms.keys.push(third.key)
  terms.commitments.push(third.commitment)
  terms.nonce = random()
  session = await termsId(terms)
  for (const actor of ['bob', 'carol', 'alice']) await join(actor)
  const p3 = await cert(11, [1, 1, 5])
  await call('bob', 'submit', p3)
  const deadline = (await room()).deadline
  plus += 110
  await call('alice', 'respond', { session })
  await call('carol', 'respond', { session })
  assert.equal((await room()).deadline, deadline)
  plus += 190
  await call('carol', 'finalize', { session })
  assert.deepEqual((await room()).payouts, ['4286', '4286', '21428'])
  for (const actor of ['carol', 'bob', 'alice'])
    await call(actor, 'claim', { session })
  assert.equal(balance().alice + balance().bob + balance().carol, 3000000)
  console.log(
    'Three seats, equal evidence response without timer reset, largest-remainder payout and total conservation passed.',
  )
  const fourth = await newSeat()
  seats.push(fourth)
  terms.accounts.push((await inspect('door')).id)
  terms.keys.push(fourth.key)
  terms.commitments.push(fourth.commitment)
  terms.nonce = random()
  session = await termsId(terms)
  for (const actor of ['door', 'bob', 'carol', 'alice']) await join(actor)
  const p4 = await cert(13, [1800, 0, 0, 300])
  await call('bob', 'submit', p4)
  await call('carol', 'respond', { session })
  plus += 300
  await call('door', 'finalize', { session })
  assert.deepEqual((await room()).payouts, ['0', '20000', '20000', '0'])
  await call('bob', 'claim', { session })
  await call('carol', 'claim', { session })
  const end = balance()
  assert.equal(end.alice + end.bob + end.carol + end.door, 4000000)
  console.log(
    'Four-seat certificate and equal shares when every eligible seat has zero cash passed.',
  )
} finally {
  lab.close()
  Date.now = clock
}
