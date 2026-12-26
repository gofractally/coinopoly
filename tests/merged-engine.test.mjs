import assert from 'node:assert/strict'
import test from 'node:test'
import { BOARD, HISTORICAL_BOARD, applyAction, availableBank, boardFor, boardSlot, tileAtSlot, botAction, createGame, createIpoGame, legalActions,
  mortgageValue, redeemCost, rent, sellValue, sharesOf, stakeCost, canIPO,
  auctionAsk, auctionCanBid, botAuctionBid } from '../src/engine.js'
import { botHistory } from '../src/bot-history.js'

const names=['Ada','Lin','Rae']
const act=(s,type,args={})=>applyAction(s,{type,...args})
const roll=(s,a,b)=>act(s,'roll',{dice:[a,b]})
const own=(s,seat,id,extra={})=>{
  const basis=boardFor(s)[id].price
  const level=extra.level??0
  const cost=basis+level*basis/2
  s.players[seat].balance-=cost
  s.bank+=cost
  s.tiles[id]={...s.tiles[id],owner:seat,basis,...extra}
}
const open=(s)=>roll(roll(roll(s,6,5),3,4),2,3)
const start=()=>open(createGame(names,0,{openingRoll:true}))
const has=(s,type,id)=>legalActions(s).some(m=>m.type===type&&m.id===id)
const invariant=s=>{
  assert.equal(s.players.reduce((sum,p)=>sum+p.balance,s.bank),1000*s.players.length)
  assert.ok(availableBank(s)>=0)
  assert.ok(s.players.every(p=>p.balance>=0))
  for (const tile of s.tiles) {
    if (!tile.shares) continue
    assert.equal(tile.shares.reduce((sum,value)=>sum+value,0),tile.owner<0?0:100)
    assert.ok(!tile.mortgaged)
  }
}

test('opening games enforce the complete unencumbered set for every node and the hub',()=>{
  let s=start()
  own(s,0,1)
  assert.equal(stakeCost(s,1),0)
  assert.throws(()=>act(s,'stake',{id:1}),/unavailable/)
  own(s,0,2)
  assert.equal(stakeCost(s,1),0)
  assert.throws(()=>act(s,'stake',{id:1}),/unavailable/)
  own(s,0,3,{shares:[99,1,0]})
  assert.equal(stakeCost(s,1),0)
  assert.throws(()=>act(s,'stake',{id:1}),/unavailable/)
  assert.throws(()=>act(s,'mortgage',{id:3}),/unavailable/)
  s.tiles[3].shares=[100,0,0]

  s=act(s,'mortgage',{id:2})
  assert.equal(stakeCost(s,1),0)
  assert.throws(()=>act(s,'stake',{id:1}),/unavailable/)
  s=act(s,'redeem',{id:2})
  for(let level=1;level<=4;level++) {
    assert.equal(stakeCost(s,1),40)
    assert(has(s,'stake',1))
    s=act(s,'stake',{id:1})
    assert.equal(s.tiles[1].level,level)
  }
  const shared=structuredClone(s)
  shared.tiles[3].shares=[99,1,0]
  assert.throws(()=>act(shared,'stake',{id:1}),/unavailable/)
  const mortgaged=act(s,'mortgage',{id:2})
  assert.throws(()=>act(mortgaged,'stake',{id:1}),/unavailable/)
  const approved=act(s,'stake',{id:1})
  assert.equal(approved.tiles[1].level,5)
  assert.match(approved.log.at(-1),/Validator hub/)
  invariant(approved)
})

test('ordered IPO preset keeps its node investment, share rules and legacy preset behavior',()=>{
  const saved=createIpoGame(names,12)
  const current=createIpoGame(names,0,{openingRoll:true})
  assert.equal(saved.phase,'roll')
  assert.equal(saved.order,undefined)
  assert.equal(canIPO(saved,1),true)
  assert.equal(current.phase,'order')
  assert.equal(current.players[0].balance,saved.players[0].balance)
  assert.equal(canIPO(current,1),false)
  let s=open(current)
  assert.equal(canIPO(s,1),true)
  s=act(s,'ipo',{id:1,price:30,shares:25})
  s=act(s,'raise',{bidder:1,price:30})
  s=act(s,'closeAuction')
  assert.deepEqual(s.tiles[1].shares,[75,25,0])
  assert.equal(s.tiles[1].level,1)
  assert.equal(stakeCost(s,2),0)
  assert.throws(()=>act(s,'stake',{id:2}),/unavailable/)
  invariant(s)
})

