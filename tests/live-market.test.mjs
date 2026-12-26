import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,createIpoGame,applyAction,marketActions,marketQuote,marketRemaining,marketSeats,
  MARKET_INTERVAL,marketShares,marketProceeds,botMarketAction,botAction,availableBank,legalActions,
  auctionAsk,sharesOf,stakeCost} from '../src/engine.js'
import {fills} from '../src/share-prices.js'
import {botHistory} from '../src/bot-history.js'

const names=['Moon','Mars','Io']
const start=(liveMarket=true)=>createIpoGame(names,12,{openingRoll:true,liveMarket})
const roll=(s,dice)=>applyAction(s,{type:'roll',dice})
const open=(liveMarket=true)=>[[6,5],[3,5],[1,2]].reduce(roll,start(liveMarket))
const end=(liveMarket=true)=>roll(open(liveMarket),[4,6])
const quote=(s,seat,id,n)=>marketQuote(s,seat,n>0?'buyMarket':'sellMarket',id,Math.abs(n))
const move=(s,seat,id,n,at)=>{
  const q=quote(s,seat,id,n)
  assert.ok(q,'Valid quote expected')
  const before=structuredClone(s)
  const action={...q,seat,at}
  assert.deepEqual(marketSeats(s,action),[seat])
  const next=applyAction(s,action)
  assert.deepEqual(s,before)
  for (const key of ['phase','actor','turn','managed','offer','ipoUsed','round','dice','card','order','auction'])
    assert.deepEqual(next[key],s[key])
  assert.equal(next.players[seat].balance,s.players[seat].balance+(n>0?-q.amount:q.amount))
  assert.equal(availableBank(s),availableBank(next))
  assert.equal(next.players.reduce((total,x)=>total+x.balance,next.bank),3000)
  assert.ok(next.players.every(x=>x.balance>=0))
  const t=next.tiles[id]
  assert.equal(t.shares.reduce((a,b)=>a+b,marketShares(next,id)),100)
  assert(t.shares.every(x=>Number.isInteger(x) && x>=0 && x<=100))
  assert(marketShares(next,id)>=1 && marketShares(next,id)<=99)
  assert(t.shares[t.owner]>0 && !next.players[t.owner].out)
  assert(t.pool*marketShares(next,id)>=s.tiles[id].pool*marketShares(s,id))
  assert.equal(fills(next)[0].initiator,seat)
  return next
}

test('trades are independent of actor, management, phase and opening dice',()=>{
  const initial=start()
  assert.deepEqual(initial.marketClock,[0,0,0])
  const early=move(initial,2,1,4,1)
  assert.deepEqual(early.openingRolls,initial.openingRolls)
  assert.equal(fills(early)[0].buyer,2)
  assert.match(botHistory(early),/2:buyMarket1x4/)
  assert.match(early.log.at(-1),/^Io bought 4/)
  for (const s of [open(),roll(open(),[1,2]),end()]) {
    const full={...s,managed:8}
    const x=move(full,1,2,2,100)
    assert.equal(x.managed,8)
    const y=move(x,1,2,-2,5100)
    assert.equal(fills(y)[0].seller,1)
    assert.equal(y.managed,8)
    assert.equal(y.tiles[2].shares[1],0)
  }
})

test('a single five-second interval follows each seat across properties, sides and turns',()=>{
  assert.equal(MARKET_INTERVAL,5000)
  let s=move(end(),1,2,4,1000)
  assert.equal(marketRemaining(s,1,5999),1)
  assert.equal(marketRemaining(s,1,6000),0)
  assert.equal(marketRemaining(s,0,1000),0)
  s=move(s,0,3,-3,1000)
  assert.deepEqual(s.marketClock,[1000,1000,0])
  s=applyAction(s,{type:'end'})
  for (const lot of [quote(s,1,2,-2),quote(s,1,3,1)]) {
    assert.ok(lot)
    assert.throws(()=>applyAction(s,{...lot,seat:1,at:5999}),/five seconds/)
  }
  s=move(s,1,2,-4,6000)
  assert.deepEqual(s.marketClock,[1000,6000,0])
  assert.equal(marketRemaining(s,1,6000),5000)
})

test('strict order shape and quote bind execution to the current price and available inventory',()=>{
  const s=end(), lot={...quote(s,1,1,6),seat:1,at:10000}
  for (const patch of [{id:'1'},{id:0},{id:5},{shares:1.2},{shares:0},{shares:20},{shares:100},
      {shares:-1},{shares:'6'},{seat:'1'},{seat:3},{seat:-1},{at:0},{at:NaN},{at:1.2},{at:'1'},
      {amount:lot.amount+1},{amount:0},{price:1}])
    assert.throws(()=>applyAction(s,{...lot,...patch}))
  const moved=move(s,2,1,8,1000)
  assert.throws(()=>applyAction(moved,lot),/changed/)
  assert.equal(quote(moved,2,1,-9),null)
  assert.equal(quote(moved,0,1,-81),null)
  assert.equal(quote(s,0,1,-80),null)
  assert.equal(quote(s,2,1,-1),null)
  assert.equal(quote({...s,phase:'over'},1,1,1),null)
  const out=structuredClone(s)
  out.players[1].out='resigned'
  assert.deepEqual(marketActions(out,1),[])
  const mortgaged=applyAction(s,{type:'mortgage',id:1})
  assert.equal(quote(mortgaged,1,1,1),null)
  assert.equal(quote(mortgaged,0,1,-1),null)
  assert.equal(marketQuote(createGame(names),1,'buyMarket',1,1),null)
})

