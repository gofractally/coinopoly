// Direct service integration on an independent disposable fixture. This test
// creates a second asset in the VM and calls Tokens and escrow actions directly.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { fixture, sdkImport } from '../tools/lab.mjs'
import { newSeat, signProof, random, termsId } from '../src/receipts.js'
const [sdk, release] = process.argv.slice(2)
const { createRuntime } = await sdkImport(sdk, 'chain-runtime.mjs')
const run = await createRuntime()
const modules = await Promise.all(
  ['cryptopoly', 'cryptopoly+1'].map((n) =>
    readFile(join(release, 'server/' + n + '.wasm')),
  ),
)
run.stageServices(modules, 'cryptopoly')
const send = (body) =>
  run(
    'chain_live',
    JSON.stringify({ now: Math.floor(Date.now() / 1000), ...body }),
  )
const boot = send({
  op: 'boot',
  app: 'cryptopoly',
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
const balance = (who) => {
  const [hex] = tx(who, token('getBalance', { token_id: 2, account: who }))
  assert.equal(hex.slice(0, 2), '08')
  return Number(Buffer.from(hex, 'hex').readBigUInt64LE(1))
}
assert.equal(balance('alice'), 1000)
assert.equal(balance('bob'), 1000)

// Encode only the PSSZ tuples used in this test. These action shapes match
// the vectors emitted to interfaces/cryptopoly/vectors/pssz.json.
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
  service: 'cryptopoly',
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
const pay = (who, amount = 100, memo = 'Cryptopoly ' + id) =>
  transfer(who, 'cryptopoly', amount, memo)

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
