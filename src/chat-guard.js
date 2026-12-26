import {chatProblem} from './chat-safety.js'
import {reviewChat} from './chat-review.js'

export const hiddenChat='Keep chat friendly and about this game. Please rephrase.'
export const unavailable='Chat review unavailable. Unchecked messages are hidden. Check Game settings.'
const changed='Chat settings changed. Please try again.'
export const limited='Chat review limit reached. Unchecked messages stay hidden. Try again later.'

// One review per distinct line, including repeats in live PQL snapshots.
// The cache and permission are held only for this Home session. Keep inbound
// traffic from creating unbounded paid jobs or repeated approval prompts.
export function createChatGuard(defaultInvoke) {
  let selected=null, policy='', invoke=defaultInvoke, version=0, active=0, failed=false, suspended=false
  const waiting=[], recent=[], inFlight=new Set(), cache=new Map(), listeners=new Set()
  const notify=()=>{ for(const listener of listeners) listener() }
  function reset(model,review,rules,paused) {
    if(typeof rules!=='string'||Array.from(rules).length>400 || new TextEncoder().encode(rules).length>1200 ||
      /[\x00-\x08\x0b-\x1f\x7f]/.test(rules))throw Error('Enter up to 400 characters of extra rules.')
    policy=rules.trim()
    invoke=review
    version++
    selected=model || null
    failed=!!selected?.unavailable
    suspended=paused
    cache.clear()
    for(const c of inFlight)c.abort()
    for(const job of waiting.splice(0)) job.done(changed)
    notify()
  }
  function configure(model,review=defaultInvoke,rules='') {
    reset(model,review,rules,false)
  }
  // While changing accounts, neither approve text nor assign a strike until
  // the signed-in player's settings and block list have been restored.
  function suspend() {
    reset(null,defaultInvoke,'',true)
  }
  function pump() {
    while(active<2 && waiting.length){
      const {text,done,generation}=waiting.shift()
      if(generation!==version){done(changed);continue}
      if(failed){done(unavailable);continue}
      const now=performance.now()
      while(recent.length && recent[0] <= now-600000)recent.shift()
      if(recent.length>=100){done(limited);continue}
      recent.push(now)
      const controller=new AbortController(), model=selected
      inFlight.add(controller)
      active++
      let denial=hiddenChat
      reviewChat(text,(line,signal)=>invoke(model,line,signal,policy),{
        signal:controller.signal,onReason:reason=>{denial=reason}
      }).then(ok=>done(generation===version ? (ok?'':denial) : changed),()=>{
        if(generation===version){
          failed=true
          done(unavailable)
          notify()
        } else done(changed)
      }).finally(()=>{
        inFlight.delete(controller)
        active--
        pump()
      })
    }
  }
  // In offline mode the result stays synchronous for the local engine.
  function check(text,priority=false) {
    if(suspended)return unavailable
    const basic=chatProblem(text)
    if(basic || !selected)return basic
    const old=cache.get(text)
    if(old!==undefined)return old
    if(failed)return unavailable
    if(waiting.length>=68)return limited
    const generation=version
    let done
    const result=new Promise(resolve=>{done=resolve})
    cache.set(text,result)
    result.then(reason=>{
      if(cache.get(text)!==result)return
      if(reason===limited || reason===changed)cache.delete(text)
      else cache.set(text,reason)
      while(cache.size>192)cache.delete(cache.keys().next().value)
    })
    const job={text,generation,done}
    if(priority)waiting.unshift(job)
    else waiting.push(job)
    pump()
    return result
  }
  return {check,configure,suspend,get suspended(){return suspended},get model(){return selected}, get policy(){return policy}, get failed(){return failed}, get version(){return version},
    get status(){return suspended?'Chat paused · Check Game settings':failed?'AI review paused · Unchecked messages hidden': selected?'AI + local chat checks':'Local chat checks'},
    subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener)}}
}
export const chatGuard=createChatGuard()

// Model responses can finish out of order. Hold later lines until every
// earlier verdict arrives, without delaying dice, trades or voice controls.
export function orderedDelivery() {
  const pending=[]
  return (verdict,show)=>{
    if(pending.length>=72)return
    const item={show}
    pending.push(item)
    function finish(reason) {
      item.ready=true
      item.reason=reason
      while(pending[0]?.ready){
        const next=pending.shift()
        next.show(next.reason)
      }
    }
    if(typeof verdict==='string')finish(verdict)
    else void verdict.then(finish,()=>finish(unavailable))
  }
}
