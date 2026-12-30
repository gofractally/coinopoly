// Direct service integration on an independent disposable fixture. This test
// creates a second asset in the VM and calls Tokens and escrow actions directly.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { fixture, readServices, sdkImport } from '../tools/lab.mjs'
import { newSeat, signProof, random, termsId } from '../src/receipts.js'
import { duel, rollerOnly, weakPeer } from './cpl-vectors.mjs'
import { basic } from './oply-full.mjs'
const [sdk, release] = process.argv.slice(2)
const png = await readFile(join(release, 'source/assets/oply.png'))
assert(png.length > 0 && png.length <= 32768)
const cid = Buffer.concat([
  Buffer.from('01551220', 'hex'),
  createHash('sha256').update(png).digest(),
])
const issuer = await readFile(
  join(release, 'source/services/oply.rs'),
  'utf8',
)
const bytes = issuer.match(/let handle:\s*PackageHandle\s*=\s*\[([\d,\s]+)\]/)
assert(
  bytes && Buffer.from(bytes[1].match(/\d+/g).map(Number)).equals(cid),
  'Icon must match the reviewed CID',
)
const { createRuntime } = await sdkImport(sdk, 'chain-runtime.mjs')
const run = await createRuntime()
const services = await readServices(release)
const modules = [services.oply, services['oply+1']]
run.stageServices(modules, 'oply')
let now = duel.now
const send = (body) => run('chain_live', JSON.stringify({ now, ...body }))
const boot = send({
  op: 'boot',
  app: 'oply',
  services: modules.map((m) => createHash('sha256').update(m).digest('hex')),
})
assert.equal(boot.chainId, fixture)
const token = (method, args) => ({ service: 'tokens', method, args })
const tx = (user, ...actions) => {
  const result = send({ op: 'submit', user, actions })
  if (!result.ok) throw Error(result.error)
  return result.returns
}
const name = (n) => ({ trustee: n, beneficiary: n, kind: 0, tag: '0' })
const transfer = (from, to, amount, memo = '') =>
  token('transfer', {
    token_id: 2,
    from: name(from),
    to: name(to),
    amount: { value: amount },
    memo,
    data: '',
    flags: 0,
    terms: 0,
  })

const create = (settings) =>
  token('createWith', {
    precision: 2,
    max_issued: { value: 100000 },
    settings,
    may_proxy: 0,
  })
assert.deepEqual(tx('alice', create(7), create(0)), ['02000000', '03000000'])
tx('alice', token('mint', { token_id: 2, amount: { value: 2000 }, memo: '' }))
for (const who of ['alice', 'bob'])
  tx(
    who,
    token('accept', { token_id: 2 }),
    token('setState', { token_id: 2, state: 1 }),
  )
tx('alice', transfer('alice', 'bob', 1000))
const balance = (who, token_id = 2) => {
  const [hex] = tx(who, token('getBalance', { token_id, account: who }))
  assert.equal(hex.slice(0, 2), '08')
  return Number(Buffer.from(hex, 'hex').readBigUInt64LE(1))
}
assert.equal(balance('alice'), 1000)
assert.equal(balance('bob'), 1000)

// Encode only the PSSZ tuples used in this test. These action shapes match
// the vectors emitted to interfaces/oply/vectors/pssz.json.
const u32 = (x) => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(x)
  return b
}
const u64 = (x) => {
  const b = Buffer.alloc(8)
  b.writeBigUInt64LE(BigInt(x))
  return b
}
const fix = (x) => ({ staticData: x })
const pack = (tuple, fields) => {
  const width = fields.reduce((sum, x) => sum + (x.staticData?.length || 4), 0)
  let at = width
  const tail = []
  const head = fields.map((x) => {
    if (x.staticData) return x.staticData
    const data = typeof x === 'string' ? Buffer.from(x) : x
    tail.push(data)
    const offset = u32(at)
    at += data.length
    return offset
  })
  return Buffer.concat([...(tuple ? [u32(width)] : []), ...head, ...tail])
}
const strings = (xs) => pack(false, xs)
const action = (method, bytes) => ({
  service: 'oply',
  method,
  bytes: bytes.toString('hex'),
})
const prepare = (t) =>
  action('prepare', Buffer.concat([Buffer.from([4]), u32(t)]))
