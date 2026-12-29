import test from 'node:test'
import assert from 'node:assert/strict'
import { createChatBlocks, validBlockSnapshot } from '../src/chat-blocks.js'
import { bindNetwork, CHAIN_ID } from '../src/network.js'
bindNetwork('ab'.repeat(32))

const ad = 'AI flagged an ad or an unrelated product.'
const link = 'Please leave links and email addresses out of chat.'
const generic = 'Keep chat friendly and about this game. Please rephrase.'
const key = (owner, version = 2) => 'cryptopoly.chat-blocks.v' + version + '.' + CHAIN_ID + '.' + owner

function storage(t) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map()
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem:name => data.get(name),
    setItem:(name, text) => data.set(name, text),
    removeItem:name => data.delete(name),
  }})
  t.after(() => old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage)
  return data
}
function device(user = 'viewer') {
  const d = createChatBlocks()
  d.scope(user)
  return d
}
const wire = d => JSON.stringify(d.snapshot())
const equal = (a, b) => assert.equal(wire(a), wire(b))

test('two devices merge distinct simultaneous warnings and the same lobby post only once', t => {
  storage(t)
  const a = device(), b = device()
  t.mock.method(Date, 'now', () => 1700000000000)
  a.strike('@bob', ad, 'lobby:10')
  b.strike('@bob', ad, '10')
  a.strike('@bob', link)
  b.strike('@bob', link)
  a.strike('@alice', link, 'lobby:11')
  b.strike('@carol', ad, 'lobby:12')
  const first = a.snapshot(), second = b.snapshot()
  const stale = JSON.stringify(first)
  assert.equal(a.merge(second), true)
  assert.equal(b.merge(first), true)
  equal(a,b)
  assert.equal(a.merge(second), false)
  assert.equal(b.merge(second), false)
  assert.equal(JSON.stringify(first), stale)
  const row = a.list().find(r => r.key === '@bob')
  assert.deepEqual(row.reasons.map(r => r.reason), [ad,link,link])
  assert.equal(row.blocked, true)
  assert.equal(a.list().length, 3)
  assert.equal(a.strike('@dave', link, 'lobby:12'), 0)
  equal(device(), a)
})

test('clearing on either device prevents old snapshots restoring a block, including after reload', t => {
  storage(t)
  const a = device(), b = device()
  for (let i=1; i<=3; i++) a.strike('@bob', link, 'lobby:'+i)
  b.merge(a.snapshot())
  const before = b.snapshot()
  a.unblock('@bob')
  a.strike('@bob', ad)
  const newer = a.snapshot()
  assert.equal(a.merge(before), false)
  assert.equal(b.merge(newer), true)
  equal(a,b)
  assert.equal(b.list()[0].count, 1)
  assert.equal(b.strike('@bob', link, 'lobby:1'), 0)
  b.unblock('@bob')
  const fresh = device()
  assert.deepEqual(fresh.list(), [])
  assert.equal(fresh.merge(newer), false)
  assert.equal(fresh.merge(before), false)
  assert.equal(a.merge(fresh.snapshot()), true)
  assert.deepEqual(a.list(), [])
  equal(a,b)
})

test('verified local mutations trigger sync once, remote merges and scope changes never echo', t => {
  storage(t)
  const d = device(), other = device()
  let writes = 0, updates = 0
  const stop = d.subscribeChanges(() => writes++)
  d.subscribe(() => updates++)
  d.scope('someone')
  d.scope('viewer')
  d.strike('Guest:alice', ad)
  d.unblock('Guest:alice')
  assert.equal(writes, 0)
  other.strike('@bob', link, 'lobby:1')
  const old = updates
  assert(d.merge(other.snapshot()))
  assert.equal(updates, old+1)
  assert(!d.merge(other.snapshot()))
  assert.equal(updates, old+1)
  assert.equal(writes, 0)
  d.strike('@bob', ad, '1')
  d.strike('@bob', ad)
  d.strike('@bob', ad)
  assert.equal(writes, 2)
  d.strike('@bob', ad)
  d.strike('@bob', ad, 'lobby:2')
  d.strike('@bob', ad, '2')
  assert.equal(writes, 3)
  d.unblock('@bob')
  d.unblock('@bob')
  assert.equal(writes, 4)
  stop()
  d.strike('@bob', link)
  assert.equal(writes, 4)
})

