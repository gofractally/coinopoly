import {chatGuard, limited, unavailable, hiddenChat} from './chat-guard.js'
import {chatBlocks} from './chat-blocks.js'
import {validAccount} from './invitations.js'

export function peerKey(s,i){
  const account=s.introduction?.accounts?.[i]
  // A display name (even "@alice") is never a verified identity.
  return !s.lan && validAccount(account) ? '@'+account :
    'Guest:'+String(s.names?.[i] || 'Seat '+(i+1)).slice(0,48)
}

export function warningText(n) {
  return n===3 ? 'Chat warning 3/3. This player has muted you.' :
    'Chat warning '+n+'/3. Please keep it friendly and about the game. No links, ads or personal details.'
}

// Serial per account, across the lobby and table. A fourth queued message
// must not reach the model if the third one will cause a block.
export function moderator(guard,blocks) {
  const queues=new Map()
  function incoming(key,text,{show,warn,active=()=>true,id,history=false}){
    const generation=guard.version
    const current=()=>active() && generation===guard.version && !blocks.blocked(key)
    if(!current())return ''
    let queue=queues.get(key)
    if(!queue)queues.set(key,queue=[])
    if(queue.length>=72)return limited
    const resolve=reason=>{
      if(!current())return ''
      if(reason===unavailable || reason===limited)return reason
      if(!reason){show?.();return ''}
      if(!history){
        const n=blocks.strike(key,reason===hiddenChat?'AI flagged a chat safety violation.':reason,id)
        if(n)try{Promise.resolve(warn?.(n)).catch(()=>{})}catch{}
      }
      return reason
    }
    const run=()=>{
      if(!current())return ''
      const result=guard.check(text)
      return typeof result==='string'?resolve(result):result.then(resolve)
    }
    function step(){
      const task=queue[0]
      const finish=result=>{
        task.done(result)
        queue.shift()
        if(queue.length)step()
        else queues.delete(key)
      }
      try{
        const result=task.run()
        if(typeof result==='string')finish(result)
        else result.then(finish,()=>finish(unavailable))
      }catch{finish(unavailable)}
    }
    return new Promise(done=>{
      queue.push({run,done})
      if(queue.length===1)step()
    })
  }
  return incoming
}
export const moderatedIncoming=moderator(chatGuard,chatBlocks)