const seats = await Promise.all([newSeat(), newSeat()])
const users = ['alice', 'bob']
const terms = {
  network: fixture,
  accounts: users.map((u) => boot.accounts[u]),
  token: 2,
  ante: '100',
  keys: seats.map((s) => s.key),
  commitments: seats.map((s) => s.commitment),
  nonce: random(),
}
const id = await termsId(terms)
const joinRoom = action(
  'join',
  pack(true, [
    terms.network,
    strings(terms.accounts),
    fix(u32(2)),
    fix(u64(terms.ante)),
    strings(terms.keys),
    strings(terms.commitments),
    terms.nonce,
  ]),
)
const pay = (who, amount = 100, memo = 'Coinopoly ' + id) =>
  transfer(who, 'oply', amount, memo)

assert.throws(() => tx('alice', prepare(3)), /irrevocable/)
assert.throws(() => tx('alice', prepare(2), joinRoom), /exact ante/)
assert.throws(
  () => tx('alice', prepare(2), pay('alice', 99), joinRoom),
  /exact ante/,
)
assert.throws(
  () => tx('alice', prepare(2), pay('alice', 100, 'Other session'), joinRoom),
  /exact ante/,
)
assert.throws(
  () => tx('alice', prepare(2), pay('alice'), prepare(2), joinRoom),
  /exact ante/,
)
assert.equal(balance('alice'), 1000)
for (const who of users) {
  tx(who, prepare(2), pay(who), joinRoom)
  assert.equal(balance(who), 900)
}
const p = {
  session: id,
  sequence: 3,
  hash: random(),
  balances: [1200, 400],
  final: true,
}
const sigs = await Promise.all(seats.map((s) => signProof(s.sign, p)))
const settle = action(
  'submit',
  pack(true, [
    id,
    fix(u32(3)),
    p.hash,
    Buffer.concat(p.balances.map(u32)),
    fix(Buffer.from([1])),
    strings(sigs),
  ]),
)
tx('alice', settle)

for (const who of users) tx(who, action('claim', pack(true, [id])))
assert.equal(balance('alice'), 1050)
assert.equal(balance('bob'), 950)
console.log(
  'Non-PSI token, unsupported token rejection, missing/wrong payment rollback, closing proof and both withdrawals passed.',
)

// Bypass the app client completely. Read the indexed leaderboard through
// the compiled query service, including after raw Tokens actions and aborts.
const { createPql } = await sdkImport(sdk, 'sdk/live-host.mjs')
const query = (service, path, body = []) => {
  const reply = send({
    op: 'query',
    user: 'alice',
    service,
    path,
    body: Buffer.from(body).toString('hex'),
  })
  assert.equal(reply.status, 200, reply.error)
  return {
    body: Uint8Array.from(Buffer.from(reply.body, 'hex')),
    block: reply.block,
  }
}
const pql = createPql({
  schema: async (app) => query(app, '/pql-schema').body,
  post: async (app, type, body) =>
    query(app, type === 'application/x-pql' ? '/pql' : '/graphql', body),
})
const readField = async (key, selection) => {
  const result = await pql.post(
    'oply',
    'application/graphql',
    new TextEncoder().encode('{ ' + selection + ' }'),
    false,
  )
  const data = JSON.parse(new TextDecoder().decode(result.body))
  assert(!data.errors?.length, JSON.stringify(data))
  return data.data[key]
}
const ranked = async () =>
  (await readField('leaderboard', 'leaderboard(account:"",after:"",first:100) { rows { account } }')).rows
const inspect = async (cert) =>
  (await readField('inspect', 'inspect(session:"' + cert.session + '") { room { status power eligible claimed payouts rounds started } }')).room
const vector = JSON.parse(
  await readFile(join(release, 'interfaces/oply/vectors/pssz.json')),
).actions
const call = (method) =>
  action(method, Buffer.from(vector[method].params.validHex, 'hex'))
const openOply = call('openOply')
const faucetOply = call('faucetOply')
assert(!vector.grantOply, 'No general-purpose grant action permitted')
const oply = (method, args = {}) => token(method, { token_id: 4, ...args })
const box = (user) => ({ ...name(user), trustee: 'oply', kind: 16 })
const move = (from, to, units, flags = 0) =>
  oply('transfer', {
    from,
    to,
    amount: { value: units },
    memo: 'Direct',
    data: '',
    flags,
    terms: 0,
  })