test('v1 migration preserves fixed reasons and replay suppression without sharing raw text or guest labels', t => {
  const data = storage(t)
  data.set(key('viewer',1), JSON.stringify({
    rows:[
      {key:'@alice', reasons:[{reason:link,at:10},{reason:'private text',at:10}]},
      {key:'Guest:internal', reasons:[{reason:ad,at:12}]},
    ],
    seen:['lobby:5','5','invalid'],
  }))
  const d = device()
  assert.deepEqual(d.list()[0].reasons, [{reason:link,at:10},{reason:generic,at:10}])
  assert(!data.has(key('viewer',1)))
  assert.equal(data.get(key('viewer')), wire(d))
  assert.equal(d.strike('@alice', ad, 'lobby:5'), 0)
  d.strike('Guest:@alice','secret message')
  d.strike('@bob','secret message')
  assert.doesNotMatch(wire(d), /secret|private|Guest|internal/)
  const detached = d.snapshot()
  detached.rows.length = 0
  detached.seen.length = 0
  assert.equal(d.snapshot().rows.length, 2)
  assert.deepEqual(d.snapshot().seen,['5'])
  equal(device(), d)
})

test('rejects foreign, unsigned and malformed snapshots, without persisting arbitrary strings', t => {
  storage(t)
  const d = device()
  const wrong = device('other')
  wrong.strike('@alice', ad)
  const snapshot = wrong.snapshot()
  const own = {...snapshot,owner:'viewer'}
  assert.equal(validBlockSnapshot(own, 'viewer'), true)
  for(const data of [undefined,null,{},snapshot,{...own,chain:'other'},{...own,v:3},
    {...own,extra:'future version'}, {...own,seen:['secret']},
    {...own,rows:[own.rows[0],['@carol',0,[[10,128,'l1']]]]},
    {...own,rows:null},{...own,rows:Array(257).fill(own.rows[0])},
    {...own,rows:[['Guest:@alice',0,own.rows[0][2]],['@bob',0,[[1,3,'private']]]]},
  ]) {
    assert.equal(validBlockSnapshot(data,'viewer'),false)
    assert.equal(d.merge(data), false)
    assert.deepEqual(d.list(), [])
  }
  assert.deepEqual(d.list(), [])
  d.scope('')
  d.strike('@alice', ad, 'lobby:91')
  assert.deepEqual(d.snapshot().rows, [])
  assert.deepEqual(d.snapshot().seen, [])
  assert.equal(d.merge({...own,owner:''}),false)
  d.scope('viewer')
  assert.deepEqual(d.list(), [])
})

test('snapshot size stays bounded across dormant accounts, clears, IDs and guest churn', t => {
  storage(t)
  const d = device()
  const peer = i => '@p' + String(i).padStart(23,'0')
  for(let i=0;i<180;i++) {
    d.strike(peer(i), ad, String(10000000000000000000n + BigInt(i)))
    d.unblock(peer(i))
  }
  for(let i=180;i<308;i++) {
    for(let n=0;n<3;n++) d.strike(peer(i), link)
  }
  const saved = wire(d)
  for(let i=0;i<200;i++) d.strike('Guest:'+i,ad)
  assert.equal(wire(d), saved)
  assert.equal(d.snapshot().rows.length, 256)
  assert.equal(d.snapshot().seen.length, 128)
  assert.ok(Buffer.byteLength(saved) < 40960)
  const fresh = device()
  equal(fresh,d)
  assert.equal(fresh.list().length, 128)
  assert(fresh.list().every(row=>row.blocked))
})
