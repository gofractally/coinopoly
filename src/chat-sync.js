import {CHAIN_ID} from './network.js'
import {validAccount} from './invitations.js'
import {hex} from './receipts.js'
import {chatBlocks,validBlockSnapshot} from './chat-blocks.js'
import {chatGuard} from './chat-guard.js'
import {applyReview, restoreReview} from './chat-model.js'

const path='chat-settings'
const maxFile=128*1024
const encode=value=>new TextEncoder().encode(JSON.stringify(value))
const key=user=>'cryptopoly.chat-review.v1.'+CHAIN_ID+'.'+user
const empty=()=>({at:0,model:null,policy:''})
function requireValid(ok){
  if(!ok)throw Error('Cannot open chat settings')
}
function preference(model,policy,at) {
  requireValid(Number.isSafeInteger(at) && at>=0 && at<=8640000000000000 &&
    typeof policy==='string' && Array.from(policy).length<=400 && new TextEncoder().encode(policy).length<=1200 &&
    !/[\x00-\x08\x0b-\x1f\x7f]/.test(policy))
  if(model!==null)requireValid(typeof model?.provider==='string' && /^[a-z0-9_-]{1,32}$/.test(model.provider) &&
    typeof model.model==='string' && model.model.trim() && model.model.length<=1024 && !/\p{Cc}/u.test(model.model))
  // A model choice is portable. A connection, a grant and a Home session are not.
  return {at,model:model && {provider:model.provider,model:model.model},policy:policy.trim()}
}
function readChoice(c) {
  return preference(c?.model,c?.policy,c?.at)
}
function cached(user) {
  try { return readChoice(JSON.parse(localStorage.getItem(key(user)))) } catch { return null }
}
function cache(user,choice) {
  try { localStorage.setItem(key(user),JSON.stringify(choice)) } catch { /* Private browsing. */ }
}
function later(a,b) {
  return a.at>b.at || (a.at===b.at && JSON.stringify(a)>JSON.stringify(b))
}

async function readFile(plugin,user,file) {
  if(file===null)return null
  requireValid(typeof file?.id==='string' && /^[0-9a-f]{72}$/i.test(file.id) &&
    typeof file.bytes==='string' && file.bytes.length<=maxFile*2 &&
    file.bytes.length%2===0 && /^[0-9a-f]+$/i.test(file.bytes))
  const wire=Uint8Array.from(file.bytes.match(/../g),b=>parseInt(b,16))
  const plain=await plugin.unseal(path,wire,user)
  requireValid(plain instanceof Uint8Array && plain.length<=maxFile)
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain))
  const blocks=doc?.blocks
  requireValid(doc?.v===1 && validBlockSnapshot(blocks,user))
  return {choice:readChoice(doc.choice),blocks}
}

