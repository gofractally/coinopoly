// Exercise the real Home adapter with a deterministic client-plugin transport.
// The compiled-plugin permission checks live in home-ai.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewWithHome, registerHomeAI } from '../src/home-ai.js'
import { reviewChat } from '../src/chat-review.js'

const shared = {
  provider:'local', model:'fixture', connection:'a'.repeat(32),
  ready:true,formats:['chat'],capabilities:{chat:true},
}
const selected = {...shared,identity:JSON.stringify(['alice',17])}
const line='Would you trade Hive for 220 credits?'
const status=(...models)=>JSON.stringify({ready:true,models})
const done=(...choices)=>JSON.stringify({state:'done',reply:JSON.stringify({choices})})
const answer=(content)=>({message:{role:'assistant',content},finish_reason:'stop'})
const classify=(text=line,options)=>reviewChat(text,(raw,signal)=>reviewWithHome(selected,raw,signal),options)

function setup(overrides={}) {
  const identity={user:'alice',session:17}
  const calls=[]
  const defaults={
    ai_status:()=>status(shared),
    ai_review:()=> 'review-job',
    ai_poll:()=>done(answer('ALLOW')),
    ai_cancel:()=>undefined,
  }
  registerHomeAI({
    state:()=>identity, onState(){},
    async call(method,args) {
      calls.push({method,args})
      const responder=overrides[method] || defaults[method]
      assert.equal(typeof responder,'function','Unexpected method '+method)
      return responder(args)
    },
  })
  return {calls,identity,methods:()=>calls.map(c=>c.method)}
}

test('chat review rechecks the share silently and submits just the current line to a separate purpose',async()=>{
  const fixture=setup()
  assert.equal(await classify(),true)
  assert.deepEqual(fixture.calls,[
    {method:'ai_status',args:{}},
    {method:'ai_review',args:{provider:shared.provider,model:shared.model,connection:shared.connection,text:line,policy:''}},
    {method:'ai_poll',args:{id:'review-job'}},
  ])
  setup({ai_poll:()=>done(answer('BLOCK'))})
  assert.equal(await classify(),false)
})

test('no account, no selected model or cancelled consent never submits a request',async()=>{
  registerHomeAI(undefined)
  assert.throws(()=>reviewWithHome(selected,line),/unavailable/)
  const fixture=setup()
  assert.throws(()=>reviewWithHome(null,line),/unavailable/)
  for(const text of [' ',null,'x'.repeat(361)])assert.throws(()=>reviewWithHome(selected,text),/unavailable/)
  const stop=new AbortController()
  stop.abort()
  await assert.rejects(reviewWithHome(selected,line,stop.signal))
  assert.deepEqual(fixture.methods(),[])
})

test('revocation or a different connection, account, model or format cannot trigger a paid call',async()=>{
  for(const replacement of [
    null,{...shared,connection:'b'.repeat(32)},{...shared,model:'another'},
    {...shared,provider:'apple'},{...shared,formats:['images']},{...shared,capabilities:{chat:false}},
  ]) {
    const fixture=setup({ai_status:()=>replacement?status(replacement):status()})
    await assert.rejects(reviewWithHome(selected,line),/no longer shared/)
    assert.deepEqual(fixture.methods(),['ai_status'])
  }
  const stale=setup()
  stale.identity.user='bob'
  await assert.rejects(reviewWithHome(selected,line),/account changed/)
  assert.deepEqual(stale.methods(),[])
})

test('a Home denial never retries, asks to share, or silently accepts the line',async()=>{
  for(const method of ['ai_status','ai_review']){
    const fixture=setup({[method]:()=>{throw Error('Home denied access')}})
    await assert.rejects(classify(),/Chat review unavailable/)
    assert.deepEqual(fixture.methods(),method==='ai_status'?['ai_status']:['ai_status','ai_review'])
  }
})

test('an identity change during discovery or polling invalidates the result and never cancels as the new user',async()=>{
  for(const method of ['ai_status','ai_poll']){
    const fixture=setup({[method]:()=>{
      fixture.identity.session++
      return method==='ai_status'?status(shared):done(answer('ALLOW'))
    }})
    await assert.rejects(reviewWithHome(selected,line),/account changed/)
    assert.deepEqual(fixture.methods(),method==='ai_status'?['ai_status']:['ai_status','ai_review','ai_poll'])
  }
})

test('a stopped review cancels a late job once, even after the requester has returned',async()=>{
  let submitted,finish
  const posted=new Promise(resolve=>{submitted=resolve})
  const delayed=new Promise(resolve=>{finish=resolve})
  const fixture=setup({ai_review:()=>{submitted();return delayed}})
  const stop=new AbortController()
  const verdict=classify(line,{signal:stop.signal})
  await posted
  stop.abort()
  await assert.rejects(verdict,/cancelled/)
  finish('late-job')
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(fixture.methods(),['ai_status','ai_review','ai_cancel'])
  assert.deepEqual(fixture.calls.at(-1).args,{id:'late-job'})
})

test('ambiguous choices, tool calls, refusals, truncation and provider errors are never approvals',async()=>{
  const ok=answer('ALLOW')
  for(const result of [
    done(),done(ok,ok),done(answer('ALLOW with conditions')),done(answer('ALLOW'.padEnd(33))),
    done({...ok,finish_reason:'length'}),
    ...[{role:'user'},{content:[]},{refusal:'refused'},{tool_calls:[{}]},{function_call:{name:'move'}}]
      .map(fields=>done({message:{...ok.message,...fields}})),
    JSON.stringify({state:'failed'}),JSON.stringify({state:'done',reply:'not JSON'}),
  ]) {
    const fixture=setup({ai_poll:()=>result})
    await assert.rejects(classify())
    assert.deepEqual(fixture.methods(),['ai_status','ai_review','ai_poll'])
  }
})
