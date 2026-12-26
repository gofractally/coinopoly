import test from 'node:test'
import assert from 'node:assert/strict'
import { applyAction, auctionAsk, createGame, createIpoGame, boardFor, boardSlot, tileAtSlot, marketUnit,
  marketShares, poolCash, marketCost, marketProceeds, sharesOf, stakeCost, legalActions,
  availableBank, splitShares, rent, canIPO, unstakeValue } from '../src/engine.js'
import { lastPrice, fills } from '../src/share-prices.js'
import { parseCommand } from '../src/commands.js'

const names=['Ada','Bob','Cam']
function move(p,type,extras={}) {
  const next=applyAction(p,{type,...extras})
  assert.equal(next.players.reduce((sum,q)=>sum+q.balance,next.bank),3000)
  assert.ok(availableBank(next)>=0)
  assert.ok(next.players.every(q=>q.balance>=0))
  for (const [id,t] of next.tiles.entries()) if(t.pool) {
    assert.equal(t.shares.reduce((a,b)=>a+b)+marketShares(next,id),100)
    assert.ok(t.shares[t.owner]>0 && !next.players[t.owner].out)
    assert.ok(t.pool>0 && marketShares(next,id)>0)
  }
  return next
}
const roll=(p,...dice)=>move(p,'roll',{dice})
const open=(creator=createGame)=>[[6,5],[3,5],[1,3]].reduce((p,dice)=>roll(p,...dice),
  creator(names,0,{openingRoll:true}))
const market=(p,shares,id=2)=>move(p,shares>0?'buyMarket':'sellMarket',{id,shares:Math.abs(shares)})
function hive() {
  const p=roll(open(),3,5)
  assert.equal(p.players[0].position,2)
  return move(p,'buy')
}

test('the IPO is the first sale at list or actual auction price, including odd and above-list bids',()=>{
  const p=hive()
  assert.deepEqual(p.tiles[2].shares,[80,0,0])
  assert.equal(poolCash(p,2),22.5)
  assert.equal(marketUnit(p,2),90/80)
  assert.equal(marketShares(p,2),20)
  assert.equal(canIPO(p,2),true)
  assert.throws(()=>move(p,'ipo',{id:2,shares:81,price:15}))
  let a=move(roll(open(),3,5),'auction')
  for(let i=0;i<10;i++){
    const price=auctionAsk(a)
    const bidder=1+i%2
    a=move(a,'raise',{bidder,price})
    const next=move(a,'closeAuction')
    assert.equal(next.tiles[2].shares[bidder],80)
    if (i===9) assert.ok(price>90)
    assert.equal(poolCash(next,2),price/4)
    assert.equal(marketUnit(next,2),price/80)
    assert.equal(next.bank,price)
  }
})

test('an outside investor can benefit from a stake and cannot block an 80-share owner',()=>{
  // Place the rest of the light blue set at the same IPO terms as Hive.
  const p=hive()
  for(const id of [1,3]){
    const price=boardFor(p)[id].price
    Object.assign(p.tiles[id],{owner:0,basis:price,ipoPrice:price,pool:price,shares:[80,0,0]})
    p.bank+=price
    p.players[0].balance-=price
  }
  p.actor=p.turn=1
  assert.equal(marketCost(p,2,4),6)
  const bought=market(p,4)
  assert.equal(fills(bought)[0].price,1.5)
  assert.equal(marketShares(bought,2),16)
  assert.equal(poolCash(bought,2),28.5)
  assert.equal(marketUnit(bought,2),28.5/16)
  assert.equal(marketProceeds(bought,2,4),5)
  bought.actor=bought.turn=0
  assert.equal(stakeCost(bought,2),45)
  const built=move(bought,'stake',{id:2})
  assert.equal(poolCash(built,2),37.5)
  assert.equal(lastPrice(built,2),37.5/16)
  assert.equal(unstakeValue(built,2),36)
  assert.equal(rent(built,2)-rent(bought,2),27)
  const released=move(built,'unstake',{id:2})
  assert.equal(released.players[0].balance,bought.players[0].balance-9)
  assert.equal(poolCash(released,2),37.5)
  assert.equal(lastPrice(released,2),lastPrice(built,2))
  assert.equal(availableBank(released),availableBank(bought))
  released.actor=released.turn=1
  const sold=market(released,-4)
  assert.equal(sold.players[1].balance,p.players[1].balance+1)
  assert.equal(fills(sold)[0].price,7/4)
  assert.equal(marketShares(sold,2),20)
  assert.equal(poolCash(sold,2),30.5)
})