// One serial reader/writer per signed-in Home session. Files grants persist
// on the account. Only user gestures may request a new one. Remote writes
// compare the exact CID that we opened, including null for first creation.
export function createChatSync({blocks=chatBlocks,guard=chatGuard,apply=applyReview,resolve=restoreReview}={}) {
  const listeners=new Set()
  let current,plugin,watch,timer,sessionKey,connect
  let status={phase:'local',user:''}
  function publish(phase) {
    status={phase,user:current?.user || ''}
    for(const f of listeners)f(status)
  }
  function active(s) {
    if(!s || s!==current)return false
    const state=plugin.state()
    return state.user===s.user && state.session===s.session
  }
  function check(s) {
    if(!active(s))throw Error('Home session changed')
  }
  async function call(s,method,args={}) {
    check(s)
    const params={user:s.user,...args}
    const answer=await (plugin.callAs ? plugin.callAs(s.user,method,params) : plugin.call(method,params))
    check(s)
    return answer
  }
  async function restore(s) {
    const choice=s.choice
    if(s.applied===choice && !guard.model?.unavailable)return
    const selected=await resolve(choice.model)
    check(s)
    if(s.applied===choice && selected?.unavailable)return
    if(s.choice===choice) {
      s.applied=choice
      apply(selected,choice.policy)
    }
  }
  async function reconcile(s,request) {
    for(let attempt=0;attempt<5;attempt++){
      const file=await call(s,'settings_read')
      const doc=await readFile(plugin,s.user,file)
      check(s)
      if(doc){
        blocks.merge(doc.blocks)
        if(later(doc.choice,s.choice))s.choice=doc.choice
      }
      check(s)
      if(s.choice.at || doc)cache(s.user,s.choice)
      await restore(s)
      let allowed=await call(s,'settings_allowed')
      if(allowed!==true && request) {
        request=false
        allowed=await call(s,'settings_request')
      }
      if(allowed!==true)return 'permission'
      const state=blocks.snapshot()
      requireValid(state.owner===s.user && state.chain===CHAIN_ID)
      if(!doc && !s.choice.at && !state.rows.length && !state.seen.length)return 'synced'
      if(doc && JSON.stringify(doc)===JSON.stringify({choice:s.choice,blocks:state}))return 'synced'
      publish('saving')
      check(s)
      const wire=await plugin.seal(path,encode({v:1,choice:s.choice,blocks:state}),s.user)
      check(s)
      requireValid(wire instanceof Uint8Array && wire.length>0 && wire.length<=maxFile)
      const written=await call(s,'settings_write',{was:file?.id ?? null,bytes:hex(wire)})
      if(written===true)return 'synced'
      requireValid(written===false)
      // A competing device won the race. Open its version and merge again.
    }
    throw Error('Settings changed on another device')
  }
  async function drain(s) {
    let phase
    do {
      const request=s.request
      s.request=s.again=false
      try {
        phase=await reconcile(s,request)
      } catch {
        if(!active(s))return
        // Never overwrite an unreadable remote document. An existing local
        // choice remains usable and the settings panel offers an explicit retry.
        if(!s.applied && s.cached)await restore(s).catch(()=>{})
        phase=s.applied?'error':'locked'
      }
    }while(active(s) && s.again)
    if(active(s)) {
      s.running=null
      publish(phase)
    }
  }
  function sync(request=false) {
    const s=current
    if(!active(s))return
    clearTimeout(timer)
    s.request||=request
    if(s.running)s.again=true
    else {
      s.running=Promise.resolve().then(()=>drain(s))
      if(!s.applied || (request && status.phase!=='saving'))publish('loading')
    }
    return s.running
  }
  function changed() {
    if(!active(current))return
    if(status.phase==='synced')publish('saving')
    if(current.running)current.again=true
    else {
      clearTimeout(timer)
      timer=setTimeout(()=>sync(),350)
    }
  }
  function save(model,policy) {
    const s=current
    if(!s && status.phase!=='local')throw Error('Wait for Home to reconnect.')
    if(!s)return apply(model,policy)
    check(s)
    const next=preference(model,policy,Math.max(Date.now(),s.choice.at+1))
    s.applied=s.choice=next
    cache(s.user,next)
    apply(model,next.policy)
    publish('saving')
    void sync(true)
  }
  async function bind() {
    const {user,session}=plugin.state()
    const id=JSON.stringify([user,session])
    if(sessionKey===id)return current?.running
    sessionKey=id
    current=null
    clearTimeout(timer)
    guard.suspend()
    if(!validAccount(user)){
      blocks.scope('')
      publish('local')
      apply(null,'')
      return
    }
    // Bind cache keys to Home's chain before consulting even local choices.
    // A stale session may finish after the user has switched accounts.
    if(connect){
      blocks.scope('')
      publish('loading')
      try { await connect() }
      catch {
        if(sessionKey===id)publish('network')
        return
      }
      if(sessionKey!==id)return
    }
    const choice=cached(user)
    current={user,session,cached:!!choice,choice:choice || empty()}
    blocks.scope(user)
    return sync()
  }
  function attach(adapter,network) {
    if(!adapter?.state || !adapter.onState || !adapter.seal || !adapter.unseal)return
    if(!plugin)blocks.subscribeChanges(changed)
    watch?.()
    current=null
    sessionKey=null
    plugin=adapter
    connect=network
    watch=plugin.onState(bind)
    return bind()
  }
  function refresh(request=false) {
    if(status.phase!=='network')return sync(request)
    sessionKey=null
    return bind()
  }
  return {
    attach,save,refresh:()=>refresh(),retry:()=>refresh(true),
    get managed(){return !!plugin},
    get status(){return status},
    subscribe(f){listeners.add(f);return ()=>listeners.delete(f)},
  }
}
export const chatSync=createChatSync()
