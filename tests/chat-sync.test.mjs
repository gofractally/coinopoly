import test from 'node:test'
import assert from 'node:assert/strict'
import {bindNetwork} from '../src/network.js'
import {createChatSync} from '../src/chat-sync.js'
import {createChatBlocks} from '../src/chat-blocks.js'
import {createChatGuard,unavailable} from '../src/chat-guard.js'
import {resolveReview} from '../src/chat-model.js'

const model={provider:'local',model:'referee',label:'Review',connection:'private-device-handle',identity:'private-session'}
const rules='Keep it about the game.'
const reason='AI flagged a link.'
function world(t) {
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>old?Object.defineProperty(globalThis,'localStorage',old):delete globalThis.localStorage)
  const files=new Map(), grants=new Set(), contents=new Map()
  let n=0
  function device(name,cache=new Map()){
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),
    }})
    const guard=createChatGuard(),blocks=createChatBlocks()
    const state={user:'alice',session:1}
    let watcher
    const d={guard,blocks,models:[{...model,connection:name}],asks:0,writes:0,retries:0}
    const sync=d.sync=createChatSync({guard,blocks,
      apply:(m,p)=>guard.configure(m,undefined,p),resolve:async p=>resolveReview(p,d.models)})
    const plugin={
      state:()=>state,onState:f=>{watcher=f},
      // Opaque handles stand in for the platform Vault. No plaintext Files.
      async seal(path,plain,user){
        assert.equal(path,'chat-settings')
        assert.equal(user,state.user)
        await d.beforeSeal?.()
        const value=Uint8Array.of(217,++n)
        contents.set(Buffer.from(value).toString('hex'),{user,plain})
        return value
      },
      async unseal(path,wire,user){
        assert.equal(path,'chat-settings')
        const stored=contents.get(Buffer.from(wire).toString('hex'))
        assert.equal(stored.user,user)
        await d.beforeOpen?.()
        return stored.plain
      },
      async callAs(user,method,p){
        assert.equal(state.user,user)
        assert.equal(user,p.user)
        switch(method){
          case 'settings_read':
            if(d.down)throw Error('offline')
            return files.get(user) || null
          case 'settings_allowed':return grants.has(user)
          case 'settings_request':
            d.asks++
            if(d.deny)return false
            grants.add(user)
            return true
          case 'settings_write':
            assert(grants.has(user))
            assert(contents.has(p.bytes))
            if((files.get(user)?.id ?? null)!==p.was){ d.retries++;return false }
            d.writes++
            files.set(user,{id:p.bytes.padStart(72,'A'),bytes:p.bytes.toUpperCase()})
            return true
          default:assert.fail(method)
        }
      },
    }
    d.open=()=>sync.attach(plugin,async()=>bindNetwork((d.wrongNetwork?'cd':'ab').repeat(32)))
    d.switchTo=user=>{state.user=user;state.session++;return watcher()}
    return d
  }
  function stored(user='alice'){
    return JSON.parse(new TextDecoder().decode(contents.get(files.get(user).bytes.toLowerCase()).plain))
  }
  return {files,device,stored}
}

test('two fresh devices recover choice and blocks, resolve locally, sync clears without echoing',async t=>{
  const w=world(t),a=w.device('A')
  await a.open()
  assert.equal(a.sync.status.phase,'permission')
  assert.equal(a.asks,0)
  for(let i=0;i<3;i++)a.blocks.strike('@bob',reason)
  a.blocks.strike('Guest:cat',reason)
  a.sync.save(model,rules)
  await a.sync.refresh()
  assert.equal(a.asks,1)
  const doc=w.stored()
  assert.equal(doc.choice.policy,rules)
  assert.deepEqual(doc.choice.model,{provider:'local',model:'referee'})
  assert.doesNotMatch(JSON.stringify(doc),/private-|Guest|connection|identity/)
  const b=w.device('B')
  await b.open()
  assert.equal(b.guard.model.connection,'B')
  assert.equal(b.guard.policy,rules)
  assert.equal(b.blocks.blocked('@bob'),true)
  assert.equal(b.asks+b.writes,0)
  b.blocks.unblock('@bob')
  await b.sync.refresh()
  await a.sync.refresh()
  assert.equal(a.blocks.blocked('@bob'),false)
  assert.equal(a.writes,1)
  assert.equal(b.writes,1)
  await b.switchTo('carol')
  assert.equal(b.guard.policy,'')
  assert.equal(b.blocks.list().length,0)
  await b.switchTo('alice')
  assert.equal(b.guard.policy,rules)
  assert.equal(b.writes,1)
})