test('market quotes conserve the product, including integer rounding and control changes',()=>{
  const p=hive()
  for(let qty=1;qty<20;qty++){
    const q=market(p,qty)
    assert.ok(q.tiles[2].pool*marketShares(q,2)>=p.tiles[2].pool*20)
    assert.ok(marketUnit(q,2)>marketUnit(p,2))
    const r=market(q,-qty)
    assert.ok(r.players[0].balance<=p.players[0].balance)
    assert.ok(marketUnit(r,2)<marketUnit(q,2))
  }
  for(const n of [20,21,0,-1,1.1,NaN,Infinity,'2']) assert.throws(()=>move(p,'buyMarket',{id:2,shares:n}))
  for(const n of [80,81,0,-1,2.1,NaN,'3']) assert.throws(()=>move(p,'sellMarket',{id:2,shares:n}))
  assert.throws(()=>move(p,'buyMarket',{id:2,shares:1,price:1}))
  const mortgaged=move(p,'mortgage',{id:2})
  assert.throws(()=>market(mortgaged,1))
  assert.throws(()=>market(mortgaged,-2))
  const split=market(p,-61)
  split.actor=split.turn=1
  const transfer=market(split,80)
  assert.equal(transfer.tiles[2].owner,1)
})

test('the movement roll must be recorded before management, even on a double',()=>{
  let p=open(createIpoGame)
  for(let i=0;i<2;i++){
    assert.deepEqual(legalActions(p),[{type:'roll'}])
    for(const type of ['stake','unstake','openTrade','sell','mortgage','bail','buyMarket','sellMarket'])
      assert.throws(()=>move(p,type,type==='openTrade'||type==='bail'?{}:type.endsWith('Market')?{id:2,shares:2}:{id:2}))
    p=roll(p,2,2)
    assert.equal(p.phase,'end')
    assert.ok(legalActions(p).some(a=>a.type==='buyMarket'))
    p=move(p,'end')
  }
})

test('market commands review a specific lot and visitor payments include the market dividend',()=>{
  const p=hive()
  for(const [text,ui] of [['/market Hive 3','marketBuy'],['/cashout Hive 3','marketSell'],['sell Hive 3','marketSell']])
    assert.deepEqual(parseCommand(text,p,0),{ui,id:2,shares:3})
  const q=roll(move(p,'end'),3,5)
  const paid=rent(p,2)
  assert.equal(q.players[1].balance,p.players[1].balance-paid)
  assert.equal(q.players[0].balance-p.players[0].balance,splitShares(p,2,paid)[0])
  assert.equal(q.bank-p.bank,paid-splitShares(p,2,paid)[0])
  assert.equal(poolCash(q,2),poolCash(p,2))
})

test('selling the visited property to meet a shortfall cannot burn credits',()=>{
  const p=open()
  const id=39
  Object.assign(p.tiles[id],{owner:0,shares:[80,0,0],basis:8,ipoPrice:8,pool:8})
  p.bank=1000
  Object.assign(p.players[0],{balance:0,position:tileAtSlot(p,boardSlot(p,id)-7)})
  const after=roll(p,3,4)
  assert.equal(after.players[0].out,'bankrupt')
  assert.equal(after.tiles[id].owner,-1)
  assert.equal(after.bank,1000)
})
test('a resigning high bidder cannot buy with forfeited cash',()=>{
  const live=move(move(roll(open(),3,5),'auction'),'raise',{bidder:0,price:45})
  const p=move(live,'resign')
  assert.equal(p.players[0].balance,0)
  assert.equal(p.tiles[2].owner,-1)
})

test('an operator can use the market, then auction remaining shares without moving the pool',()=>{
  const p=market(hive(),-10)
  assert.equal(sharesOf(p,2,0),70)
  assert.equal(canIPO(p,2),true)
  const quote=marketProceeds(p,2,20)
  assert.ok(quote>0)
  const reserve=quote+3
  const command=parseCommand('/ico Hive 20 '+reserve,p,0)
  assert.deepEqual(command.action,{type:'ipo',id:2,shares:20,price:reserve})
  assert.throws(()=>move(p,'ipo',{id:2,shares:71,price:1}))
  const auction=applyAction(p,command.action)
  const noBid=move(auction,'closeAuction')
  assert.deepEqual(noBid.tiles,p.tiles)
  assert.equal(canIPO(noBid,2),false)
  const sale=move(move(auction,'raise',{bidder:2,price:reserve}),'closeAuction')
  assert.equal(sale.players[0].balance-p.players[0].balance,reserve)
  assert.equal(marketUnit(sale,2),marketUnit(p,2))
  assert.equal(poolCash(sale,2),poolCash(p,2))
  assert.deepEqual(sale.tiles[2].shares,[50,0,20])
  assert.equal(fills(sale)[0].buyer,2)
  assert.equal(canIPO(sale,2),false)
})

test('auctioning all remaining shares preserves earlier investors and reallocates control',()=>{
  let p=hive()
  p.turn=p.actor=1
  p=market(p,4)
  p.turn=p.actor=0
  const sale=move(move(move(p,'ipo',{id:2,shares:80,price:70}),'raise',{bidder:2,price:70}),'closeAuction')
  assert.equal(sale.tiles[2].owner,2)
  assert.deepEqual(sale.tiles[2].shares,[0,4,80])
  assert.equal(marketShares(sale,2),16)
  assert.equal(fills(sale)[0].buyer,2)
  assert.equal(fills(sale)[0].price,70/80)
})
