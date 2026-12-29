// node tests/ante-chain.mjs PSIDE_SDK_PATH BUILT_RELEASE_PATH
// All activity runs on one disposable PsiDE VM with compiled Wallet, client,
// service and query modules. No online account or network endpoint is used.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createSandbox, sdkImport, readServices } from '../tools/lab.mjs'
import { newSeat, termsId, random, signProof } from '../src/receipts.js'
import { basic as duel } from './oply-full.mjs'

const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass a local PsiDE SDK and a disposable Coinopoly build')
const { loadSchema, compileQuery, readAnswer } = await sdkImport(sdk, 'sdk/pql/pql.js')
const schema = loadSchema(await readFile(join(release, 'client-plugin/api/schema.bin')))
const liveQuery = compileQuery(schema, await readFile(join(release, 'source/ui/queries/lobby.graphql'), 'utf8'))
const clock = Date.now
let now = duel.now
Date.now = () => now * 1000
const lab = await createSandbox(sdk, release)
const { call } = lab
const balance = () => lab.snapshot().balances
const ledger = async (who, session = '') => {
  const [user, account, data] = await call(who, 'inspect', { session })
  assert.equal(user, who)
  const info = JSON.parse(data)
  assert.equal(info.network, await lab.call(who, 'network'))
  assert.equal(info.network, lab.snapshot().chain)
  return { ...info, account }
}
const page = async who => JSON.parse(await call(who, 'lobby'))
const lookup = async (id, who = 'alice') => JSON.parse(await call(who, 'stake', { id }))
const refund = (who, id, approve) => call(who, 'refund_seat', { id }, approve)
const reserve = (who, order, allow = true) =>
  call(who, 'stake_seat', order, row => {
    assert.equal(row.user, who)
    assert.equal(row.from.beneficiary, who)
    assert.equal(row.from.trustee, who)
    assert.equal(row.to.beneficiary, 'oply')
    assert.equal(row.to.trustee, 'oply')
    assert.equal(row.token, order.token)
    assert.equal(row.units, order.ante)
    assert.equal(row.memo, 'Coinopoly seat ' + order.id)
    assert.equal(row.standing, null)
    if (order.token === 1 && order.ante === '10000') assert.equal(row.amount, '1.0000')
    return allow
  })
const table = (overrides = {}) =>
  ({ id: random(), create: true, seats: 2, token: 1, ante: '10000', ...overrides })
const take = (who, order, overrides = {}) => reserve(who, { ...order, create: false, ...overrides })