test('package offers swap enhanced shares, whole properties, nodes and cash atomically',()=>{
  let s=start()
  own(s,0,1,{level:2,shares:[75,25,0]})
  own(s,0,2)
  own(s,1,3)
  const offer={to:1,give:[2],take:[3],giveShares:[{id:1,shares:20}],giveCash:12,takeCash:8}
  assert.throws(()=>act(s,'trade',{...offer,giveShares:[{id:1,shares:76}]}),/listed shares/)
  assert.throws(()=>act(s,'trade',{...offer,give:[1],takeShares:[{id:1,shares:25}]}))
  s=act(s,'trade',offer)
  assert.equal(s.tiles[2].owner,0)
  assert.equal(s.actor,1)
  s=act(s,'counter',{to:0,give:[3],take:[2],takeShares:[{id:1,shares:15}],giveCash:10,takeCash:5})
  s=act(s,'accept')
  assert.deepEqual(s.tiles[1].shares,[60,40,0])
  assert.equal(s.tiles[1].owner,0)
  assert.equal(s.tiles[1].level,2)
  assert.equal(s.tiles[2].owner,1)
  assert.equal(s.tiles[3].owner,0)
  assert.equal(s.players[0].balance,755)
  assert.equal(s.players[1].balance,895)
  assert.match(botHistory(s),/trade>1.*counter>0/)
  invariant(s)
})

test('new mortgages pay an advance, disable rent and preserve scheduled sale reserves',()=>{
  let s=start()
  own(s,0,1,{level:1})
  own(s,0,2,{shares:[100,0,0]})
  const full=sellValue(s,1)
  assert.equal(full,96)
  assert.equal(mortgageValue(s,1),64)
  assert.equal(redeemCost(s,1),71)
  assert.equal(mortgageValue(s,2),0)
  const balance=s.players[0].balance
  s=act(s,'mortgage',{id:1})
  assert.equal(s.players[0].balance,balance+64)
  assert.equal(sellValue(s,1),25)
  assert.equal(rent(s,1),0)
  assert(!has(s,'offer',1))
  invariant(s)
  s=act(s,'redeem',{id:1})
  assert.equal(s.players[0].balance,balance-7)
  assert.equal(sellValue(s,1),full)
  assert(rent(s,1)>0)
  assert.equal(s.tiles[1].level,1)
  invariant(s)

  const old=createGame(names,12)
  own(old,0,1)
  assert.equal(mortgageValue(old,1),0)
  assert.throws(()=>act(old,'mortgage',{id:1}),/unavailable/)
})

test('receiver mortgages before compulsory default and forfeits only its own share units',()=>{
  let s=start()
  own(s,0,6)
  own(s,1,1,{level:1,shares:[10,80,10]})
  s.players[1].balance+=400
  s.players[2].balance-=400
  own(s,1,39,{level:5})
  s.bank+=s.players[0].balance-2
  s.players[0].balance=2
  s.players[0].position=tileAtSlot(s,boardSlot(s,39)-2)
  s=roll(s,1,1)
  assert.equal(s.players[0].out,'bankrupt')
  assert.equal(s.players[0].balance,0)
  assert.equal(s.tiles[6].owner,-1)
  assert.deepEqual(s.tiles[1].shares,[0,89,11])
  assert.equal(sharesOf(s,1,1),89)
  assert(s.log.some(t=>t.includes('mortgaged Foundry USA')))
  assert(s.log.some(t=>t.includes('sold Foundry USA')))
  assert.equal(s.actor,1)
  assert.equal(s.doubles,0)
  invariant(s)
})

test('a bot can navigate modern and historical starts while keeping all actions legal',()=>{
  let seed=1234567
  const face=()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return 1 + Math.floor(seed / 2**32 * 6)
  }
  for (const options of [{openingRoll:true},{openingRoll:false}]) {
    let s=createGame(names,12,options)
    let count=0
    while (s.phase!=='over' && count++<3000) {
      const action=botAction(s)
      s=action.type==='roll'?roll(s,face(),face()):applyAction(s,action)
      invariant(s)
    }
    assert.equal(s.phase,'over')
  }
})

test('Lose Keys sends the player directly to Cold Storage and cancels a double',()=>{
  assert.equal(BOARD[10].name,'Cold Storage')
  assert.equal(HISTORICAL_BOARD[10].name,'Validator Jail')
  assert.equal(BOARD[4].cards.length,10)
  assert.equal(HISTORICAL_BOARD[4].cards.length,9)
  assert.equal(BOARD[4].cards.at(-1).title,'Lose Keys')
  assert.equal(BOARD[36].cards,BOARD[4].cards)
  const base=start()
  base.turn=base.actor=1
  base.players[1].position=tileAtSlot(base,boardSlot(base,4)-4)
  const balance=base.players[1].balance
  let result
  for(let a=1;a<=6 && !result;a++) for(let b=1;b<=6 && !result;b++) {
    const outcome=roll({...base,dice:[a,b]},2,2)
    if (outcome.card.title==='Lose Keys') result=outcome
  }
  assert.ok(result,'Expected to draw Lose Keys')
  assert.equal(result.card.index,9)
  assert.equal(result.card.rocket,false)
  assert.match(result.card.text,/Move to Cold Storage/)
  assert.equal(result.players[1].position,10)
  assert.equal(result.players[1].locked,true)
  assert.equal(result.players[1].balance,balance)
  assert.equal(result.doubles,0)
  assert.equal(act(result,'end').actor,2)
  invariant(result)
})

