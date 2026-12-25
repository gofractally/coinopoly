import test from 'node:test'
import assert from 'node:assert/strict'
import { liveBanter, registerHomeAI } from '../src/home-ai.js'

const connection = 'a'.repeat(32)
const model = { provider:'local', model:'test', connection, identity:JSON.stringify(['secret-user',7]) }
const request = {
  consent:true, text:'How is the auction going?', seat:1,
  profile:{nick:'Toly',privateBio:'never send this'},
  state:{log:['private history'],players:[{name:'secret-user'}, {name:'private seat name',position:13}]},
}
const done = message=>JSON.stringify({state:'done',reply:JSON.stringify({choices:[{message}]})})
function setup(overrides={}) {
  const identity = {user:'secret-user',session:7}
  const calls=[]
  registerHomeAI({
    state:()=>identity, onState() {},
    async call(method,args){
      calls.push({method,args})
      if (method in overrides) return overrides[method](args)
      if(method==='ai_status') return JSON.stringify({ready:true,models:[{
        ...model,ready:true,formats:['chat'],capabilities:{chat:true},
      }]})
      if(method==='ai_banter') return 'job'
      if(method==='ai_poll') return done({role:'assistant',content:'My rent book says otherwise.'})
      if(method==='ai_cancel') return
      assert.fail(method)
    },
  })
  return {calls,identity}
}
test('explicit consent is required before discovery or provider access',async()=>{
  const {calls}=setup()
  for (const consent of [false, undefined, 'yes'])
    await assert.rejects(liveBanter(model,{...request,consent}))
  assert.equal(calls.length,0)
})
test('shares only this message, public character nickname and board square',async()=>{
  const {calls}=setup()
  assert.equal(await liveBanter(model,request),'My rent book says otherwise.')
  assert.deepEqual(calls.map(c=>c.method),['ai_status','ai_banter','ai_poll'])
  assert.deepEqual(calls[1].args,{
    provider:'local', model:'test',connection,actor:1,nickname:'Toly',position:13,text:request.text,
  })
})
test('rejects oversized inputs, multiple answers, actions, tool calls and markup',async()=>{
  const {calls}=setup()
  for(const text of ['', 'x'.repeat(1025), 'two\nmessages'])
    await assert.rejects(liveBanter(model,{...request,text}))
  assert.equal(calls.length,0)
  for(const out of [done({content:'{"index":0}'}),done({content:'a\nb'}),
    done({content:'<img>'}),done({content:'x'.repeat(181)}),done({content:'ok',tool_calls:[{}]}),
    done({content:'',function_call:{name:'act'}}), 'x'.repeat(32769),
    JSON.stringify({state:'done',reply:'{"choices":[]}'})]) {
    setup({ai_poll:()=>out})
    await assert.rejects(liveBanter(model,request))
  }
})
test('shared-model revocation, account change and provider failures return no line',async()=>{
  let fixture=setup({ai_status:()=>JSON.stringify({ready:true,models:[]})})
  await assert.rejects(liveBanter(model,request))
  assert.deepEqual(fixture.calls.map(c=>c.method),['ai_status'])
  fixture=setup({ai_poll:()=>{fixture.identity.session++; return done({content:'hi'})}})
  await assert.rejects(liveBanter(model,request))
  assert(!fixture.calls.some(c=>c.method==='ai_cancel'))
  setup({ai_poll:()=>JSON.stringify({state:'failed',error:'upstream'})})
  await assert.rejects(liveBanter(model,request))
})
test('consent withdrawal cancels even if a job ID comes back late',async()=>{
  let sent,received
  const posted=new Promise(resolve=>{sent=resolve})
  const submitted=new Promise(resolve=>{received=resolve})
  const {calls}=setup({ai_banter:()=>{sent();return submitted}})
  const ac=new AbortController()
  const result=liveBanter(model,request,ac.signal)
  await posted
  ac.abort()
  await assert.rejects(result)
  received('late')
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(calls.map(c=>c.method),['ai_status','ai_banter','ai_cancel'])
})