try {
  const first = table()
  const { id } = first
  const original = balance()
  await assert.rejects(reserve('', first), /sign|Home account/i)
  assert.equal(await lookup(id), null)
  for (const invalid of [{ id: 'A'.repeat(64) }, { seats: 1 }, { seats: 5 }, { token: 0 }, { ante: '0' }, { ante: '2251799813685248' }])
    await assert.rejects(reserve('alice', { ...first, ...invalid }), /invalid/i)
  await assert.rejects(reserve('alice', first, false), /declin|refus/i)
  assert.equal(await lookup(id), null)
  assert.deepEqual(balance(), original)

  // OPLY payouts use an inbox. The withdrawal and collect must both roll
  // back on decline. Seed it through a real completed free-game certificate.
  const oplyBalance = async () => (await call('alice', 'oply'))[6]
  await call('alice', 'enroll', duel.args)
  await call('bob', 'enroll', duel.args)
  now+=600
  await call('alice', 'attest', duel.cert)
  assert.equal(await call('alice','oply_inbox'),'1200.00')
  assert.equal(await call('bob','oply_inbox'),'800.00')
  await call('alice', 'accept_oply', {}, () => true)
  await call('alice','collect_oply',{},()=>true)
  await call('alice', 'read_wallet', {}, () => true)
  assert.equal(await oplyBalance(), '1200.00')
  const oply = table({ token: Number((await call('alice', 'oply'))[0]), ante: '500' })
  await reserve('alice', oply)
  const collect = allow => refund('alice', oply.id, row => {
    assert.equal(row.memo, 'Coinopoly seat ' + oply.id)
    assert.equal(row.units, oply.ante)
    assert.equal(row.token, oply.token)
    assert.equal(row.from.kind, 16)
    assert.equal(row.from.trustee, 'oply')
    assert.equal(row.from.beneficiary, 'alice')
    assert.equal(row.to.trustee, 'alice')
    return allow
  })
  await assert.rejects(collect(false), /declin/i)
  assert.equal((await lookup(oply.id)).claimed, 0)
  assert.equal(await oplyBalance(), '1195.00')
  await collect(true)
  assert.equal((await lookup(oply.id)).claimed, 1)
  assert.equal(await oplyBalance(), '1200.00')
  assert.equal(await call('alice', 'oply_inbox'), '0.00')
  console.log('Declined and successful OPLY refund through the holder’s Wallet passed.')

  // In the portable build work-based legacy withdrawals are disabled.
  // Both paths must leave an already credited payout untouched.
  const credited = (await ledger('bob',duel.cert.session)).room
  assert.equal(credited.claimed,3)
  await assert.rejects(call('bob','claim',{session:duel.cert.session}),
    /nothing to claim|a completed work certificate is required/i)
  assert.deepEqual((await ledger('bob',duel.cert.session)).room,credited)
  assert.equal(await call('bob','oply_inbox'),'800.00')

  // Bob explicitly withdraws his win before exercising a paid, wrong-token deposit.
  await call('bob','accept_oply',{},()=>true)
  await call('bob','collect_oply',{},()=>true)
  // Check the generated selection and the real subscription, including identity
  // scoping. A listing is visible only once the corresponding payment lands.
  await page('alice')
  const frames = []
  const stop = await lab.watch(liveQuery.request, frame => frames.push(frame))
  const live = async block => {
    const deadline = performance.now() + 15000
    while (performance.now() < deadline) {
      while (frames.length) {
        const frame = frames.shift()
        assert.equal(frame.type, 'live')
        if (frame.block < block) continue
        const result = JSON.parse(readAnswer(schema, liveQuery, frame.answer))
        assert(!result.errors?.length, JSON.stringify(result.errors))
        return result.data.lobby
      }
      await wait(5)
    }
    assert.fail('No paid lobby update at block ' + block)
  }
  assert.deepEqual((await live(0)).stakes, [])
  assert(await reserve('alice', first))
  assert.deepEqual(lab.receipts.at(-1).methods,
    ['oply.prepare', 'tokens.transfer', 'oply.stakeSeat'])
  const listed = {
    id, seats: 2, token: 1, ante: '10000', accounts: ['alice'], remaining: 3600,
    status: 'open', session: '', confirmed: 0, claimed: 0,
  }
  const update = await live(lab.snapshot().block)
  assert.deepEqual(update.stakes, [listed])
  assert.deepEqual(update.myStakes, [listed])
  await stop()
  assert.deepEqual(await lookup(id), listed)
  assert.deepEqual((await page('bob')).stakes, [listed])
  assert.deepEqual((await page('bob')).myStakes, [])
  const afterFirst = balance()
  assert.equal(afterFirst.alice, original.alice - 10000)
  await assert.rejects(reserve('bob', first), /already used/i)
  await assert.rejects(take('alice', first), /already funded/i)
  await assert.rejects(refund('bob', id), /no paid seat/i)
  for (const change of [{ seats: 3 }, { token: oply.token }, { ante: '10001' }])
    await assert.rejects(take('bob', first, change), /terms changed/i)
  assert.deepEqual(await lookup(id), listed)
  assert.deepEqual(balance(), afterFirst)
  await take('bob', first)
  const paid = balance()
  assert.equal(paid.bob, original.bob - 10000)
  assert.deepEqual(await lookup(id), { ...listed, status: 'full', remaining: 300, accounts: ['alice', 'bob'] })
  await assert.rejects(take('carol', first), /closed|full/i)
  await assert.rejects(refund('alice', id), /awaiting/i)
  assert.deepEqual(balance(), paid)
  console.log('Wallet approval, live PQL, exact deposit, duplicate/mismatched seats and full-table rollback passed.')

  const seats = await Promise.all([newSeat(), newSeat()])
  const accounts = [(await ledger('alice')).account, (await ledger('bob')).account]
  const terms = {
    network: lab.snapshot().chain, accounts, token: first.token, ante: first.ante,
    keys: seats.map(s => s.key), commitments: seats.map(s => s.commitment), nonce: random(),
  }
  const session = await termsId(terms)
  const activate = (who, change = {}) => call(who, 'activate', { id, ...terms, ...change })
  await assert.rejects(activate('carol'), /identity/i)
  await assert.rejects(activate('alice', { accounts: [...accounts].reverse() }), /roster/i)
  await assert.rejects(activate('alice', { ante: '9999' }), /ante/i)
  await activate('bob')
  assert.deepEqual(lab.receipts.at(-1).methods, ['oply.activate'])
  assert.equal((await lookup(id)).confirmed, 2)
  assert.equal((await lookup(id)).session, session)
  assert.equal((await ledger('alice', session)).room, null)
  await assert.rejects(activate('bob'), /already confirmed/i)
  await assert.rejects(activate('alice', { nonce: random() }), /disagree/i)
  await assert.rejects(call('alice', 'join', terms, () => true), /reserv|public/i)
  await activate('alice')
  assert.deepEqual(lab.receipts.at(-1).methods, ['oply.activate'])
  assert.deepEqual(balance(), paid)
  assert.equal((await lookup(id)).confirmed, 3)
  assert.equal((await lookup(id)).status, 'active')
  assert.deepEqual((await page('alice')).stakes, [])
  assert.equal((await page('bob')).myStakes[0].session, session)
  assert.equal((await ledger('alice', session)).room.status, 'active')
  await assert.rejects(refund('bob', id), /active/i)
  const proof = { session, sequence: 2, hash: random(), balances: [1200, 800], final: true }
  const signatures = await Promise.all(seats.map(s => signProof(s.sign, proof)))
  const { final, ...signed } = proof
  await call('bob', 'submit', { ...signed, signatures, closing: final })
  assert.deepEqual((await ledger('alice', session)).room.payouts, ['12000', '8000'])
  await call('alice', 'claim', { session })
  await assert.rejects(call('alice', 'claim', { session }), /nothing/i)
  await call('bob', 'claim', { session })
  assert.equal(balance().alice, original.alice + 2000)
  assert.equal(balance().bob, original.bob - 2000)
  for (const who of ['alice', 'bob']) assert.deepEqual((await page(who)).myStakes, [])
  console.log('Two confirmed deposits activated with no second charge, signed close and exact one-time payouts passed.')

  // Confirming a seat at activation does not confirm any settlement claim.
  // An unsigned opening split and a later signed claim are independent.
  const disputed = table()
  await reserve('alice', disputed)
  await take('bob', disputed)
  const next = { id: disputed.id, nonce: random() }
  await activate('alice', next)
  await activate('bob', next)
  const game = (await lookup(disputed.id)).session
  const reviewed = async who => (await ledger(who, game)).room
  assert.equal((await reviewed('alice')).responded, 0)
  await call('alice', 'respond', { session: game })
  const opening = await reviewed('bob')
  assert.deepEqual(opening.balances, [1000, 1000])
  assert.equal(opening.responded, 1)
  const initial = { session: game, sequence: 0, hash: '' }
  await call('bob', 'confirm', initial)
  assert.deepEqual(lab.receipts.at(-1).methods, ['oply.confirm'])
  assert.deepEqual(await reviewed('alice'), { ...opening, responded: 3 })
  await assert.rejects(call('alice', 'finalize', { session: game }), /not due/i)
  now += 60
  const updated = { session: game, sequence: 3, hash: random(), balances: [1600, 400] }
  await call('bob', 'submit', {
    ...updated, closing: false,
    signatures: await Promise.all(seats.map(s => signProof(s.sign, { ...updated, final: false }))),
  })
  const latest = await reviewed('alice')
  assert.equal(latest.deadline, opening.deadline + 60)
  assert.equal(latest.responded, 2)
  assert.deepEqual(latest.balances, updated.balances)
  assert.equal(latest.hash, updated.hash)
  assert.deepEqual(await reviewed('bob'), latest)
  await assert.rejects(call('alice', 'confirm', initial), /stale/i)
  assert.deepEqual(await reviewed('alice'), latest)
  now += 300
  await call('other', 'finalize', { session: game })
  assert.deepEqual((await reviewed('alice')).payouts, ['0', '20000'])
  assert.deepEqual((await page('alice')).myStakes, [])
  assert.equal((await page('bob')).myStakes[0].session, game)
  await assert.rejects(call('alice', 'claim', { session: game }), /nothing/i)
  await call('bob', 'claim', { session: game })
  assert.deepEqual((await page('bob')).myStakes, [])
  const settled = balance()
  assert.equal(settled.alice, original.alice - 8000)
  assert.equal(settled.bob, original.bob + 8000)
  console.log('Only the latest confirmed claim paid out. Abandoned seats cleared from public game recovery.')

  const early = table({ seats: 4 })
  await reserve('alice', early)
  await take('carol', early)
  await take('bob', early)
  assert.deepEqual((await lookup(early.id)).accounts, ['alice', 'carol', 'bob'])
  await refund('carol', early.id)
  assert.equal((await lookup(early.id)).status, 'cancelled')
  assert.equal((await page('bob')).myStakes[0].claimed, 2)
  assert.deepEqual((await page('carol')).myStakes, [])
  await assert.rejects(refund('carol', early.id), /already refunded/i)
  await assert.rejects(take('door', early), /closed/i)
  await refund('alice', early.id)
  await refund('bob', early.id)
  assert.equal((await lookup(early.id)).claimed, 7)
  await assert.rejects(reserve('alice', early), /already used/i)
  assert.deepEqual(balance(), settled)

  const timeout = table()
  await reserve('alice', timeout)
  await take('bob', timeout)
  const pending = { id: timeout.id, nonce: random() }
  now += 299
  await activate('alice', pending)
  assert.equal((await lookup(timeout.id)).remaining, 1)
  await assert.rejects(refund('bob', timeout.id), /awaiting/i)
  now++
  // A successful action advances the disposable ledger clock for PQL.
  await call('alice', 'list_game', { code: '000000000001', seats: 2 })
  await assert.rejects(activate('bob', pending), /not awaiting/i)
  assert.equal((await lookup(timeout.id)).status, 'expired')
  assert.deepEqual((await page('alice')).stakes, [])
  assert.equal((await page('alice')).myStakes[0].confirmed, 1)
  await refund('bob', timeout.id)
  await refund('alice', timeout.id)

  const stale = table()
  await reserve('alice', stale)
  now += 3599
  await call('alice', 'list_game', { code: '', seats: 0 })
  assert.equal((await lookup(stale.id)).remaining, 1)
  now++
  await call('bob', 'list_game', { code: '000000000002', seats: 2 })
  await assert.rejects(take('bob', stale), /expired/i)
  assert.deepEqual((await page('alice')).stakes, [])
  assert.equal((await page('alice')).myStakes[0].status, 'expired')
  await refund('alice', stale.id)
  assert.deepEqual((await page('alice')).myStakes, [])
  assert.deepEqual(balance(), settled)
  console.log('Early cancellation, independent refunds, 300-second confirmation window and one-hour listing expiry passed.')
} finally {
  lab.close()
  Date.now = clock
}