test('live bids are out of turn at the exact ask and only a different eligible bidder can raise',()=>{
  let s=act(roll(start(),1,2),'auction')
  assert.equal(s.actor,0)
  assert.equal(s.auction.id,tileAtSlot(s,3))
  assert.equal(boardFor(s)[s.auction.id].name,'Litecoin')
  assert.equal(auctionAsk(s),35)
  assert.deepEqual(legalActions(s),[0,1,2].map(bidder=>({type:'raise',bidder,price:35})).concat({type:'closeAuction'}))
  assert.equal(typeof botAuctionBid(s,2),'boolean')
  assert.throws(()=>act(s,'raise',{bidder:2,price:36}),/asking bid/)
  assert.throws(()=>act(s,'raise',{bidder:3,price:35}),/asking bid/)
  assert.throws(()=>act(s,'raise',{bidder:2,price:35,unauthorized:true}),/asking bid/)
  assert.throws(()=>act(s,'pass'),/unavailable/)
  s=act(s,'raise',{bidder:2,price:35})
  assert.equal(s.actor,0)
  assert.equal(s.auction.bidder,2)
  assert.equal(auctionAsk(s),40)
  assert.equal(auctionCanBid(s,2),false)
  assert.equal(botAuctionBid(s,2),false)
  assert.throws(()=>act(s,'raise',{bidder:2,price:40}),/asking bid/)
  assert.throws(()=>act(s,'raise',{bidder:1,price:35}),/asking bid/)
  s=act(s,'raise',{bidder:1,price:40})
  assert.equal(auctionCanBid(s,2),true)
  s=act(s,'closeAuction')
  assert.equal(s.tiles[9].owner,1)
  assert.equal(s.tiles[9].basis,40)
  assert.equal(s.players[1].balance,960)
  assert.equal(s.actor,0)
  assert.equal(s.phase,'end')
  assert.equal(auctionAsk(s),0)
  invariant(s)
})

test('the final affordable live bid settles immediately when every challenger is spent',()=>{
  let s=start()
  for(const [seat,balance] of [[0,1],[1,36],[2,0]]) {
    s.bank+=s.players[seat].balance-balance
    s.players[seat].balance=balance
  }
  s=act(roll(s,1,2),'auction')
  assert.deepEqual([0,1,2].map(seat=>auctionCanBid(s,seat)),[false,true,false])
  s=act(s,'raise',{bidder:1,price:35})
  assert.equal(s.auction,null)
  assert.equal(s.tiles[9].owner,1)
  assert.equal(s.players[1].balance,1)
  assert.equal(s.phase,'end')
  invariant(s)
})

test('a departed live IPO issuer cannot issue forfeited assets or charge bidders',()=>{
  let s=open(createIpoGame(names,0,{openingRoll:true}))
  s=act(s,'ipo',{id:1,price:30,shares:25})
  assert.equal(auctionCanBid(s,0),false)
  s=act(s,'raise',{bidder:2,price:30})
  assert.equal(s.actor,0)
  s=act(s,'resign')
  assert.equal(s.tiles[1].owner,-1)
  assert.equal(s.tiles[1].shares,null)
  assert.equal(s.players[2].balance,1000)
  assert.equal(s.players[0].out,'resigned')
  assert.equal(s.actor,1)
  assert.equal(s.phase,'roll')
  invariant(s)
})

test('unbid bank auctions halve repeatedly, switch to raises at the first bid, and stop at one',()=>{
  const first=act(roll(start(),1,2),'auction')
  let s=first
  for(const price of [35,17,8,4,2,1]){
    assert.equal(auctionAsk(s),price)
    assert.equal(s.auction.bidder,-1)
    assert.equal(s.tiles[9].owner,-1)
    invariant(s)
    s=act(s,'closeAuction')
  }
  assert.equal(s.phase,'end')
  assert.equal(s.tiles[9].owner,-1)
  assert.deepEqual(s.players.map(p=>p.balance),[1000,1000,1000])
  s=act(first,'closeAuction')
  assert.throws(()=>act(s,'raise',{bidder:1,price:35}),/asking bid/)
  s=act(s,'raise',{bidder:1,price:17})
  assert.equal(auctionAsk(s),22)
  s=act(s,'raise',{bidder:0,price:22})
  s=act(s,'closeAuction')
  assert.equal(s.tiles[9].owner,0)
  assert.equal(s.tiles[9].basis,22)
  assert.equal(s.players[0].balance,978)
  invariant(s)
  const prior=structuredClone(first)
  delete prior.fallingAsk
  assert.equal(act(prior,'closeAuction').phase,'end')
})

test('no-bid fallback skips unaffordable bank prices and never discounts an IPO',()=>{
  let s=start()
  for (const [seat,balance] of [[0,1],[1,13],[2,0]]) {
    s.bank+=s.players[seat].balance-balance
    s.players[seat].balance=balance
  }
  s=act(roll(s,1,2),'auction')
  assert.equal(auctionAsk(s),8)
  assert.equal(auctionCanBid(s,1),true)
  let ipo=open(createIpoGame(names,0,{openingRoll:true}))
  ipo=act(ipo,'ipo',{id:1,price:30,shares:25})
  const closed=act(ipo,'closeAuction')
  assert.equal(closed.auction,null)
  assert(!closed.tiles[1].shares)
  assert.equal(closed.tiles[1].owner,0)
  invariant(closed)
})
