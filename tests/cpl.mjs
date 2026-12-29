// Compiled Home plugin, Wallet and four identities on one disposable PsiDE VM.
import assert from 'node:assert/strict'
import { createSandbox, fixture } from '../tools/lab.mjs'
import { walletToken } from '../src/accounts.js'
import { newSeat, termsId, signProof, random, sha, RANKED_BITS } from '../src/receipts.js'
import { basic, quick, few, tied, empty, full } from './oply-full.mjs'
import { duel, group, rollerOnly, weakPeer } from './cpl-vectors.mjs'
const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass the PsiDE SDK path and compiled release directory')
const clock = Date.now
let now=duel.now
Date.now = () => now * 1000
const lab = await createSandbox(sdk, release)
const { call } = lab
const oplyTokenId = lab.hasTestToken ? 3 : 2
const board = async (user = 'alice', after = '', first = 25) =>
  JSON.parse(await call(user, 'leaderboard', { after, first }))
const score = (user, units, games) => ({
  account: group.args.accounts[group.users.indexOf(user)],
  user,
  units: String(units),
  net: (units / 100).toFixed(2),
  games,
})
const balance = async user => {
  // Single-channel simulators retire wallet grants on every user switch.
  if (!lab.hasTestToken) assert(await call(user,'read_wallet',{},()=>true))
  return walletToken(await call(user, 'oply')).balance
}
const own = (user) => ({
  trustee: user,
  beneficiary: user,
  kind: 0,
  tag: 0,
  name: '',
})
const inbox = (user) => ({ ...own(user), trustee: 'oply', kind: 16 })
const incoming =
  (user, units, memo, allow = true) =>
  (row) => {
    assert.equal(row.what, 'payment')
    assert.equal(row.user, user)
    assert.equal(row.token, oplyTokenId)
    assert.equal(row.memo, memo)
    assert.equal(row.units, String(units))
    assert.deepEqual(row.from, inbox(user))
    assert.deepEqual(row.to, own(user))
    assert.equal(row.standing, null)
    return allow
  }
const accept = (user, allow = true) =>
  call(user, 'accept_oply', {}, (row) => {
    assert.equal(row.what, 'accept')
    assert.equal(row.user, user)
    assert.equal(row.token, oplyTokenId)
    assert.equal(row.amount, '')
    assert.equal(row.units, '')
    return allow
  })