// The preceding wallet-funded game has a signed result and two withdrawals,
// but no PoWeR Play completion certificate.
assert.deepEqual(await ranked(), [])
// The legacy faucet rejects before and after token registration or acceptance.
const disabled = /Free minting is disabled/i
const mustAccept = /Accept OPLY terms first/i
assert.throws(() => tx('bob', faucetOply), disabled)
tx('bob', openOply, openOply)
assert.throws(() => tx('bob', faucetOply), disabled)
assert.deepEqual(await ranked(), [])
assert.throws(() => tx('alice', call('onTransfer')), /Only Tokens/)
assert.throws(() => tx('alice', call('prove')), /disabled/i)
assert.throws(() => tx('alice', call('award')), /disabled/i)
const t = duel.args,
  c = duel.cert
const enroll = (t) => action(
  'enroll',
  pack(true, [
    t.network,
    strings(t.accounts),
    fix(u32(0)),
    fix(u64(t.ante)),
    strings(t.keys),
    strings(t.commitments),
    t.nonce,
    fix(u32(t.rounds)),
  ]),
)
const attest = (cert) =>
  action(
    'attest',
    pack(true, [
      cert.session,
      cert.hash,
      Buffer.concat(cert.balances.map(u32)),
      strings(cert.rolls),
      Buffer.concat(cert.windows.map(u32)),
      strings(cert.nonces),
      strings(cert.signatures),
    ]),
  )
const claim = action('claim', pack(true, [c.session]))
const winner = action('winners', pack(true, [c.session]))
// Neither player accepts OPLY or authorizes a Wallet transfer to enroll.
tx('alice', enroll(t))
assert.throws(() => tx('alice', attest(c)), /enroll/)
assert.throws(() => tx('alice', claim), /ready/)
tx('bob', enroll(t))
// Bypass the wallet plugin. A fully signed rolling-seat-only v1 certificate
// and a signed v2 certificate with one weak non-roller must both fail.
assert.throws(() => tx('bob', attest(rollerOnly(duel))), /every seat/i)
assert.throws(() => tx('bob', attest(weakPeer(duel))), /PowerPlay work/i)
assert.throws(
  () => tx('bob', attest({ ...c, windows: c.windows.slice(0, -1) })),
  /every seat/i,
)
assert.throws(
  () =>
    tx(
      'alice',
      attest({
        ...c,
        nonces: [duel.invalid.losing, ...c.nonces.slice(1)],
        signatures: duel.invalid.signatures,
      }),
    ),
  /PowerPlay work/,
)
assert.throws(() => tx('alice', claim), /ready/)
assert.deepEqual(await ranked(), [])
// A later failure in the same transaction must roll back the completion.
assert.throws(() => tx('bob', attest(c), call('onTransfer')), /Only Tokens/)
assert.deepEqual(await ranked(), [])
tx('bob', attest(c))
assert.equal(tx('alice', winner)[0], strings([t.accounts[0]]).toString('hex'))
const short = await inspect(c)
assert.equal(short.status, 'settled')
assert.equal(short.power, true)
assert.equal(short.eligible, false)
assert.equal(short.claimed, 0)
assert.deepEqual(short.payouts, ['0', '0'])
assert.deepEqual(await ranked(), [])
tx('alice', attest(c))
const check = async (alice, bob) => {
  assert.deepEqual(users.map((u) => balance(u, 4)), [alice, bob])
  assert.deepEqual(await ranked(), [])
}
await check(0, 0)
for (const u of users) assert.throws(() => tx(u, claim), /nothing to claim/i)

// A full sponsored game requires no mining and confers no rank. Both
// accounts sign the same schedule without accepting any Wallet terms.
const full = basic.cert
const fullClaim = action('claim', pack(true, [full.session]))
assert.equal(basic.now, duel.now)
assert.deepEqual(basic.args.accounts, t.accounts)
assert.equal(basic.args.rounds, 138)
assert.equal(full.rolls.length, 20)
assert.deepEqual(full.balances, [1200, 800])
tx('alice', enroll(basic.args))
assert.throws(() => tx('bob', enroll({ ...basic.args, rounds: 10 })), /rounds differ/i)
tx('bob', enroll(basic.args))
const active = await inspect(full)
assert.equal(active.power, false)
assert.equal(active.rounds, 10)
assert.equal(active.eligible, false)
assert.throws(() => tx('bob', fullClaim), /ready/)
now = active.started + 600
assert.throws(
  () => tx('alice', attest({ ...full, rolls: Array(20).fill(full.rolls[0]) })),
  /repeated roll/i,
)
assert.throws(() => tx('alice', attest(full), call('onTransfer')), /Only Tokens/)
assert.equal((await inspect(full)).status, 'active')
tx('bob', attest(full))
const settled = await inspect(full)
assert.equal(settled.status, 'settled')
assert.equal(settled.eligible, true)
assert.deepEqual(settled.payouts, ['120000', '80000'])
assert.equal(settled.claimed, 3)
for (const u of users) assert.throws(() => tx(u, fullClaim), /nothing to claim/i)
tx('alice', attest(full))
tx('alice', attest(c))
assert.deepEqual(await inspect(c), short)
await check(0, 0)

