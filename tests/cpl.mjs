// Compiled Home plugin, Wallet and four identities on one disposable PsiDE VM.
import assert from 'node:assert/strict'
import { createSandbox, fixture } from '../tools/lab.mjs'
import { walletToken } from '../src/accounts.js'
import { newSeat, termsId, signProof, random } from '../src/receipts.js'
import { duel, group } from './cpl-vectors.mjs'
const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass the PsiDE SDK path and compiled release directory')
const clock = Date.now
Date.now = () => duel.now * 1000
const lab = await createSandbox(sdk, release)
const { call } = lab
const board = async (user = 'alice', after = '', first = 25) =>
  JSON.parse(await call(user, 'leaderboard', { after, first }))
const balance = async (user) => walletToken(await call(user, 'cpl')).balance
const own = (user) => ({
  trustee: user,
  beneficiary: user,
  kind: 0,
  tag: 0,
  name: '',
})
const inbox = (user) => ({ ...own(user), trustee: 'cryptopoly', kind: 16 })
const incoming =
  (user, units, memo, allow = true) =>
  (row) => {
    assert.equal(row.what, 'payment')
    assert.equal(row.user, user)
    assert.equal(row.token, 3)
    assert.equal(row.memo, memo)
    assert.equal(row.units, String(units))
    assert.deepEqual(row.from, inbox(user))
    assert.deepEqual(row.to, own(user))
    assert.equal(row.standing, null)
    return allow
  }
const accept = (user, allow = true) =>
  call(user, 'accept_cpl', {}, (row) => {
    assert.equal(row.what, 'accept')
    assert.equal(row.user, user)
    assert.equal(row.token, 3)
    assert.equal(row.amount, '')
    assert.equal(row.units, '')
    return allow
  })
const gift = (amount, allow = true) =>
  call('alice', 'send_cpl', { user: 'bob', amount }, (row) => {
    assert.equal(row.what, 'payment')
    assert.equal(row.amount, amount)
    assert.equal(row.token, 3)
    assert.deepEqual(row.from, own('alice'))
    assert.deepEqual(row.to, inbox('bob'))
    assert.equal(row.standing, null)
    return allow
  })
