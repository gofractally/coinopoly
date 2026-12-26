import test from 'node:test'
import assert from 'node:assert/strict'
import { miningView, ownWeight } from '../src/mining.js'

const room = {
  token: 0,
  accounts: ['101', '102', '103'],
  shares: [
    { index: 0, window: 10, weight: '12033' },
    { index: 1, window: 10, weight: '30113' },
    { index: 2, window: 10, weight: '0' },
    { index: 3, window: 10, weight: '0' },
    { index: 4, window: 11, weight: '12000' },
  ],
}
test('credit belongs to the submitting player, per window, even in an unfinished game', () => {
  assert.deepEqual(ownWeight(room, 0), [{ window: 10, rolls: 2, hits: 1, weight: 12033n }])
  const expected = [
    { window: 11, rolls: 1, hits: 1, weight: 12000n },
    { window: 10, rolls: 1, hits: 1, weight: 30113n },
  ]
  assert.deepEqual(ownWeight(room, 1), expected)
  assert.deepEqual(ownWeight({ ...room, status: 'settled', winners: ['103'] }, 1), expected)
  assert.deepEqual(ownWeight(room, 2), [{ window: 10, rolls: 1, hits: 0, weight: 0n }])
  assert.equal(ownWeight({ ...room, shares: [...room.shares, room.shares[0]] }, 0), null)
  assert.equal(ownWeight({ ...room, token: 1 }, 0), null)
})
test('proof details label weight separately from payments and suppress it on the fixture', () => {
  const s = { earn: true, room, me: 0, work: { mine: 2, verified: 5, submitted: 2, total: 6 } }
  const helpers = { row: (key, val) => key + ' ' + val, num: String }
  assert.match(miningView(s, false, helpers), /1 \/ 2 qualified · 12,033 weight/)
  assert.doesNotMatch(miningView(s, false, helpers), /30,113|12,033 PSI/)
  assert.doesNotMatch(miningView(s, true, helpers), /qualified/)
  assert.match(miningView(s, true, helpers), /Test network · no PSI/)
  assert.match(miningView({ earn: false }, false, helpers), /Off for this table/)
})

test('the final four proof slots belong to four distinct accounts', () => {
  const accounts = ['101', '102', '103', '104']
  const shares = accounts.map((weight, seat) => ({ index: 508 + seat, window: 77, weight }))
  const full = { token: 0, accounts, shares }
  for (const [seat, value] of accounts.entries()) {
    assert.deepEqual(ownWeight(full, seat), [{ window: 77, rolls: 1, hits: 1, weight: BigInt(value) }])
  }
  assert.equal(ownWeight({ ...full, shares: [{ ...shares[0], index: 512 }] }, 0), null)
})
