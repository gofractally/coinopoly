import test from 'node:test'
import assert from 'node:assert/strict'
import {practice} from '../src/protocol.js'
import {marketQuote} from '../src/engine.js'
import {replay} from '../src/receipts.js'

async function fixture(t) {
  let time=0,real=Date.now()
  t.mock.method(performance,'now',()=>time)
  t.mock.method(Date,'now',()=>real)
  const s=await practice({preset:'ipo',names:['A','B','C'],maxRounds:0,openingRoll:true,idleSeconds:75})
  t.after(()=>s.close())
  const quote=(seat,id=1,n=1)=>marketQuote(s.state,seat,n>0?'buyMarket':'sellMarket',id,Math.abs(n))
  return {s,quote,tick(ms){time+=ms;real+=ms},jump(ms){real+=ms}}
}

test('each seat signs an exact live quote while solo roll and bot moves serialize',async t=>{
  const {s,quote,tick,jump}=await fixture(t)
  const before=s.state
  assert.equal(s.export().meta.liveMarket,true)
  const q=quote(1,1,3)
  await assert.rejects(s.tradeMarket({...q,amount:q.amount+1},1),/quote/)
  await assert.rejects(s.play({...q,at:10,seat:1}),/fields/)
  const [roll,fill]=await Promise.all([s.play({type:'roll'}),s.tradeMarket(q,1)])
  assert.equal(roll.type,'roll')
  assert.equal(fill.seat,1)
  assert.equal(s.state.players[1].balance,before.players[1].balance-q.amount)
  assert.deepEqual(s.state.marketClock,[0,fill.at,0])
  jump(60000)
  await assert.rejects(s.tradeMarket(quote(1,2),1),/five seconds/)
  const mine=s.tradeMarket(quote(0,3))
  assert.equal(s.marketPending,true)
  await assert.rejects(s.tradeMarket(quote(0,2)),/previous|five seconds/)
  await mine
  assert.equal(s.marketPending,false)
  const [trade,move]=await Promise.all([s.tradeMarket(quote(2,2),2),s.play({type:'roll'})])
  assert.equal(trade.seat,2)
  assert.equal(move.type,'roll')
  tick(4999)
  await assert.rejects(s.tradeMarket(quote(1,2),1),/five seconds/)
  tick(1)
  const q2=quote(1,1,-3)
  const sale=await s.tradeMarket(q2,1)
  assert(sale.at-fill.at>=5000)
  const b=s.export()
  assert.equal((await replay(b)).proof.hash,s.stateHash)
  for(const field of ['seat','at','amount']){
    const bad=structuredClone(b)
    delete bad.history.at(-1).action[field]
    await assert.rejects(replay(bad))
  }
  const tampered=structuredClone(b)
  tampered.history.at(-1).action.at=fill.at+4999
  await assert.rejects(replay(tampered),/five seconds/)
})

test('off-turn trades keep pending offers, deadlines and auction bids, and accepting charges both clocks',async t=>{
  const {s,quote,tick}=await fixture(t)
  while(s.state.phase==='order')await s.play({type:'roll'})
  await s.play({type:'roll'})
  const from=s.state.actor,to=from===0?1:0
  const trade={type:'trade',to,give:[],take:[],giveCash:from?3:0,takeCash:from?0:3,
    [from?'takeShares':'giveShares']:[{id:1,shares:1}]}
  await s.play(trade)
  const before=s.state
  tick(6000)
  const idle=s.idleRemaining()
  await s.tradeMarket(quote(to,2),to)
  assert.equal(s.offerRemaining(),24)
  assert.equal(s.idleRemaining(),idle)
  assert.deepEqual(s.state.offer,before.offer)
  await assert.rejects(s.play({type:'accept'}),/five seconds/)
  tick(5000)
  await s.play({type:'accept'})
  assert.equal(s.marketRemaining(from),5000)
  assert.equal(s.marketRemaining(to),5000)
  const other=s.state.players.findIndex((_,i)=>i!==from && i!==to)
  assert.equal(s.marketRemaining(other),0)
  for(let count=0;count<100 && s.state.phase!=='buy';count++)
    await s.play({type:s.state.phase==='end'?'end':'roll'})
  assert.equal(s.state.phase,'buy')
  await s.play({type:'auction'})
  const sale=s.state.auction
  tick(2000)
  assert.equal(s.auctionRemaining(),5)
  await s.tradeMarket(quote(other,3),other)
  assert.equal(s.auctionRemaining(),5)
  assert.deepEqual(s.state.auction,sale)
  assert.equal((await replay(s.export())).proof.hash,s.stateHash)
})