test('historical turn-based proofs retain their exact action and state shape, with a one-way live upgrade',()=>{
  const legacy=end(false), swap={type:'buyMarket',id:1,shares:2}
  const old=applyAction(legacy,swap)
  assert.equal(old.managed,1)
  assert.equal(Object.hasOwn(old,'marketClock'),false)
  assert(legalActions(old).some(a=>a.type==='buyMarket'))
  const migrated=move(old,2,2,2,1234)
  assert.deepEqual(migrated.marketClock,[0,0,1234])
  for(const current of [migrated,end()]) {
    assert(!legalActions(current).some(a=>a.type.endsWith('Market')))
    assert(!botAction(current)?.type.endsWith('Market'))
    assert.throws(()=>applyAction(current,swap),/seat/)
  }
})

test('live bids reserve the winner’s funds and leave one circulating credit after the bank is paid',()=>{
  let s=applyAction(roll(open(),[1,2]),{type:'auction'})
  const bid=auctionAsk(s)
  s=applyAction(s,{type:'raise',bidder:1,price:bid})
  const fixture=structuredClone(s)
  // The bank has previously received the rest of the supply in fees.
  for (const [i,x] of fixture.players.entries()) {
    const balance=i===1?bid+1:i===0?2:0
    fixture.bank+=x.balance-balance
    x.balance=balance
  }
  assert.equal(quote(fixture,1,1,1),null)
  const funded=move(fixture,0,1,1,2000)
  assert.equal(funded.bank,3000-bid-1)
  assert.equal(quote(funded,1,2,1),null)
  const settled=applyAction(funded,{type:'closeAuction'})
  assert.equal(settled.bank,2999)
  assert.equal(settled.players[1].balance,1)
  assert.equal(settled.tiles[s.auction.id].owner,1)
})

test('a pending share auction and cash-for-shares proposal reserve only their committed legs',()=>{
  const lot={type:'ipo',id:1,shares:28,price:997}
  const source=end()
  // A second player can still outbid this near-all-in offer.
  source.players[0].balance-=100
  source.players[2].balance+=100
  let s=applyAction(source,lot)
  s=applyAction(s,{type:'raise',bidder:1,price:997})
  assert.equal(s.phase,'auction')
  assert(!quote(s,0,1,-53))
  assert(!quote(s,1,2,3))
  s=move(s,1,2,1,1000)
  s=move(s,0,1,-52,1000)
  s=applyAction(s,{type:'closeAuction'})
  assert.equal(sharesOf(s,1,1),28)
  assert.equal(s.tiles[1].owner,1)
  assert.equal(s.players[1].balance,1)
  const proposal={type:'trade',to:1,give:[],take:[],giveCash:0,takeCash:999,giveShares:[{id:2,shares:51}]}
  let pending=applyAction(end(),proposal)
  assert.deepEqual(marketSeats(pending,{type:'accept'}),[0,1])
  assert.deepEqual(marketSeats(pending,{type:'decline'}),[])
  assert.deepEqual(marketSeats(end(),{...proposal,type:'settleTrade',from:0}),[0,1])
  assert(!quote(pending,1,3,1))
  assert(!quote(pending,0,2,-30))
  pending=move(pending,0,2,-29,200)
  pending=move(pending,2,2,3,200)
  const final=applyAction(pending,{type:'accept'})
  assert.equal(sharesOf(final,2,1),51)
  assert.equal(final.players[1].balance,1)
  assert.equal(stakeCost(final,2,0),0)
})

test('smallest sellable lot matches integer proceeds as pool price changes',()=>{
  let s=end()
  for(let step=0;step<12;step++){
    const offer=marketActions(s,0).find(a=>a.type==='sellMarket' && a.id===2)
    const n=Array.from({length:sharesOf(s,2,0)},(_,i)=>i+1).find(n=>marketProceeds(s,2,n))
    assert.equal(offer?.shares,n)
    if(!n)break
    s=move(s,0,2,-n,1+step*5000)
  }
})

test('bots observe live quotes, keep build control, take profits and hold during their own cooldown',()=>{
  let s=start()
  assert.equal(botMarketAction(s,1,1).type,'buyMarket')
  s=move(s,1,2,14,500)
  assert.equal(botMarketAction(s,1,5499),null)
  const sale=botMarketAction(s,1,5500)
  assert.equal(sale.type,'sellMarket')
  assert.deepEqual(sale,quote(s,1,sale.id,-sale.shares))
  assert.notEqual(botMarketAction(s,0,5500)?.type,'sellMarket')
  assert.equal(botMarketAction({...s,phase:'over'},0,5500),null)
})