// Simulate refusal by omitting native acceptance. Neither pending
// allocation is spendable until its beneficiary accepts the token.
const withdraw = (who, units) => move(box(who), name(who), units)
assert.throws(() => tx('alice', withdraw('alice', 120000)), mustAccept)
assert.throws(() => tx('bob', withdraw('bob', 80000)), mustAccept)
assert.throws(() => tx('alice', move(box('alice'), box('bob'), 1)), mustAccept)
tx('alice', oply('accept'), withdraw('alice', 120000))
assert.throws(() => tx('alice', faucetOply), disabled)
await check(120000, 0)
tx('bob', attest(full))
assert.throws(() => tx('alice', withdraw('alice', 1)), /insufficient balance/i)
tx('alice', move(name('alice'), box('bob'), 20000))
await check(100000, 0)
assert.throws(() => tx('bob', withdraw('bob', 100000)), mustAccept)
assert.throws(() => tx('bob', move(box('bob'), box('alice'), 1)), mustAccept)
tx('bob', oply('accept'), withdraw('bob', 100000))
assert.throws(() => tx('bob', withdraw('bob', 1)), /insufficient balance/i)
await check(100000, 100000)
// Reject @ex regardless of where the account appears, even on same-beneficiary transfers.
for (const endpoint of [
  name('ex'),
  { ...name('alice'), trustee: 'ex', kind: 17 },
  box('ex'),
]) {
  assert.throws(() => tx('alice', move(name('alice'), endpoint, 1)), /to @ex/i)
  assert.throws(() => tx('alice', move(endpoint, name('alice'), 1)), /from @ex/i)
}
// The hook always delegates native checks to Tokens. Reject an unauthorized debit,
// and roll back even an earlier successful movement in the same transaction.
assert.throws(
  () => tx('alice', move(name('bob'), name('alice'), 1)),
  /not authorized/i,
)
assert.throws(
  () =>
    tx(
      'alice',
      move(name('alice'), box('bob'), 500),
      move(name('alice'), name('ex'), 1),
    ),
  /@ex/i,
)
await check(100000, 100000)
const waiting = (hex) => ({
  ...name('alice'),
  beneficiary: 'bob',
  kind: 1,
  tag: Buffer.from(hex, 'hex').readBigUInt64LE().toString(),
})
const [pending] = tx('alice', move(name('alice'), name('bob'), 700, 2))
await check(99300, 100000)
tx('alice', move(waiting(pending), name('alice'), 700))
await check(100000, 100000)
const [again] = tx('alice', move(name('alice'), name('bob'), 800, 2))
tx('bob', move(waiting(again), name('bob'), 800))
await check(99200, 100800)
tx('bob', oply('burn', { amount: { value: 1000 }, memo: 'Retire' }))
await check(99200, 99800)
tx('alice', move(name('alice'), box('bob'), 99200))
await check(0, 99800)
tx('bob', move(box('bob'), name('bob'), 99200))
await check(0, 199000)
assert.throws(() => tx('alice', claim), /nothing to claim/i)
// An identically named proxy of a different issuer gets no exception.
tx(
  'alice',
  token('createNamed', {
    precision: 2,
    max_issued: { value: 100000 },
    settings: 16,
    may_proxy: 1,
    name: 'oply',
  }),
)
tx('alice', token('setProxies', { token_id: 5, proxies: 1 }))
assert.throws(() => tx('alice', prepare(5)), /proxied/i)
await check(0, 199000)
console.log(
  'Native OPLY short-game exclusion, sponsored pro-rata delivery without ranking, withdrawal acceptance, gifts, retired faucet, two-way @ex block, replay, transfers, burn and strict non-OPLY policy passed.',
)
