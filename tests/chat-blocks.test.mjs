import test from 'node:test'
import assert from 'node:assert/strict'
import { createChatBlocks } from '../src/chat-blocks.js'
import { chatProblem } from '../src/chat-safety.js'
import { bindNetwork, CHAIN_ID } from '../src/network.js'
bindNetwork('ab'.repeat(32))

const link = chatProblem('https://example.com')
const ad = 'AI flagged an ad or an unrelated product.'
function setup(t, memory = new Map()) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem:key => memory.get(key), setItem:(key, value) => memory.set(key, value),
  }})
  t.after(() => old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage)
  return memory
}

test('warnings carry fixed reasons in time order, block at three and reset together', t => {
  const data = setup(t), b = createChatBlocks()
  b.scope('viewer')
  let calls = 0
  const off = b.subscribe(() => calls++)
  assert.equal(b.strike('@alice', link, 'lobby:10'), 1)
  assert.equal(b.strike('@bob', link, 'lobby:10'), 0)
  assert.equal(b.strike('@alice', ad), 2)
  assert.equal(b.blocked('@alice'), false)
  const [row] = b.list()
  assert.equal(row.count, 2)
  assert.deepEqual(row.reasons.map(r => r.reason), [link, ad])
  assert(row.reasons.every(r => Number.isSafeInteger(r.at) && r.at > 0))
  row.reasons[0].reason = 'tampering'
  assert.equal(b.strike('@alice', 'never persist a raw message'), 3)
  assert.equal(b.blocked('@alice'), true)
  assert.equal(b.strike('@alice', ad, 'lobby:11'), 0)
  assert.equal(calls, 3)
  assert.equal(b.list()[0].reasons[0].reason, link)
  assert(![...data.values()].join('').includes('raw message'))
  off()
  b.unblock('@alice')
  assert.deepEqual(b.list(), [])
  assert.equal(calls, 3)
  const fresh = createChatBlocks()
  fresh.scope('viewer')
  assert.equal(fresh.strike('@alice', ad, 'lobby:10'), 0)
  assert.equal(fresh.strike('@alice', ad, 'lobby:11'), 0)
  assert.equal(fresh.strike('@alice', ad, 'lobby:12'), 1)
})

test('only verified account warnings persist for this viewer and chain', t => {
  const data = setup(t), b = createChatBlocks()
  b.strike('@bob', link)
  assert.equal(data.size, 0)
  b.scope('alice')
  assert.deepEqual(b.list(), [])
  b.strike('Guest:Player', link)
  assert.equal(data.size, 0)
  for (let i = 1; i <= 3; ++i) assert.equal(b.strike('@bob', ad), i)
  const [[key, saved]] = data
  assert(key.includes(CHAIN_ID) && key.includes('alice'))
  assert(!saved.includes('Guest'))
  b.scope('alicia')
  assert.deepEqual(b.list(), [])
  b.scope('')
  assert.equal(b.list()[0].count, 1)
  const fresh = createChatBlocks()
  fresh.scope('alice')
  assert.equal(fresh.blocked('@bob'), true)
  assert.equal(fresh.list().length, 1)
  assert.equal(fresh.list()[0].reasons[0].reason, ad)
})

test('only the last 128 lobby IDs survive a reload and unblocking', t => {
  setup(t)
  const b = createChatBlocks()
  b.scope('viewer')
  for (let i = 0; i < 129; i++) b.strike('@alice', link, 'lobby:' + i)
  b.unblock('@alice')
  const fresh = createChatBlocks()
  fresh.scope('viewer')
  assert.equal(fresh.strike('@bob', link, 'lobby:1'), 0)
  assert.equal(fresh.strike('@bob', link, 'lobby:128'), 0)
  assert.equal(fresh.strike('@bob', link, 'lobby:0'), 1)
})

test('broken or denied storage leaves in-memory protection active and bounded', t => {
  setup(t, {get:() => '{bad json', set:() => { throw Error('quota') }})
  const b = createChatBlocks()
  b.scope('alice')
  for (let i = 0; i < 3; i++) b.strike('@bob', link)
  for (let i = 0; i < 250; i++) b.strike('@p' + i, ad)
  assert.equal(b.list().length, 128)
  assert(b.blocked('@bob'))
  b.scope('')
  b.scope('alice')
  assert(b.blocked('@bob'))
})