test('concurrent first writes retry the losing CID and retain independent edits',async t=>{
  const w=world(t),a=w.device('A'),b=w.device('B')
  await a.open()
  await b.open()
  await a.sync.retry()
  a.beforeSeal=async()=>{
    a.beforeSeal=null
    b.blocks.strike('@eve',reason)
    await b.sync.refresh()
  }
  a.sync.save(model,rules)
  await a.sync.refresh()
  assert.equal(a.retries,1)
  assert.equal(a.blocks.list()[0].count,1)
  await b.sync.refresh()
  assert.equal(b.guard.policy,rules)
  assert.equal(b.guard.model.connection,'B')
  assert.equal(b.writes,1)
})

test('account switches during vault operations discard pending opens and writes',async t=>{
  const w=world(t),a=w.device('A')
  await a.open()
  a.sync.save(model,rules)
  await a.sync.refresh()
  const b=w.device('B')
  b.beforeOpen=async()=>{
    assert.equal(b.guard.check('Hello'),unavailable)
    await b.switchTo('carol')
  }
  await b.open()
  assert.deepEqual(b.sync.status,{phase:'permission',user:'carol'})
  assert.equal(b.guard.model,null)
  a.beforeSeal=()=>a.switchTo('carol')
  a.sync.save(model,'Do not publish')
  await new Promise(r=>setTimeout(r,10))
  assert.equal(w.files.has('carol'),false)
  assert.equal(w.stored().choice.policy,rules)
  assert.equal(a.guard.policy,'')
})

test('denied grant, reload, reconnect, missing model and failed unseal keep safeguards',async t=>{
  const w=world(t),cache=new Map(),a=w.device('A',cache)
  a.deny=true
  await a.open()
  a.sync.save(model,rules)
  await a.sync.refresh()
  assert.equal(a.asks,1)
  assert.equal(w.files.size,0)
  const again=w.device('A',cache)
  again.down=true
  await again.open()
  assert.equal(again.sync.status.phase,'error')
  assert.equal(again.guard.policy,rules)
  assert.equal(again.asks,0)
  again.down=false
  await again.sync.retry()
  assert.equal(again.sync.status.phase,'synced')
  const b=w.device('B')
  b.models=[]
  await b.open()
  assert(b.guard.model.unavailable)
  assert.equal(b.guard.policy,rules)
  b.models=[{...model,connection:'fresh'}]
  await b.sync.refresh()
  assert.equal(b.guard.model.connection,'fresh')
  const c=w.device('C')
  c.beforeOpen=()=>{throw Error('Vault locked')}
  await c.open()
  assert.equal(c.sync.status.phase,'locked')
  assert.equal(c.guard.check('Hello'),unavailable)
  c.sync.save(null,'')
  await c.sync.refresh()
  assert.equal(c.writes+c.asks,0)
  assert.equal(w.stored().choice.policy,rules)
})

test('a Home network change cannot be bypassed by a grant or a cached local choice',async t=>{
  const w=world(t),cache=new Map(),first=w.device('first',cache)
  await first.open()
  first.sync.save(null,'')
  await first.sync.refresh()
  const b=w.device('wrong',cache)
  b.wrongNetwork=true
  await b.open()
  assert.equal(b.sync.status.phase,'network')
  assert.equal(b.guard.check('Hello'),unavailable)
  await b.sync.retry()
  assert.equal(b.asks+b.writes,0)
  b.wrongNetwork=false
  await b.switchTo('carol')
  assert.equal(b.sync.status.phase,'permission')
  assert.equal(b.guard.check('Hello'),'')
})
