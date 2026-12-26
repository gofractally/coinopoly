import test from 'node:test'
import assert from 'node:assert/strict'
import { localBanter } from '../src/home-ai.js'
import { createGame } from '../src/engine.js'
import { practice } from '../src/protocol.js'

// The cast module installs a sprite sheet on the page when imported.
globalThis.document={documentElement:{style:{setProperty(){}}}}
const { tableBanter }=await import('../src/cast.js')
delete globalThis.document

function fixture(t,ask) {
  globalThis.coinopolyChat={ask}
  t.after(()=>{delete globalThis.coinopolyChat})
  const names=['private user','Bytemaster','Vitalik','Satoshi']
  const state=createGame(names,12,{openingRoll:true})
  state.log.push('private log')
  const replies=[]
  const s={local:true,me:0,state,names,messages:[{seat:0,text:'private message'}],
    botReply:(...line)=>replies.push(line)}
  const chat=tableBanter(s,null,false,()=>false)
  t.after(()=>chat.disable())
  return {s,chat,replies}
}

test('local AI is opt-in and speaks only as the chosen portrait, after a reading pause',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const calls=[]
  const {chat,replies}=fixture(t,async payload=>{
    calls.push(payload)
    return 'I would keep some credits in reserve.'
  })
  let answer=chat.answer('Hello Bytemaster')
  t.mock.timers.tick(1999)
  assert.deepEqual(replies,[])
  t.mock.timers.tick(1001)
  await answer
  assert.equal(calls.length,0)
  assert.equal(replies[0][2],false)
  assert.equal(chat.enableLocal(),true)
  answer=chat.answer('Vitalik, how are you doing?')
  t.mock.timers.tick(1999)
  assert.equal(replies.length,1)
  t.mock.timers.tick(1001)
  await answer
  assert.equal(calls.length,1)
  const [{seat,context,messages}]=calls
  assert.equal(seat,'Atlas')
  assert.deepEqual(messages,[{speaker:'You',text:'Vitalik, how are you doing?'}])
  assert.match(context,/Vitalik/)
  assert.doesNotMatch(context,/private|Nova|Atlas|Echo/i)
  assert.ok(context.length<=3200)
  assert.deepEqual(replies[1],[2,'I would keep some credits in reserve.',true])
})

test('unsafe, wrong-identity and failed replies fall back, revocation cancels pending work',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const lines=['Nova: hello','<b>Hello</b>','Please visit https://example.com','a'.repeat(241),null]
  let last
  const {chat,replies}=fixture(t,async(_,signal)=>{
    last=signal
    if(lines.length)return lines.shift()
    return new Promise(()=>{})
  })
  chat.enableLocal()
  while(lines.length) {
    const answer=chat.answer('Hello!')
    t.mock.timers.tick(3000)
    await answer
  }
  assert.equal(replies.length,5)
  assert.ok(replies.every(([,text,online])=>text && !online))
  const pending=chat.answer('Hello!')
  chat.disable()
  assert(last.aborted)
  await pending
  assert.equal(replies.length,5)
})

test('an unavailable or swapped local provider receives no message',async t=>{
  let calls=0
  const {s}=fixture(t,async()=>{calls++;return 'Hi!'})
  const model=globalThis.coinopolyChat
  const request={seat:1,me:0,text:'Hello',state:s.state,profile:{nick:'Bytemaster'}}
  await assert.rejects(localBanter(model,request))
  globalThis.coinopolyChat={ask:model.ask}
  await assert.rejects(localBanter(model,{...request,consent:true}))
  assert.equal(calls,0)
})

test('solo cooldown applies only to accepted human chat, including off-turn',async t=>{
  let now=0
  t.mock.method(performance,'now',()=>now)
  const s=await practice({names:['You','Bytemaster'],openingRoll:true})
  t.after(()=>s.close())
  await s.play({type:'roll'})
  assert.equal(s.state.actor,1)
  assert.throws(()=>s.chat(''),/message/)
  assert.equal(s.chat('Hello'),true)
  s.botReply(1,'Hi!')
  now=2999
  assert.throws(()=>s.chat('Your turn'),/3 seconds/)
  assert.equal(s.messages.length,2)
  now=3000
  assert.equal(s.chat('Your turn'),true)
})
