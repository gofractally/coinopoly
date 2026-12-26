// Direct service integration on an independent disposable fixture. This test
// creates a second asset in the VM and calls Tokens and escrow actions directly.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { fixture, sdkImport } from '../tools/lab.mjs'
import { newSeat, signProof, random, termsId } from '../src/receipts.js'
import { duel, rollerOnly, weakPeer } from './cpl-vectors.mjs'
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
const modules = await Promise.all(
  ['oply', 'oply+1'].map((n) =>
    readFile(join(release, 'server/' + n + '.wasm')),
  ),
)
run.stageServices(modules, 'oply')
const send = (body) =>
  run('chain_live', JSON.stringify({ now: duel.now, ...body }))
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
const ranked = async () => {
  const result = await pql.post(
    'oply',
    'application/graphql',
    new TextEncoder().encode('{ leaderboard(account:"",after:"",first:100) }'),
    false,
  )
  const data = JSON.parse(new TextDecoder().decode(result.body))
  assert(!data.errors?.length, JSON.stringify(data))
  return JSON.parse(data.data.leaderboard).rows
}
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
// Neither absence of the token nor opening it counts as native acceptance.
const mustAccept = /Accept OPLY terms first/i
assert.throws(() => tx('bob', faucetOply), mustAccept)
tx('bob', openOply, openOply)
assert.throws(() => tx('bob', faucetOply), mustAccept)
if (boot.accounts.ex) assert.throws(() => tx('ex', faucetOply), /@ex/i)
tx('bob', oply('accept'), faucetOply, faucetOply)
assert.equal(balance('bob', 4), 0, 'Free OPLY is held in the beneficiary inbox')
tx('bob', move(box('bob'), name('bob'), 200000))
assert.equal(balance('bob', 4), 200000)
// A gift can arrive before acceptance. It cannot authorize a new mint.
tx('bob', move(name('bob'), box('alice'), 100))
assert.throws(() => tx('alice', faucetOply), mustAccept)
tx('bob', oply('burn', { amount: { value: 199900 }, memo: 'Retire faucet tokens' }))
assert.equal(balance('bob', 4), 0)
assert.deepEqual(await ranked(), [])
assert.throws(() => tx('alice', call('onTransfer')), /Only Tokens/)
assert.throws(() => tx('alice', call('prove')), /disabled/i)
assert.throws(() => tx('alice', call('award')), /disabled/i)
const t = duel.args,
  c = duel.cert
const enroll = action(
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
assert.throws(() => tx('alice', enroll), mustAccept)
tx('alice', oply('accept'), move(box('alice'), name('alice'), 100))
assert.equal(balance('alice', 4), 100, 'Gift remains collectible after acceptance')
tx('alice', oply('burn', { amount: { value: 100 }, memo: 'Retire gift' }))
assert.equal(balance('alice', 4), 0)
tx('alice', enroll)
assert.throws(() => tx('alice', attest(c)), /enroll/)
assert.throws(() => tx('alice', claim), /ready/)
tx('bob', enroll)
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
// A later failure in the same transaction must also roll back a valid score.
assert.throws(() => tx('bob', attest(c), call('onTransfer')), /Only Tokens/)
assert.deepEqual(await ranked(), [])
tx('bob', attest(c))
assert.equal(tx('alice', winner)[0], strings([t.accounts[0]]).toString('hex'))
const scores = [
  { account: t.accounts[0], user: 'alice', units: '20000', net: '200.00', games: 1 },
  { account: t.accounts[1], user: 'bob', units: '-20000', net: '-200.00', games: 1 },
]
assert.deepEqual(await ranked(), scores)
tx('alice', attest(c))
assert.deepEqual(await ranked(), scores)
for (const [i, u] of users.entries()) tx(u, claim, move(box(u), name(u), c.balances[i] * 100))
const check = async (alice, bob) => {
  assert.deepEqual(users.map((u) => balance(u, 4)), [alice, bob])
  assert.deepEqual(await ranked(), scores)
}
await check(120000, 80000)
tx('alice', move(name('alice'), box('bob'), 20000))
await check(100000, 80000)
tx('bob', move(box('bob'), name('bob'), 20000))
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
  'Native OPLY acceptance, pre-acceptance gifts, faucet, two-way @ex block, atomic net scores, replay, transfers, burn and strict non-OPLY policy passed.',
)
