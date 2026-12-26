import test from 'node:test'
import assert from 'node:assert/strict'
import { marketBots } from '../src/market-bots.js'
import { createIpoGame, marketQuote, marketRemaining, applyAction } from '../src/engine.js'
import { replyToChat } from '../src/banter.js'

function fixture() {
  let now = 100000
  const fills=[]
  const s={
    local:true,me:0,
    state:createIpoGame(['You','A','B','C'],0,{openingRoll:true,liveMarket:true}),
    marketRemaining:i=>marketRemaining(s.state,i,now),
    tradeMarket(q,seat) {
      const action={...q,seat,at:now}
      s.state=applyAction(s.state,action)
      fills.push(action)
    }
  }
  const choose=(state,i)=>marketQuote(state,i,'buyMarket',i,1)
  const scan=marketBots(choose,()=>now)
  return {s, fills, step:async (ms=0,watch)=>{now+=ms;await scan(s,watch)}}
}
test('three bots can trade twice each on the unchanged human opening turn',async()=>{
  const {s,fills,step}=fixture()
  await step()
  await step(2000)
  await step()
  await step()
  assert.deepEqual(fills.map(m=>m.seat),[1,2,3])
  await step(4999)
  assert.equal(fills.length,3)
  await step(1)
  await step()
  await step()
  assert.deepEqual(fills.map(m=>m.seat),[1,2,3,1,2,3])
  assert.equal(s.state.actor,0)
  assert.equal(s.state.phase,'order')
  assert.equal(s.state.managed,0)
})
test('a real offline bot submits a quoted order off turn without a model',async()=>{
  const {s,fills}=fixture()
  let clock=0
  const scan=marketBots(undefined,()=>clock)
  await scan(s)
  clock=2500
  await scan(s)
  assert.equal(fills.length,1)
  assert.equal(fills[0].type,'buyMarket')
  assert.notEqual(fills[0].seat,s.state.actor)
  assert.ok(fills[0].amount>0)
  assert.match(replyToChat({state:s.state,seat:1,profile:{nick:'Vitalik'},text:'Can I trade shares before I roll?'}),/five seconds/)
})
test('no background orders on paused, pending, finished or remote tables',async()=>{
  const {s,step,fills}=fixture()
  await step()
  for (const key of ['marketPending','paused','busy','recovery','finished','deadline']) {
    s[key]=true
    await step(6000)
    s[key]=false
  }
  s.local=false
  await step(6000)
  s.local=true
  await step(6000,{moves:0})
  assert.equal(fills.length,0)
  await step(1)
  assert.equal(fills.length,1)
})