// A second VM bypasses the UI and plugin. The ledger must enforce payment
// even if a caller constructs the action bytes directly.
async function directTransfers() {
  const { createRuntime } = await sdkImport(sdk, 'chain-runtime.mjs')
  const { createHash } = await import('node:crypto')
  const run = await createRuntime()
  const services = await readServices(release)
  const modules = [services.oply, services['oply+1']]
  run.stageServices(modules, 'oply')
  const rpc = data => run('chain_live', JSON.stringify({ now, ...data }))
  const boot = rpc({ op: 'boot', app: 'oply',
    services: modules.map(m => createHash('sha256').update(m).digest('hex')) })
  assert.equal(boot.chainId, duel.args.network)
  const tx = (...actions) => {
    const result = rpc({ op: 'submit', user: 'alice', actions })
    if (!result.ok) throw Error(result.error)
  }
  const funds = () => rpc({ op: 'balances' }).balances.alice
  const start = funds()
  const id = random()
  const memo = 'Coinopoly seat ' + id
  const own = user => ({ trustee: user, beneficiary: user, kind: 0, tag: '0' })
  const pay = (amount = 1, note = memo) => ({
    service: 'tokens', method: 'transfer', args: {
      token_id: 1, from: own('alice'), to: own('oply'), amount: { value: amount },
      memo: note, data: '', flags: 0, terms: 0,
    },
  })
  // Derive the 2-seat, 1-unit order from the release's generated PSSZ
  // vectors. The table ID is the only variable-length field in each tuple.
  const { actions } = JSON.parse(await readFile(join(release,
    'interfaces/oply/vectors/pssz.json'), 'utf8'))
  const action = (method, bytes) => ({ service: 'oply', method, bytes })
  const prepare = action('prepare', actions.prepare.params.validHex)
  const forTable = method => {
    const bytes = Buffer.from(actions[method].params.validHex, 'hex')
    const offset = 4 + bytes.readUInt32LE(4)
    assert.equal(bytes.toString('utf8', offset), 'a')
    return Buffer.concat([bytes.subarray(0, offset), Buffer.from(id)])
  }
  const bytes = forTable('stakeSeat')
  assert.deepEqual(JSON.parse(actions.stakeSeat.params.ijson),
    { id: 'a', seats: 1, token: 1, ante: 1, create: true })
  bytes[8] = 2
  const create = action('stakeSeat', bytes.toString('hex'))
  for (const before of [[], [pay(2)], [pay(1, 'Coinopoly seat ' + random())], [pay(), prepare]]) {
    assert.throws(() => tx(prepare, ...before, create), /exact ante/i)
    assert.equal(funds(), start)
  }
  tx(prepare, pay(), create)
  assert.equal(funds(), start - 1)
  tx(action('refundSeat', forTable('refundSeat').toString('hex')))
  assert.equal(funds(), start)
  console.log('Direct unpaid, wrong-amount, wrong-table and nonadjacent payment rejection passed.')
}
await directTransfers()