try {
  assert.equal(await call('alice', 'work_round', { window: 0 }), 'null')
  await assert.rejects(
    call('alice', 'prove', {
      session: duel.cert.session,
      index: 0,
      hash: duel.cert.rolls[0],
      window: duel.cert.windows[0],
      nonce: duel.cert.nonces[0],
    }),
    /disabled/i,
  )
  await assert.rejects(
    call('alice', 'award', {
      session: duel.cert.session,
      window: duel.cert.windows[0],
    }),
    /disabled/i,
  )
  const initial = await board()
  const people = ['alice', 'bob']
  assert.deepEqual(initial.rows, [])
  assert.equal(initial.me.units, '0')
  assert.deepEqual(await call('alice', 'cpl'), [])
  await assert.rejects(accept('alice', false), /declined/i)
  const asset = walletToken(await call('alice', 'cpl'))
  assert.equal(asset.label, 'cryptopoly.cpl')
  assert.equal(asset.precision, 2)
  assert.equal(asset.id, 3)
  assert.equal(asset.balance, null)
  assert.equal(asset.eligible, true)
  await accept('alice')
  assert.equal(await call('alice', 'accept_cpl'), '')
  assert.deepEqual(await board(), initial)
  assert.equal(await balance('alice'), null)
  for (const user of people)
    assert(await call(user, 'read_wallet', {}, () => true))
  assert.equal(await balance('alice'), '0.00')
  const inspect = async (session) =>
    JSON.parse((await call('alice', 'inspect', { session }))[2]).room
  const reward = (who, session, units, allow = true) =>
    call(
      who,
      'claim',
      { session },
      incoming(who, units, 'Cryptopoly ' + session, allow),
    )
  const free = async ({ users, args, cert, invalid }) => {
    const { session } = cert
    assert.equal(await termsId(args), session)
    await assert.rejects(call(users[0], 'join', args))
    await call(users[0], 'enroll', args)
    const lobby = await inspect(session)
    assert.equal(lobby.status, 'lobby')
    assert.equal(lobby.rounds, args.rounds)
    assert.equal(lobby.token, 0)
    assert.deepEqual(lobby.winners, [])
    await assert.rejects(call(users[0], 'attest', cert), /enroll/i)
    await assert.rejects(
      call(users[1], 'enroll', { ...args, rounds: args.rounds + 1 }),
      /scheduled/i,
    )
    for (const u of users.slice(1)) await call(u, 'enroll', args)
    assert.equal((await inspect(session)).status, 'active')
    await assert.rejects(call(users[0], 'respond', { session }), /completion/i)
    await assert.rejects(
      call(users[0], 'submit', {
        session,
        sequence: 1,
        hash: cert.hash,
        balances: cert.balances,
        closing: true,
        signatures: cert.signatures,
      }),
      /completion/i,
    )
    await assert.rejects(
      call(users[0], 'attest', { ...cert, rolls: cert.rolls.slice(1) }),
      /incomplete/i,
    )
    await assert.rejects(
      call(users[0], 'attest', {
        ...cert,
        windows: cert.windows.map((w) => w + 1),
      }),
      /outside/i,
    )
    await assert.rejects(
      call(users[0], 'attest', {
        ...cert,
        signatures: cert.signatures.slice().reverse(),
      }),
    )
    await assert.rejects(
      call(users[0], 'attest', {
        ...cert,
        nonces: [invalid.losing, ...cert.nonces.slice(1)],
        signatures: invalid.signatures,
      }),
      /PowerPlay work/i,
    )
    await assert.rejects(call(users[0], 'claim', { session }), /ready/i)
    const rank = await board()
    const [txid] = await Promise.all(
      users.slice(0, 2).map((u) => call(u, 'attest', cert)),
    )
    assert(txid)
    const settled = await inspect(session)
    assert.equal(settled.status, 'settled')
    assert.equal(settled.hash, cert.hash)
    assert.equal(settled.sequence, args.rounds * users.length)
    assert.deepEqual(
      settled.winners,
      args.accounts.filter(
        (x, i) => cert.balances[i] === Math.max(...cert.balances),
      ),
    )
    assert.deepEqual(await board(), rank)
    return settled
  }
  const duelResult = await free(duel)
  assert.deepEqual(duelResult.payouts, ['120000', '80000'])
  await assert.rejects(
    reward('alice', duelResult.session, 120000, false),
    /declined/i,
  )
  assert.deepEqual(await board(), initial)
  await reward('alice', duelResult.session, 120000)
  await assert.rejects(
    reward('alice', duelResult.session, 120000),
    /nothing to claim/i,
  )
  assert.equal((await board()).me.balance, '1200.00')
  assert.equal(await balance('alice'), '1200.00')
  console.log(
    'Native CPL enrollment, signed proof-of-work threshold, schedule coverage, winner, duplicate delivery and one-time mint passed.',
  )
  await assert.rejects(
    call('alice', 'send_cpl', { user: 'ex', amount: '1' }),
    /@ex/,
  )
  for (const amount of ['0.00', '1.234', '-5'])
    await assert.rejects(gift(amount))
  await assert.rejects(gift('232.50', false), /declined/i)
  assert.equal(await call('bob', 'cpl_inbox'), '0.00')
  await gift('232.50')
  assert.equal(await balance('alice'), '967.50')
  assert.equal((await board('bob')).me.balance, '232.50')
  assert.equal(await call('bob', 'cpl_inbox'), '232.50')
  await accept('bob')
  const before = await board()
  await call(
    'bob',
    'collect_cpl',
    {},
    incoming('bob', 23250, 'Collect incoming CPL'),
  )
  assert.equal(await balance('bob'), '232.50')
  assert.deepEqual(await board(), before)
  await assert.rejects(call('bob', 'collect_cpl'), /empty/i)
  await reward('bob', duelResult.session, 80000)
  const top = await board('alice', '', 1)
  assert.equal(top.rows.length, 1)
  assert.equal(top.rows[0].user, 'bob')
  assert.equal(top.me.user, 'alice')
  assert.equal(top.rows[0].balance, '1032.50')
  assert(top.next)
  const rest = await board('alice', top.next, 1)
  assert.equal(rest.next, '')
  assert.deepEqual(rest.rows, [top.me])
  assert.equal(await balance('bob'), '1032.50')
  console.log(
    'CPL consent, issuance, game asset identity, beneficiary transfer, Wallet receipt, top balance and pagination passed.',
  )

  const seats = await Promise.all([newSeat(), newSeat()])
  const accounts = await Promise.all(
    people.map(async (u) => (await call(u, 'inspect', { session: '' }))[1]),
  )
  const terms = {
    network: fixture,
    accounts,
    token: asset.id,
    ante: '1000',
    keys: seats.map((s) => s.key),
    commitments: seats.map((s) => s.commitment),
    nonce: random(),
  }
  const session = await termsId(terms)
  for (const u of people)
    await call(u, 'join', terms, (row) => {
      assert.equal(row.amount, '10.00')
      assert.equal(row.token, asset.id)
      assert.deepEqual(row.to, own('cryptopoly'))
      return true
    })
  assert.equal((await board('bob')).me.balance, '1022.50')
  assert.equal((await board('alice')).me.balance, '957.50')
  assert.equal((await board()).rows.length, 2)
  const cert = {
    session,
    sequence: 1,
    hash: random(),
    balances: [1200, 800],
    final: true,
  }
  const signatures = await Promise.all(
    seats.map((s) => signProof(s.sign, cert)),
  )
  const { final, ...restOfCert } = cert
  await call('alice', 'submit', { ...restOfCert, closing: final, signatures })
  // Preserve a separate, uncollected gift while withdrawing only the game payout.
  await gift('1.25')
  const get = (who, units, allow = true) =>
    call(
      who,
      'claim',
      { session },
      incoming(who, units, 'Cryptopoly ' + session, allow),
    )
  await assert.rejects(get('bob', 800, false), /declined/i)
  assert.equal(
    JSON.parse((await call('bob', 'inspect', { session }))[2]).room.claimed,
    0,
  )
  await get('bob', 800)
  await get('alice', 1200)
  await assert.rejects(get('bob', 800), /nothing to claim/i)
  assert.equal(await balance('alice'), '968.25')
  assert.equal(await balance('bob'), '1030.50')
  assert.equal(await call('bob', 'cpl_inbox'), '1.25')
  assert.equal((await board('bob')).me.balance, '1031.75')
  assert.equal(
    (await board()).rows.reduce((sum, r) => sum + BigInt(r.units), 0n),
    200000n,
  )
  for (const user of people) {
    assert.equal(
      walletToken(await call(user, 'token', { id: 1 })).balance,
      '100.0000',
    )
    assert.equal(
      walletToken(await call(user, 'token', { id: 2 })).balance,
      '1000.00',
    )
  }
  console.log(
    'CPL game escrow, decline rollback and signed payouts preserved all funds, separate inbox and other currencies.',
  )
  const multiplayer = await free(group)
  assert.deepEqual(multiplayer.payouts, ['150000', '62500', '150000', '37500'])
  for (const [i, user] of group.users.entries()) {
    await accept(user)
    await reward(user, multiplayer.session, multiplayer.payouts[i])
  }
  const ranking = await board()
  assert.equal(ranking.rows.length, 4)
  assert.equal(
    ranking.rows.reduce((sum, r) => sum + BigInt(r.units), 0n),
    600000n,
  )
  console.log(
    'Four users, twelve shares over two batches, tied winners, concurrent delivery and second game claims passed.',
  )
} finally {
  Date.now = clock
  lab.close()
}
