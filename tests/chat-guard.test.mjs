import test from 'node:test'
import assert from 'node:assert/strict'
import {createChatGuard, hiddenChat, unavailable, limited} from '../src/chat-guard.js'

test('local checks precede AI, including when a model would approve a link',async()=>{
  let count=0
  const guard=createChatGuard(async()=>{count++;return 'ALLOW'})
  assert.equal(guard.check('Good game'), '')
  assert.ok(guard.check('play [dot] com'))
  guard.configure({})
  assert.ok(await guard.check('https://example.com'))
  assert.equal(count,0)
  const same=guard.check('Nice play')
  assert.equal(same,guard.check('Nice play'))
  assert.equal(await same,'')
  assert.equal(guard.check('Nice play'),'')
  assert.equal(count,1)
})
test('account changes cancel stale chat approvals, even when the model ignores cancellation',async()=>{
  const guard=createChatGuard(()=>new Promise(()=>{}))
  guard.configure({})
  const pending=['Good game','Join me at the table','Let us play'].map(x=>guard.check(x))
  guard.configure(null)
  for(const q of pending)assert.ok(await q)
  assert.equal(guard.failed,false)
  assert.equal(guard.check('Good game'),'')
})
test('no fallback to unchecked text on a refusal or a provider outage',async()=>{
  const guard=createChatGuard(async(_,line)=>line==='Nice roll'?'BLOCK':'I think we should allow this.')
  guard.configure({})
  assert.equal(await guard.check('Nice roll'),hiddenChat)
  assert.equal(guard.failed,false)
  assert.equal(await guard.check('Great turn'),unavailable)
  assert.equal(guard.failed,true)
  assert.equal(await guard.check('Hello'),unavailable)
  guard.configure({},async()=> 'ALLOW')
  assert.equal(await guard.check('Hello'),'')
})
test('a burst cannot create unlimited provider calls and a lobby refresh reuses results',async()=>{
  let active=0, peak=0, calls=0
  const guard=createChatGuard(async()=>{
    calls++
    peak=Math.max(peak,++active)
    await Promise.resolve()
    active--
    return 'ALLOW'
  })
  guard.configure({})
  const batch=()=>Array.from({length:64},(_,i)=>guard.check('Roll '+i))
  const verdicts=await Promise.all([...batch(),...batch()])
  assert(verdicts.every(r=>r===''))
  assert.equal(calls,64)
  assert.equal(peak,2)
  for(let i=64;i<100;i++) assert.equal(await guard.check('Roll '+i),'')
  assert.equal(await guard.check('Another turn'),limited)
  assert.equal(calls,100)
})

test('incoming chat keeps arrival order even when the second check finishes first',async()=>{
  const {orderedDelivery}=await import('../src/chat-guard.js')
  const deliver=orderedDelivery(), feed=[]
  let finish
  deliver(new Promise(resolve=>{finish=resolve}),why=>{if(!why)feed.push(1)})
  deliver(Promise.resolve(''),why=>{if(!why)feed.push(2)})
  deliver(hiddenChat,why=>{if(!why)feed.push(3)})
  deliver('',why=>{if(!why)feed.push(4)})
  await Promise.resolve()
  assert.deepEqual(feed,[])
  finish('')
  await Promise.resolve()
  assert.deepEqual(feed,[1,2,4])
})