const gift = (amount, allow = true) =>
  call('alice', 'send_oply', { user: 'bob', amount }, (row) => {
    assert.equal(row.what, 'payment')
    assert.equal(row.amount, amount)
    assert.equal(row.token, oplyTokenId)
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
  assert.deepEqual(initial, { rows: [], next: '', me: score('alice', 0, 0) })
  assert.deepEqual(await call('alice', 'oply'), [])
  // An authenticated seat has no grant or acceptance, even for the winner.
  const faucet = () => call('alice', 'faucet_oply', {}, () => assert.fail('Unexpected grant'))
  await assert.rejects(faucet(), /disabled/i)
  for (const user of people) assert.equal(await call(user,'oply_inbox'),'0.00')
  const inspect = async (session) =>
    JSON.parse((await call('alice', 'inspect', { session }))[2]).room
  const free = async (fixture) => {
    const { users, args, cert, invalid } = fixture
    const { session } = cert
    const n = users.length
    const rolls = n * args.rounds
    assert.equal(RANKED_BITS, 13)
    assert.equal(cert.rolls.length, rolls)
    assert.equal(new Set(cert.rolls).size, rolls)
    assert.equal(cert.windows.length, rolls * n)
    assert.equal(cert.nonces.length, rolls * n)
    // Each row has the same roll index and hash. The proof's owner changes
    // at every column, including the seats that did not roll the dice.
    for (const [slot, nonce] of cert.nonces.entries()) {
      const roll = Math.floor(slot / n)
      const account = args.accounts[slot % n]
      const tag = await sha(['cryptopoly/power/v1', session, cert.rolls[roll], roll, account].join('|'))
      assert.equal(BigInt(nonce) >> 56n, BigInt(roll))
      assert.equal((BigInt(nonce) >> 24n) & 0xffffffffn, BigInt('0x' + tag.slice(0, 8)))
    }
    const before = await board()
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
    await assert.rejects(call(users[0], 'attest', rollerOnly(fixture)), /incomplete/i)
    for (const field of ['windows', 'nonces'])
      await assert.rejects(
        call(users[0], 'attest', { ...cert, [field]: cert[field].slice(0, -1) }),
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
    assert.notEqual(invalid.weakSlot % n, Math.floor(invalid.weakSlot / n) % n)
    await assert.rejects(call(users[0], 'attest', weakPeer(fixture)), /PowerPlay work/i)
    await assert.rejects(call(users[0], 'claim', { session }), /ready/i)
    assert.deepEqual(await board(), before)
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
    const scored = await board()
    // An exact replay after settlement is harmless, even before anyone claims.
    await call(users.at(-1), 'attest', cert)
    assert.deepEqual(await board(), scored)
    return settled
  }
  for(const test of [duel,group]) {
    const unpaid=await free(test)
    assert.equal(unpaid.claimed,0)
    assert.deepEqual(unpaid.payouts,test.users.map(()=>'0'))
    assert.deepEqual(await board(),initial)
  }
  for(const match of [quick,few,empty,full,tied,basic]) {
    const {users,args,cert}=match
    for(const u of users) await call(u,'enroll',args,()=>assert.fail('Unexpected wallet approval'))
    const room=await inspect(cert.session)
    assert.equal(room.power,match===full)
    assert.equal(room.rounds,args.rounds&127)
    assert.deepEqual(room.payouts,users.map(()=>'0'))
    await assert.rejects(call(users[0],'attest',{...cert,rolls:cert.rolls.slice(1)}))
    await assert.rejects(call(users[1],'attest',{...cert,signatures:cert.signatures.slice().reverse()}))
  }
  const complete=async ({cert})=>{
    await call('bob','attest',cert)
    const room=await inspect(cert.session)
    assert.equal(room.status,'settled')
    await call('alice','attest',cert)
    return room
  }
  now+=599
  assert.deepEqual((await complete(quick)).payouts,['0','0'])
  now++
  for(const match of [quick,few,empty]) {
    assert.deepEqual((await complete(match)).payouts,['0','0'])
    assert.equal(await call('alice','oply_inbox'),'0.00')
    assert.deepEqual(await board(),initial)
  }
  const duelResult=await complete(full)
  assert.equal(duelResult.claimed,3)
  assert.deepEqual(duelResult.payouts,['120000','80000'])
  const duelBoard = {
    rows: [score('alice', 20000, 1), score('bob', -20000, 1)],
    me: score('alice', 20000, 1),
    next: '',
  }
  assert.deepEqual(await board(), duelBoard)
  assert.deepEqual((await board('bob')).me, duelBoard.rows[1])
  const asset = walletToken(await call('alice', 'oply'))
  assert.equal(asset.label, 'oply')
  assert.equal(asset.issuer, 'oply')
  assert.equal(asset.symbol, 'OPLY')
  assert.equal(asset.precision, 2)
  assert.equal(asset.id, oplyTokenId)
  assert.equal(asset.balance, null)
  assert.equal(asset.eligible, true)
  const pending = () => call('alice', 'oply_inbox')
  assert.equal(await pending(), '1200.00')
  assert.equal(await call('bob', 'oply_inbox'), '800.00')
  for(const who of people) await assert.rejects(call(who,'claim',{session:duelResult.session}),/nothing to claim/i)
  await assert.rejects(accept('alice',false), /declin/i)
  assert.equal(await pending(), '1200.00')
  await accept('alice')
  await assert.rejects(faucet(),/disabled/i)
  for (const user of people) assert(await call(user, 'read_wallet', {}, () => true))
  assert.equal(await balance('alice'), '0.00')
  const withdraw = allow => call('alice','collect_oply',{},incoming('alice',120000,'Collect incoming OPLY',allow))
  await assert.rejects(withdraw(false),/declin/i)
  assert.equal(await pending(), '1200.00')
  await withdraw(true)
  assert.equal(await pending(), '0.00')
  assert.equal(await balance('alice'), '1200.00')
  await assert.rejects(withdraw(true), /empty/i)
  assert.deepEqual(await board(), duelBoard)
  console.log('Wallet-free table, complete proofs, proportional inbox delivery, replay, consent and decline rollback passed.')
  await assert.rejects(
    call('alice', 'send_oply', { user: 'ex', amount: '1' }),
    /@ex/,
  )
  for (const amount of ['0.00', '1.234', '-5'])
    await assert.rejects(gift(amount))
  await assert.rejects(gift('232.50', false), /declined/i)
  assert.equal(await call('bob', 'oply_inbox'), '800.00')
  await gift('232.50')
  assert.equal(await balance('alice'), '967.50')
  assert.deepEqual(await board(), duelBoard)
  assert.equal(await call('bob', 'oply_inbox'), '1032.50')
  await accept('bob')
  const before = await board()
  await call(
    'bob',
    'collect_oply',
    {},
    incoming('bob', 103250, 'Collect incoming OPLY'),
  )
  assert.equal(await balance('bob'), '1032.50')
  assert.deepEqual(await board(), before)
  await assert.rejects(call('bob', 'collect_oply'), /empty/i)
  const top = await board('bob', '', 1)
  assert.equal(top.rows.length, 1)
  assert.deepEqual(top.rows[0], duelBoard.rows[0])
  assert.deepEqual(top.me, duelBoard.rows[1])
  assert(top.next)
  const rest = await board('alice', top.next, 1)
  assert.equal(rest.next, '')
  assert.deepEqual(rest.rows, [top.me])
  assert.equal(await balance('bob'), '1032.50')
  console.log(
    'Pending winnings, gifts, transfers, Wallet receipt and signed net ranking passed.',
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
      assert.deepEqual(row.to, own('oply'))
      return true
    })
  assert.equal(await balance('bob'), '1022.50')
  assert.equal(await balance('alice'), '957.50')
  assert.deepEqual(await board(), duelBoard)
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
  assert.deepEqual(await board(), duelBoard)
  // Preserve a separate, uncollected gift while withdrawing only the game payout.
  await gift('1.25')
  const get = (who, units, allow = true) =>
    call(
      who,
      'claim',
      { session },
      incoming(who, units, 'Coinopoly ' + session, allow),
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
  assert.equal(await call('bob', 'oply_inbox'), '1.25')
  assert.deepEqual(await board(), duelBoard)
  assert.equal(await call('alice', 'oply_inbox'), '0.00')
  assert.deepEqual(await board(), duelBoard)
  for (const user of people) {
    if (!lab.hasTestToken) assert(await call(user,'read_wallet',{},()=>true))
    assert.equal(
      walletToken(await call(user, 'token', { id: 1 })).balance,
      '100.0000',
    )
    if (lab.hasTestToken) assert.equal(
      walletToken(await call(user, 'token', { id: 2 })).balance,
      '1000.00',
    )
  }
  console.log(
    'OPLY game escrow, decline rollback and signed payouts preserved all funds, separate inbox and other currencies.',
  )
  // Equal leaders receive their respective proportional allocations.
  const multiplayer=await complete(tied)
  assert.deepEqual(multiplayer.payouts,['150000','62500','150000','37500'])
  assert.equal(multiplayer.claimed,15)
  for (const [i, user] of tied.users.entries()) {
    assert.equal(await call(user,'oply_inbox'), ['1500.00','626.25','1500.00','375.00'][i])
    await assert.rejects(call(user,'claim',{session:multiplayer.session}),/nothing to claim/i)
  }
  assert.deepEqual((await complete(basic)).payouts,['120000','80000'])
  assert.deepEqual(await board(),duelBoard)
  console.log('599s and 9 rounds rejected, 600s with 10 rounds accepted, no-work payouts, equal leaders and score isolation passed.')
} finally {
  Date.now = clock
  lab.close()
}
